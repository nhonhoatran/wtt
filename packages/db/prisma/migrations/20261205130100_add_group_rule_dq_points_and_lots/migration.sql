-- AlterTable
ALTER TABLE "GroupScoringRule" ADD COLUMN     "autoDrawLots" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "pointsDisqualifiedLoss" INTEGER;

-- AlterTable
ALTER TABLE "GroupStanding" ADD COLUMN     "byLot" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "GroupScoringRule" ADD CONSTRAINT "GroupScoringRule_pointsDisqualifiedLoss_check" CHECK ("pointsDisqualifiedLoss" IS NULL OR "pointsDisqualifiedLoss" BETWEEN 0 AND 100);

-- Rollback (rehearsed on a _test database only):
-- ALTER TABLE "GroupScoringRule" DROP CONSTRAINT "GroupScoringRule_pointsDisqualifiedLoss_check";
-- ALTER TABLE "GroupScoringRule" DROP COLUMN "pointsDisqualifiedLoss"; ALTER TABLE "GroupScoringRule" DROP COLUMN "autoDrawLots";
-- ALTER TABLE "GroupStanding" DROP COLUMN "byLot";
-- DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261205130100_add_group_rule_dq_points_and_lots';
