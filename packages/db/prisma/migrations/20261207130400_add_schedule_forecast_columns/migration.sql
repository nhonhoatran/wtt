-- AlterTable
ALTER TABLE "EventSessionTable" ADD COLUMN     "delayMinutes" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Match" ADD COLUMN     "estimatedMinutesOverride" INTEGER,
ADD COLUMN     "finishedAt" TIMESTAMP(3);

ALTER TABLE "Match" ADD CONSTRAINT "Match_duration_override_check" CHECK ("estimatedMinutesOverride" IS NULL OR ("estimatedMinutesOverride" >= 1 AND "estimatedMinutesOverride" <= 600));
ALTER TABLE "EventSessionTable" ADD CONSTRAINT "EventSessionTable_delay_check" CHECK ("delayMinutes" >= 0 AND "delayMinutes" <= 240);

-- Rollback (rehearsed on a _test database only; loses duration overrides, finish times and table delays, nothing else).
-- Run any session edit first when overrides are set, so scheduledAt returns to the format estimates:
-- ALTER TABLE "EventSessionTable" DROP CONSTRAINT "EventSessionTable_delay_check", DROP COLUMN "delayMinutes";
-- ALTER TABLE "Match" DROP CONSTRAINT "Match_duration_override_check", DROP COLUMN "estimatedMinutesOverride", DROP COLUMN "finishedAt";
-- DELETE FROM "AppSetting" WHERE "key" LIKE 'schedule.sessionPreset.%' OR "key" = 'schedule.liveForecast';
-- DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261207130400_add_schedule_forecast_columns';
