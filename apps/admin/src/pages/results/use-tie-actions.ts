import { useQueryClient } from '@tanstack/react-query';
import type { SaveLineupBody, SaveRubberBody, SetTieSidesBody } from '@kamito/shared';
import { App } from 'antd';
import { useEffect } from 'react';
import { apiFetch, MATCH_DAY_WRITE_TIMEOUT_MS } from '../../api/http-client';
import { useApiMutation } from '../../api/use-api-mutation';
import { scheduleKey } from '../event-hub/schedule-types';
import { matchDetailKey, matchesKey, MATCH_CONFLICT_TEXT, type MatchDetail, type MatchWriteResponse } from './match-types';
import { rubberConfirmText } from './tie-rubber-labels';
import { readFreshMatch } from './use-match-actions';

export type TieWrite = { kind: 'lineup'; body: SaveLineupBody } | { kind: 'sides'; body: SetTieSidesBody } | { kind: 'rubber'; number: number; body: SaveRubberBody };

const VERSION_CONFLICT = 'MATCH_VERSION_CONFLICT';
const sameGames = (saved: readonly { score1: number; score2: number }[], sent: readonly { score1: number; score2: number }[]) =>
  saved.length === sent.length && saved.every((game, index) => game.score1 === sent[index]?.score1 && game.score2 === sent[index]?.score2);
const sameSlots = (saved: Record<string, string>, sent: Record<string, string>) =>
  Object.keys(saved).length === Object.keys(sent).length && Object.entries(sent).every(([slot, id]) => saved[slot] === id);

/** After a lost response: the fresh tie shows that this write took effect (version moved on, state as the write leaves it). */
export function tieWriteLanded(write: TieWrite, fresh: MatchDetail): boolean {
  const tie = fresh.tie;
  if (!tie || fresh.version <= write.body.expectedVersion) return false;
  if (write.kind === 'sides') return tie.abcSide === write.body.abcSide && !tie.sidesPending;
  if (write.kind === 'lineup') return sameSlots(write.body.side === 1 ? tie.lineup.side1 : tie.lineup.side2, write.body.slots);
  const rubber = tie.rubbers.find((item) => item.number === write.number);
  if (!rubber || !sameGames(rubber.games, write.body.games)) return false;
  return write.body.confirm ? rubber.state === 'OFFICIAL' && rubber.resultType === write.body.resultType : rubber.state === 'LIVE';
}

const successText = (write: TieWrite, detail: MatchDetail) => {
  if (write.kind === 'sides') return 'Đã lưu kết quả bốc thăm bên A-B-C';
  if (write.kind === 'lineup') return 'Đã lưu thứ tự thi đấu';
  return write.body.confirm ? rubberConfirmText(write.number, detail) : 'Đã lưu tạm';
};

/**
 * Line-up and rubber writes of one tie (PUT, versioned on the tie). A refusal shows as a toast with the API's sentence;
 * a version conflict is left in `conflict` for the drawer's reload alert. `onLanded` receives every saved copy.
 */
export function useTieActions(matchId: string, eventId: string, onLanded: (detail: MatchDetail) => void) {
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const path = (write: TieWrite) => `/admin/matches/${encodeURIComponent(matchId)}/${write.kind === 'rubber' ? `rubbers/${write.number}` : write.kind === 'sides' ? 'tie-sides' : 'lineup'}`;
  const mutation = useApiMutation<TieWrite, MatchWriteResponse>({
    call: (write) => apiFetch<MatchWriteResponse>(path(write), { method: 'PUT', body: write.body, timeoutMs: MATCH_DAY_WRITE_TIMEOUT_MS }),
    successText: ({ data }, write) => successText(write, data),
    toastErrors: false,
    // The first rubber write starts the tie: the list and the schedule board show it.
    invalidate: [matchesKey(eventId), scheduleKey(eventId)],
    reconcile: async (write) => {
      const fresh = await readFreshMatch(queryClient, matchId);
      return tieWriteLanded(write, fresh) ? { data: fresh } : undefined;
    },
    onSuccess: ({ data }) => {
      onLanded(data);
      queryClient.setQueryData(matchDetailKey(matchId), data);
    },
  });
  const { problem } = mutation;
  const conflict = problem?.code === VERSION_CONFLICT;

  useEffect(() => {
    if (problem && problem.code !== VERSION_CONFLICT) void message.error(problem.text);
  }, [problem, message]);

  return {
    busy: mutation.busy,
    /** The tie moved on since it was loaded here: reload before writing again. */
    conflictText: conflict ? MATCH_CONFLICT_TEXT : null,
    clearProblem: mutation.clearProblem,
    saveLineup: (body: SaveLineupBody) => mutation.run({ kind: 'lineup', body }),
    setSides: (body: SetTieSidesBody) => mutation.run({ kind: 'sides', body }),
    saveRubber: (number: number, body: SaveRubberBody) => mutation.run({ kind: 'rubber', number, body }),
  };
}

export type TieActions = ReturnType<typeof useTieActions>;
