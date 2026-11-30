import request from "supertest";
import bcrypt from "bcryptjs";
import { expect, it } from "vitest";
import { createApp } from "../../app.js";
import { prisma } from "../../db/prisma.js";
import { verifiedAgent } from "../../../test/verified-agent.js";

const app = createApp();
const admin = async () => {
  const agent = request.agent(app);
  await agent.post("/api/auth/login").send({ email: "admin@uniserve.local", password: "Admin123!" }).expect(200);
  return agent;
};
const directory = "/api/admin/entrepreneur-emails";
it.each(["buksu.edu.ph", "student.buksu.edu.ph"])("opens a session immediately for a customer at %s", async domain => {
  const agent = request.agent(app);
  const email = `student-${crypto.randomUUID()}@${domain}`;
  const input = { name: "Campus Customer", password: "Registration123!", role: "CUSTOMER", email };
  await agent.post("/api/auth/register").send({ ...input, email: " " + email.toUpperCase() + " " }).expect(201);
  expect((await agent.get("/api/auth/me").expect(200)).body.user).toMatchObject({ email, role: "CUSTOMER" });
  expect((await prisma.user.findUniqueOrThrow({ where: { email } })).emailVerifiedAt).toBeNull();
});

it.each(["gmail.com", "other.buksu.edu.ph", "notbuksu.edu.ph", "student.buksu.edu.ph.example.org"])("rejects customer registration at %s", async domain => {
  const email = `student-${crypto.randomUUID()}@${domain}`;
  await request(app).post("/api/auth/register").send({ name: "Student", email, password: "Password123!", role: "CUSTOMER" }).expect(403);
  expect(await prisma.user.count({ where: { email } })).toBe(0);
});

it("keeps existing customer credentials and profile on sign-in", async () => {
  const password = "OldPassword123!";
  const old = await prisma.user.create({ data: { email: `legacy-${crypto.randomUUID()}@example.org`, role: "CUSTOMER", name: "Legacy", passwordHash: await bcrypt.hash(password, 4), customerProfile: { create: { phone: "123456789" } } } });
  const agent = request.agent(app);
  const login = await agent.post("/api/auth/login").send({ email: old.email, password }).expect(200);
  expect(login.body.user).toMatchObject({ id: old.id, email: old.email });
  expect((await agent.get("/api/workspace")).body.profile.phone).toBe("123456789");
});

it("applies normalized blacklist precedence, revokes seller sessions, and audits both lists", async () => {
  const manager = await admin();
  const email = `store-${crypto.randomUUID()}@example.org`;
  const agent = request.agent(app);
  const input = { name: "Seller", role: "SHOP", email, password: "SellerPass123!" };
  await agent.post("/api/auth/register").send(input).expect(403);
  const allow = (await manager.post(directory).send({ email: " " + email.toUpperCase() + " ", kind: "ALLOW" }).expect(201)).body.entry;
  await manager.post(directory).send({ email, kind: "ALLOW" }).expect(409);
  await agent.post("/api/auth/register").send(input).expect(201);
  const block = (await manager.post(directory).send({ email, kind: "BLOCK", reason: "Suspended" }).expect(201)).body.entry;
  expect((await manager.get(directory).query({ kind: "BLOCK", search: email.toUpperCase() })).body.entries).toEqual([block]);
  await agent.get("/api/shop/profile").expect(401);
  await agent.post("/api/auth/login").send(input).expect(403);
  await manager.delete(directory + "/" + block.id).expect(204);
  await agent.get("/api/auth/me").expect(401);
  await agent.post("/api/auth/login").send(input).expect(200);
  await manager.delete(directory + "/" + allow.id).expect(204);
  await agent.get("/api/auth/me").expect(401);
  const events = await prisma.entrepreneurEmailAudit.findMany({ where: { email } });
  expect(events).toHaveLength(4);
  expect(events.find(e => e.kind === "BLOCK" && e.action === "REMOVE")?.reason).toBe("Suspended");
});

it("preserves customer access while revoking the seller side of a dual-role account", async () => {
  const manager = await admin();
  const { agent, email } = await verifiedAgent(app, "CUSTOMER");
  await agent.get(directory + "?kind=ALLOW").expect(403);
  await manager.post(directory).send({ kind: "BLOCK", email }).expect(201);
  await agent.get("/api/shop/profile").expect(403);
  expect((await agent.get("/api/workspace").expect(200)).body).toMatchObject({ sellerEligible: false, ownedShop: null, sellerOrders: [] });
  await agent.get("/api/customer/orders").expect(200);
});
