import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";

const fixture = name => readFile(new URL("../prisma/fixtures/" + name, import.meta.url));
const prefix = "presentation-dec26-";

async function seed(db) {
  // A deploy can overlap the previous instance. Mark completion by the customer
  // created in this same transaction, so later deploys preserve all edits.
  await db.$executeRaw`SELECT pg_advisory_xact_lock(38272, 20261201)`;
  if (await db.user.findUnique({ where: { id: prefix + "customer" } })) return;
  const people = JSON.parse(await fixture("render-presenters.json"));
  const users = {};
  for (const { key, name, role, email, passwordHash } of people) {
    users[key] = await db.user.create({ data: { id: prefix + key, name, role, email, passwordHash } });
    if (role === "SHOP") {
      await db.entrepreneurEmail.create({ data: { kind: "ALLOW", email } });
      await db.entrepreneurEmailAudit.create({ data: { kind: "ALLOW", email, actorId: "render-presentation-seed", action: "ADD" } });
    }
  }
  await db.customerProfile.create({ data: { userId: users.customer.id } });
  const rider = await db.riderProfile.create({ data: { userId: users.courier.id, verified: true, availability: "ONLINE" } });
  const { landmarks } = JSON.parse(await fixture("malaybalay-main-campus.json"));
  const locations = new Map(landmarks.map(p => [p.name, p]));
  async function image(name) {
    const bytes = await fixture(name);
    const id = createHash("sha256").update(bytes).digest("hex");
    await db.thumbnail.upsert({ where: { id }, update: {}, create: { id, bytes } });
    return id;
  }
  const logoId = await image("print-hub.webp");
  const imageId = await image("print-sample.webp");
  const shops = {};
  const catalog = [
    ["canteen", "Canteen Express", "Meals and snacks", "University Cafeteria", [["Chicken pastel", 100], ["Iced coffee", 30]]],
    ["printing", "Campus Print Hub", "Printing", "BukSU University Library", [["Document printing (per page)", 5], ["Soft binding", 35]]],
    ["marketplace", "Student Finds", "Crafts and stationery", "BukSU College of Business", [["Handmade notebook", 75], ["Campus sticker pack", 25]]],
    ["errands", "Campus Carry", "Campus errands", "BukSU Office of Student Services", [["Document collection", 20], ["Parcel pickup", 30]]],
  ];
  for (const [key, name, category, location, products] of catalog) {
    const { latitude, longitude } = locations.get(location);
    shops[key] = await db.shop.create({ data: {
      ownerId: users[key].id, name, category, location, latitude, longitude, operatingHours: "8:00 AM - 5:00 PM",
      verification: "VERIFIED", ...(key === "printing" && { logoId, description: "Pick up completed print jobs at the service counter." }),
      items: { create: products.map(([name, price], i) => ({ id: prefix + key + "-" + i, name, price,
        ...(key === "printing" && i === 0 && { imageId }) })) },
    }, include: { items: { orderBy: { id: "asc" } } } });
  }
  const worksheet = await fixture("field-observation.png");
  const ago = minutes => new Date(Date.now() - minutes * 60000);
  const orders = [
    ["lunch", "canteen", "Food", "PENDING", "READY_FOR_PICKUP", 1, 8],
    ["worksheets", "printing", "Printing", "ACCEPTED", "PREPARING", 3, 18],
    ["notebooks", "marketplace", "Marketplace", "DELIVERED", "COMPLETED", 2, 1500],
    ["envelope", "errands", "Errand", "PENDING", "NEW", 1, 4],
    ["coffee", "canteen", "Food", "CANCELLED", "NEW", 1, 2950],
  ];
  for (const [id, key, serviceType, status, shopStatus, quantity, age] of orders) {
    const shop = shops[key], item = shop.items[id === "coffee" ? 1 : 0];
    const assigned = status === "ACCEPTED" || status === "DELIVERED";
    const destination = locations.get("BukSU College of Technology");
    const createdAt = ago(age), subtotal = item.price * quantity, deliveryFee = serviceType === "Errand" ? 35 : 25;
    await db.order.create({ data: {
      id: prefix + id, customerId: users.customer.id, customerName: users.customer.name, shopId: shop.id, businessName: shop.name,
      serviceType, status, shopStatus, createdAt, createdManilaMinute: (createdAt.getUTCHours() + 8) % 24 * 60 + createdAt.getUTCMinutes(),
      pickupPoint: shop.location, pickupLatitude: shop.latitude, pickupLongitude: shop.longitude,
      dropoffPoint: destination.name, dropoffLatitude: destination.latitude, dropoffLongitude: destination.longitude,
      subtotal, deliveryFee, total: subtotal + deliveryFee, paymentStatus: status === "DELIVERED" ? "PAID" : "UNCONFIRMED",
      items: { create: { shopItemId: item.id, name: item.name, unitPrice: item.price, imageId: item.imageId, quantity } },
      ...(assigned && { riderId: rider.id, courierName: users.courier.name, delivery: { create: {
        riderId: rider.id, acceptedAt: ago(age - 2), ...(status === "DELIVERED" && { pickedUpAt: ago(age - 10), deliveredAt: ago(age - 18) }),
      } } }),
      ...(status === "CANCELLED" && { cancelledAt: ago(age - 1) }),
      ...(id === "worksheets" && {
        customerNote: "Three copies for our field observation group.",
        printOptions: JSON.stringify({ copies: quantity, paper: "A4", color: "Black and white", sides: "Single-sided" }),
        documents: { create: { name: "Field observation worksheet.png", bytes: worksheet, size: worksheet.length } },
      }),
      chatThread: { create: id === "worksheets" ? { messages: { create: [
        { channel: "customer", senderId: users.customer.id, recipientId: users.courier.id, content: "I'll meet you by the college entrance.", createdAt: ago(3) },
        { channel: "shop", senderId: users.printing.id, recipientId: users.courier.id, content: "Your print order is almost ready.", createdAt: ago(2) },
      ] } } : {} },
    } });
  }
  console.log("Prepared six presentation accounts, four shops, and five orders.");
}

if (process.env.RENDER_EXTERNAL_HOSTNAME === "uniserve-pilot.onrender.com") {
  const prisma = new PrismaClient();
  try { await prisma.$transaction(seed, { timeout: 60000 }); }
  finally { await prisma.$disconnect(); }
}
