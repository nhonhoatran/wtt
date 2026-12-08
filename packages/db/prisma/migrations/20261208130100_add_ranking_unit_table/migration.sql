-- CreateEnum
CREATE TYPE "UnitAggregation" AS ENUM ('ALL', 'TOP_N');

-- AlterTable
ALTER TABLE "RankingList" ADD COLUMN     "unitAggregation" "UnitAggregation" NOT NULL DEFAULT 'ALL',
ADD COLUMN     "unitTableEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "unitTableKind" "UnitKind",
ADD COLUMN     "unitTopN" INTEGER;

-- CreateTable
CREATE TABLE "RankingSnapshotUnitRow" (
    "snapshotId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "unitCode" TEXT NOT NULL,
    "unitName" TEXT NOT NULL,
    "unitNameEn" TEXT,
    "unitKind" "UnitKind" NOT NULL,
    "rank" INTEGER NOT NULL,
    "previousRank" INTEGER,
    "movement" INTEGER,
    "points" INTEGER NOT NULL,
    "playersCounted" INTEGER NOT NULL,
    "contributors" JSONB NOT NULL,

    CONSTRAINT "RankingSnapshotUnitRow_pkey" PRIMARY KEY ("snapshotId","unitId")
);

-- CreateIndex
CREATE INDEX "RankingSnapshotUnitRow_snapshotId_rank_idx" ON "RankingSnapshotUnitRow"("snapshotId", "rank");

-- CreateIndex
CREATE INDEX "RankingSnapshotUnitRow_unitId_idx" ON "RankingSnapshotUnitRow"("unitId");

-- AddForeignKey
ALTER TABLE "RankingSnapshotUnitRow" ADD CONSTRAINT "RankingSnapshotUnitRow_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "RankingSnapshot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RankingSnapshotUnitRow" ADD CONSTRAINT "RankingSnapshotUnitRow_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- unitTopN is 1..50 when set (required when unitAggregation = 'TOP_N' is enforced by the service).
ALTER TABLE "RankingList" ADD CONSTRAINT "RankingList_unitTopN_check"
  CHECK ("unitTopN" IS NULL OR "unitTopN" BETWEEN 1 AND 50);

-- Published unit rows are immutable like player rows. ranking_snapshot_row_guard() only reads "snapshotId",
-- so it is reused; its message names RankingSnapshotRow, the error code is what callers rely on.
CREATE TRIGGER "RankingSnapshotUnitRow_immutable_guard"
  BEFORE INSERT OR UPDATE OR DELETE ON "RankingSnapshotUnitRow"
  FOR EACH ROW EXECUTE FUNCTION "ranking_snapshot_row_guard"();

-- ROLLBACK (code rollback first; export RankingSnapshotUnitRow beforehand if published rows exist):
-- DROP TRIGGER "RankingSnapshotUnitRow_immutable_guard" ON "RankingSnapshotUnitRow";
-- DROP TABLE "RankingSnapshotUnitRow";
-- ALTER TABLE "RankingList" DROP CONSTRAINT "RankingList_unitTopN_check";
-- ALTER TABLE "RankingList" DROP COLUMN "unitTableEnabled", DROP COLUMN "unitAggregation", DROP COLUMN "unitTopN", DROP COLUMN "unitTableKind";
-- DROP TYPE "UnitAggregation";
-- DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261208130100_add_ranking_unit_table';
