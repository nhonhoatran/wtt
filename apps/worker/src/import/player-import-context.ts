import type { Prisma, PrismaClient } from '@kamito/db';
import { normalizeCccd, type PlayerImportRawRow } from '@kamito/shared';
import { cccdHash, type IdentityKeys } from '@kamito/shared/player-identity-crypto';
import type { KnownIdentityHolder, OpenStint, PlayerImportContext } from './player-import-types.js';
import { loadPlayerIndex } from './player-lookup.js';

type Db = PrismaClient | Prisma.TransactionClient;

/** Database facts for a set of sheet rows (`excludeIds`: profiles this job already created, never match candidates): players by code/name, CCCD holders by hash, units and open unit stints. */
export async function loadPlayerImportContext(db: Db, rows: PlayerImportRawRow[], keys: IdentityKeys | null, today: Date, excludeIds: string[] = []): Promise<PlayerImportContext> {
  const hashes = new Set<string>();
  if (keys) {
    for (const row of rows) {
      const digits = normalizeCccd(row.cccd);
      if (digits) hashes.add(cccdHash(digits, keys.hmacKey));
    }
  }
  const holderRows = hashes.size
    ? await db.playerIdentity.findMany({ where: { cccdHash: { in: [...hashes] } }, select: { cccdHash: true, playerId: true, player: { select: { code: true, normalizedName: true } } } })
    : [];
  const identityByHash = new Map<string, KnownIdentityHolder>(
    holderRows.map((row) => [row.cccdHash, { playerId: row.playerId, code: row.player.code, normalizedName: row.player.normalizedName }]),
  );

  const wanted = [
    ...rows.map((row) => ({ code: row.playerCode?.trim() || null, fullName: row.fullName ?? '' })),
    ...[...identityByHash.values()].map((holder) => ({ code: holder.code, fullName: '' })),
  ];
  const index = await loadPlayerIndex(db, wanted, excludeIds);
  const playerIds = [...index.byCode.values()].map((player) => player.id);

  const identities = playerIds.length ? await db.playerIdentity.findMany({ where: { playerId: { in: playerIds } }, select: { playerId: true } }) : [];
  const stints = playerIds.length
    ? await db.playerUnitHistory.findMany({ where: { playerId: { in: playerIds }, toDate: null }, select: { playerId: true, unitId: true, unit: { select: { name: true } } } })
    : [];
  const units = await db.unit.findMany({ select: { id: true, code: true, isActive: true } });
  return {
    keys,
    index,
    today,
    identityByHash,
    playersWithIdentity: new Set(identities.map((row) => row.playerId)),
    unitsByCode: new Map(units.filter((unit) => unit.isActive).map((unit) => [unit.code.toUpperCase(), unit.id])),
    inactiveUnitCodes: new Set(units.filter((unit) => !unit.isActive).map((unit) => unit.code.toUpperCase())),
    openStints: new Map<string, OpenStint>(stints.map((stint) => [stint.playerId, { unitId: stint.unitId, unitName: stint.unit.name }])),
  };
}
