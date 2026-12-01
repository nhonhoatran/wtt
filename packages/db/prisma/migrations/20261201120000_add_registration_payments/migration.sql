-- CreateEnum
CREATE TYPE "RegistrationCancelReason" AS ENUM ('REGISTRANT', 'PAYMENT_EXPIRED');

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "paymentDeadlineHours" INTEGER NOT NULL DEFAULT 48;

-- AlterTable
ALTER TABLE "Registration" ADD COLUMN     "cancelReason" "RegistrationCancelReason",
ADD COLUMN     "feeVnd" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "paidAt" TIMESTAMP(3),
ADD COLUMN     "paidById" TEXT,
ADD COLUMN     "paymentCode" TEXT,
ADD COLUMN     "paymentDueAt" TIMESTAMP(3),
ADD COLUMN     "receiptKey" TEXT,
ADD COLUMN     "receiptMime" TEXT,
ADD COLUMN     "receiptUploadedAt" TIMESTAMP(3),
ADD COLUMN     "refundedAt" TIMESTAMP(3),
ADD COLUMN     "refundedById" TEXT;

-- AlterTable
ALTER TABLE "SubEvent" ADD COLUMN     "entryFeeVnd" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE UNIQUE INDEX "Registration_paymentCode_key" ON "Registration"("paymentCode");

-- CreateIndex
CREATE INDEX "Registration_status_paymentDueAt_idx" ON "Registration"("status", "paymentDueAt");


-- Hand-written CHECKs (Prisma cannot express them). Existing rows satisfy all of them: feeVnd = 0 with every payment column NULL.
ALTER TABLE "Registration"
  ADD CONSTRAINT "Registration_fee_check" CHECK ("feeVnd" >= 0),
  ADD CONSTRAINT "Registration_payment_shape_check" CHECK (
    ("feeVnd" = 0 AND "paymentCode" IS NULL AND "paymentDueAt" IS NULL AND "paidAt" IS NULL AND "receiptKey" IS NULL)
    OR ("feeVnd" > 0 AND "paymentCode" IS NOT NULL AND "paymentDueAt" IS NOT NULL)
  ),
  ADD CONSTRAINT "Registration_paid_by_check" CHECK (("paidAt" IS NULL) = ("paidById" IS NULL)),
  ADD CONSTRAINT "Registration_refund_check" CHECK (
    ("refundedAt" IS NULL) = ("refundedById" IS NULL)
    AND ("refundedAt" IS NULL OR ("paidAt" IS NOT NULL AND "status" IN ('REJECTED', 'CANCELLED')))
  ),
  ADD CONSTRAINT "Registration_receipt_check" CHECK (
    ("receiptKey" IS NULL AND "receiptMime" IS NULL AND "receiptUploadedAt" IS NULL)
    OR ("receiptKey" IS NOT NULL AND "receiptMime" IS NOT NULL AND "receiptUploadedAt" IS NOT NULL)
  ),
  ADD CONSTRAINT "Registration_cancel_reason_check" CHECK ("cancelReason" IS NULL OR "status" = 'CANCELLED');

ALTER TABLE "SubEvent"
  ADD CONSTRAINT "SubEvent_entry_fee_check" CHECK ("entryFeeVnd" BETWEEN 0 AND 50000000);

ALTER TABLE "Event"
  ADD CONSTRAINT "Event_payment_deadline_check" CHECK ("paymentDeadlineHours" BETWEEN 1 AND 336);
