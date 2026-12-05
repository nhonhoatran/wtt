import { randomUUID } from 'node:crypto';
import type { UnitBrief, UnitKind } from '@kamito/shared';
import type { AuthTestKit } from './auth-test-kit.js';
import { API } from './entries-fixtures.js';

export interface UnitWorld {
  tag: string;
  unitIds: string[];
}

export const unitWorld = (): UnitWorld => ({ tag: randomUUID().slice(0, 6).toUpperCase(), unitIds: [] });

/** Creates a unit through the admin API; it is removed by `cleanupUnits`. */
export async function createUnit(kit: AuthTestKit, cookie: string, world: UnitWorld, label: string, kind: UnitKind = 'PROVINCE'): Promise<UnitBrief> {
  const res = await kit.write('post', `${API}/units`, cookie, { code: `${label}-${world.tag}`, name: `Đơn vị ${label} ${world.tag}`, kind });
  if (res.status !== 201) throw new Error(`unit create failed: ${res.status} ${JSON.stringify(res.body)}`);
  world.unitIds.push(res.body.data.id);
  return res.body.data;
}

export async function addStint(kit: AuthTestKit, cookie: string, playerId: string, unitId: string, fromDate: string) {
  const res = await kit.write('post', `${API}/players/${playerId}/units`, cookie, { unitId, fromDate });
  if (res.status !== 201 && res.status !== 200) throw new Error(`stint failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data as { id: string };
}

/** Call after the players, entries and teams of the spec are gone: stints cascade with players, entries/teams restrict. */
export async function cleanupUnits(kit: AuthTestKit, world: UnitWorld): Promise<void> {
  await kit.prisma.playerUnitHistory.deleteMany({ where: { unitId: { in: world.unitIds } } });
  await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: world.unitIds } } });
  await kit.prisma.unit.deleteMany({ where: { id: { in: world.unitIds } } });
}
