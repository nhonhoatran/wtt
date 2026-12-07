import { allocatePlayerIdentity, type PlayerCodeFormat, type Prisma } from '@kamito/db';
import { encryptCccd, type IdentityKeys } from '@kamito/shared/player-identity-crypto';
import type { PlayerWritePlan } from './player-import-types.js';

type Tx = Prisma.TransactionClient;

export interface WriteSettings {
  codeFormat: PlayerCodeFormat;
  countryCode: string;
  keys: IdentityKeys | null;
  actorId: string;
  /** YYYY-MM-DD in the default timezone: start of a new unit stint. */
  todayDate: string;
}

export interface WriteResult {
  playerId: string;
  slug: string;
  created: boolean;
  /** Names of the fields filled (never values: phone, email, birth date and CCCD stay out of audit rows). */
  filled: string[];
}

const asDate = (value: string) => new Date(`${value}T00:00:00.000Z`);

async function storeIdentity(tx: Tx, playerId: string, plan: PlayerWritePlan, settings: WriteSettings): Promise<void> {
  if (!plan.cccd || !plan.cccdHash || !settings.keys) return;
  const enc = encryptCccd(plan.cccd, playerId, settings.keys);
  await tx.playerIdentity.create({
    data: { playerId, cccdCiphertext: new Uint8Array(enc.ciphertext), cccdKeyVersion: enc.keyVersion, cccdHash: plan.cccdHash, cccdLast4: plan.cccd.slice(-4), updatedById: settings.actorId },
  });
}

async function openStintIfNone(tx: Tx, playerId: string, unitId: string | null, todayDate: string): Promise<boolean> {
  if (!unitId) return false;
  if (await tx.playerUnitHistory.findFirst({ where: { playerId, toDate: null }, select: { id: true } })) return false;
  await tx.playerUnitHistory.create({ data: { playerId, unitId, fromDate: asDate(todayDate) } });
  return true;
}

/** Creates a profile (never public: an import is registration data, not consent evidence). */
export async function createPlayer(tx: Tx, plan: PlayerWritePlan, settings: WriteSettings): Promise<WriteResult> {
  const identity = await allocatePlayerIdentity(tx, { fullName: plan.fullName }, settings.codeFormat);
  const player = await tx.player.create({
    data: {
      ...identity,
      gender: plan.gender,
      birthDate: asDate(plan.birthDate),
      birthYear: plan.birthYear,
      phone: plan.phone,
      email: plan.email,
      countryCode: settings.countryCode,
      isPublicProfile: false,
      noindex: true,
    },
    select: { id: true, slug: true },
  });
  await storeIdentity(tx, player.id, plan, settings);
  await openStintIfNone(tx, player.id, plan.unitId, settings.todayDate);
  const filled = ['birthDate', ...(plan.phone ? ['phone'] : []), ...(plan.email ? ['email'] : []), ...(plan.cccd ? ['identity'] : []), ...(plan.unitId ? ['unit'] : [])];
  return { playerId: player.id, slug: player.slug, created: true, filled };
}

/** Fill-blanks update of a linked profile, decided against the row as locked now; returns null when it was merged meanwhile. */
export async function fillPlayer(tx: Tx, plan: PlayerWritePlan, settings: WriteSettings): Promise<WriteResult | null> {
  const playerId = plan.playerId!;
  const fresh = await tx.player.findUniqueOrThrow({ where: { id: playerId }, select: { id: true, slug: true, birthDate: true, birthYear: true, phone: true, email: true, mergedIntoId: true } });
  if (fresh.mergedIntoId) return null;
  const data: Prisma.PlayerUncheckedUpdateInput = {};
  const filled: string[] = [];
  if (!fresh.birthDate) {
    data.birthDate = asDate(plan.birthDate);
    if (fresh.birthYear === null) data.birthYear = plan.birthYear;
    filled.push('birthDate');
  }
  if (!fresh.phone && plan.phone) {
    data.phone = plan.phone;
    filled.push('phone');
  }
  if (!fresh.email && plan.email) {
    data.email = plan.email;
    filled.push('email');
  }
  if (filled.length) await tx.player.update({ where: { id: playerId }, data });
  if (plan.cccd && !(await tx.playerIdentity.count({ where: { playerId } }))) {
    await storeIdentity(tx, playerId, plan, settings);
    filled.push('identity');
  }
  if (await openStintIfNone(tx, playerId, plan.unitId, settings.todayDate)) filled.push('unit');
  return { playerId, slug: fresh.slug, created: false, filled };
}
