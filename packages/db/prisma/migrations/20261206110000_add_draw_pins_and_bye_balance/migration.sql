-- AlterTable
ALTER TABLE "Draw" ADD COLUMN     "balanceByesByHalf" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "pins" JSONB;

ALTER TABLE "Draw" ADD CONSTRAINT "Draw_pins_array_check" CHECK ("pins" IS NULL OR jsonb_typeof("pins") = 'array');

-- Rollback (rehearsed on a _test database only; pins stay recoverable from the draw.generate audit rows):
-- ALTER TABLE "Draw" DROP CONSTRAINT "Draw_pins_array_check"; ALTER TABLE "Draw" DROP COLUMN "pins"; ALTER TABLE "Draw" DROP COLUMN "balanceByesByHalf";
-- DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261206110000_add_draw_pins_and_bye_balance';
