-- Phase 08: per-list unit table rule options (add-only). Defaults reproduce the original behavior.
CREATE TYPE "UnitPairCounting" AS ENUM ('PER_PLAYER', 'ONCE_PER_UNIT');

ALTER TABLE "RankingList"
  ADD COLUMN "unitPairCounting" "UnitPairCounting" NOT NULL DEFAULT 'PER_PLAYER',
  ADD COLUMN "unitKindFallback" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "unitIncludeHidden" BOOLEAN NOT NULL DEFAULT true;

-- Frozen on the snapshot with the other unit rule fields (null = no unit table / built before this migration).
ALTER TABLE "RankingSnapshot"
  ADD COLUMN "unitPairCounting" "UnitPairCounting",
  ADD COLUMN "unitKindFallback" BOOLEAN,
  ADD COLUMN "unitIncludeHidden" BOOLEAN;

-- ROLLBACK (code rollback first):
-- ALTER TABLE "RankingSnapshot" DROP COLUMN "unitPairCounting", DROP COLUMN "unitKindFallback", DROP COLUMN "unitIncludeHidden";
-- ALTER TABLE "RankingList" DROP COLUMN "unitPairCounting", DROP COLUMN "unitKindFallback", DROP COLUMN "unitIncludeHidden";
-- DROP TYPE "UnitPairCounting";
-- DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261208140000_add_ranking_unit_rule_options';
