-- AlterEnum
ALTER TYPE "OrderFlag" ADD VALUE 'ADDRESS_CHANGED';

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "reservedQuantity" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "Refund" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "date" DATE NOT NULL,
    "receiptNo" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "recordedById" TEXT,
    "recordedByName" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Refund_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Refund_receiptNo_key" ON "Refund"("receiptNo");

-- CreateIndex
CREATE INDEX "Refund_orderId_idx" ON "Refund"("orderId");

-- CreateIndex
CREATE INDEX "Refund_customerId_idx" ON "Refund"("customerId");

-- CreateIndex
CREATE INDEX "Refund_date_idx" ON "Refund"("date");

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Hold stock for orders that are already APPROVED but not dispatched (never more than is on the shelf).
UPDATE "Product" p
SET "reservedQuantity" = LEAST(p."stockQuantity", held.qty)
FROM (
  SELECT i."productId", SUM(i."quantity")::int AS qty
  FROM "OrderItem" i
  JOIN "Order" o ON o."id" = i."orderId"
  WHERE o."status" = 'APPROVED' AND i."productId" IS NOT NULL
  GROUP BY i."productId"
) held
WHERE p."id" = held."productId";

-- Data rules the database itself enforces (M6). Added NOT VALID, so new and changed rows are always
-- checked; then each is validated against existing rows. If an old row breaks one, the deploy does
-- not fail: the constraint stays NOT VALID and a notice names it (fix the row, then VALIDATE it).
ALTER TABLE "Installment" ADD CONSTRAINT "Installment_amount_check" CHECK ("amount" >= 0) NOT VALID;
ALTER TABLE "Installment" ADD CONSTRAINT "Installment_paidAmount_check" CHECK ("paidAmount" >= 0) NOT VALID;
ALTER TABLE "Installment" ADD CONSTRAINT "Installment_lateFee_check" CHECK ("lateFee" >= 0) NOT VALID;
ALTER TABLE "Installment" ADD CONSTRAINT "Installment_paid_le_due_check" CHECK ("paidAmount" <= "amount" + "lateFee") NOT VALID;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_amount_check" CHECK ("amount" >= 0) NOT VALID;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_lateFee_check" CHECK ("lateFee" >= 0 AND "lateFee" <= "amount") NOT VALID;
ALTER TABLE "Product" ADD CONSTRAINT "Product_price_check" CHECK ("price" > 0) NOT VALID;
ALTER TABLE "Product" ADD CONSTRAINT "Product_stock_check" CHECK ("stockQuantity" >= 0) NOT VALID;
ALTER TABLE "Product" ADD CONSTRAINT "Product_reserved_check" CHECK ("reservedQuantity" >= 0 AND "reservedQuantity" <= "stockQuantity") NOT VALID;
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_amount_check" CHECK ("amount" > 0);

DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conrelid::regclass AS tbl, conname FROM pg_constraint
    WHERE contype = 'c' AND NOT convalidated
      AND conname IN ('Installment_amount_check', 'Installment_paidAmount_check', 'Installment_lateFee_check',
                      'Installment_paid_le_due_check', 'Payment_amount_check', 'Payment_lateFee_check',
                      'Product_price_check', 'Product_stock_check', 'Product_reserved_check')
  LOOP
    BEGIN
      EXECUTE format('ALTER TABLE %s VALIDATE CONSTRAINT %I', c.tbl, c.conname);
    EXCEPTION WHEN check_violation THEN
      RAISE NOTICE 'Constraint % on % left NOT VALID: some existing rows break it.', c.conname, c.tbl;
    END;
  END LOOP;
END $$;
