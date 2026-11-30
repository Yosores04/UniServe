import "../server/src/config/env.js";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { campusArea } from "../server/src/modules/campus.js";
import { campusPoint } from "../server/src/modules/campusGeometry.js";
import bcrypt from "bcryptjs";
import { PrismaClient, Role, type ShopVerification } from "@prisma/client";

const prisma = new PrismaClient();
async function account(email: string, name: string, role: Role, password: string) {
  const user = await prisma.user.upsert({ where: { email }, update: {}, create: { email, name, role, passwordHash: await bcrypt.hash(password, 12) } });
  if (role === "SHOP" || email === "map.pilot.seller@uniserve.local" || email === "customer@uniserve.local") {
    const removed = await prisma.entrepreneurEmailAudit.findFirst({ where: { email, kind: "ALLOW", action: "REMOVE" } });
    if (!removed) await prisma.entrepreneurEmail.upsert({ where: { email_kind: { email, kind: "ALLOW" } }, create: { email, kind: "ALLOW" }, update: {} });
  }
  return user;
}
async function main() {
  if (process.env.NODE_ENV === "production" || !process.env.DATABASE_URL?.startsWith("file:")) {
    throw new Error("Demo accounts require a local SQLite development database.");
  }
  if (!(await prisma.user.findFirst({ where: { role: "ADMIN" }, select: { id: true } }))) {
    await account("admin@uniserve.local", "UniServe Administrator", "ADMIN", "Admin123!");
  }
  async function seedThumbnail(file: string) {
    const bytes = await readFile(new URL("./fixtures/" + file, import.meta.url));
    const id = createHash("sha256").update(bytes).digest("hex");
    await prisma.thumbnail.upsert({ where: { id }, update: {}, create: { id, bytes: new Uint8Array(bytes) } });
    return id;
  }
  const [logoId, imageId] = await Promise.all([seedThumbnail("print-hub.webp"), seedThumbnail("print-sample.webp")]);
  const area = campusArea();
  const sites: Record<string,string> = {
    "Main Canteen": "University Cafeteria", "Library Annex": "BukSU University Library",
    "Student Center": "BukSU Office of Student Services", "Business Building": "BukSU College of Business",
    "College of Technologies": "BukSU College of Technology",
  };
  function site(label: string) {
    const point = campusPoint(area, label) ?? campusPoint(area, sites[label] ?? label);
    return { location: campusPoint(area, label) ? label : sites[label] ?? label, ...point };
  }
  await account("map.pilot.seller@uniserve.local", "Rina Mercado", "CUSTOMER", "MapPilot123!");
  const customer = await account("customer@uniserve.local", "Jessa Mendoza", "CUSTOMER", "Customer123!");
  await prisma.customerProfile.upsert({ where: { userId: customer.id }, update: {}, create: { userId: customer.id, campusId: "student-001" } });
  const rider = await account("rider@uniserve.local", "Mara Dizon", "RIDER", "Rider123!");
  await prisma.riderProfile.upsert({ where: { userId: rider.id }, update: {}, create: { userId: rider.id, verified: true, availability: "ONLINE", currentPoint: "Student Center" } });
  const owner = await account("shop@uniserve.local", "Elena Villanueva", "SHOP", "Shop123!");
  const shop = await prisma.shop.upsert({ where: { ownerId: owner.id }, update: {}, create: { ownerId: owner.id, name: "Canteen Express", category: "Meals and snacks", ...site("Main Canteen"), operatingHours: "7:00 AM - 6:00 PM", verification: "VERIFIED" } });
  const chicken = await prisma.shopItem.upsert({ where: { id: "seed-chicken-pastel" }, update: {}, create: { id: "seed-chicken-pastel", shopId: shop.id, name: "Chicken pastel", price: 100 } });
  const coffee = await prisma.shopItem.upsert({ where: { id: "seed-iced-coffee" }, update: {}, create: { id: "seed-iced-coffee", shopId: shop.id, name: "Iced coffee", price: 30 } });
  await prisma.order.upsert({
    where: { id: "seed-order-1001" }, update: {},
    create: { id: "seed-order-1001", customerId: customer.id, shopId: shop.id, serviceType: "Food", pickupPoint: shop.location, dropoffPoint: site("College of Technologies").location, shopStatus: "READY_FOR_PICKUP", subtotal: 130, deliveryFee: 25, total: 155, customerNote: "Meet near the COT lobby.", items: { create: [{ shopItemId: chicken.id, name: chicken.name, unitPrice: chicken.price }, { shopItemId: coffee.id, name: coffee.name, unitPrice: coffee.price }] } }
  });
  await prisma.chatThread.upsert({ where: { orderId: "seed-order-1001" }, update: {}, create: { orderId: "seed-order-1001" } });
  // Repair only the legacy unclaimed seed assignment; never reset a live order.
  await prisma.delivery.deleteMany({ where: { orderId: "seed-order-1001", acceptedAt: null, pickedUpAt: null, deliveredAt: null, order: { status: "PENDING", riderId: null } } });
  const subject = "Canteen collection point";
  await prisma.complaint.upsert({ where: { id: "seed-complaint-1" }, update: {}, create: { id: "seed-complaint-1", orderId: "seed-order-1001", userId: customer.id, subject, detail: "Please confirm where to collect the order." } });
  await prisma.complaint.updateMany({ where: { id: "seed-complaint-1", subject: "Demo support request" }, data: { subject } });
  const catalogs: { email: string; ownerName: string; name: string; category: string; location: string; operatingHours: string; verification: ShopVerification; items: { id: string; name: string; price: number }[] }[] = [
    { email: "printing@uniserve.local", ownerName: "Paolo Flores", name: "Campus Print Hub", category: "Printing", location: "Library Annex", operatingHours: "8:00 AM - 5:00 PM", verification: "VERIFIED", items: [{ id: "seed-document-print", name: "Document printing (per page)", price: 5 }, { id: "seed-print-errand", name: "Campus document collection", price: 20 }] },
    { email: "entrepreneur@uniserve.local", ownerName: "Alyssa Reyes", name: "Student Finds", category: "Student entrepreneur · Crafts and stationery", location: "Student Center", operatingHours: "9:00 AM - 4:00 PM", verification: "VERIFIED", items: [{ id: "seed-student-notebook", name: "Handmade notebook", price: 75 }, { id: "seed-student-stickers", name: "Campus sticker pack", price: 25 }, { id: "seed-student-keychain", name: "Crochet keychain", price: 45 }] },
    { email: "student.seller@uniserve.local", ownerName: "Miguel Santos", name: "Study Break Bakes", category: "Student entrepreneur · Baked treats", location: "Business Building", operatingHours: "10:00 AM - 3:00 PM", verification: "PENDING", items: [{ id: "seed-student-brownies", name: "Chocolate brownie", price: 35 }, { id: "seed-student-cookies", name: "Cookie duo", price: 40 }] }
  ];
  for (const catalog of catalogs) {
    const user = await account(catalog.email, catalog.ownerName, "SHOP", "Shop123!");
    const store = await prisma.shop.upsert({ where: { ownerId: user.id }, update: {}, create: { ownerId: user.id, name: catalog.name, category: catalog.category, ...site(catalog.location), ...(catalog.category === "Printing" ? { logoId, description: "Collect finished print jobs from the service counter.", landmarks: site(catalog.location).location } : {}), operatingHours: catalog.operatingHours, verification: catalog.verification } });
    for (const item of catalog.items) await prisma.shopItem.upsert({ where: { id: item.id }, update: {}, create: { ...item, shopId: store.id, ...(item.id === "seed-document-print" ? { imageId } : {}) } });
  }
  // Upgrade only the old generic demo labels; retain personalized accounts,
  // prices, product availability, and any completed verification decisions.
  await prisma.user.updateMany({ where: { email: "entrepreneur@uniserve.local", role: "SHOP", name: "Student Entrepreneur" }, data: { name: "Alyssa Reyes" } });
  await prisma.shop.updateMany({ where: { owner: { email: "entrepreneur@uniserve.local" }, name: "Student Finds", category: "Marketplace" }, data: { category: "Student entrepreneur · Crafts and stationery" } });

  const studentShop = await prisma.shop.findUniqueOrThrow({ where: { ownerId: (await prisma.user.findUniqueOrThrow({ where: { email: "entrepreneur@uniserve.local" } })).id } });
  const notebook = await prisma.shopItem.findUniqueOrThrow({ where: { id: "seed-student-notebook" } });
  const stickers = await prisma.shopItem.findUniqueOrThrow({ where: { id: "seed-student-stickers" } });
  const marketplaceSubtotal = notebook.price + stickers.price * 2;
  await prisma.order.upsert({
    where: { id: "seed-student-marketplace-order" }, update: {},
    create: { id: "seed-student-marketplace-order", customerId: customer.id, shopId: studentShop.id, serviceType: "Marketplace", pickupPoint: studentShop.location, dropoffPoint: "College of Technologies", subtotal: marketplaceSubtotal, deliveryFee: 25, total: marketplaceSubtotal + 25, customerNote: "One notebook and two sticker packs, please. Meet at the COT lobby.", items: { create: [{ shopItemId: notebook.id, name: notebook.name, quantity: 1, unitPrice: notebook.price }, { shopItemId: stickers.id, name: stickers.name, quantity: 2, unitPrice: stickers.price }] }, chatThread: { create: {} } }
  });
  const printItem = await prisma.shopItem.findUniqueOrThrow({ where: { id: "seed-document-print" }, include: { shop: true } });
  const courier = await prisma.riderProfile.findUniqueOrThrow({ where: { userId: rider.id } });
  const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);
  await prisma.order.upsert({
    where: { id: "seed-library-handouts" }, update: {},
    create: {
      id: "seed-library-handouts", customerId: customer.id, shopId: printItem.shopId, riderId: courier.id,
      serviceType: "Printing", pickupPoint: printItem.shop.location, dropoffPoint: "College of Education lobby",
      customerNote: "Six pages, black and white. Please staple the handout in the upper left corner.",
      paymentStatus: "PAID", courierName: rider.name, status: "DELIVERED", shopStatus: "COMPLETED", subtotal: printItem.price * 6, deliveryFee: 25,
      total: printItem.price * 6 + 25, createdAt: minutesAgo(1500),
      items: { create: { shopItemId: printItem.id, name: printItem.name, quantity: 6, unitPrice: printItem.price } },
      delivery: { create: { riderId: courier.id, acceptedAt: minutesAgo(1495), pickedUpAt: minutesAgo(1484), deliveredAt: minutesAgo(1476) } },
      chatThread: { create: { messages: { create: [
        { channel: "customer", recipientId: customer.id, readAt: minutesAgo(1478), senderId: rider.id, content: "I have your handout. Which entrance are you near?", createdAt: minutesAgo(1481) },
        { channel: "customer", recipientId: rider.id, readAt: minutesAgo(1477), senderId: customer.id, content: "The lobby entrance, beside the bulletin board. Thank you!", createdAt: minutesAgo(1480) }
      ] } } }
    }
  });
  const collection = await prisma.shopItem.findUniqueOrThrow({ where: { id: "seed-print-errand" }, include: { shop: true } });
  await prisma.order.upsert({
    where: { id: "seed-document-collection" }, update: {},
    create: {
      id: "seed-document-collection", customerId: customer.id, shopId: collection.shopId, serviceType: "Errand",
      pickupPoint: collection.shop.location, dropoffPoint: "Student Center", customerNote: "Please collect the brown envelope under Jessa’s name.",
      subtotal: collection.price, deliveryFee: 35, total: collection.price + 35,
      items: { create: { shopItemId: collection.id, name: collection.name, unitPrice: collection.price } }, chatThread: { create: {} }
    }
  });
  const worksheet = await readFile(new URL("./fixtures/field-observation.png", import.meta.url));
  await prisma.order.upsert({
    where: { id: "seed-field-worksheets" }, update: {},
    create: {
      id: "seed-field-worksheets", customerId: customer.id, shopId: printItem.shopId, riderId: courier.id,
      serviceType: "Printing", pickupPoint: printItem.shop.location, dropoffPoint: site("College of Technologies").location,
      customerNote: "Three copies for our field observation group.", paymentStatus: "UNCONFIRMED", courierName: rider.name,
      status: "ACCEPTED", shopStatus: "PREPARING", subtotal: printItem.price * 3, deliveryFee: 25, total: printItem.price * 3 + 25,
      createdAt: minutesAgo(18), delivery: { create: { riderId: courier.id, acceptedAt: minutesAgo(15) } },
      items: { create: { shopItemId: printItem.id, imageId: printItem.imageId, name: printItem.name, quantity: 3, unitPrice: printItem.price } },
      printOptions: JSON.stringify({ copies: 3, paper: "A4", color: "Black and white", sides: "Single-sided" }),
      documents: { create: { name: "Field observation worksheet.png", size: worksheet.length, bytes: new Uint8Array(worksheet) } },
      chatThread: { create: { messages: { create: [
        { channel: "shop", senderId: printItem.shop.ownerId, recipientId: rider.id, content: "The worksheets will be ready for pickup in five minutes.", createdAt: minutesAgo(5) },
        { channel: "customer", senderId: customer.id, recipientId: rider.id, content: "Please meet me by the college entrance.", createdAt: minutesAgo(3) }
      ] } } },
    }
  });
  const fixtureIds = ["seed-order-1001", "seed-student-marketplace-order", "seed-library-handouts", "seed-document-collection", "seed-field-worksheets"];
  const snapshots = await prisma.order.findMany({ where: { id: { in: fixtureIds }, createdManilaMinute: null }, include: { shop: true } });
  for (const order of snapshots) {
    const pickup = campusPoint(area, order.pickupPoint) ?? campusPoint(area, sites[order.pickupPoint] ?? "");
    const dropoff = campusPoint(area, order.dropoffPoint) ?? campusPoint(area, sites[order.dropoffPoint] ?? "");
    await prisma.order.update({ where: { id: order.id }, data: {
      customerName: customer.name, businessName: order.shop.name,
      createdManilaMinute: ((order.createdAt.getUTCHours() + 8) % 24) * 60 + order.createdAt.getUTCMinutes(),
      pickupLatitude: pickup?.latitude, pickupLongitude: pickup?.longitude,
      dropoffLatitude: dropoff?.latitude, dropoffLongitude: dropoff?.longitude,
    } });
  }
  console.log("Campus accounts, catalogs, and orders are ready.");
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => { await prisma.$disconnect(); });
