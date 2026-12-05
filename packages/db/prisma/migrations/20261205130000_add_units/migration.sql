-- CreateEnum
CREATE TYPE "UnitKind" AS ENUM ('PROVINCE', 'SECTOR', 'CLUB');

-- AlterTable
ALTER TABLE "Entry" ADD COLUMN     "unitId" TEXT;

-- AlterTable
ALTER TABLE "Team" ADD COLUMN     "unitId" TEXT;

-- CreateTable
CREATE TABLE "Unit" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameEn" TEXT,
    "kind" "UnitKind" NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Unit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlayerUnitHistory" (
    "id" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "fromDate" DATE NOT NULL,
    "toDate" DATE,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlayerUnitHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Unit_code_key" ON "Unit"("code");

-- CreateIndex
CREATE INDEX "PlayerUnitHistory_playerId_idx" ON "PlayerUnitHistory"("playerId");

-- CreateIndex
CREATE INDEX "PlayerUnitHistory_unitId_idx" ON "PlayerUnitHistory"("unitId");

-- CreateIndex
CREATE INDEX "Entry_unitId_idx" ON "Entry"("unitId");

-- AddForeignKey
ALTER TABLE "Entry" ADD CONSTRAINT "Entry_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Team" ADD CONSTRAINT "Team_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerUnitHistory" ADD CONSTRAINT "PlayerUnitHistory_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerUnitHistory" ADD CONSTRAINT "PlayerUnitHistory_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written: Prisma cannot model partial unique indexes or CHECK constraints.
-- One open stint (toDate IS NULL) per player; the current unit is that row.
CREATE UNIQUE INDEX "PlayerUnitHistory_open_key" ON "PlayerUnitHistory"("playerId") WHERE "toDate" IS NULL;
ALTER TABLE "PlayerUnitHistory" ADD CONSTRAINT "PlayerUnitHistory_dates_check" CHECK ("toDate" IS NULL OR "toDate" >= "fromDate");

-- Rollback (manual, run only after exporting Unit, PlayerUnitHistory, Entry(id, unitId), Team(id, unitId) if they hold data):
--   ALTER TABLE "Entry" DROP CONSTRAINT "Entry_unitId_fkey";
--   DROP INDEX "Entry_unitId_idx";
--   ALTER TABLE "Entry" DROP COLUMN "unitId";
--   ALTER TABLE "Team" DROP CONSTRAINT "Team_unitId_fkey";
--   ALTER TABLE "Team" DROP COLUMN "unitId";
--   DROP TABLE "PlayerUnitHistory";
--   DROP TABLE "Unit";
--   DROP TYPE "UnitKind";
--   DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261205130000_add_units';
