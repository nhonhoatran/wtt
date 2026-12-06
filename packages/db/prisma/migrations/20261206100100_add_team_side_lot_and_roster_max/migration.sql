-- AlterTable
ALTER TABLE "Match" ADD COLUMN     "teamAbcSide" INTEGER;

-- AlterTable
ALTER TABLE "SubEvent" ADD COLUMN     "teamRosterMax" INTEGER,
ADD COLUMN     "teamSideByLot" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "SubEvent" ADD CONSTRAINT "SubEvent_teamRosterMax_check" CHECK ("teamRosterMax" IS NULL OR "teamRosterMax" BETWEEN 2 AND 8);
ALTER TABLE "Match" ADD CONSTRAINT "Match_teamAbcSide_check" CHECK ("teamAbcSide" IS NULL OR "teamAbcSide" IN (1, 2));

-- Rollback (rehearsed on a _test database only):
-- 0. Only if a tie was played with teamAbcSide = 2: its line-up letters are valid only for the new code. After the organisers confirm,
--    either keep the new code or clear unstarted line-ups of those ties (DELETE FROM "TeamTieLineup" WHERE "matchId" IN (...)).
--    Rosters above the preset max stay readable; old code just refuses further adds.
-- ALTER TABLE "Match" DROP CONSTRAINT "Match_teamAbcSide_check"; ALTER TABLE "Match" DROP COLUMN "teamAbcSide";
-- ALTER TABLE "SubEvent" DROP CONSTRAINT "SubEvent_teamRosterMax_check"; ALTER TABLE "SubEvent" DROP COLUMN "teamRosterMax"; ALTER TABLE "SubEvent" DROP COLUMN "teamSideByLot";
-- DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261206100100_add_team_side_lot_and_roster_max';
