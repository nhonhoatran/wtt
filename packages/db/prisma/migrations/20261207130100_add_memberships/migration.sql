-- CreateEnum
CREATE TYPE "MembershipStatus" AS ENUM ('PENDING', 'PAID', 'WAIVED');

-- CreateTable
CREATE TABLE "Membership" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "status" "MembershipStatus" NOT NULL DEFAULT 'PENDING',
    "amountVnd" INTEGER NOT NULL,
    "paidAt" TIMESTAMP(3),
    "paymentCode" TEXT,
    "note" TEXT,
    "confirmedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Membership_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Membership_paymentCode_key" ON "Membership"("paymentCode");

-- CreateIndex
CREATE INDEX "Membership_year_status_idx" ON "Membership"("year", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_playerId_year_key" ON "Membership"("playerId", "year");

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-added CHECKs (not expressible in Prisma schema).
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_year_check" CHECK ("year" BETWEEN 2000 AND 2100);
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_amount_check" CHECK ("amountVnd" BETWEEN 0 AND 50000000);
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_paid_shape_check" CHECK (("status"::text = 'PAID') = ("paidAt" IS NOT NULL));
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_confirmed_check" CHECK ("status"::text = 'PENDING' OR "confirmedById" IS NOT NULL);
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_waive_note_check" CHECK ("status"::text <> 'WAIVED' OR coalesce(length(trim("note")), 0) >= 3);

-- ROLLBACK (rehearsed on a *_test database by scripts/rehearse-v3b-rollback.mjs):
-- Loses every membership record and payment code: take a DB backup first. Old code ignores payment.memoPrefix
-- (its AppSetting row may stay), but the rows are removed below so a later redeploy starts from defaults.
-- DROP TABLE "Membership"; DROP TYPE "MembershipStatus";
-- DELETE FROM "AppSetting" WHERE "key" IN ('membership.feeVnd', 'membership.requiredForEntry', 'payment.memoPrefix');
-- DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261207130100_add_memberships';
