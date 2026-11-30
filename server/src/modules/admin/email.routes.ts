import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { normalizeEmail } from "../auth/eligibility.js";

export const emailRouter = Router();
const kind = z.enum(["ALLOW", "BLOCK"]);
const query = z.object({ kind, search: z.string().trim().max(254).default(""), page: z.coerce.number().int().min(1).max(100000).default(1) });

emailRouter.get("/", async (req, res) => {
  const { kind, search, page } = query.parse(req.query);
  const where = { kind, email: { contains: normalizeEmail(search) } };
  const [entries, total] = await prisma.$transaction([
    prisma.entrepreneurEmail.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * 25, take: 25 }),
    prisma.entrepreneurEmail.count({ where })
  ]);
  res.json({ entries, total });
});
emailRouter.get("/audit", async (req, res) => {
  const { page } = query.pick({ page: true }).parse(req.query);
  res.json({ events: await prisma.entrepreneurEmailAudit.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * 25, take: 25 }) });
});
emailRouter.post("/", async (req, res) => {
  const input = z.object({ kind, email: z.string().trim().email().max(254), reason: z.string().trim().max(500).optional() }).parse(req.body);
  const email = normalizeEmail(input.email);
  const data = { kind: input.kind, email, reason: input.kind === "BLOCK" ? input.reason || null : null };
  const entry = await prisma.$transaction(async db => {
    const entry = await db.entrepreneurEmail.create({ data });
    await db.entrepreneurEmailAudit.create({ data: { ...data, actorId: req.user!.id, action: "ADD" } });
    if (input.kind === "BLOCK") await db.session.deleteMany({ where: { user: { email, role: "SHOP" } } });
    return entry;
  });
  res.status(201).json({ entry });
});
emailRouter.delete("/:id", async (req, res) => {
  await prisma.$transaction(async db => {
    const { kind, reason, email } = await db.entrepreneurEmail.delete({ where: { id: req.params.id } });
    await db.entrepreneurEmailAudit.create({ data: { kind, reason, email, action: "REMOVE", actorId: req.user!.id } });
    if (kind === "ALLOW") await db.session.deleteMany({ where: { user: { email, role: "SHOP" } } });
  });
  res.sendStatus(204);
});
