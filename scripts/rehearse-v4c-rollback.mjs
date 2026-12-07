// Rehearses the rollback of 20261207130300_add_live_point_scoring on a localhost *_test database WITH real rows
// (one POINT-mode event, a match, its saved games and a point log incl. UNDO/SET rows).
//   default : seed + rollback inside one transaction, verify, roll everything back (database unchanged).
//   --cycle : committed rollback, then `prisma migrate deploy` again, verify, remove the seed rows.
// Needs MIGRATE_CONFIRM_TARGET=<host:port/db> like the W7 rehearsal. The seed disables FK triggers (superuser, transaction-local).
import { execFileSync } from 'node:child_process';
import { createPrismaClient } from '../packages/db/dist/index.js';

const MIGRATION = '20261207130300_add_live_point_scoring';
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

const ID = { event: 'rehearse-v4c-event', match: 'rehearse-v4c-match' };
const SEED = [
  `INSERT INTO "Event" ("id","slug","name","eventTypeId","startDate","endDate","timezone","updatedAt","liveScoringMode") VALUES ('${ID.event}','rehearse-v4c','Rehearsal','x','2026-12-07','2026-12-07','Asia/Bangkok',now(),'POINT')`,
  `INSERT INTO "Match" ("id","eventId","subEventId","drawId","roundId","orderInRound","matchNo","updatedAt") VALUES ('${ID.match}','${ID.event}','x','x','x',1,1,now())`,
  `INSERT INTO "Game" ("id","matchId","number","score1","score2") VALUES ('rehearse-v4c-g1','${ID.match}',1,11,9),('rehearse-v4c-g2','${ID.match}',2,7,11)`,
  `INSERT INTO "MatchPoint" ("id","matchId","seq","gameNo","kind","side","clientKey") VALUES ('rp1','${ID.match}',1,1,'POINT',1,'k1'),('rp2','${ID.match}',2,1,'POINT',2,'k2')`,
  `INSERT INTO "MatchPoint" ("id","matchId","seq","gameNo","kind","targetSeq","clientKey") VALUES ('rp3','${ID.match}',3,1,'UNDO',2,'k3')`,
  `UPDATE "MatchPoint" SET "undoneAt" = now() WHERE "id" = 'rp2'`,
  `INSERT INTO "MatchPoint" ("id","matchId","seq","gameNo","kind","score1","score2","clientKey","createdById") VALUES ('rp4','${ID.match}',4,2,'SET',3,3,'desk:rehearse','u1')`,
];
const ROLLBACK = [
  'ALTER TABLE "MatchPoint" DROP CONSTRAINT "MatchPoint_shape_check"',
  'ALTER TABLE "MatchPoint" DROP CONSTRAINT "MatchPoint_seq_check"',
  'DROP TABLE "MatchPoint"',
  'DROP TYPE "MatchPointKind"',
  'ALTER TABLE "Event" DROP COLUMN "liveScoringMode"',
  'DROP TYPE "LiveScoringMode"',
  `DELETE FROM "_prisma_migrations" WHERE "migration_name" = '${MIGRATION}'`,
];
const matchRows = (client) =>
  Promise.all([num(client, `SELECT count(*) FROM "Match" WHERE "id" = '${ID.match}'`), num(client, `SELECT count(*) FROM "Game" WHERE "matchId" = '${ID.match}'`)]);

async function seed(tx) {
  await tx.$executeRawUnsafe('SET LOCAL session_replication_role = replica');
  for (const sql of SEED) await tx.$executeRawUnsafe(sql);
}

async function assertRolledBack(tx) {
  const objects = await tx.$queryRawUnsafe(
    `SELECT 1 FROM pg_type WHERE typname IN ('MatchPointKind','LiveScoringMode') UNION ALL SELECT 1 FROM information_schema.tables WHERE table_name = 'MatchPoint' UNION ALL SELECT 1 FROM information_schema.columns WHERE table_name = 'Event' AND column_name = 'liveScoringMode'`,
  );
  const migration = await num(tx, `SELECT count(*) FROM "_prisma_migrations" WHERE "migration_name" = '${MIGRATION}'`);
  if (objects.length || migration) throw new Error(`Rollback left objects behind: ${objects.length} objects, ${migration} migration rows`);
}

const applied = () => num(db, `SELECT count(*) FROM "_prisma_migrations" WHERE "migration_name" = '${MIGRATION}' AND finished_at IS NOT NULL`);
if ((await applied()) !== 1) throw new Error('Migration is not applied: deploy it first');
if ((await num(db, `SELECT count(*) FROM "Match" WHERE "id" = '${ID.match}'`)) !== 0) throw new Error('Leftover rehearsal rows: remove them first');

let rolledBack = false;
try {
  await db.$transaction(
    async (tx) => {
      await seed(tx);
      const points = await num(tx, `SELECT count(*) FROM "MatchPoint" WHERE "matchId" = '${ID.match}'`);
      if (points !== 4) throw new Error(`Seed failed: ${points} point rows`);
      for (const sql of ROLLBACK) await tx.$executeRawUnsafe(sql);
      await assertRolledBack(tx);
      const [match, games] = await matchRows(tx);
      if (match !== 1 || games !== 2) throw new Error(`Saved match data changed: match=${match} games=${games}`);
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
  const [match, games] = await matchRows(db);
  const points = await num(db, 'SELECT count(*) FROM "MatchPoint"');
  const mode = (await db.$queryRawUnsafe(`SELECT "liveScoringMode"::text AS m FROM "Event" WHERE "id" = '${ID.event}'`))[0]?.m;
  await db.$executeRawUnsafe(`DELETE FROM "Event" WHERE "id" = '${ID.event}'`);
  await db.$executeRawUnsafe(`DELETE FROM "Match" WHERE "id" = '${ID.match}'`);
  await db.$disconnect();
  if (match !== 1 || games !== 2 || points !== 0 || mode !== 'GAME') throw new Error(`Redeploy check failed: match=${match} games=${games} points=${points} mode=${mode}`);
  console.log(`Rollback cycle PASS (committed rollback with rows, redeploy, saved games kept, event back to GAME, point log empty). Target=${target}`);
}
