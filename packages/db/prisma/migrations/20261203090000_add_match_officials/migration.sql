-- W6 officials: UMPIRE / CHIEF_REFEREE roles, table + match umpire, amendment stamp, public chief referee name.
-- Additive only. The new enum values are not used in this migration (ADD VALUE inside a transaction, PG 12+).

-- AlterEnum
ALTER TYPE "UserRole" ADD VALUE 'UMPIRE';
ALTER TYPE "UserRole" ADD VALUE 'CHIEF_REFEREE';

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "chiefRefereeName" TEXT;

-- AlterTable
ALTER TABLE "EventSessionTable" ADD COLUMN     "umpireUserId" TEXT;

-- AlterTable
ALTER TABLE "Match" ADD COLUMN     "amendedAt" TIMESTAMP(3),
ADD COLUMN     "amendedById" TEXT,
ADD COLUMN     "umpireUserId" TEXT;

-- CreateIndex
CREATE INDEX "EventSessionTable_umpireUserId_idx" ON "EventSessionTable"("umpireUserId");

-- CreateIndex
CREATE UNIQUE INDEX "EventSessionTable_sessionId_umpireUserId_key" ON "EventSessionTable"("sessionId", "umpireUserId");

-- CreateIndex
CREATE INDEX "Match_umpireUserId_idx" ON "Match"("umpireUserId");

-- AddForeignKey
ALTER TABLE "Match" ADD CONSTRAINT "Match_umpireUserId_fkey" FOREIGN KEY ("umpireUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventSessionTable" ADD CONSTRAINT "EventSessionTable_umpireUserId_fkey" FOREIGN KEY ("umpireUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Rollback (manual; run in one transaction, then redeploy the previous code):
-- 0. Old code cannot read the new enum values.
--   UPDATE "User" SET "role"='RESULTS_OPERATOR', "isActive"=false WHERE "role" IN ('UMPIRE','CHIEF_REFEREE');
--   DELETE FROM "Session" WHERE "userId" IN (SELECT "id" FROM "User" WHERE "isActive"=false);
--   ALTER TABLE "Match" DROP CONSTRAINT "Match_umpireUserId_fkey"; DROP INDEX "Match_umpireUserId_idx";
--   ALTER TABLE "Match" DROP COLUMN "umpireUserId", DROP COLUMN "amendedAt", DROP COLUMN "amendedById";
--   ALTER TABLE "EventSessionTable" DROP CONSTRAINT "EventSessionTable_umpireUserId_fkey";
--   DROP INDEX "EventSessionTable_sessionId_umpireUserId_key"; DROP INDEX "EventSessionTable_umpireUserId_idx";
--   ALTER TABLE "EventSessionTable" DROP COLUMN "umpireUserId"; ALTER TABLE "Event" DROP COLUMN "chiefRefereeName";
--   ALTER TYPE "UserRole" RENAME TO "UserRole_old"; CREATE TYPE "UserRole" AS ENUM ('ADMIN','RESULTS_OPERATOR');
--   ALTER TABLE "User" ALTER COLUMN "role" DROP DEFAULT, ALTER COLUMN "role" TYPE "UserRole" USING "role"::text::"UserRole", ALTER COLUMN "role" SET DEFAULT 'RESULTS_OPERATOR';
--   DROP TYPE "UserRole_old"; DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261203090000_add_match_officials';
