import type { RequestHandler } from "express";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../db/prisma.js";

const querySchema = z.object({
  from: z.iso.date().optional(), to: z.iso.date().optional(),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  status: z.enum(["PENDING", "ACCEPTED", "PICKED_UP", "ON_THE_WAY", "DELIVERED", "CANCELLED"]).optional(),
  shopId: z.string().max(100).optional(), orderId: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  sort: z.enum(["asc", "desc"]).default("desc"),
}).refine(q => !q.from || !q.to || q.from <= q.to)
  .refine(q => !q.startTime || !q.endTime || q.startTime <= q.endTime);

function minute(value?: string) {
  if (!value) return undefined;
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

export const listTransactions: RequestHandler = async (req, res) => {
  const q = querySchema.parse(req.query);
  const where: Prisma.OrderWhereInput = {
    shopId: q.shopId, status: q.status, id: q.orderId ? { contains: q.orderId } : undefined,
    createdAt: {
      gte: q.from ? new Date(q.from + "T00:00:00+08:00") : undefined,
      lt: q.to ? new Date(Date.parse(q.to + "T00:00:00+08:00") + 86400000) : undefined,
    },
    createdManilaMinute: q.startTime || q.endTime ? { gte: minute(q.startTime), lte: minute(q.endTime) } : undefined,
  };
  const pageSize = 20;
  const [total, rows] = await prisma.$transaction([
    prisma.order.count({ where }),
    prisma.order.findMany({ where, skip: (q.page - 1) * pageSize, take: pageSize,
      orderBy: [{ createdAt: q.sort }, { id: q.sort }],
      select: { id: true, serviceType: true, total: true, paymentStatus: true, paymentMethod: true,
        customerName: true, businessName: true, courierName: true, status: true, createdAt: true,
        cancelledAt: true, customer: { select: { name: true } }, shop: { select: { name: true } },
        delivery: { select: { deliveredAt: true, rider: { select: { user: { select: { name: true } } } } } },
        items: { select: { id: true, name: true, imageId: true, quantity: true, unitPrice: true } },
      },
    }),
  ]);
  res.json({ total, pageSize, page: q.page, orders: rows.map(({ customer, shop, delivery, ...record }) => ({
    ...record, customerName: record.customerName ?? customer.name, businessName: record.businessName ?? shop.name,
    courierName: record.courierName ?? delivery?.rider.user.name ?? null,
    closedAt: record.cancelledAt ?? delivery?.deliveredAt ?? null,
  })) });
};
