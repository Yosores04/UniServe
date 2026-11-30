-- AlterTable
ALTER TABLE "User" ADD COLUMN     "emailVerifiedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Shop" ADD COLUMN     "description" TEXT,
ADD COLUMN     "landmarks" TEXT,
ADD COLUMN     "logoId" TEXT;

-- AlterTable
ALTER TABLE "ShopItem" ADD COLUMN     "imageId" TEXT;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "businessName" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "courierName" TEXT,
ADD COLUMN     "createdManilaMinute" INTEGER,
ADD COLUMN     "customerName" TEXT,
ADD COLUMN     "paymentStatus" TEXT NOT NULL DEFAULT 'UNKNOWN',
ADD COLUMN     "printOptions" TEXT;

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "imageId" TEXT;

-- AlterTable
ALTER TABLE "ChatMessage" ADD COLUMN     "channel" TEXT,
ADD COLUMN     "readAt" TIMESTAMP(3),
ADD COLUMN     "recipientId" TEXT;

-- CreateTable
CREATE TABLE "EmailChallenge" (
    "email" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "context" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailChallenge_pkey" PRIMARY KEY ("email")
);

-- CreateTable
CREATE TABLE "EntrepreneurEmail" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EntrepreneurEmail_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntrepreneurEmailAudit" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EntrepreneurEmailAudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Thumbnail" (
    "id" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL,

    CONSTRAINT "Thumbnail_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrintDocument" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "bytes" BYTEA NOT NULL,

    CONSTRAINT "PrintDocument_pkey" PRIMARY KEY ("id")
);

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
CREATE INDEX "Order_createdAt_id_idx" ON "Order"("createdAt", "id");

-- CreateIndex
CREATE INDEX "Order_createdManilaMinute_idx" ON "Order"("createdManilaMinute");

-- CreateIndex
CREATE INDEX "ChatMessage_threadId_channel_createdAt_idx" ON "ChatMessage"("threadId", "channel", "createdAt");

-- CreateIndex
CREATE INDEX "ChatMessage_recipientId_readAt_idx" ON "ChatMessage"("recipientId", "readAt");

-- CreateIndex
CREATE INDEX "ChatMessage_senderId_createdAt_idx" ON "ChatMessage"("senderId", "createdAt");

-- AddForeignKey
ALTER TABLE "PrintDocument" ADD CONSTRAINT "PrintDocument_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;


UPDATE "Order" SET "createdManilaMinute" = CAST(EXTRACT(HOUR FROM ("createdAt" + interval '8 hours')) AS INTEGER) * 60 + CAST(EXTRACT(MINUTE FROM "createdAt") AS INTEGER), "customerName" = (SELECT name FROM "User" WHERE id="Order"."customerId"), "businessName" = (SELECT name FROM "Shop" WHERE id="Order"."shopId");
UPDATE "Order" SET "courierName" = (SELECT u.name FROM "RiderProfile" r JOIN "User" u ON u.id = r."userId" WHERE r.id = "Order"."riderId") WHERE "riderId" IS NOT NULL;
