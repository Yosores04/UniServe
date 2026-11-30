import type { Express } from "express";
import request from "supertest";
import bcrypt from "bcryptjs";
import type { Role } from "@prisma/client";
import { prisma } from "../src/db/prisma.js";

export async function verifiedAgent(app: Express, role: Role) {
  const email = `${role.toLowerCase()}-${crypto.randomUUID()}@buksu.edu.ph`;
  const password = "Password123!";
  const user = await prisma.user.create({ data: { name: "Test Person", role, email, passwordHash: await bcrypt.hash(password, 4),
    customerProfile: role === "CUSTOMER" ? { create: {} } : undefined,
    riderProfile: role === "RIDER" ? { create: {} } : undefined } });
  await prisma.entrepreneurEmail.create({ data: { email, kind: "ALLOW" } });
  const agent = request.agent(app);
  await agent.post("/api/auth/login").send({ email, password }).expect(200);
  return { agent, userId: user.id, email };
}
