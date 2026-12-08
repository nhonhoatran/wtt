-- AlterTable
ALTER TABLE "Match" ADD COLUMN     "streamLabel" TEXT,
ADD COLUMN     "streamUrl" TEXT;

ALTER TABLE "Match" ADD CONSTRAINT "Match_streamUrl_length_check" CHECK ("streamUrl" IS NULL OR char_length("streamUrl") <= 2048);
ALTER TABLE "Match" ADD CONSTRAINT "Match_streamLabel_length_check" CHECK ("streamLabel" IS NULL OR char_length("streamLabel") <= 60);

-- Rollback (rehearsed on a _test database only; loses stored stream links, nothing else):
-- ALTER TABLE "Match" DROP CONSTRAINT "Match_streamLabel_length_check"; ALTER TABLE "Match" DROP CONSTRAINT "Match_streamUrl_length_check";
-- ALTER TABLE "Match" DROP COLUMN "streamLabel", DROP COLUMN "streamUrl";
-- DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261207130200_add_match_stream_link';
