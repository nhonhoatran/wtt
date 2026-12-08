import { mkdtemp, rm } from 'node:fs/promises';
import { randomBytes, randomInt } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LocalObjectStorage } from '@kamito/shared/object-storage';
import { parseIdentityKeys } from '@kamito/shared/player-identity-crypto';
import { AuthTestKit, type CreateTestUserOptions } from './auth-test-kit.js';
import { loadImportProcessors, storeJob, type ImportDeps, type WorkerImportModules } from './import-test-kit.js';
import { buildPlayersXlsx, type PlayerSheetRow } from './player-import-kit.js';
import { cleanupUnits, unitWorld } from './unit-fixtures.js';

export const API = '/api/v1/admin';
export const IMPORT_ENV = { IMPORT_MAX_FILE_BYTES: 5 * 1024 * 1024, IMPORT_MAX_UNZIPPED_BYTES: 50 * 1024 * 1024, IMPORT_MAX_ROWS: 5000 };
const KEY_ENV = { PLAYER_IDENTITY_ENC_KEYS: `1:${randomBytes(32).toString('base64')}`, PLAYER_IDENTITY_HMAC_KEY: randomBytes(32).toString('base64') };

/** Random plausible 12-digit CCCD (never starts with 000, so it passes the fake-number check). */
export const randomCccd = () => `${randomInt(1, 10)}${Array.from({ length: 11 }, () => randomInt(0, 10)).join('')}`;

/** Shared fixture of the player-import e2e specs: real API app, throwaway identity keys, local file storage, worker processors. */
export async function startPlayerImportWorld() {
  const tuning: { commitBatchSize?: number } = {};
  const saved: Record<string, string | undefined> = {};
  for (const key of Object.keys(KEY_ENV)) saved[key] = process.env[key];
  Object.assign(process.env, KEY_ENV);
  const kit = await AuthTestKit.start();
  const adminUser = await kit.createUser({ role: 'ADMIN' });
  const admin = await kit.signIn(adminUser);
  await kit.write('post', '/api/v1/auth/step-up', admin, { password: adminUser.password }).expect(200);
  const dir = await mkdtemp(path.join(tmpdir(), 'kamito-player-import-'));
  const storage = new LocalObjectStorage(dir);
  const worker: WorkerImportModules = await loadImportProcessors();
  const keys = parseIdentityKeys(KEY_ENV)!;
  const tag = randomBytes(3).toString('hex').toUpperCase();
  const jobIds: string[] = [];
  const prisma = () => kit.prisma;
  const deps = (identityKeys: ImportDeps['identityKeys'] = keys): ImportDeps => ({ prisma: prisma(), storage, env: IMPORT_ENV, identityKeys, commitBatchSize: tuning.commitBatchSize });
  const world = {
    tuning, kit, admin, adminId: adminUser.id, storage, worker, keys, tag, jobIds, unitWorld: unitWorld(), prisma, deps,
    signInAs: async (role: NonNullable<CreateTestUserOptions['role']>) => kit.signIn(await kit.createUser({ role })),
    name: (label: string) => `Hồ sơ ${label} ${tag}`,
    stage: async (rows: PlayerSheetRow[], headers?: string[]) => {
      const id = await storeJob(prisma(), storage, { eventId: null, kind: 'PLAYERS', createdById: adminUser.id, bytes: await buildPlayersXlsx(rows, headers) });
      jobIds.push(id);
      return id;
    },
    commit: async (id: string, identityKeys?: ImportDeps['identityKeys']) => {
      await prisma().importJob.update({ where: { id }, data: { status: 'COMMITTING' } });
      return worker.commitImport(deps(identityKeys), id);
    },
    rowsOf: async (id: string) => await prisma().importRow.findMany({ where: { importJobId: id }, orderBy: { rowNo: 'asc' } }),
    close: async () => {
      const players = await prisma().player.findMany({ where: { fullName: { contains: tag } }, select: { id: true } });
      await prisma().auditLog.deleteMany({ where: { entityId: { in: [...jobIds, ...players.map((p) => p.id)] } } });
      await prisma().importJob.deleteMany({ where: { id: { in: jobIds } } });
      await prisma().player.deleteMany({ where: { id: { in: players.map((p) => p.id) } } });
      await cleanupUnits(kit, world.unitWorld);
      await kit.close();
      await rm(dir, { recursive: true, force: true });
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    },
  };
  return world;
}
