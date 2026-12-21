-- CreateEnum
CREATE TYPE "ContactStatus" AS ENUM ('NEW', 'REPLIED', 'CLOSED');

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'CONTACT_MESSAGE';

-- AlterTable
ALTER TABLE "ContactMessage" ADD COLUMN     "handledByName" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "internalNote" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "status" "ContactStatus" NOT NULL DEFAULT 'NEW',
ADD COLUMN     "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE INDEX "ContactMessage_status_createdAt_idx" ON "ContactMessage"("status", "createdAt");

-- CreateIndex
CREATE INDEX "ContactMessage_createdAt_idx" ON "ContactMessage"("createdAt");

