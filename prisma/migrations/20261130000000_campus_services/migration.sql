-- AlterTable
ALTER TABLE "User" ADD COLUMN "emailVerifiedAt" DATETIME;

-- AlterTable
ALTER TABLE "Shop" ADD COLUMN "description" TEXT;
ALTER TABLE "Shop" ADD COLUMN "landmarks" TEXT;
ALTER TABLE "Shop" ADD COLUMN "logoId" TEXT;

-- AlterTable
ALTER TABLE "ShopItem" ADD COLUMN "imageId" TEXT;

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN "imageId" TEXT;

-- AlterTable
ALTER TABLE "ChatMessage" ADD COLUMN "channel" TEXT;
ALTER TABLE "ChatMessage" ADD COLUMN "readAt" DATETIME;
ALTER TABLE "ChatMessage" ADD COLUMN "recipientId" TEXT;

-- CreateTable
CREATE TABLE "EmailChallenge" (
    "email" TEXT NOT NULL PRIMARY KEY,
    "tokenHash" TEXT NOT NULL,
    "context" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "EntrepreneurEmail" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "EntrepreneurEmailAudit" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "actorId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Thumbnail" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "bytes" BLOB NOT NULL
);

-- CreateTable
CREATE TABLE "PrintDocument" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "bytes" BLOB NOT NULL,
    CONSTRAINT "PrintDocument_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Extend existing rows in place, preserving all delivery and message relationships.
ALTER TABLE "Order" ADD COLUMN "printOptions" TEXT;
ALTER TABLE "Order" ADD COLUMN "paymentStatus" TEXT NOT NULL DEFAULT 'UNKNOWN';
ALTER TABLE "Order" ADD COLUMN "cancelledAt" DATETIME;
ALTER TABLE "Order" ADD COLUMN "customerName" TEXT;
ALTER TABLE "Order" ADD COLUMN "businessName" TEXT;
ALTER TABLE "Order" ADD COLUMN "courierName" TEXT;
ALTER TABLE "Order" ADD COLUMN "createdManilaMinute" INTEGER;
CREATE INDEX "Order_createdAt_id_idx" ON "Order"("createdAt", "id");
CREATE INDEX "Order_createdManilaMinute_idx" ON "Order"("createdManilaMinute");

-- CreateIndex
CREATE UNIQUE INDEX "EmailChallenge_tokenHash_key" ON "EmailChallenge"("tokenHash");

-- CreateIndex
CREATE INDEX "EmailChallenge_expiresAt_idx" ON "EmailChallenge"("expiresAt");

-- CreateIndex
CREATE INDEX "EntrepreneurEmail_kind_createdAt_idx" ON "EntrepreneurEmail"("kind", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "EntrepreneurEmail_email_kind_key" ON "EntrepreneurEmail"("email", "kind");

-- CreateIndex
CREATE INDEX "EntrepreneurEmailAudit_createdAt_idx" ON "EntrepreneurEmailAudit"("createdAt");

-- CreateIndex
CREATE INDEX "PrintDocument_orderId_idx" ON "PrintDocument"("orderId");

-- CreateIndex
CREATE INDEX "ChatMessage_threadId_channel_createdAt_idx" ON "ChatMessage"("threadId", "channel", "createdAt");

-- CreateIndex
CREATE INDEX "ChatMessage_recipientId_readAt_idx" ON "ChatMessage"("recipientId", "readAt");

-- CreateIndex
CREATE INDEX "ChatMessage_senderId_createdAt_idx" ON "ChatMessage"("senderId", "createdAt");


UPDATE "Order" SET "createdManilaMinute" = CAST(strftime('%H', (CASE WHEN typeof("createdAt") IN ('integer', 'real') THEN "createdAt" / 1000 ELSE strftime('%s', "createdAt") END), 'unixepoch', '+8 hours') AS INTEGER) * 60 + CAST(strftime('%M', (CASE WHEN typeof("createdAt") IN ('integer', 'real') THEN "createdAt" / 1000 ELSE strftime('%s', "createdAt") END), 'unixepoch', '+8 hours') AS INTEGER), "customerName" = (SELECT name FROM "User" WHERE id="Order"."customerId"), "businessName" = (SELECT name FROM "Shop" WHERE id="Order"."shopId");
UPDATE "Order" SET "courierName" = (SELECT u.name FROM "RiderProfile" r JOIN "User" u ON u.id = r."userId" WHERE r.id = "Order"."riderId") WHERE "riderId" IS NOT NULL;
