-- CreateEnum
CREATE TYPE "GroupSeedingMode" AS ENUM ('POT_ORDER', 'SNAKE');

-- AlterTable
ALTER TABLE "Draw" ADD COLUMN     "groupSeedingMode" "GroupSeedingMode" NOT NULL DEFAULT 'POT_ORDER',
ADD COLUMN     "separateByUnit" BOOLEAN NOT NULL DEFAULT false;

-- Rollback (rehearsed on a _test database only):
-- ALTER TABLE "Draw" DROP COLUMN "separateByUnit"; ALTER TABLE "Draw" DROP COLUMN "groupSeedingMode"; DROP TYPE "GroupSeedingMode";
-- DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261206100000_add_draw_group_seeding';
