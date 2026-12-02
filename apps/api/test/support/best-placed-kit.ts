import type { AuditLog, BracketPosition } from '@kamito/db';
import type { Response } from 'supertest';
import { expect } from 'vitest';
import type { AuthTestKit } from './auth-test-kit.js';
import type { DrawFixtureKit } from './draw-fixtures.js';
import { API, type Fixtures } from './entries-fixtures.js';
import { MatchApi, straightWin, winWithOneGameLost } from './match-flow-helpers.js';

export interface Shape {
  entries: number;
  groupCount: number;
  advance: number;
  best: number;
}
/** Winner slot of a group match between slots `a` and `b`; `lostOneGame` makes the winner drop one game. */
export type Plan = (a: number, b: number) => { winner: number; lostOneGame?: boolean };
export interface GroupInfo {
  id: string;
  code: string;
  size: number;
  slotOf: Map<string, number>;
}

/** Slot 1 beats all, slot 2 beats 3 and 4, slot 3 beats 4: the third of a group of 4 has exactly one win. */
export const ladder =
  (thirdLostOneGame: boolean, secondLostOneGame = false): Plan =>
  (a, b) => {
    const [lo, hi] = [Math.min(a, b), Math.max(a, b)];
    return { winner: lo, lostOneGame: (thirdLostOneGame && lo === 3 && hi === 4) || (secondLostOneGame && lo === 2 && hi === 3) };
  };

/** Group draw + MAIN draw of one sub-event, played through the real result endpoints. */
export class BestPlacedKit {
  readonly api: MatchApi;
  constructor(
    private readonly kit: AuthTestKit,
    private readonly cookie: string,
    private readonly fx: Fixtures,
    private readonly players: DrawFixtureKit,
    private readonly ruleId: string,
  ) {
    this.api = new MatchApi(kit, cookie);
  }

  private async create(subEventId: string, body: object) {
    const created = await this.kit.write('post', `${API}/sub-events/${subEventId}/draws`, this.cookie, body).expect(201);
    await this.kit.write('post', `${API}/draws/${created.body.data.id}/publish`, this.cookie, { expectedVersion: created.body.data.version }).expect(200);
    return created.body.data.id as string;
  }

  /** `shape.entries` of 0 keeps the entries the sub-event already has. */
  async setup(code: string, shape: Shape) {
    const subEventId = this.fx.subEvents[code]!;
    await this.kit.prisma.subEvent.update({ where: { id: subEventId }, data: { format: 'GROUP_KNOCKOUT', groupScoringRuleId: this.ruleId, hasQualifying: false } });
    if (shape.entries > 0) await this.players.addEntries(subEventId, 0, shape.entries);
    const groupDrawId = await this.create(subEventId, { kind: 'GROUP', groupCount: shape.groupCount, advancePerGroup: shape.advance, bestPlacedCount: shape.best });
    const mainId = await this.create(subEventId, { kind: 'MAIN' });
    const rows = await this.kit.prisma.group.findMany({ where: { drawId: groupDrawId }, orderBy: { order: 'asc' }, include: { members: true } });
    const groups: GroupInfo[] = rows.map((g) => ({ id: g.id, code: g.code, size: g.members.length, slotOf: new Map(g.members.map((m) => [m.entryId, m.slot])) }));
    return { subEventId, groupDrawId, mainId, groups };
  }

  /** Confirms every unplayed match of the group through the API. */
  async playGroup(group: GroupInfo, plan: Plan) {
    for (const m of await this.kit.prisma.match.findMany({ where: { groupId: group.id, status: 'SCHEDULED' } })) {
      const { winner, lostOneGame } = plan(group.slotOf.get(m.side1EntryId!)!, group.slotOf.get(m.side2EntryId!)!);
      const side = winner === group.slotOf.get(m.side1EntryId!) ? 1 : 2;
      const format = (await this.api.detail(m.id)).format;
      const games = lostOneGame ? winWithOneGameLost(format, side) : straightWin(format, side);
      const res = await this.api.post(`/matches/${m.id}/confirm`, { expectedVersion: m.version, resultType: 'NORMAL', games });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
    }
  }

  async place(mainId: string): Promise<Response> {
    const draw = await this.kit.prisma.draw.findUniqueOrThrow({ where: { id: mainId } });
    return this.api.post(`/draws/${mainId}/place-group-qualifiers`, { expectedVersion: draw.version });
  }

  positions(drawId: string): Promise<BracketPosition[]> {
    return this.kit.prisma.bracketPosition.findMany({ where: { drawId }, orderBy: { position: 'asc' } });
  }

  /** The entry of `slot` in `group`, and the match between two slots. */
  entryAt = (group: GroupInfo, slot: number) => [...group.slotOf].find(([, s]) => s === slot)![0];
  async matchBetween(group: GroupInfo, a: number, b: number) {
    const rows = await this.kit.prisma.match.findMany({ where: { groupId: group.id } });
    const slots = (m: (typeof rows)[number]) => new Set([group.slotOf.get(m.side1EntryId!), group.slotOf.get(m.side2EntryId!)]);
    return rows.find((m) => slots(m).has(a) && slots(m).has(b))!;
  }
  placementAudit(mainId: string): Promise<AuditLog> {
    return this.kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: mainId, action: 'draw.placeGroupQualifiers' }, orderBy: { createdAt: 'desc' } });
  }
}
