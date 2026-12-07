-- CreateEnum
CREATE TYPE "ImportKind" AS ENUM ('ENTRIES', 'PLAYERS');

-- AlterTable
ALTER TABLE "ImportJob" ADD COLUMN     "kind" "ImportKind" NOT NULL DEFAULT 'ENTRIES',
ALTER COLUMN "eventId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "PlayerIdentity" (
    "playerId" TEXT NOT NULL,
    "cccdCiphertext" BYTEA NOT NULL,
    "cccdKeyVersion" INTEGER NOT NULL,
    "cccdHash" TEXT NOT NULL,
    "cccdLast4" TEXT NOT NULL,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlayerIdentity_pkey" PRIMARY KEY ("playerId")
);

-- CreateIndex
CREATE UNIQUE INDEX "PlayerIdentity_cccdHash_key" ON "PlayerIdentity"("cccdHash");

-- AddForeignKey
ALTER TABLE "PlayerIdentity" ADD CONSTRAINT "PlayerIdentity_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hand-added CHECKs (not expressible in Prisma schema).
ALTER TABLE "PlayerIdentity" ADD CONSTRAINT "PlayerIdentity_last4_check" CHECK ("cccdLast4" ~ '^[0-9]{4}$');
ALTER TABLE "PlayerIdentity" ADD CONSTRAINT "PlayerIdentity_key_version_check" CHECK ("cccdKeyVersion" >= 1);
ALTER TABLE "ImportJob" ADD CONSTRAINT "ImportJob_kind_event_check" CHECK (
  ("kind"::text = 'ENTRIES' AND "eventId" IS NOT NULL) OR ("kind"::text = 'PLAYERS' AND "eventId" IS NULL)
);

-- ROLLBACK (rehearsed on a *_test database by scripts/rehearse-v3a-rollback.mjs):
-- Loses every stored CCCD: take a DB backup first. Old code cannot read PLAYERS jobs.
-- DELETE FROM "ImportJob" WHERE "kind"::text = 'PLAYERS';            -- cascades ImportRow
-- ALTER TABLE "ImportJob" DROP CONSTRAINT "ImportJob_kind_event_check";
-- ALTER TABLE "ImportJob" ALTER COLUMN "eventId" SET NOT NULL;
-- ALTER TABLE "ImportJob" DROP COLUMN "kind"; DROP TYPE "ImportKind";
-- DROP TABLE "PlayerIdentity";
-- DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261207130000_add_player_identity_and_player_imports';
