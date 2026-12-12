import { Injectable } from '@nestjs/common';
import { checkGame, decided, finishedGames, isPlayableScore, liveGameState, validateProgressGames, type GameScore } from '@kamito/competition-engine';
import type { Prisma } from '@kamito/db';
import { canEnterMatch, matchScopeOf, officialsSettings, type AdminLiveState, type LivePointItem, type LivePointsBody } from '@kamito/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { CommittedWriteRunner } from '../../common/write/committed-write-runner.js';
import { GroupStandingsService } from '../groups/group-standings.service.js';
import { MATCH_DETAIL_INCLUDE, resolveMatchFormat, type MatchDetailRow } from '../matches/match-result-view.js';
import { busyMatchWarnings } from '../match-results/busy-match-warnings.js';
import { matchNotAssigned, matchNotFound, scoreInvalid } from '../match-results/match-result-errors.js';
import { loadMatchLocked } from '../match-results/match-lock.js';
import { applyProgressGames, startMatchByPoints } from '../match-results/match-progress-apply.js';
import { assertReady } from '../match-results/match-snapshot.js';
import { loadMatchTagContext } from '../match-results/match-tag-context.js';
import { assertMayWrite, type MatchActor } from '../match-results/match-write-scope.js';
import { tieFormatOf } from '../match-results/tie-guards.js';
import { effectiveUmpireId } from '../officials/effective-umpire.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AppSettingsService } from '../settings/app-settings.service.js';
import { CACHE_TAGS } from '../revalidation/cache-tags.js';
import { liveMatchStateInvalid, liveScoringOff, liveScoringUnsupported, matchAlreadyDecided, matchFinished, nothingToUndo, pointSeqConflict } from './live-point-errors.js';
import { insertPoint, loadPointLog, markUndone, undoTarget, type LoggedPoint } from './live-point-log.js';
import { buildLiveState, openForPoints } from './live-point-view.js';
import { readLiveScoringMode } from './live-scoring-mode.js';

type Tx = Prisma.TransactionClient;

/** Same fixed budget as every match write: the tx holds draw and group locks. */
const POINT_WRITE_TIMEOUT_MS = 30_000;

@Injectable()
export class LivePointService {
  constructor(
    private readonly committed: CommittedWriteRunner,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly standings: GroupStandingsService,
    private readonly settings: AppSettingsService,
  ) {}

  /** Read-only state for the phone (also its resync after a conflict). */
  async state(matchId: string, actor: MatchActor, { publishedOnly = false }: { publishedOnly?: boolean } = {}): Promise<{ data: AdminLiveState }> {
    const lock = await this.settings.get(officialsSettings.liveRefuseTapsAfterFinish);
    // One snapshot: the match rows and the log must come from the same commit point.
    const data = await this.prisma.$transaction(
      async (tx) => {
        const m = await tx.match.findUnique({ where: { id: matchId }, include: MATCH_DETAIL_INCLUDE });
        if (!m) throw matchNotFound();
        if (publishedOnly && (m.isVoided || m.resultType === 'BYE' || m.draw.status !== 'PUBLISHED')) throw matchNotFound();
        // An umpire sees only the matches it may write; the other roles with matches.read are not scoped.
        if (matchScopeOf(actor.role) !== 'all' && !canEnterMatch(actor.role, actor.id, await effectiveUmpireId(tx, m))) throw matchNotAssigned();
        return buildLiveState(m, await this.modeOf(tx, m.eventId), await loadPointLog(tx, matchId), true, lock);
      },
      { isolationLevel: 'RepeatableRead' },
    );
    return { data };
  }

  /** Applies a batch of taps in one transaction (all or nothing); items already in the log (same clientKey) are skipped. */
  async apply(matchId: string, body: LivePointsBody, actor: MatchActor) {
    const lock = await this.settings.get(officialsSettings.liveRefuseTapsAfterFinish);
    return this.committed.run(
      async (tx) => {
        let m = await loadMatchLocked(tx, this.standings, matchId, null);
        await assertMayWrite(tx, m, actor);
        const mode = await this.modeOf(tx, m.eventId);
        const format = resolveMatchFormat(m);
        const log = await loadPointLog(tx, matchId);
        const known = new Set(log.map((e) => e.clientKey));
        // What a 409 hands back: the state before this batch (the transaction rolls back).
        const initial = buildLiveState(m, mode, log, true, lock);
        if (mode !== 'POINT') throw liveScoringOff(initial);
        if (tieFormatOf(m)) throw liveScoringUnsupported(initial);
        // Only a manual "Kết thúc trận" locks: a stamp left by the deciding game is cleared by an UNDO in the same batch, so it must not refuse that batch.
        const manualFinish = lock && m.finishedAt !== null && !decided(finishedGames(m.games, format), format).decided;
        const lastSeq = () => log[log.length - 1]?.seq ?? 0;
        let games: GameScore[] = finishedGames(m.games, format);
        let gamesChanged = false;
        let started = false;
        let warnings: string[] = [];

        for (const item of body.items) {
          if (known.has(item.clientKey)) continue;
          if (!openForPoints(m)) throw liveMatchStateInvalid(initial);
          if (item.expectedSeq !== lastSeq()) throw pointSeqConflict(initial);
          if (item.action !== 'UNDO') {
            if (decided(games, format).decided) throw matchAlreadyDecided(initial);
            // Setting (on by default): "Kết thúc trận" stops new points until "Hủy kết thúc"; UNDO stays allowed.
            if (manualFinish) throw matchFinished(initial);
            if (item.gameNo !== games.length + 1) throw pointSeqConflict(initial);
            // The log says the game in play is over but no Game row holds it: log and rows disagree, a SET must repair it.
            if (item.action === 'POINT' && liveGameState(log, item.gameNo, format).gameOver) throw pointSeqConflict(initial);
          }
          if (m.status === 'SCHEDULED' && item.action !== 'UNDO') {
            assertReady(m);
            warnings = await busyMatchWarnings(tx, m);
            await startMatchByPoints(tx, this.audit, m);
            m = { ...m, status: 'LIVE', version: m.version + 1 };
            started = true;
          }
          const ended = await this.applyItem(tx, m, item, log, games, actor, initial);
          known.add(item.clientKey);
          if (ended) {
            games = ended.games;
            gamesChanged = true;
          }
        }

        if (gamesChanged) {
          const issues = validateProgressGames(games, format);
          if (issues.length) throw scoreInvalid(issues);
          const change = await applyProgressGames(tx, this.audit, m, games, { autoStart: false, via: 'points' });
          m = { ...m, ...change, version: m.version + 1 };
        }
        const context = started || gamesChanged ? await loadMatchTagContext(tx, m) : null;
        return {
          data: buildLiveState({ ...m, games: games.map((g, i) => ({ number: i + 1, ...g })) }, 'POINT', log, true, lock),
          warnings,
          tags: context ? () => CACHE_TAGS['match.saveProgress'](context) : undefined,
        };
      },
      { timeout: POINT_WRITE_TIMEOUT_MS },
    );
  }

  /** One item: logs it, and returns the new finished-game list when it ended (POINT, SET) or reopened (UNDO) a game. */
  private async applyItem(tx: Tx, m: MatchDetailRow, item: LivePointItem, log: LoggedPoint[], games: GameScore[], actor: MatchActor, initial: AdminLiveState): Promise<{ games: GameScore[] } | null> {
    const format = resolveMatchFormat(m);
    const seq = (log[log.length - 1]?.seq ?? 0) + 1;
    const base = { clientKey: item.clientKey, createdById: actor.id };
    if (item.action === 'UNDO') {
      const target = undoTarget(log);
      if (!target) throw nothingToUndo(initial);
      log.push(await insertPoint(tx, m.id, seq, { ...base, gameNo: target.gameNo, kind: 'UNDO', targetSeq: target.seq }));
      await markUndone(tx, m.id, target.seq);
      target.undone = true;
      return games.length >= target.gameNo ? { games: games.slice(0, target.gameNo - 1) } : null;
    }
    const before = liveGameState(log, item.gameNo, format);
    if (item.action === 'SET') {
      const issue = checkGame({ score1: item.score1!, score2: item.score2! }, format, item.gameNo);
      if (!isPlayableScore({ score1: item.score1!, score2: item.score2! }, format, item.gameNo)) {
        throw scoreInvalid([issue && (issue.code === 'GAME_SCORE_INVALID' || issue.code === 'GAME_OVERRUN') ? issue : { code: 'GAME_SCORE_UNREACHABLE', game: item.gameNo, message: `Ván ${item.gameNo}: tỷ số không thể đạt được bằng từng điểm` }]);
      }
      log.push(await insertPoint(tx, m.id, seq, { ...base, gameNo: item.gameNo, kind: 'SET', score1: item.score1, score2: item.score2 }));
      await this.audit.record(
        { action: 'match.point.set', entity: 'Match', entityId: m.id, before: { gameNo: item.gameNo, score1: before.score1, score2: before.score2 }, after: { gameNo: item.gameNo, score1: item.score1, score2: item.score2 } },
        tx,
      );
    } else {
      log.push(await insertPoint(tx, m.id, seq, { ...base, gameNo: item.gameNo, kind: 'POINT', side: item.side }));
    }
    const after = liveGameState(log, item.gameNo, format);
    return after.gameOver ? { games: [...games, { score1: after.score1, score2: after.score2 }] } : null;
  }

  private async modeOf(tx: Tx, eventId: string) {
    return readLiveScoringMode(tx, eventId);
  }
}
