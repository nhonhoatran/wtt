// Rehearses the rollback of 20261207130100_add_memberships on a localhost *_test DB.
// Default: seeds PAID + WAIVED rows, checks the CHECKs, runs the rollback in ONE transaction, verifies, rolls it back.
// With --apply: commits the rollback for real (then `prisma migrate deploy` re-applies the migration).
import { createPrismaClient } from '../packages/db/dist/index.js';

const MIGRATION = '20261207130100_add_memberships';
const raw = process.env.DATABASE_URL;
if (!raw) throw new Error('DATABASE_URL required');
const url = new URL(raw);
const dbName = decodeURIComponent(url.pathname.slice(1));
const target = `${url.hostname}:${url.port || '5432'}/${dbName}`;
if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || !dbName.endsWith('_test') || process.env.MIGRATE_CONFIRM_TARGET !== target) {
  throw new Error('Refusing rollback rehearsal: require confirmed localhost *_test database');
}
// ROLLBACK NOTE (L5): the rollback also deletes 'payment.memoPrefix'. Registration codes issued while a non-KMT prefix
// was set keep that prefix in their stored value; after the rollback the matcher reads KMT only, so such codes
// stop matching in "search by code". Reset the prefix to KMT before rolling back, or re-issue those codes.
const apply = process.argv.includes('--apply');
const db = createPrismaClient({ connectionString: raw });
const count = async (q, c = db) => Number((await c.$queryRawUnsafe(q))[0].count);

const statements = [
  'DROP TABLE "Membership"',
  'DROP TYPE "MembershipStatus"',
  `DELETE FROM "AppSetting" WHERE "key" IN ('membership.feeVnd', 'membership.requiredForEntry', 'payment.memoPrefix')`,
  `DELETE FROM "_prisma_migrations" WHERE "migration_name" = '${MIGRATION}'`,
];
const snapshot = async () => ({
  players: await count('SELECT count(*) FROM "Player"'),
  settings: await count('SELECT count(*) FROM "AppSetting"'),
  migration: await count(`SELECT count(*) FROM "_prisma_migrations" WHERE "migration_name" = '${MIGRATION}' AND finished_at IS NOT NULL`),
});
const before = await snapshot();
if (before.migration !== 1) throw new Error(`Migration not applied: ${JSON.stringify(before)}`);

const insert = (tx, id, year, status, extra) =>
  tx.$executeRawUnsafe(
    `INSERT INTO "Membership" ("id","playerId","year","status","amountVnd","updatedAt"${extra.cols}) VALUES ('${id}','v3b-rehearse',${year},'${status}'::"MembershipStatus",100000,now()${extra.vals})`,
  );
const rejects = async (tx, label, run) => {
  await tx.$executeRawUnsafe('SAVEPOINT chk');
  let rejected = false;
  try {
    await run();
  } catch {
    rejected = true;
    await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT chk');
  }
  if (!rejected) throw new Error(`CHECK did not reject: ${label}`);
};

let rolledBack = false;
try {
  await db.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe(
        `INSERT INTO "Player" ("id","code","slug","fullName","gender","countryCode","normalizedName","updatedAt") VALUES ('v3b-rehearse','V3B-REH','v3b-rehearse','Rehearse','MALE','VN','rehearse',now())`,
      );
      await insert(tx, 'v3b-m-paid', 2026, 'PAID', { cols: ',"paidAt","confirmedById","paymentCode"', vals: ",now(),'admin','KMTHVREH23'" });
      await insert(tx, 'v3b-m-waived', 2027, 'WAIVED', { cols: ',"confirmedById","note"', vals: ",'admin','doi tuyen'" });
      await insert(tx, 'v3b-m-pending', 2028, 'PENDING', { cols: '', vals: '' });
      await rejects(tx, 'PAID without paidAt', () => insert(tx, 'v3b-bad1', 2029, 'PAID', { cols: ',"confirmedById"', vals: ",'admin'" }));
      await rejects(tx, 'WAIVED without note', () => insert(tx, 'v3b-bad2', 2029, 'WAIVED', { cols: ',"confirmedById"', vals: ",'admin'" }));
      await rejects(tx, 'amount above the 50,000,000 cap', () => tx.$executeRawUnsafe(`INSERT INTO "Membership" ("id","playerId","year","status","amountVnd","updatedAt") VALUES ('v3b-bad3','v3b-rehearse',2029,'PENDING'::"MembershipStatus",60000000,now())`));
      await rejects(tx, 'PAID without confirmedById', () => insert(tx, 'v3b-bad4', 2029, 'PAID', { cols: ',"paidAt"', vals: ',now()' }));
      await rejects(tx, 'WAIVED without confirmedById', () => insert(tx, 'v3b-bad5', 2029, 'WAIVED', { cols: ',"note"', vals: ",'doi tuyen'" }));
      await rejects(tx, 'PENDING with paidAt', () => insert(tx, 'v3b-bad6', 2029, 'PENDING', { cols: ',"paidAt"', vals: ',now()' }));
      await rejects(tx, 'year out of range', () => insert(tx, 'v3b-bad3', 1999, 'PENDING', { cols: '', vals: '' }));
      await rejects(tx, 'duplicate (player, year)', () => insert(tx, 'v3b-bad4', 2026, 'PENDING', { cols: '', vals: '' }));
      await tx.$executeRawUnsafe(`INSERT INTO "AppSetting" ("key","value","updatedAt") VALUES ('membership.feeVnd','100000'::jsonb,now()) ON CONFLICT ("key") DO NOTHING`);
      for (const s of statements) await tx.$executeRawUnsafe(s);
      const [l] = await tx.$queryRawUnsafe(
        `SELECT (SELECT count(*) FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = 'Membership')::int AS t, (SELECT count(*) FROM pg_type WHERE typname = 'MembershipStatus')::int AS e, (SELECT count(*) FROM "AppSetting" WHERE "key" = 'membership.feeVnd')::int AS s`,
      );
      if (l.t || l.e || l.s) throw new Error(`Rollback verification failed: ${JSON.stringify(l)}`);
      if (!apply) {
        const marker = new Error('INTENTIONAL_ROLLBACK_REHEARSAL');
        marker.name = 'RollbackRehearsal';
        throw marker;
      }
      await tx.$executeRawUnsafe(`DELETE FROM "Player" WHERE "id" = 'v3b-rehearse'`);
    },
    { maxWait: 10_000, timeout: 120_000 },
  );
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
