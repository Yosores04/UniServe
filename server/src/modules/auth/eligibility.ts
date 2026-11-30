import type { Prisma } from "@prisma/client";
import type { RequestHandler } from "express";
import { prisma } from "../../db/prisma.js";

export const normalizeEmail = (email: string) => email.trim().toLowerCase();
export const institutionalDomains = () => ["buksu.edu.ph", "student.buksu.edu.ph"];
export const institutionalEmail = (email: string) => institutionalDomains().includes(normalizeEmail(email).split("@")[1]);

export class AccountError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

export async function sellerEligible(email: string, db: Prisma.TransactionClient = prisma) {
  const entries = await db.entrepreneurEmail.findMany({ where: { email: normalizeEmail(email) }, select: { kind: true } });
  return entries.some(entry => entry.kind === "ALLOW") && !entries.some(entry => entry.kind === "BLOCK");
}

export async function marketplaceOwnerFilter() {
  const approved = await prisma.$queryRaw<{ email: string }[]>`
    SELECT u.email FROM "Shop" s JOIN "User" u ON u.id = s."ownerId"
    JOIN "EntrepreneurEmail" a ON u.email = a.email AND a.kind = 'ALLOW'
    WHERE NOT EXISTS (SELECT 1 FROM "EntrepreneurEmail" b WHERE b.email = a.email AND b.kind = 'BLOCK')`;
  return { active: true, email: { in: approved.map(entry => entry.email) } };
}

export async function checkSeller(email: string, db?: Prisma.TransactionClient) {
  if (!await sellerEligible(email, db)) throw new AccountError(403, "SELLER_INELIGIBLE", "This email does not have entrepreneur access. Contact a UniServe administrator.");
}

export const requireSellerAccess: RequestHandler = async (req, _res, next) => {
  await checkSeller(req.user!.email);
  next();
};
