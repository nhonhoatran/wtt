import { Injectable } from '@nestjs/common';
import type { Prisma } from '@kamito/db';
import { sideSlots, type AbcSide, type SaveLineupBody, type TeamTieFormat } from '@kamito/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { GroupStandingsService } from '../groups/group-standings.service.js';
import type { MatchDetailRow } from '../matches/match-result-view.js';
import { lockedSlotsOf } from '../matches/tie-view.js';
import { loadMatchLocked } from './match-lock.js';
import { assertReady } from './match-snapshot.js';
import { loadMatchTagContext } from './match-tag-context.js';
import { MatchWriteRunner } from './match-write-runner.js';
import { assertMayWrite, type MatchActor } from './match-write-scope.js';
import { abcSideOf, lineupInvalid, lineupSlotLocked, notATeamTie, tieDecided, tieFormatOf, tieSidesRequired } from './tie-guards.js';

type Tx = Prisma.TransactionClient;

/** Letters (A/B/C, X/Y/Z) play singles: one player each. D1/D2 name the free doubles pair, any two members. */
const isDoublesSlot = (slot: string) => slot === 'D1' || slot === 'D2';

/**
 * Checks one side's new line-up against the preset and the team's roster (members read FOR SHARE under the match
 * lock, so a removal waits for this write): known slots only, members only, distinct singles players, D1 ≠ D2.
 */
async function assertLineupValid(tx: Tx, preset: TeamTieFormat, teamId: string, side: 1 | 2, abcSide: AbcSide, slots: Record<string, string>): Promise<void> {
  const allowed = sideSlots(preset, side, abcSide);
  const members = await tx.$queryRaw<{ playerId: string }[]>`SELECT "playerId" FROM "TeamMember" WHERE "teamId" = ${teamId} FOR SHARE`;
  const memberIds = new Set(members.map((row) => row.playerId));
  for (const [slot, playerId] of Object.entries(slots)) {
    if (!allowed.includes(slot)) throw lineupInvalid(`slots.${slot}`, `Thể thức này không có vị trí ${slot}`);
    if (!memberIds.has(playerId)) throw lineupInvalid(`slots.${slot}`, 'VĐV không thuộc đội này');
  }
  const singles = Object.entries(slots).filter(([slot]) => !isDoublesSlot(slot));
  const repeated = singles.find(([slot, playerId]) => singles.some(([other, id]) => other < slot && id === playerId));
  if (repeated) throw lineupInvalid(`slots.${repeated[0]}`, 'Một VĐV chỉ đánh một vị trí đơn');
  if (slots.D1 && slots.D1 === slots.D2) throw lineupInvalid('slots.D2', 'Cặp đôi cần hai VĐV khác nhau');
}

@Injectable()
export class TieLineupService {
  constructor(
    private readonly runner: MatchWriteRunner,
    private readonly audit: AuditService,
    private readonly standings: GroupStandingsService,
  ) {}

  /**
   * Replaces one side's line-up of a tie (slots left out are cleared). A slot used by a started rubber keeps its
   * player. Creates the missing rubber rows at every save (the roster cleanup deletes blank ones).
   */
  save(matchId: string, body: SaveLineupBody, actor: MatchActor) {
    return this.runner.run('match.saveProgress', matchId, async (tx) => {
      const m = await loadMatchLocked(tx, this.standings, matchId, body.expectedVersion);
      await assertMayWrite(tx, m, actor);
      const preset = tieFormatOf(m);
      if (!preset) throw notATeamTie();
      if (m.status === 'OFFICIAL') throw tieDecided();
      assertReady(m);
      if (m.subEvent.teamSideByLot && m.teamAbcSide === null) throw tieSidesRequired();
      const abcSide = abcSideOf(m);
      const teamId = sideTeamId(m, body.side);
      await assertLineupValid(tx, preset, teamId, body.side, abcSide, body.slots);

      const rows = await tx.teamTieLineup.findMany({ where: { matchId }, select: { side: true, slot: true, playerId: true } });
      const before = Object.fromEntries(rows.filter((r) => r.side === body.side).map((r) => [r.slot, r.playerId]));
      const rubbers = await tx.teamRubber.findMany({ where: { matchId }, select: { number: true, status: true } });
      for (const slot of lockedSlotsOf(preset, rubbers, body.side, abcSide)) {
        if (before[slot] !== body.slots[slot]) throw lineupSlotLocked(slot);
      }

      await tx.teamTieLineup.deleteMany({ where: { matchId, side: body.side } });
      await tx.teamTieLineup.createMany({ data: Object.entries(body.slots).map(([slot, playerId]) => ({ matchId, side: body.side, slot, playerId })) });
      // Rubbers exist only while the tie has a line-up (31b invariant): an emptied line-up creates none.
      if (Object.keys(body.slots).length > 0 || rows.some((r) => r.side !== body.side)) {
        await tx.teamRubber.createMany({ data: preset.rubbers.map((_, i) => ({ matchId, number: i + 1 })), skipDuplicates: true });
      }
      await tx.match.update({ where: { id: matchId }, data: { version: { increment: 1 } } });
      await this.audit.record(
        { action: 'match.lineup.save', entity: 'Match', entityId: matchId, before: { side: body.side, slots: before, version: m.version }, after: { side: body.side, slots: body.slots, version: m.version + 1 } },
        tx,
      );
      return { context: await loadMatchTagContext(tx, m), rankingSubEventIds: [] };
    });
  }
}

function sideTeamId(m: MatchDetailRow, side: 1 | 2): string {
  const team = (side === 1 ? m.side1Entry : m.side2Entry)?.competitor.team;
  if (!team) throw notATeamTie();
  return team.id;
}
