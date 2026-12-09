-- Phase 09b: per-list ranking method (PLACEMENT default | ELO), add-only. Defaults reproduce the current behavior.
CREATE TYPE "RankingMethod" AS ENUM ('PLACEMENT', 'ELO');

ALTER TABLE "RankingList"
  ADD COLUMN "method" "RankingMethod" NOT NULL DEFAULT 'PLACEMENT',
  ADD COLUMN "eloK" INTEGER NOT NULL DEFAULT 32,
  ADD COLUMN "eloInitialRating" INTEGER NOT NULL DEFAULT 1500;

ALTER TABLE "RankingList"
  ADD CONSTRAINT "RankingList_eloK_check" CHECK ("eloK" BETWEEN 1 AND 100),
  ADD CONSTRAINT "RankingList_eloInitialRating_check" CHECK ("eloInitialRating" BETWEEN 100 AND 3000);

-- Frozen on the snapshot at draft build (ELO parameters null for PLACEMENT).
ALTER TABLE "RankingSnapshot"
  ADD COLUMN "method" "RankingMethod" NOT NULL DEFAULT 'PLACEMENT',
  ADD COLUMN "eloK" INTEGER,
  ADD COLUMN "eloInitialRating" INTEGER;

-- ROLLBACK (revert code first; if an ELO period is PUBLISHED, set isActive=false on that list before reverting code):
-- ALTER TABLE "RankingSnapshot" DROP COLUMN "method", DROP COLUMN "eloK", DROP COLUMN "eloInitialRating";
-- ALTER TABLE "RankingList" DROP CONSTRAINT "RankingList_eloK_check", DROP CONSTRAINT "RankingList_eloInitialRating_check",
--   DROP COLUMN "method", DROP COLUMN "eloK", DROP COLUMN "eloInitialRating";
-- DROP TYPE "RankingMethod";
-- DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261209130000_add_ranking_method_elo';
