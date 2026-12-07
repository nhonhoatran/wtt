// Rehearses the rollback of 20261207130000_add_player_identity_and_player_imports on a localhost *_test DB.
// Default: seeds a PLAYERS job + identity row, runs the rollback in ONE transaction, verifies, rolls it back.
// With --apply: commits the rollback for real (then `prisma migrate deploy` re-applies the migration).
import { createPrismaClient } from '../packages/db/dist/index.js';

const MIGRATION = '20261207130000_add_player_identity_and_player_imports';
const raw = process.env.DATABASE_URL;
if (!raw) throw new Error('DATABASE_URL required');
const url = new URL(raw);
const dbName = decodeURIComponent(url.pathname.slice(1));
const target = `${url.hostname}:${url.port || '5432'}/${dbName}`;
if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || !dbName.endsWith('_test') || process.env.MIGRATE_CONFIRM_TARGET !== target) {
  throw new Error('Refusing rollback rehearsal: require confirmed localhost *_test database');
}
const apply = process.argv.includes('--apply');
const db = createPrismaClient({ connectionString: raw });
const count = async (q, c = db) => Number((await c.$queryRawUnsafe(q))[0].count);

const statements = [
  `DELETE FROM "ImportJob" WHERE "kind"::text = 'PLAYERS'`,
  'ALTER TABLE "ImportJob" DROP CONSTRAINT "ImportJob_kind_event_check"',
  'ALTER TABLE "ImportJob" ALTER COLUMN "eventId" SET NOT NULL',
  'ALTER TABLE "ImportJob" DROP COLUMN "kind"',
  'DROP TYPE "ImportKind"',
  'DROP TABLE "PlayerIdentity"',
  `DELETE FROM "_prisma_migrations" WHERE "migration_name" = '${MIGRATION}'`,
];
const snapshot = async () => ({
  jobs: await count('SELECT count(*) FROM "ImportJob"'),
  rows: await count('SELECT count(*) FROM "ImportRow"'),
  players: await count('SELECT count(*) FROM "Player"'),
  migration: await count(`SELECT count(*) FROM "_prisma_migrations" WHERE "migration_name" = '${MIGRATION}' AND finished_at IS NOT NULL`),
});
const before = await snapshot();
if (before.migration !== 1) throw new Error(`Migration not applied: ${JSON.stringify(before)}`);

let rolledBack = false;
try {
  await db.$transaction(async (tx) => {
    // Seed one PLAYERS job (+row) and one identity row; ENTRIES data must survive untouched.
    await tx.$executeRawUnsafe(`INSERT INTO "Player" ("id","code","slug","fullName","gender","countryCode","normalizedName","updatedAt") VALUES ('v3a-rehearse','V3A-REH','v3a-rehearse','Rehearse','MALE','VN','rehearse',now())`);
    await tx.$executeRawUnsafe(`INSERT INTO "PlayerIdentity" ("playerId","cccdCiphertext","cccdKeyVersion","cccdHash","cccdLast4","updatedAt") VALUES ('v3a-rehearse','\\x00',1,'${'a'.repeat(64)}','1234',now())`);
    await tx.$executeRawUnsafe(`INSERT INTO "ImportJob" ("id","kind","fileKey","createdById","updatedAt") VALUES ('v3a-rehearse-job','PLAYERS','v3a-rehearse-key','u',now())`);
    await tx.$executeRawUnsafe(`INSERT INTO "ImportRow" ("importJobId","rowNo","status","plannedAction","data") VALUES ('v3a-rehearse-job',1,'VALID','CREATE_PLAYER','{}')`);
    await tx.$executeRawUnsafe('SAVEPOINT chk');
    let rejected = false;
    try {
      await tx.$executeRawUnsafe(`INSERT INTO "ImportJob" ("id","kind","fileKey","createdById","updatedAt") VALUES ('v3a-bad','ENTRIES','v3a-bad-key','u',now())`);
    } catch {
      rejected = true;
      await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT chk');
    }
    if (!rejected) throw new Error('CHECK ImportJob_kind_event_check did not reject ENTRIES without eventId');
    for (const s of statements) await tx.$executeRawUnsafe(s);
    const [l] = await tx.$queryRawUnsafe(`SELECT (SELECT count(*) FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = 'PlayerIdentity')::int AS t, (SELECT count(*) FROM pg_type WHERE typname = 'ImportKind')::int AS e, (SELECT count(*) FROM information_schema.columns WHERE table_name = 'ImportJob' AND column_name = 'kind')::int AS c, (SELECT is_nullable FROM information_schema.columns WHERE table_name = 'ImportJob' AND column_name = 'eventId') AS n`);
    if (l.t || l.e || l.c || l.n !== 'NO') throw new Error(`Rollback verification failed: ${JSON.stringify(l)}`);
    if (!apply) {
      const marker = new Error('INTENTIONAL_ROLLBACK_REHEARSAL');
      marker.name = 'RollbackRehearsal';
      throw marker;
    }
    // --apply: drop the seeded player so only the schema is reverted.
    await tx.$executeRawUnsafe(`DELETE FROM "Player" WHERE "id" = 'v3a-rehearse'`);
  }, { maxWait: 10_000, timeout: 120_000 });
  if (apply) console.log('Rollback APPLIED; run prisma migrate deploy to redeploy.');
} catch (error) {
  if (error?.name !== 'RollbackRehearsal') throw error;
  rolledBack = true;
}
if (!apply) {
  if (!rolledBack) throw new Error('Transaction did not roll back');
  const after = await snapshot();
  await db.$disconnect();
  if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error(`DB differs after rehearsal: ${JSON.stringify({ before, after })}`);
  console.log(`Rollback rehearsal PASS; transaction rolled back. Target=${target}; counts=${JSON.stringify(after)}`);
} else await db.$disconnect();
