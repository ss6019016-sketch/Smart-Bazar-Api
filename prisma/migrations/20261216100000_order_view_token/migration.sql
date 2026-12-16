-- Order success page link secret (audit C2). Additive and nullable: safe to apply before the new code.
-- AlterTable
ALTER TABLE "Order" ADD COLUMN "viewToken" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Order_viewToken_key" ON "Order"("viewToken");
