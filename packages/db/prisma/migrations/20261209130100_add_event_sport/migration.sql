-- CreateEnum
CREATE TYPE "Sport" AS ENUM ('TABLE_TENNIS');

-- AlterTable
ALTER TABLE "Event" ADD COLUMN "sport" "Sport" NOT NULL DEFAULT 'TABLE_TENNIS';

-- Rollback (run by hand, then reapply):
--   ALTER TABLE "Event" DROP COLUMN "sport";
--   DROP TYPE "Sport";
--   DELETE FROM "_prisma_migrations" WHERE migration_name = '20261209130100_add_event_sport';
