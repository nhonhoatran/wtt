-- CreateEnum
CREATE TYPE "LiveScoringMode" AS ENUM ('GAME', 'POINT');

-- CreateEnum
CREATE TYPE "MatchPointKind" AS ENUM ('POINT', 'UNDO', 'SET');

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "liveScoringMode" "LiveScoringMode" NOT NULL DEFAULT 'GAME';

-- CreateTable
CREATE TABLE "MatchPoint" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "gameNo" INTEGER NOT NULL,
    "kind" "MatchPointKind" NOT NULL,
    "side" INTEGER,
    "score1" INTEGER,
    "score2" INTEGER,
    "targetSeq" INTEGER,
    "clientKey" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "undoneAt" TIMESTAMP(3),

    CONSTRAINT "MatchPoint_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MatchPoint_matchId_gameNo_idx" ON "MatchPoint"("matchId", "gameNo");

-- CreateIndex
CREATE UNIQUE INDEX "MatchPoint_matchId_seq_key" ON "MatchPoint"("matchId", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "MatchPoint_matchId_clientKey_key" ON "MatchPoint"("matchId", "clientKey");

-- AddForeignKey
ALTER TABLE "MatchPoint" ADD CONSTRAINT "MatchPoint_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Row shape per kind: POINT carries a side, SET carries a baseline score, UNDO names the row it cancels.
ALTER TABLE "MatchPoint" ADD CONSTRAINT "MatchPoint_shape_check" CHECK (
  ("kind" = 'POINT' AND "side" IS NOT NULL AND "side" IN (1, 2) AND "score1" IS NULL AND "score2" IS NULL AND "targetSeq" IS NULL)
  OR ("kind" = 'SET' AND "side" IS NULL AND "score1" IS NOT NULL AND "score2" IS NOT NULL AND "score1" >= 0 AND "score2" >= 0 AND "targetSeq" IS NULL)
  OR ("kind" = 'UNDO' AND "targetSeq" IS NOT NULL AND "side" IS NULL AND "score1" IS NULL AND "score2" IS NULL)
);
ALTER TABLE "MatchPoint" ADD CONSTRAINT "MatchPoint_seq_check" CHECK ("seq" >= 1 AND "gameNo" BETWEEN 1 AND 15);

-- Rollback (rehearsed on a _test database with point rows; saved games stay in "Game", only the in-progress game of a LIVE match and the Event switch are lost):
-- DROP TABLE "MatchPoint"; DROP TYPE "MatchPointKind";
-- ALTER TABLE "Event" DROP COLUMN "liveScoringMode"; DROP TYPE "LiveScoringMode";
-- DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261207130300_add_live_point_scoring';
