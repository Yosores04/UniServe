import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import type { Prisma, Role } from "@prisma/client";
import { AccountError, checkSeller, institutionalEmail, normalizeEmail } from "./eligibility.js";
import { prisma } from "../../db/prisma.js";
import { hashSessionToken } from "../../middleware/authenticate.js";

export const sessionCookie = "uniserve_session";

async function createSession(userId: string, db: Prisma.TransactionClient = prisma) {
  const token = randomBytes(32).toString("hex");
  await db.session.create({ data: { userId, tokenHash: hashSessionToken(token), expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 7) } });
  return token;
}

export async function login(email: string, password: string) {
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });
  if (!user || !user.active || !(await bcrypt.compare(password, user.passwordHash))) return null;
  if (user.role === "SHOP") await checkSeller(user.email);
  return { user, token: await createSession(user.id) };
}

function checkInstitution(email: string) {
  if (!institutionalEmail(email)) throw new AccountError(403, "INSTITUTION_REQUIRED", "Use an email ending in @buksu.edu.ph or @student.buksu.edu.ph.");
}

export async function register(name: string, address: string, password: string, role: Role) {
  const email = normalizeEmail(address);
  if (role === "SHOP") await checkSeller(email);
  if (role === "CUSTOMER") checkInstitution(email);
  const passwordHash = await bcrypt.hash(password, 12);
  return prisma.$transaction(async db => {
    if (role === "SHOP") await checkSeller(email, db);
    const user = await db.user.create({ data: { name: name.trim(), email, passwordHash, role,
      customerProfile: role === "CUSTOMER" ? { create: {} } : undefined, riderProfile: role === "RIDER" ? { create: {} } : undefined } });
    return { user, token: await createSession(user.id, db) };
  });
}
