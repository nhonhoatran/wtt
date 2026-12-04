import { createPrismaClient } from '../packages/db/dist/index.js';

const raw = process.env.DATABASE_URL;
if (!raw) throw new Error('DATABASE_URL required');
const url = new URL(raw);
const dbName = decodeURIComponent(url.pathname.slice(1));
const target = `${url.hostname}:${url.port || '5432'}/${dbName}`;
if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || !dbName.endsWith('_test') || process.env.MIGRATE_CONFIRM_TARGET !== target) {
  throw new Error('Refusing rollback rehearsal: require confirmed localhost *_test database');
}

const db = createPrismaClient({ connectionString: raw });
const count = async (query) => Number((await db.$queryRawUnsafe(query))[0].count);
const before = {
  teams: await count('SELECT count(*) FROM "Team"'),
  members: await count('SELECT count(*) FROM "TeamMember"'),
  lineups: await count('SELECT count(*) FROM "TeamTieLineup"'),
  rubbers: await count('SELECT count(*) FROM "TeamRubber"'),
  competitors: await count('SELECT count(*) FROM "Competitor" WHERE "type"::text = \'TEAM\''),
  disciplines: await count('SELECT count(*) FROM "Discipline" WHERE "competitorKind"::text = \'TEAM\''),
  subEvents: await count('SELECT count(*) FROM "SubEvent" WHERE "teamFormat" IS NOT NULL'),
  migration: await count('SELECT count(*) FROM "_prisma_migrations" WHERE "migration_name" = \'20261203100000_add_team_events\' AND finished_at IS NOT NULL'),
};
if (before.teams || before.members || before.lineups || before.rubbers || before.competitors || before.subEvents || before.migration !== 1) {
  throw new Error(`Unsafe W7 rollback preflight: ${JSON.stringify(before)}`);
}

const statements = [
  `DELETE FROM "Draw" WHERE "subEventId" IN (SELECT s."id" FROM "SubEvent" s JOIN "Discipline" d ON d."id" = s."disciplineId" WHERE d."competitorKind"::text = 'TEAM')`,
  `DELETE FROM "Match" WHERE "subEventId" IN (SELECT s."id" FROM "SubEvent" s JOIN "Discipline" d ON d."id" = s."disciplineId" WHERE d."competitorKind"::text = 'TEAM')`,
  `DELETE FROM "Entry" WHERE "subEventId" IN (SELECT s."id" FROM "SubEvent" s JOIN "Discipline" d ON d."id" = s."disciplineId" WHERE d."competitorKind"::text = 'TEAM') OR "competitorId" IN (SELECT "id" FROM "Competitor" WHERE "type"::text = 'TEAM')`,
  `DELETE FROM "SubEvent" WHERE "id" IN (SELECT s."id" FROM "SubEvent" s JOIN "Discipline" d ON d."id" = s."disciplineId" WHERE d."competitorKind"::text = 'TEAM')`,
  `DELETE FROM "Competitor" WHERE "type"::text = 'TEAM'`,
  `DELETE FROM "Discipline" WHERE "competitorKind"::text = 'TEAM'`,
  `UPDATE "GroupScoringRule" SET "tiebreakers" = (SELECT jsonb_agg(c) FROM jsonb_array_elements("tiebreakers") c WHERE c #>> '{}' NOT IN ('RUBBER_RATIO', 'HEAD_TO_HEAD_RUBBER_RATIO')) WHERE "tiebreakers" ?| array['RUBBER_RATIO', 'HEAD_TO_HEAD_RUBBER_RATIO']`,
  'DROP TABLE "TeamRubber"',
  'DROP TABLE "TeamTieLineup"',
  'ALTER TABLE "Competitor" DROP CONSTRAINT "Competitor_type_matches_reference"',
  'ALTER TABLE "Competitor" DROP CONSTRAINT "Competitor_teamId_fkey"',
  'DROP INDEX "Competitor_teamId_key"',
  'ALTER TABLE "Competitor" DROP COLUMN "teamId"',
  'DROP TABLE "TeamMember"',
  'DROP TABLE "Team"',
  'ALTER TABLE "SubEvent" DROP COLUMN "teamFormat"',
  'ALTER TABLE "GroupStanding" DROP COLUMN "rubbersFor", DROP COLUMN "rubbersAgainst"',
  'ALTER TYPE "CompetitorType" RENAME TO "CompetitorType_old"',
  "CREATE TYPE \"CompetitorType\" AS ENUM ('PLAYER', 'PAIR')",
  'ALTER TABLE "Competitor" ALTER COLUMN "type" TYPE "CompetitorType" USING "type"::text::"CompetitorType"',
  'DROP TYPE "CompetitorType_old"',
  'ALTER TYPE "CompetitorKind" RENAME TO "CompetitorKind_old"',
  "CREATE TYPE \"CompetitorKind\" AS ENUM ('SINGLES', 'DOUBLES')",
  'ALTER TABLE "Discipline" ALTER COLUMN "competitorKind" TYPE "CompetitorKind" USING "competitorKind"::text::"CompetitorKind"',
  'ALTER TABLE "RankingList" ALTER COLUMN "competitorKind" TYPE "CompetitorKind" USING "competitorKind"::text::"CompetitorKind"',
  'ALTER TABLE "RankingPointsRule" ALTER COLUMN "competitorKind" TYPE "CompetitorKind" USING "competitorKind"::text::"CompetitorKind"',
  'DROP TYPE "CompetitorKind_old"',
  `ALTER TABLE "Competitor" ADD CONSTRAINT "Competitor_type_matches_reference" CHECK (("type" = 'PLAYER' AND "playerId" IS NOT NULL AND "pairId" IS NULL) OR ("type" = 'PAIR' AND "pairId" IS NOT NULL AND "playerId" IS NULL))`,
  `DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261203100000_add_team_events'`,
];

let rolledBack = false;
try {
  await db.$transaction(async (tx) => {
    for (const statement of statements) await tx.$executeRawUnsafe(statement);
    const oldTypes = await tx.$queryRawUnsafe(`SELECT typname FROM pg_type WHERE typname IN ('CompetitorType', 'CompetitorKind') ORDER BY typname`);
    const tables = await tx.$queryRawUnsafe(`SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_name IN ('Team', 'TeamMember', 'TeamTieLineup', 'TeamRubber')`);
    const migration = await tx.$queryRawUnsafe(`SELECT count(*) FROM "_prisma_migrations" WHERE "migration_name" = '20261203100000_add_team_events'`);
    if (oldTypes.length !== 2 || tables.length !== 0 || Number(migration[0].count) !== 0) throw new Error('Rollback verification inside transaction failed');
    const marker = new Error('INTENTIONAL_ROLLBACK_REHEARSAL');
    marker.name = 'RollbackRehearsal';
    throw marker;
  }, { maxWait: 10_000, timeout: 120_000 });
} catch (error) {
  if (error?.name !== 'RollbackRehearsal' || error.message !== 'INTENTIONAL_ROLLBACK_REHEARSAL') throw error;
  rolledBack = true;
}
if (!rolledBack) throw new Error('Transaction did not roll back');

const after = {
  teams: await count('SELECT count(*) FROM "Team"'),
  members: await count('SELECT count(*) FROM "TeamMember"'),
  lineups: await count('SELECT count(*) FROM "TeamTieLineup"'),
  rubbers: await count('SELECT count(*) FROM "TeamRubber"'),
  competitors: await count('SELECT count(*) FROM "Competitor" WHERE "type"::text = \'TEAM\''),
  disciplines: await count('SELECT count(*) FROM "Discipline" WHERE "competitorKind"::text = \'TEAM\''),
  subEvents: await count('SELECT count(*) FROM "SubEvent" WHERE "teamFormat" IS NOT NULL'),
  migration: await count('SELECT count(*) FROM "_prisma_migrations" WHERE "migration_name" = \'20261203100000_add_team_events\' AND finished_at IS NOT NULL'),
};
await db.$disconnect();
if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error(`Database differs after rollback: before=${JSON.stringify(before)} after=${JSON.stringify(after)}`);
console.log(`Rollback rehearsal PASS; transaction rolled back. Target=${target}; pre/post counts=${JSON.stringify(after)}`);
