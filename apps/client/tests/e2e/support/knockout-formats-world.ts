import { randomUUID } from 'node:crypto';
import { REVALIDATE_SECRET_HEADER, publicCacheTags as tags } from '@kamito/shared';
import type { ContentWorld } from './content-fixture';
import { expect } from './fixtures';

const ADMIN = '/api/v1/admin';
const SUB_CODE = 'MS';
const PLAYERS = 9;

export interface KnockoutWorld {
  slug: string;
  code: string;
  /** Group matches in play order; `lowerSlotSide` is the side of the better slot, so playing it gives a strict order. */
  groupMatches: () => Promise<{ id: string; group: string; lowerSlotSide: 1 | 2 }[]>;
  /** Confirms a match with a straight win for `side` (1 or 2). */
  win: (matchId: string, side: 1 | 2) => Promise<void>;
  /** Seats the qualifiers of the groups in the MAIN draw. */
  place: () => Promise<void>;
  /** The knockout match of a round code (SF, F, 3P) with its sides, by order. */
  knockout: (code: string) => Promise<{ id: string; matchNo: number; side1EntryId: string | null; side2EntryId: string | null; winnerSide: number | null }[]>;
  cleanup: () => Promise<void>;
}

/**
 * A published GROUP_KNOCKOUT event built through the real admin API: 3 groups of 3, 1 advances per group plus the
 * best runner-up (4 in the MAIN draw: two semifinals, a final and a third-place match). Only data it created is removed.
 */
export async function createKnockoutWorld(cms: ContentWorld, cookie: string): Promise<KnockoutWorld> {
  const db = cms.db;
  const api = process.env.API_INTERNAL_URL!.replace(/\/+$/, '') + ADMIN;
  const origin = new URL(process.env.ADMIN_PUBLIC_URL!).origin;
  const call = async (method: 'GET' | 'POST', path: string, body?: object) => {
    const response = await fetch(api + path, { method, headers: { Cookie: cookie, Origin: origin, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    // Admin API payloads are read field by field below; `any` avoids repeating every response type here.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const json = (await response.json().catch(() => null)) as { data?: any; error?: unknown } | null;
    return { status: response.status, data: json?.data, error: json?.error };
  };
  const ok = async (method: 'GET' | 'POST', path: string, body?: object, status = 200) => {
    const res = await call(method, path, body);
    expect(res.status, `${method} ${path}: ${JSON.stringify(res.error)}`).toBe(status);
    return res.data;
  };
  const created = { eventId: '', ruleId: '', playerIds: [] as string[], competitorIds: [] as string[] };
  const cleanup = async () => {
    const subEvents = await db.subEvent.findMany({ where: { eventId: created.eventId }, select: { id: true } });
    const draws = await db.draw.findMany({ where: { subEventId: { in: subEvents.map((s) => s.id) } }, select: { id: true, groups: { select: { id: true } } } });
    const matches = await db.match.findMany({ where: { eventId: created.eventId }, select: { id: true } });
    const entries = await db.entry.findMany({ where: { subEventId: { in: subEvents.map((s) => s.id) } }, select: { id: true } });
    const entityIds = [created.eventId, ...subEvents.map((s) => s.id), ...entries.map((e) => e.id), ...created.playerIds, ...matches.map((m) => m.id), ...draws.flatMap((d) => [d.id, ...d.groups.map((g) => g.id)])];
    await db.auditLog.deleteMany({ where: { entityId: { in: entityIds } } });
    await db.draw.deleteMany({ where: { id: { in: draws.map((d) => d.id) } } });
    await db.entry.deleteMany({ where: { subEventId: { in: subEvents.map((s) => s.id) } } });
    await db.competitor.deleteMany({ where: { id: { in: created.competitorIds } } });
    await db.player.deleteMany({ where: { id: { in: created.playerIds } } });
    await db.eventMatchCounter.deleteMany({ where: { eventId: created.eventId } });
    await db.event.deleteMany({ where: { id: created.eventId } });
    if (created.ruleId) await db.groupScoringRule.deleteMany({ where: { id: created.ruleId } });
  };
  try {
    const eventType = await db.eventType.findFirstOrThrow({ where: { isActive: true } });
    const today = new Date().toISOString().slice(0, 10);
    const event = await ok('POST', '/events', { name: `Giải thể thức ${cms.tag}`, eventTypeId: eventType.id, startDate: today, endDate: today }, 201);
    created.eventId = event.id;
    await db.event.update({ where: { id: event.id }, data: { publishStatus: 'PUBLISHED', publishedAt: new Date() } });
    const discipline = await db.discipline.findFirstOrThrow({ where: { code: 'MS' } });
    const subs = await ok('POST', `/events/${event.id}/sub-events/bulk`, { items: [{ disciplineId: discipline.id }], defaults: { format: 'KNOCKOUT', hasQualifying: false } }, 201);
    const sub = (subs as { id: string; code: string }[])[0]!;
    const rule = await db.groupScoringRule.create({ data: {
      name: `Rule ${cms.tag}`, pointsWin: 2, pointsLoss: 1, pointsWalkoverLoss: 0, pointsUnfinishedLoss: 0,
      unfinishedMatchScoring: 'COUNT_PLAYED_ONLY', withdrawalPolicy: 'KEEP_PLAYED_RESULTS', tiebreakers: ['GAME_RATIO'],
    } });
    created.ruleId = rule.id;
    await db.subEvent.update({ where: { id: sub.id }, data: { format: 'GROUP_KNOCKOUT', groupScoringRuleId: rule.id, hasQualifying: false, hasThirdPlaceMatch: true } });
    for (let i = 1; i <= PLAYERS; i++) {
      const player = await ok('POST', '/players', { fullName: `Vận động viên ${i} ${randomUUID().slice(0, 6)}`, gender: 'MALE', birthYear: 2000 }, 201);
      created.playerIds.push(player.id);
      const competitor = await db.competitor.create({ data: { type: 'PLAYER', playerId: player.id, displayName: player.fullName } });
      created.competitorIds.push(competitor.id);
      await db.entry.create({ data: { subEventId: sub.id, competitorId: competitor.id, stage: 'MAIN', seed: null } });
    }
    const draw = async (body: object) => {
      const made = await ok('POST', `/sub-events/${sub.id}/draws`, body, 201);
      await ok('POST', `/draws/${made.id}/publish`, { expectedVersion: made.version });
      return made.id as string;
    };
    const groupDrawId = await draw({ kind: 'GROUP', groupCount: 3, advancePerGroup: 1, bestPlacedCount: 1 });
    const mainId = await draw({ kind: 'MAIN' });
    return {
      slug: event.slug as string,
      code: SUB_CODE,
      groupMatches: async () => {
        const slots = new Map((await db.groupMember.findMany({ where: { group: { drawId: groupDrawId } } })).map((m) => [m.entryId, m.slot]));
        const rows = await db.match.findMany({ where: { drawId: groupDrawId }, orderBy: [{ group: { order: 'asc' } }, { orderInRound: 'asc' }], include: { group: true } });
        return rows.map((m) => ({ id: m.id, group: m.group!.code, lowerSlotSide: (slots.get(m.side1EntryId!)! < slots.get(m.side2EntryId!)! ? 1 : 2) as 1 | 2 }));
      },
      win: async (matchId, side) => {
        const match = await ok('GET', `/matches/${matchId}`);
        const f = match.format as { bestOf: number; pointsPerGame: number };
        const games = Array.from({ length: Math.ceil(f.bestOf / 2) }, () => (side === 1 ? { score1: f.pointsPerGame, score2: 0 } : { score1: 0, score2: f.pointsPerGame }));
        await ok('POST', `/matches/${matchId}/confirm`, { expectedVersion: match.version, resultType: 'NORMAL', games });
      },
      place: async () => {
        const main = await db.draw.findUniqueOrThrow({ where: { id: mainId } });
        await ok('POST', `/draws/${mainId}/place-group-qualifiers`, { expectedVersion: main.version });
      },
      knockout: (code) => db.match.findMany({ where: { drawId: mainId, round: { code } }, orderBy: { orderInRound: 'asc' }, select: { id: true, matchNo: true, side1EntryId: true, side2EntryId: true, winnerSide: true } }),
      cleanup,
    };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

/** Drops the cached public data of the event after the API changed it (the worker does this in production). */
export async function refreshKnockoutPages(slug: string, code: string): Promise<void> {
  const response = await fetch(`${process.env.E2E_SITE_URL}/api/revalidate`, {
    method: 'POST',
    headers: { [REVALIDATE_SECRET_HEADER]: process.env.REVALIDATE_SECRET!, 'content-type': 'application/json' },
    body: JSON.stringify({ tags: [tags.event(slug), tags.groups(slug, code), tags.draw(slug, code), tags.schedule(slug), tags.resultsStrip(), tags.players()] }),
  });
  expect(response.status).toBe(200);
}
