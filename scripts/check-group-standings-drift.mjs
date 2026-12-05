#!/usr/bin/env node
// READ-ONLY dry run. Recomputes every group with GroupStandingsService.compute and compares rank + qualified
// to the stored GroupStanding rows. Reports drift split into placed (frozen into MAIN) and unplaced groups.
// Never writes. Needs the packages and the API built:
//   pnpm --filter @kamito/competition-engine build && pnpm --filter @kamito/db build && pnpm --filter @kamito/api build
// Run: MIGRATE_CONFIRM_TARGET=host:port/db DATABASE_URL=... node scripts/check-group-standings-drift.mjs
// Exit code: 0 no drift, 1 drift found, 2 or 3 bad setup or unconfirmed target.
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describeDbTarget, isTargetConfirmed } from './print-db-target.mjs';

export function diffStandings(stored, fresh) {
  const byEntry = new Map(fresh.map((r) => [r.entryId, r]));
  const changes = [];
  for (const s of stored) {
    const f = byEntry.get(s.entryId);
    const before = { rank: s.rank, qualified: s.qualified };
    if (!f) changes.push({ entryId: s.entryId, stored: before, fresh: null });
    else if (f.rank !== s.rank || f.qualified !== s.qualified) changes.push({ entryId: s.entryId, stored: before, fresh: { rank: f.rank, qualified: f.qualified } });
  }
  return changes;
}

const load = (relative) => import(pathToFileURL(fileURLToPath(new URL(relative, import.meta.url))).href);

async function main() {
  if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
  const raw = process.env.DATABASE_URL;
  if (!raw) {
    console.error('DATABASE_URL is not set');
    process.exit(2);
  }
  const target = describeDbTarget(raw);
  console.log(`DB target: ${target.host}:${target.port}/${target.database} (user: ${target.user}, password hidden)`);
  if (!isTargetConfirmed(target, process.env.MIGRATE_CONFIRM_TARGET)) {
    console.error(`MIGRATE_CONFIRM_TARGET must equal "${target.confirmKey}" - refusing to connect`);
    process.exit(3);
  }
  const { createPrismaClient } = await load('../packages/db/dist/index.js');
  const { GroupStandingsService } = await load('../apps/api/dist/modules/groups/group-standings.service.js');
  const { isGroupPlaced } = await load('../apps/api/dist/modules/draws/groups-placed-guard.js');

  const prisma = createPrismaClient({ connectionString: raw });
  // Audit stub: this script only calls compute, which never writes audit rows.
  const service = new GroupStandingsService({ record: async () => {} });
  const report = { placed: [], unplaced: [], errors: [] };
  try {
    const groups = await prisma.group.findMany({
      include: { draw: { select: { id: true, subEventId: true } }, standings: { select: { entryId: true, rank: true, qualified: true } } },
      orderBy: { id: 'asc' },
    });
    for (const group of groups) {
      try {
        const { rows } = await service.compute(prisma, group.id);
        const changes = diffStandings(group.standings, rows);
        if (changes.length === 0) continue;
        const placed = await isGroupPlaced(prisma, group.draw.subEventId, group.id);
        (placed ? report.placed : report.unplaced).push({ groupId: group.id, drawId: group.draw.id, code: group.code, changes });
      } catch (error) {
        report.errors.push({ groupId: group.id, message: error instanceof Error ? error.message : String(error) });
      }
    }
    console.log(`Groups checked: ${groups.length}`);
    console.log(`Drift in placed groups: ${report.placed.length}; in unplaced groups: ${report.unplaced.length}; errors: ${report.errors.length}`);
    for (const [label, list] of [['PLACED', report.placed], ['UNPLACED', report.unplaced], ['ERROR', report.errors]]) {
      for (const item of list) console.log(`${label} ${JSON.stringify(item)}`);
    }
  } finally {
    await prisma.$disconnect();
  }
  process.exit(report.placed.length + report.unplaced.length + report.errors.length > 0 ? 1 : 0);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
