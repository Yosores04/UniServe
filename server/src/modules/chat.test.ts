import { expect, it } from "vitest";
import { createApp } from "../app.js";
import { prisma } from "../db/prisma.js";
import { verifiedAgent } from "../../test/verified-agent.js";

it("isolates chat assignments, archives legacy messages, and enforces revocation and send limits", async () => {
  const app = createApp();
  const buyer = await verifiedAgent(app, "CUSTOMER");
  const owner = await verifiedAgent(app, "SHOP");
  const courier = await verifiedAgent(app, "RIDER");
  const replacement = await verifiedAgent(app, "RIDER");
  const rider = await prisma.riderProfile.findUniqueOrThrow({ where: { userId: courier.userId } });
  const newRider = await prisma.riderProfile.findUniqueOrThrow({ where: { userId: replacement.userId } });
  const shop = await prisma.shop.create({ data: { ownerId: owner.userId, name: "Chat test", location: "Library", category: "Printing", operatingHours: "8–5" } });
  const order = await prisma.order.create({ data: { customerId: buyer.userId, shopId: shop.id, riderId: rider.id, status: "ACCEPTED", serviceType: "Printing", pickupPoint: "Library", dropoffPoint: "Gate", paymentMethod: "COD", subtotal: 10, deliveryFee: 25, total: 35, delivery: { create: { riderId: rider.id } }, chatThread: { create: { messages: { create: { senderId: buyer.userId, content: "Legacy order conversation" } } } } } });
  const customerRoom = `/api/chat/${order.id}/customer`;
  const shopRoom = `/api/chat/${order.id}/shop`;
  expect((await buyer.agent.get(customerRoom).expect(200)).body.messages).toEqual([]);
  await buyer.agent.post(customerRoom).send({ content: "  " }).expect(400);
  await buyer.agent.post(customerRoom).send({ content: "a\u0001b" }).expect(400);
  const first = await buyer.agent.post(customerRoom).send({ content: " Meet at desk " }).expect(201);
  const before = await courier.agent.get(customerRoom).expect(200);
  expect(before.body.messages[0].content).toBe("Meet at desk");
  const pending = courier.agent.get(customerRoom + "/updates?last=" + first.body.message.id).expect(204).then(result => result.status);
  await buyer.agent.post(customerRoom).send({ content: "Bring receipt" }).expect(201);
  expect(await pending).toBe(204);
  expect((await owner.agent.get(shopRoom).expect(200)).body.messages).toEqual([]);
  await buyer.agent.get(shopRoom).expect(404);
  await owner.agent.get(customerRoom).expect(404);
  await replacement.agent.get(customerRoom).expect(404);
  await owner.agent.post(shopRoom).send({ content: "Prints ready" }).expect(201);
  await prisma.entrepreneurEmail.create({ data: { kind: "BLOCK", email: owner.email } });
  await courier.agent.get(shopRoom).expect(404);
  await owner.agent.get(shopRoom).expect(401);
  expect((await courier.agent.get("/api/workspace")).body.unreadChats).toEqual([{ channel: "customer", orderId: order.id, count: 2 }]);
  await courier.agent.post(customerRoom + "/read").send({ ids: [first.body.message.id] }).expect(204);
  expect((await courier.agent.get("/api/workspace")).body.unreadChats[0].count).toBe(1);

  for (let i = 2; i < 19; i++) await buyer.agent.post(customerRoom).send({ content: "Message " + i }).expect(201);
  // The stored legacy message also counts toward this sender's current minute.
  await buyer.agent.post(customerRoom).send({ content: "Over the limit" }).expect(429);
  await prisma.$transaction([
    prisma.order.update({ where: { id: order.id }, data: { riderId: newRider.id } }),
    prisma.delivery.update({ where: { orderId: order.id }, data: { riderId: newRider.id } })
  ]);
  await courier.agent.get(customerRoom).expect(404);
  expect((await replacement.agent.get(customerRoom)).body.messages).toEqual([]);
  expect((await buyer.agent.get(customerRoom)).body.messages).toEqual([]);
  await prisma.order.update({ where: { id: order.id }, data: { status: "CANCELLED" } });
  await replacement.agent.post(customerRoom).send({ content: "Closed" }).expect(409);
  expect(await prisma.chatMessage.count({ where: { thread: { orderId: order.id } } })).toBe(21);
});
