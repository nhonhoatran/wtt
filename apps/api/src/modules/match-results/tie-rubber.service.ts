import { Injectable } from '@nestjs/common';
import { validateMatchScore, validateProgressGames } from '@kamito/competition-engine';
import type { Prisma, TeamRubber as RubberRow } from '@kamito/db';
import { can, rubberPlayerIds, tieScore, type SaveRubberBody, type TieSide } from '@kamito/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { GroupStandingsService } from '../groups/group-standings.service.js';
import { resolveMatchFormat, type MatchDetailRow } from '../matches/match-result-view.js';
import { busyMatchWarnings } from './busy-match-warnings.js';
import { matchStateInvalid, scoreInvalid } from './match-result-errors.js';
import { loadMatchLocked } from './match-lock.js';
import { applyOfficialResult } from './match-official-apply.js';
import { assertReady, matchSnapshot } from './match-snapshot.js';
import { loadMatchTagContext } from './match-tag-context.js';
import { MatchWriteRunner, type WriteOutcome } from './match-write-runner.js';
import { assertMayWrite, assertResultTypeAllowed, assertRetirementPlayed, type MatchActor } from './match-write-scope.js';
import { abcSideOf, lineupMissing, rubberForbidden, notATeamTie, rubberNotFound, rubberOutOfOrder, tieDecided, tieFormatOf } from './tie-guards.js';

type Tx = Prisma.TransactionClient;

const rubberSnapshot = (r: RubberRow | undefined) =>
  r ? { status: r.status, resultType: r.resultType, winnerSide: r.winnerSide, games1: r.games1, games2: r.games2, games: r.games } : { status: 'SCHEDULED' };

@Injectable()
export class TieRubberService {
  constructor(
    private readonly runner: MatchWriteRunner,
    private readonly audit: AuditService,
    private readonly standings: GroupStandingsService,
  ) {}

  /**
   * Saves (confirm false) or confirms one rubber of a tie, versioned on the tie. A confirm that gives a side the
   * majority makes the tie OFFICIAL through the same path as a match confirm (advance, standings).
   */
  save(matchId: string, number: number, body: SaveRubberBody, actor: MatchActor) {
    return this.runner.run('match.saveProgress', matchId, async (tx) => {
      const m = await loadMatchLocked(tx, this.standings, matchId, body.expectedVersion);
      await assertMayWrite(tx, m, actor);
      const preset = tieFormatOf(m);
      if (!preset) throw notATeamTie();
      if (!Number.isInteger(number) || number < 1 || number > preset.rubbers.length) throw rubberNotFound();
      // The tie decision must never bypass the confirm right, whatever the permission matrix grants with update.
      if (body.confirm && !can(actor.role, 'matches', 'confirm')) throw rubberForbidden('Chốt trận con cần quyền chốt kết quả');
      assertResultTypeAllowed(actor.role, body.resultType);
      assertReady(m);

      const rubbers = await tx.teamRubber.findMany({ where: { matchId }, orderBy: { number: 'asc' } });
      const rubber = rubbers.find((r) => r.number === number);
      // After a reopen the rubbers may still hold a majority: only an official rubber can be re-confirmed then.
      if (m.status === 'OFFICIAL' || (tieScore(rubbers, preset.rubbers.length).decidedSide && rubber?.status !== 'OFFICIAL')) throw tieDecided();
      const lineup = await tx.teamTieLineup.findMany({ where: { matchId }, select: { side: true, slot: true, playerId: true } });
      const players = rubberPlayerIds(preset, lineup.map((l) => ({ ...l, side: l.side as TieSide })), number, abcSideOf(m));
      if (!players.side1 || !players.side2) throw lineupMissing(number);
      // Rubbers are played in order: one may start or be confirmed only once every earlier rubber is official.
      for (let earlier = 1; earlier < number; earlier++) {
        if (rubbers.find((r) => r.number === earlier)?.status !== 'OFFICIAL') throw rubberOutOfOrder(earlier);
      }

      return body.confirm ? this.confirm(tx, m, number, rubbers, body, actor) : this.progress(tx, m, number, rubber, body);
    });
  }

  private async progress(tx: Tx, m: MatchDetailRow, number: number, rubber: RubberRow | undefined, body: SaveRubberBody): Promise<WriteOutcome> {
    if (rubber?.status === 'OFFICIAL') throw matchStateInvalid('Trận con đã chốt. Chốt lại để sửa tỷ số');
    const issues = validateProgressGames(body.games, resolveMatchFormat(m));
    if (issues.length) throw scoreInvalid(issues);
    const now = new Date();
    const starting = rubber?.status !== 'LIVE';
    const warnings = starting ? await busyMatchWarnings(tx, m) : [];
    const data = { status: 'LIVE' as const, startedAt: rubber?.startedAt ?? now, games: body.games, games1: null, games2: null };
    await tx.teamRubber.upsert({ where: { matchId_number: { matchId: m.id, number } }, create: { matchId: m.id, number, ...data }, update: data });
    await tx.match.update({ where: { id: m.id }, data: { ...(m.status === 'SCHEDULED' && { status: 'LIVE', startedAt: now }), version: { increment: 1 } } });
    await this.audit.record(
      { action: 'match.rubber.save', entity: 'Match', entityId: m.id, before: { number, rubber: rubberSnapshot(rubber), version: m.version }, after: { number, ...data, version: m.version + 1 } },
      tx,
    );
    return { context: await loadMatchTagContext(tx, m), rankingSubEventIds: [], warnings };
  }

  private async confirm(tx: Tx, m: MatchDetailRow, number: number, rubbers: RubberRow[], body: SaveRubberBody, actor: MatchActor): Promise<WriteOutcome> {
    const preset = tieFormatOf(m)!;
    const rubber = rubbers.find((r) => r.number === number);
    if (rubber?.status === 'OFFICIAL' && !can(actor.role, 'matches', 'amend')) throw rubberForbidden('Sửa trận con đã chốt cần quyền sửa kết quả');
    if (body.resultType === 'RETIRED') assertRetirementPlayed(actor.role, { status: rubber?.status ?? 'SCHEDULED' }, body.games);
    const outcome = validateMatchScore({ games: body.games, format: resolveMatchFormat(m), resultType: body.resultType, winnerSide: body.winnerSide ?? null });
    if (!outcome.valid || !outcome.winnerSide) throw scoreInvalid(outcome.issues);

    const now = new Date();
    const data = {
      status: 'OFFICIAL' as const,
      resultType: body.resultType,
      winnerSide: outcome.winnerSide,
      games1: outcome.games1,
      games2: outcome.games2,
      games: body.games,
      startedAt: rubber?.startedAt ?? now,
      officialAt: now,
      officialById: actor.id,
    };
    await tx.teamRubber.upsert({ where: { matchId_number: { matchId: m.id, number } }, create: { matchId: m.id, number, ...data }, update: data });
    const score = tieScore([...rubbers.filter((r) => r.number !== number), { number, status: 'OFFICIAL', winnerSide: outcome.winnerSide }], preset.rubbers.length);
    await this.audit.record(
      { action: 'match.rubber.confirm', entity: 'Match', entityId: m.id, before: { number, rubber: rubberSnapshot(rubber), version: m.version }, after: { number, ...data, tie: [score.score1, score.score2], version: m.version + 1 } },
      tx,
    );

    if (!score.decidedSide) {
      await tx.match.update({ where: { id: m.id }, data: { games1: score.score1, games2: score.score2, ...(m.status === 'SCHEDULED' && { status: 'LIVE', startedAt: now }), version: { increment: 1 } } });
      return { context: await loadMatchTagContext(tx, m), rankingSubEventIds: [] };
    }
    // A later rubber started before a re-confirm (after a reopen) is not played once the tie is decided again.
    const reset = rubbers.filter((r) => r.number !== number && r.status === 'LIVE');
    if (reset.length > 0) {
      await tx.teamRubber.updateMany({ where: { id: { in: reset.map((r) => r.id) } }, data: { status: 'SCHEDULED', startedAt: null, games: [], games1: null, games2: null } });
    }
    const result = { resultType: 'NORMAL' as const, winnerSide: score.decidedSide, games1: score.score1, games2: score.score2 };
    const advanced = await applyOfficialResult(tx, this.standings, m, result, actor);
    const resetRubbers = reset.map((r) => ({ number: r.number, ...rubberSnapshot(r) }));
    const after = { ...result, status: 'OFFICIAL', via: 'rubbers', version: m.version + 1, advancedMatchNos: advanced.matchNos, ...(reset.length > 0 && { resetRubbers }) };
    await this.audit.record({ action: 'match.confirm', entity: 'Match', entityId: m.id, before: matchSnapshot(m), after }, tx);
    return { context: await loadMatchTagContext(tx, m, advanced.matchNos, advanced.entryIds), rankingSubEventIds: [m.subEventId], mutation: 'match.confirm' };
  }
}
