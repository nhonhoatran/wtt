import { existsSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { afterAll, beforeAll, it } from 'vitest';
import { AuthTestKit } from '../support/auth-test-kit.js';
import { cleanupRankingWorld } from '../support/ranking-test-kit.js';
import type { EloWorldFile } from './ranking-elo.seed.js';

let kit: AuthTestKit;
beforeAll(async () => {
  kit = await AuthTestKit.start();
}, 60_000);
afterAll(async () => {
  await kit?.close();
});

it('removes the seeded ELO and placement lists and the world file', async () => {
  const target = process.env.E2E_ELO_FILE;
  if (!target) throw new Error('E2E_ELO_FILE is required');
  if (!existsSync(target)) return;
  const file = JSON.parse(await readFile(target, 'utf8')) as EloWorldFile;
  await cleanupRankingWorld(kit, file.worlds);
  await rm(target, { force: true });
}, 60_000);
