import { listTransactions } from "./transactions.js";
import { Router } from "express";
import { emailRouter } from "./email.routes.js";
import { checkSeller } from "../auth/eligibility.js";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";
import { authenticate } from "../../middleware/authenticate.js";
import { authorize } from "../../middleware/authorize.js";
import { orderInclude, publicUserSelect, riderMetrics, shopMetrics } from "../../db/public.js";

const router = Router();
router.use(authenticate, authorize("ADMIN"));
router.use("/entrepreneur-emails", emailRouter);

router.get("/transactions", listTransactions);
router.get("/users", async (_request, response, next) => { try { response.json({ users: await prisma.user.findMany({ select: { id: true, name: true, email: true, role: true, active: true, createdAt: true }, orderBy: { createdAt: "desc" } }) }); } catch (error) { next(error); } });
router.get("/riders", async (_request, response, next) => { try { response.json({ riders: await Promise.all((await prisma.riderProfile.findMany({ include: { user: { select: publicUserSelect } } })).map(riderMetrics)) }); } catch (error) { next(error); } });
router.get("/shops", async (_request, response, next) => { try { response.json({ shops: await Promise.all((await prisma.shop.findMany({ include: { owner: { select: publicUserSelect }, items: true } })).map(shopMetrics)) }); } catch (error) { next(error); } });
router.get("/orders", async (request, response) => {
  const page = z.coerce.number().int().min(1).max(1000000).default(1).parse(request.query.page);
  const orders = await prisma.order.findMany({ include: orderInclude, take: 20, skip: (page - 1) * 20, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
  response.json({ orders, page, pageSize: 20 });
});
router.get("/complaints", async (_request, response, next) => { try { response.json({ complaints: await prisma.complaint.findMany({ include: { order: true, user: { select: publicUserSelect } }, orderBy: { createdAt: "desc" } }) }); } catch (error) { next(error); } });
router.patch("/complaints/:complaintId", async (request, response, next) => { try { const input = z.object({ status: z.enum(["OPEN", "RESOLVED"]), resolution: z.string().trim().max(2000).optional() }).parse(request.body); response.json({ complaint: await prisma.complaint.update({ where: { id: request.params.complaintId }, data: input }) }); } catch (error) { next(error); } });
router.patch("/shops/:shopId/verification", async (req, res) => {
  const input = z.object({ verification: z.enum(["PENDING", "VERIFIED", "REJECTED"]) }).parse(req.body);
  const shop = await prisma.$transaction(async db => {
    const where = { id: req.params.shopId };
    if (input.verification === "VERIFIED") {
      const record = await db.shop.findUniqueOrThrow({ where, select: { owner: { select: { email: true } } } });
      await checkSeller(record.owner.email, db);
    }
    return db.shop.update({ where, data: input });
  });
  res.json({ shop });
});
router.patch("/users/:userId/status", async (req, res) => {
  const input = z.object({ active: z.boolean() }).parse(req.body);
  const user = await prisma.$transaction(async db => {
    const where = { id: req.params.userId };
    if (input.active) {
      const record = await db.user.findUniqueOrThrow({ where, select: { role: true, email: true } });
      if (record.role === "SHOP") await checkSeller(record.email, db);
    }
    return db.user.update({ where, data: input, select: { id: true, active: true } });
  });
  res.json({ user });
});
router.get("/reports/overview", async (_request, response, next) => { try { const [orders, users, shops, complaints] = await Promise.all([prisma.order.findMany({ select: { serviceType: true, total: true, status: true } }), prisma.user.count(), prisma.shop.count(), prisma.complaint.count({ where: { status: "OPEN" } })]); const serviceCounts = orders.reduce<Record<string, number>>((counts, order) => ({ ...counts, [order.serviceType]: (counts[order.serviceType] ?? 0) + 1 }), {}); response.json({ totals: { orders: orders.length, users, shops, openComplaints: complaints, revenue: orders.filter(order => order.status === "DELIVERED").reduce((sum, order) => sum + order.total, 0) }, services: Object.entries(serviceCounts).map(([serviceType, count]) => ({ serviceType, count })) }); } catch (error) { next(error); } });

router.patch("/riders/:riderId/verification", async (request, response) => { const input = z.object({ verified: z.boolean() }).parse(request.body); response.json({ rider: await prisma.riderProfile.update({ where: { id: request.params.riderId }, data: input, include: { user: { select: publicUserSelect } } }) }); });
export { router as adminRouter };
