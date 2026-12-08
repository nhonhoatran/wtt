import { existsSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { afterAll, beforeAll, it } from 'vitest';
import { AuthTestKit } from '../support/auth-test-kit.js';
import { cleanupRankingWorld } from '../support/ranking-test-kit.js';
import type { UnitTableWorldFile } from './ranking-unit-table.seed.js';

let kit: AuthTestKit;
beforeAll(async () => {
  kit = await AuthTestKit.start();
}, 60_000);
afterAll(async () => {
  await kit?.close();
});

it('removes the seeded unit table lists, units and the world file', async () => {
  const target = process.env.E2E_UNIT_TABLE_FILE;
  if (!target) throw new Error('E2E_UNIT_TABLE_FILE is required');
  if (!existsSync(target)) return;
  const file = JSON.parse(await readFile(target, 'utf8')) as UnitTableWorldFile;
  await cleanupRankingWorld(kit, file.worlds);
  await kit.prisma.unit.deleteMany({ where: { id: { in: file.unitIds } } });
  await rm(target, { force: true });
}, 60_000);
