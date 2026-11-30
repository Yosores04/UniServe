import { EventEmitter } from "node:events";
import { Prisma } from "@prisma/client";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { prisma } from "../db/prisma.js";
import { authenticate, type AuthenticatedUser } from "../middleware/authenticate.js";
import { sellerEligible } from "./auth/eligibility.js";

export const chatRouter = Router();
chatRouter.use(authenticate, (_req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); });
const channels = z.enum(["customer", "shop"]);
type Channel = z.infer<typeof channels>;
const input = z.object({ content: z.string().trim().min(1).max(500).regex(/^[^\u0000-\u0008\u000b-\u001f\u007f]*$/u) });
const orderSelect = {
  id: true, status: true, customerId: true, riderId: true,
  shop: { select: { ownerId: true, owner: { select: { email: true, active: true } } } },
  delivery: { select: { riderId: true, rider: { select: { userId: true } } } }
} satisfies Prisma.OrderSelect;
type Assignment = Prisma.OrderGetPayload<{ select: typeof orderSelect }>;
const events = new EventEmitter();
events.setMaxListeners(0);

function participants(order: Assignment, channel: Channel, user: AuthenticatedUser) {
  if (!order.delivery || order.delivery.riderId !== order.riderId || order.status === "PENDING") return null;
  const courier = order.delivery.rider.userId;
  const partner = channel === "customer" ? order.customerId : order.shop.ownerId;
  if (user.id === courier && user.role === "RIDER") return partner;
  if (user.id !== partner) return null;
  if (user.role === "CUSTOMER" || (channel === "shop" && user.role === "SHOP")) return courier;
  return null;
}

async function access(db: Prisma.TransactionClient, orderId: string, channel: Channel, user: AuthenticatedUser) {
  const order = await db.order.findUnique({ where: { id: orderId }, select: orderSelect });
  if (!order) return null;
  const peer = participants(order, channel, user);
  if (!peer || (channel === "shop" && (!order.shop.owner.active || !await sellerEligible(order.shop.owner.email, db)))) return null;
  const where = { thread: { orderId }, channel, OR: [{ senderId: user.id, recipientId: peer }, { senderId: peer, recipientId: user.id }] };
  return { where, peer, active: order.status !== "DELIVERED" && order.status !== "CANCELLED", event: JSON.stringify([orderId, channel, ...[user.id, peer].sort()]) };
}

export async function unreadChats(user: AuthenticatedUser) {
  if (user.role === "ADMIN") return [];
  const counts = await prisma.chatMessage.groupBy({ by: ["threadId", "channel", "senderId"], where: { recipientId: user.id, readAt: null }, _count: { _all: true } });
  if (!counts.length) return [];
  const threads = await prisma.chatThread.findMany({ where: { id: { in: counts.map(c => c.threadId) } }, select: { id: true, order: { select: orderSelect } } });
  const assignments = new Map(threads.map(t => [t.id, t.order]));
  const eligibility = new Map<string, Promise<boolean>>();
  const summaries = [];
  for (const count of counts) {
    const order = assignments.get(count.threadId);
    const channel = channels.safeParse(count.channel);
    if (!order || !channel.success || participants(order, channel.data, user) !== count.senderId) continue;
    if (channel.data === "shop") {
      const owner = order.shop.owner;
      if (!eligibility.has(owner.email)) eligibility.set(owner.email, sellerEligible(owner.email));
      if (!owner.active || !await eligibility.get(owner.email)) continue;
    }
    summaries.push({ orderId: order.id, channel: channel.data, count: count._count._all });
  }
  return summaries;
}

function missing(res: Response) { res.status(404).json({ message: "Conversation unavailable." }); }

async function send(req: Request, res: Response, channel: Channel) {
  const { content } = input.parse(req.body);
  const senderId = req.user!.id;
  const orderId = String(req.params.orderId);
  try {
    const result = await prisma.$transaction(async db => {
      const conversation = await access(db, orderId, channel, req.user!);
      if (!conversation) return { status: 404, message: "Conversation unavailable." };
      if (!conversation.active) return { status: 409, message: "This transaction is closed." };
      const recent = await db.chatMessage.count({ where: { senderId, createdAt: { gte: new Date(Date.now() - 60_000) } } });
      if (recent >= 20) return { status: 429, message: "Message limit reached. Try again in one minute." };
      const thread = await db.chatThread.upsert({ where: { orderId }, update: {}, create: { orderId } });
      const saved = await db.chatMessage.create({ data: { threadId: thread.id, channel, recipientId: conversation.peer, senderId, content }, select: { id: true, content: true, createdAt: true, sender: { select: { id: true, name: true } } } });
      return { status: 201, message: saved, event: conversation.event };
    }, { isolationLevel: "Serializable" });
    if (result.event) events.emit(result.event);
    if (result.status === 429) res.set("Retry-After", "60");
    res.status(result.status).json({ message: result.message });
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2034") throw error;
    res.status(409).json({ message: "The conversation changed. Try sending again." });
  }
}
export function sendCustomerChannel(req: Request, res: Response) { return send(req, res, "customer"); }
const path = "/:orderId/:channel";
chatRouter.post(path, (req, res) => send(req, res, channels.parse(req.params.channel)));

chatRouter.get(path, async (req, res) => {
  const { before } = z.object({ before: z.string().min(1).max(100).optional() }).parse(req.query);
  const data = await prisma.$transaction(async db => {
    const room = await access(db, String(req.params.orderId), channels.parse(req.params.channel), req.user!);
    if (!room) return null;
    const cursor = before ? await db.chatMessage.findFirst({ where: { ...room.where, id: before }, select: { id: true } }) : null;
    if (before && !cursor) return null;
    const rows = await db.chatMessage.findMany({ where: room.where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 51, ...(cursor ? { cursor, skip: 1 } : {}),
      select: { id: true, content: true, createdAt: true, recipientId: true, readAt: true, sender: { select: { id: true, name: true } } } });
    return { active: room.active, peerId: room.peer, viewerId: req.user!.id, hasMore: rows.length > 50, messages: rows.slice(0, 50).reverse() };
  });
  if (!data) { missing(res); return; }
  res.json(data);
});

chatRouter.post(path + "/read", async (req, res) => {
  const ids = z.array(z.string().min(1).max(100)).max(50).parse(req.body.ids);
  const saved = await prisma.$transaction(async db => {
    const room = await access(db, String(req.params.orderId), channels.parse(req.params.channel), req.user!);
    if (!room) return false;
    await db.chatMessage.updateMany({ where: { ...room.where, id: { in: ids }, recipientId: req.user!.id, readAt: null }, data: { readAt: new Date() } });
    return true;
  });
  if (!saved) { missing(res); return; }
  res.sendStatus(204);
});

// A wake-up contains no message data. Every snapshot goes through fresh session and assignment checks.
chatRouter.get(path + "/updates", async (req, res, next) => {
  const last = z.string().max(100).parse(req.query.last ?? "");
  const room = await access(prisma, String(req.params.orderId), channels.parse(req.params.channel), req.user!);
  if (!room) { missing(res); return; }
  if (room.active) {
    let wake!: () => void;
    const changed = new Promise<void>(resolve => { wake = resolve; });
    const timeout = setTimeout(wake, 8000);
    events.once(room.event, wake);
    res.once("close", wake);
    try {
      const newest = await prisma.chatMessage.findFirst({ where: room.where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true } });
      if ((newest?.id ?? "") === last && !res.destroyed) await changed;
    } finally { clearTimeout(timeout); events.off(room.event, wake); res.off("close", wake); }
  }
  if (!res.destroyed) next();
}, authenticate, async (req, res) => {
  const room = await access(prisma, String(req.params.orderId), channels.parse(req.params.channel), req.user!);
  if (!room) { missing(res); return; }
  res.sendStatus(204);
});
