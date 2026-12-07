// Rehearses the rollback of 20261207130400_add_schedule_forecast_columns on a localhost *_test database WITH real rows
// (a match with a duration override and finish time, a session table with a delay, preset and switch settings).
//   default : seed + rollback inside one transaction, verify, roll everything back (database unchanged).
//   --cycle : committed rollback, then `prisma migrate deploy` again, verify, remove the seed rows.
// Needs MIGRATE_CONFIRM_TARGET=<host:port/db> like the W7 rehearsal. The seed disables FK triggers (superuser, transaction-local).
import { execFileSync } from 'node:child_process';
import { createPrismaClient } from '../packages/db/dist/index.js';

const MIGRATION = '20261207130400_add_schedule_forecast_columns';
const raw = process.env.DATABASE_URL;
if (!raw) throw new Error('DATABASE_URL required');
const url = new URL(raw);
const dbName = decodeURIComponent(url.pathname.slice(1));
const target = `${url.hostname}:${url.port || '5432'}/${dbName}`;
if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || !dbName.endsWith('_test') || process.env.MIGRATE_CONFIRM_TARGET !== target) {
  throw new Error('Refusing rollback rehearsal: require confirmed localhost *_test database');
}
const cycle = process.argv.includes('--cycle');
const db = createPrismaClient({ connectionString: raw });
const num = async (client, query) => Number((await client.$queryRawUnsafe(query))[0].count);

const ID = { event: 'rehearse-v4b-event', match: 'rehearse-v4b-match', session: 'rehearse-v4b-session' };
const SEED = [
  `INSERT INTO "Event" ("id","slug","name","eventTypeId","startDate","endDate","timezone","updatedAt") VALUES ('${ID.event}','rehearse-v4b','Rehearsal','x','2026-12-07','2026-12-07','Asia/Bangkok',now())`,
  `INSERT INTO "Match" ("id","eventId","subEventId","drawId","roundId","orderInRound","matchNo","updatedAt","status","startedAt","finishedAt","estimatedMinutesOverride") VALUES ('${ID.match}','${ID.event}','x','x','x',1,1,now(),'LIVE',now(),now(),45)`,
  `INSERT INTO "EventSession" ("id","eventId","date","code","startTime","updatedAt") VALUES ('${ID.session}','${ID.event}','2026-12-07','R1',now(),now())`,
  `INSERT INTO "EventSessionTable" ("sessionId","tableId","order","delayMinutes") VALUES ('${ID.session}','rehearse-v4b-table',0,15)`,
  `INSERT INTO "AppSetting" ("key","value","updatedAt") VALUES ('schedule.liveForecast','true',now()),('schedule.sessionPreset.morning','"06:45"',now())`,
];
const CLEANUP = [
  `DELETE FROM "EventSessionTable" WHERE "sessionId" = '${ID.session}'`,
  `DELETE FROM "EventSession" WHERE "id" = '${ID.session}'`,
  `DELETE FROM "Match" WHERE "id" = '${ID.match}'`,
  `DELETE FROM "Event" WHERE "id" = '${ID.event}'`,
  `DELETE FROM "AppSetting" WHERE "key" IN ('schedule.liveForecast','schedule.sessionPreset.morning')`,
];
const ROLLBACK = [
  'ALTER TABLE "EventSessionTable" DROP CONSTRAINT "EventSessionTable_delay_check", DROP COLUMN "delayMinutes"',
  'ALTER TABLE "Match" DROP CONSTRAINT "Match_duration_override_check", DROP COLUMN "estimatedMinutesOverride", DROP COLUMN "finishedAt"',
  `DELETE FROM "AppSetting" WHERE "key" LIKE 'schedule.sessionPreset.%' OR "key" = 'schedule.liveForecast'`,
  `DELETE FROM "_prisma_migrations" WHERE "migration_name" = '${MIGRATION}'`,
];
const kept = (client) =>
  Promise.all([
    num(client, `SELECT count(*) FROM "Match" WHERE "id" = '${ID.match}' AND "status" = 'LIVE'`),
    num(client, `SELECT count(*) FROM "EventSessionTable" WHERE "sessionId" = '${ID.session}'`),
  ]);

async function seed(tx) {
  await tx.$executeRawUnsafe('SET LOCAL session_replication_role = replica');
  for (const sql of SEED) await tx.$executeRawUnsafe(sql);
}

async function assertRolledBack(tx) {
  const objects = await tx.$queryRawUnsafe(
    `SELECT 1 FROM information_schema.columns WHERE (table_name = 'Match' AND column_name IN ('finishedAt','estimatedMinutesOverride')) OR (table_name = 'EventSessionTable' AND column_name = 'delayMinutes')
     UNION ALL SELECT 1 FROM pg_constraint WHERE conname IN ('Match_duration_override_check','EventSessionTable_delay_check')`,
  );
  const migration = await num(tx, `SELECT count(*) FROM "_prisma_migrations" WHERE "migration_name" = '${MIGRATION}'`);
  const settings = await num(tx, `SELECT count(*) FROM "AppSetting" WHERE "key" LIKE 'schedule.sessionPreset.%' OR "key" = 'schedule.liveForecast'`);
  if (objects.length || migration || settings) throw new Error(`Rollback left objects behind: ${objects.length} objects, ${migration} migration rows, ${settings} settings`);
}

const applied = () => num(db, `SELECT count(*) FROM "_prisma_migrations" WHERE "migration_name" = '${MIGRATION}' AND finished_at IS NOT NULL`);
if ((await applied()) !== 1) throw new Error('Migration is not applied: deploy it first');
if ((await num(db, `SELECT count(*) FROM "Match" WHERE "id" = '${ID.match}'`)) !== 0) throw new Error('Leftover rehearsal rows: remove them first');

let rolledBack = false;
try {
  await db.$transaction(
    async (tx) => {
      await seed(tx);
      const check = await num(tx, `SELECT count(*) FROM "Match" WHERE "id" = '${ID.match}' AND "finishedAt" IS NOT NULL AND "estimatedMinutesOverride" = 45`);
      if (check !== 1) throw new Error('Seed failed: match columns missing');
      for (const sql of ROLLBACK) await tx.$executeRawUnsafe(sql);
      await assertRolledBack(tx);
      const [match, tables] = await kept(tx);
      if (match !== 1 || tables !== 1) throw new Error(`Saved data changed: match=${match} sessionTables=${tables}`);
      if (cycle) return;
      const marker = new Error('INTENTIONAL_ROLLBACK_REHEARSAL');
      marker.name = 'RollbackRehearsal';
      throw marker;
    },
    { maxWait: 10_000, timeout: 60_000 },
  );
} catch (error) {
  if (error?.name !== 'RollbackRehearsal') throw error;
  rolledBack = true;
}

if (!cycle) {
  if (!rolledBack) throw new Error('Transaction did not roll back');
  const left = await num(db, `SELECT count(*) FROM "Match" WHERE "id" = '${ID.match}'`);
  const migration = await applied();
  await db.$disconnect();
  if (left !== 0 || migration !== 1) throw new Error(`Database differs after rehearsal: seed=${left} migration=${migration}`);
  console.log(`Rollback rehearsal PASS (in-transaction, rows seeded, then rolled back). Target=${target}`);
} else {
  execFileSync('pnpm', ['--filter', '@kamito/db', 'exec', 'prisma', 'migrate', 'deploy'], { stdio: 'inherit', shell: true });
  const [match, tables] = await kept(db);
  const back = (await db.$queryRawUnsafe(`SELECT "finishedAt" IS NULL AS f, "estimatedMinutesOverride" IS NULL AS o FROM "Match" WHERE "id" = '${ID.match}'`))[0];
  const delay = Number((await db.$queryRawUnsafe(`SELECT "delayMinutes" AS d FROM "EventSessionTable" WHERE "sessionId" = '${ID.session}'`))[0]?.d);
  for (const sql of CLEANUP) await db.$executeRawUnsafe(sql);
  await db.$disconnect();
  if (match !== 1 || tables !== 1 || !back?.f || !back?.o || delay !== 0) throw new Error(`Redeploy check failed: match=${match} tables=${tables} back=${JSON.stringify(back)} delay=${delay}`);
  console.log(`Rollback cycle PASS (committed rollback with rows, redeploy, rows kept, new columns back to null/0). Target=${target}`);
}
