-- AlterEnum
-- BEST_PLACED is not used by any row in this migration (a new enum value cannot be used in the transaction that adds it).
ALTER TYPE "PositionSource" ADD VALUE 'BEST_PLACED';

-- AlterTable
ALTER TABLE "Draw" ADD COLUMN     "bestPlacedCount" INTEGER;

-- AlterTable
ALTER TABLE "Match" ADD COLUMN     "loserNextMatchId" TEXT,
ADD COLUMN     "loserNextMatchSide" INTEGER;

-- AlterTable
ALTER TABLE "SubEvent" ADD COLUMN     "hasThirdPlaceMatch" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "Match_loserNextMatchId_idx" ON "Match"("loserNextMatchId");

-- AddForeignKey
ALTER TABLE "Match" ADD CONSTRAINT "Match_loserNextMatchId_fkey" FOREIGN KEY ("loserNextMatchId") REFERENCES "Match"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Hand-written CHECK constraints (Prisma cannot express them)
ALTER TABLE "Draw" ADD CONSTRAINT "Draw_bestPlacedCount_check" CHECK ("bestPlacedCount" IS NULL OR "bestPlacedCount" > 0);
ALTER TABLE "Draw" ADD CONSTRAINT "Draw_advancePerGroup_check" CHECK ("advancePerGroup" IS NULL OR "advancePerGroup" BETWEEN 1 AND 4);
ALTER TABLE "Match" ADD CONSTRAINT "Match_loserNextMatchSide_check" CHECK ("loserNextMatchSide" IS NULL OR "loserNextMatchSide" IN (1, 2));
