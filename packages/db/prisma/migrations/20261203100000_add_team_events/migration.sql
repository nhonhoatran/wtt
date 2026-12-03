-- W7 team events: TEAM competitor kind/type, teams, members, tie line-ups and rubbers, sub-event tie format, rubber standings.
-- Additive only. The new enum values are never used as enum literals here (55P04): the CHECK compares "type"::text.
-- AlterEnum
ALTER TYPE "CompetitorKind" ADD VALUE 'TEAM';

-- AlterEnum
ALTER TYPE "CompetitorType" ADD VALUE 'TEAM';

-- AlterTable
ALTER TABLE "Competitor" ADD COLUMN     "teamId" TEXT;

-- AlterTable
ALTER TABLE "GroupStanding" ADD COLUMN     "rubbersAgainst" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "rubbersFor" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "SubEvent" ADD COLUMN     "teamFormat" TEXT;

-- CreateTable
CREATE TABLE "Team" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameEn" TEXT,
    "club" TEXT,
    "captainPlayerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Team_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamMember" (
    "teamId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamMember_pkey" PRIMARY KEY ("teamId","playerId")
);

-- CreateTable
CREATE TABLE "TeamTieLineup" (
    "matchId" TEXT NOT NULL,
    "side" INTEGER NOT NULL,
    "slot" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,

    CONSTRAINT "TeamTieLineup_pkey" PRIMARY KEY ("matchId","side","slot")
);

-- CreateTable
CREATE TABLE "TeamRubber" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "status" "MatchStatus" NOT NULL DEFAULT 'SCHEDULED',
    "resultType" "ResultType",
    "winnerSide" INTEGER,
    "games1" INTEGER,
    "games2" INTEGER,
    "games" JSONB NOT NULL DEFAULT '[]',
    "startedAt" TIMESTAMP(3),
    "officialAt" TIMESTAMP(3),
    "officialById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeamRubber_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Team_slug_key" ON "Team"("slug");

-- CreateIndex
CREATE INDEX "TeamMember_playerId_idx" ON "TeamMember"("playerId");

-- CreateIndex
CREATE INDEX "TeamTieLineup_playerId_idx" ON "TeamTieLineup"("playerId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamRubber_matchId_number_key" ON "TeamRubber"("matchId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "Competitor_teamId_key" ON "Competitor"("teamId");

-- AddForeignKey
ALTER TABLE "Competitor" ADD CONSTRAINT "Competitor_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Team" ADD CONSTRAINT "Team_captainPlayerId_fkey" FOREIGN KEY ("captainPlayerId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMember" ADD CONSTRAINT "TeamMember_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMember" ADD CONSTRAINT "TeamMember_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamTieLineup" ADD CONSTRAINT "TeamTieLineup_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamTieLineup" ADD CONSTRAINT "TeamTieLineup_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamRubber" ADD CONSTRAINT "TeamRubber_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: Prisma cannot model CHECK constraints.
ALTER TABLE "Competitor" DROP CONSTRAINT "Competitor_type_matches_reference";
ALTER TABLE "Competitor" ADD CONSTRAINT "Competitor_type_matches_reference" CHECK (
  ("type"::text = 'PLAYER' AND "playerId" IS NOT NULL AND "pairId" IS NULL AND "teamId" IS NULL)
  OR ("type"::text = 'PAIR' AND "pairId" IS NOT NULL AND "playerId" IS NULL AND "teamId" IS NULL)
  OR ("type"::text = 'TEAM' AND "teamId" IS NOT NULL AND "playerId" IS NULL AND "pairId" IS NULL)
);

ALTER TABLE "TeamTieLineup" ADD CONSTRAINT "TeamTieLineup_side_check" CHECK ("side" IN (1, 2));
ALTER TABLE "TeamRubber" ADD CONSTRAINT "TeamRubber_number_check" CHECK ("number" >= 1);
ALTER TABLE "TeamRubber" ADD CONSTRAINT "TeamRubber_winner_check" CHECK ("winnerSide" IS NULL OR "winnerSide" IN (1, 2));

-- Rollback (manual; run in one transaction, then redeploy the previous code). One statement per line.
-- 0. Old code cannot read TEAM values or the two rubber criteria. Only if TEAM rows exist, after BTC confirms
-- (draws cascade rounds/matches/line-ups/rubbers; the seeded "Đồng đội (ITTF)" rule keeps its other criteria):
--   DELETE FROM "Draw" WHERE "subEventId" IN (SELECT s."id" FROM "SubEvent" s JOIN "Discipline" d ON d."id" = s."disciplineId" WHERE d."competitorKind"::text = 'TEAM');
--   DELETE FROM "Match" WHERE "subEventId" IN (SELECT s."id" FROM "SubEvent" s JOIN "Discipline" d ON d."id" = s."disciplineId" WHERE d."competitorKind"::text = 'TEAM');
--   DELETE FROM "Entry" WHERE "subEventId" IN (SELECT s."id" FROM "SubEvent" s JOIN "Discipline" d ON d."id" = s."disciplineId" WHERE d."competitorKind"::text = 'TEAM') OR "competitorId" IN (SELECT "id" FROM "Competitor" WHERE "type"::text = 'TEAM');
--   DELETE FROM "SubEvent" WHERE "id" IN (SELECT s."id" FROM "SubEvent" s JOIN "Discipline" d ON d."id" = s."disciplineId" WHERE d."competitorKind"::text = 'TEAM');
--   DELETE FROM "Competitor" WHERE "type"::text = 'TEAM';
--   DELETE FROM "Discipline" WHERE "competitorKind"::text = 'TEAM';
--   UPDATE "GroupScoringRule" SET "tiebreakers" = (SELECT jsonb_agg(c) FROM jsonb_array_elements("tiebreakers") c WHERE c #>> '{}' NOT IN ('RUBBER_RATIO', 'HEAD_TO_HEAD_RUBBER_RATIO')) WHERE "tiebreakers" ?| array['RUBBER_RATIO', 'HEAD_TO_HEAD_RUBBER_RATIO'];
-- 1. Schema:
--   DROP TABLE "TeamRubber";
--   DROP TABLE "TeamTieLineup";
--   ALTER TABLE "Competitor" DROP CONSTRAINT "Competitor_type_matches_reference";
--   ALTER TABLE "Competitor" DROP CONSTRAINT "Competitor_teamId_fkey";
--   DROP INDEX "Competitor_teamId_key";
--   ALTER TABLE "Competitor" DROP COLUMN "teamId";
--   DROP TABLE "TeamMember";
--   DROP TABLE "Team";
--   ALTER TABLE "SubEvent" DROP COLUMN "teamFormat";
--   ALTER TABLE "GroupStanding" DROP COLUMN "rubbersFor", DROP COLUMN "rubbersAgainst";
--   ALTER TYPE "CompetitorType" RENAME TO "CompetitorType_old";
--   CREATE TYPE "CompetitorType" AS ENUM ('PLAYER', 'PAIR');
--   ALTER TABLE "Competitor" ALTER COLUMN "type" TYPE "CompetitorType" USING "type"::text::"CompetitorType";
--   DROP TYPE "CompetitorType_old";
--   ALTER TYPE "CompetitorKind" RENAME TO "CompetitorKind_old";
--   CREATE TYPE "CompetitorKind" AS ENUM ('SINGLES', 'DOUBLES');
--   ALTER TABLE "Discipline" ALTER COLUMN "competitorKind" TYPE "CompetitorKind" USING "competitorKind"::text::"CompetitorKind";
--   ALTER TABLE "RankingList" ALTER COLUMN "competitorKind" TYPE "CompetitorKind" USING "competitorKind"::text::"CompetitorKind";
--   ALTER TABLE "RankingPointsRule" ALTER COLUMN "competitorKind" TYPE "CompetitorKind" USING "competitorKind"::text::"CompetitorKind";
--   DROP TYPE "CompetitorKind_old";
--   ALTER TABLE "Competitor" ADD CONSTRAINT "Competitor_type_matches_reference" CHECK (
--     ("type" = 'PLAYER' AND "playerId" IS NOT NULL AND "pairId" IS NULL) OR ("type" = 'PAIR' AND "pairId" IS NOT NULL AND "playerId" IS NULL));
--   DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261203100000_add_team_events';
