import request from "supertest";
import { expect, it } from "vitest";
import { createApp } from "../../app.js";
import { prisma } from "../../db/prisma.js";

it("paginates database transactions and applies Manila midnight and clock filters", async () => {
  const app = createApp();
  await request(app).get("/api/admin/transactions").expect(401);
  const buyer = request.agent(app);
  await buyer.post("/api/auth/login").send({ email: "customer@uniserve.local", password: "Customer123!" }).expect(200);
  await buyer.get("/api/admin/transactions").expect(403);
  const admin = request.agent(app);
  await admin.post("/api/auth/login").send({ email: "admin@uniserve.local", password: "Admin123!" }).expect(200);
  const { customerId, shopId } = await prisma.order.findUniqueOrThrow({ where: { id: "seed-order-1001" } });
  const prefix = "calendar-check-";
  await prisma.order.createMany({ data: Array.from({ length: 22 }, (_, i) => ({
    id: prefix + String(i).padStart(2, "0"), customerId, shopId, serviceType: "Errand", pickupPoint: "Library",
    dropoffPoint: "Hall", subtotal: 20, deliveryFee: 35, total: 55, customerName: "Recorded customer",
    createdAt: new Date(Date.UTC(2024, 1, 28, 15, 59 + i)), createdManilaMinute: (1439 + i) % 1440,
  })) });
  try {
    const query = { orderId: prefix, from: "2024-02-29", to: "2024-02-29", sort: "asc" };
    const { body } = await admin.get("/api/admin/transactions").query(query).expect(200);
    expect(body.total).toBe(21);
    expect(body.orders).toHaveLength(20);
    expect(body.orders[0]).toMatchObject({ id: prefix + "01", customerName: "Recorded customer", paymentStatus: "UNKNOWN" });
    const last = await admin.get("/api/admin/transactions").query({ ...query, page: 2 }).expect(200);
    expect(last.body.orders.map((o: { id: string }) => o.id)).toEqual([prefix + "21"]);
    const midnight = await admin.get("/api/admin/transactions").query({ ...query, startTime: "00:00", endTime: "00:00" }).expect(200);
    expect(midnight.body.total).toBe(1);
    await admin.get("/api/admin/transactions?from=2024-02-30").expect(400);
  } finally { await prisma.order.deleteMany({ where: { id: { startsWith: prefix } } }); }
});
