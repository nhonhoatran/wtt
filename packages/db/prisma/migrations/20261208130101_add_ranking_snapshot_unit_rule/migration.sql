-- Unit table rule frozen on the snapshot at draft build (add-only, nullable; null = no unit table / built before this column).
ALTER TABLE "RankingSnapshot"
  ADD COLUMN "unitAggregation" "UnitAggregation",
  ADD COLUMN "unitTopN" INTEGER,
  ADD COLUMN "unitTableKind" "UnitKind";

-- ROLLBACK (code rollback first):
-- ALTER TABLE "RankingSnapshot" DROP COLUMN "unitAggregation", DROP COLUMN "unitTableKind", DROP COLUMN "unitTopN";
-- DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261208130101_add_ranking_snapshot_unit_rule';
