import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { GameScore } from '@kamito/competition-engine';
import { ApiError, apiFetch, MATCH_DAY_WRITE_TIMEOUT_MS } from '../../api/http-client';
import type { ApiProblem } from '../../api/api-problem';
import { useApiMutation } from '../../api/use-api-mutation';
import { matchDetailKey, MATCH_CONFLICT_TEXT, type MatchDetail, type MatchResultType, type MatchWriteResponse, type ReopenPreview } from './match-types';
import { ownSaveLanded, writeLanded, type MatchAction, type MatchWriteBody } from './match-write-reconcile';

export type MatchProblem =
  | { kind: 'conflict'; text: string; code?: string }
  | { kind: 'issues'; text: string; issues: string[] }
  | { kind: 'error'; text: string; code?: string; preview?: ReopenPreview };

export interface ConfirmBody {
  expectedVersion: number;
  resultType: MatchResultType;
  winnerSide?: 1 | 2;
  games: GameScore[];
}

export interface ReopenBody {
  expectedVersion: number;
  reason: string;
  force?: boolean;
  expectedBlockingIds?: string[];
}

interface MatchWrite {
  action: MatchAction;
  body: MatchWriteBody & { reason?: string; force?: boolean; expectedBlockingIds?: string[] };
}

const RETRY_TEXT = 'Hệ thống đang bận, thử lại sau giây lát';

const SUCCESS_TEXT: Record<MatchAction, string> = {
  start: 'Đã bắt đầu trận',
  'un-start': 'Đã hủy bắt đầu trận',
  'save-progress': 'Đã lưu tạm',
  confirm: 'Đã chốt kết quả',
  'amend-scores': 'Đã sửa tỷ số',
  reopen: 'Đã mở lại trận',
};

const problemOf = ({ error, kind, text }: ApiProblem): MatchProblem => {
  if (!(error instanceof ApiError)) return { kind: 'error', text };
  if (error.code === 'CONCURRENT_UPDATE_RETRY') return { kind: 'error', text: error.message || RETRY_TEXT, code: error.code };
  if (error.code === 'REOPEN_BLOCKED' || error.code === 'REOPEN_IMPACT_CHANGED') {
    return { kind: 'error', text: error.message, code: error.code, preview: error.preview as ReopenPreview | undefined };
  }
  if (error.statusCode === 409) return { kind: 'conflict', code: error.code, text: error.code === 'MATCH_VERSION_CONFLICT' ? MATCH_CONFLICT_TEXT : error.message || MATCH_CONFLICT_TEXT };
  if (error.statusCode === 422) return { kind: 'issues', text: error.message, issues: (error.issues ?? []).map((issue) => issue.message) };
  return { kind: 'error', text: kind === 'signed-out' ? text : error.message, code: error.code };
};

/** Reads the match again, ignoring the cache: used after a lost response to see whether a write landed. */
export const readFreshMatch = (queryClient: QueryClient, matchId: string): Promise<MatchDetail> =>
  queryClient.fetchQuery({
    queryKey: matchDetailKey(matchId),
    staleTime: 0,
    queryFn: async () => (await apiFetch<{ data: MatchDetail }>(`/admin/matches/${encodeURIComponent(matchId)}`)).data,
  });

/**
 * Result-lifecycle calls for one match; failures land in `problem` for the drawer or modal to show, never thrown.
 * After a lost response (timeout, offline, conflict) the match is read again: if the write landed it counts as saved.
 * `onLanded` receives every saved copy of the match before the cache is updated.
 */
export function useMatchActions(matchId: string, onLanded?: (detail: MatchDetail) => void) {
  const queryClient = useQueryClient();
  const send = (action: MatchAction, body: MatchWrite['body']) =>
    apiFetch<MatchWriteResponse>(`/admin/matches/${matchId}/${action}`, { method: 'POST', body, timeoutMs: MATCH_DAY_WRITE_TIMEOUT_MS });

  const mutation = useApiMutation<MatchWrite, MatchWriteResponse>({
    call: ({ action, body }) => send(action, body),
    successText: (_, { action }) => SUCCESS_TEXT[action],
    stepUp: ({ action }) => action === 'reopen',
    toastErrors: false,
    reconcile: async ({ action, body }) => {
      const fresh = await readFreshMatch(queryClient, matchId);
      if (writeLanded(action, body, fresh)) return { data: fresh };
      // Our own earlier auto-save landed but its answer was lost: nothing foreign is overwritten, so send once on the new version.
      return ownSaveLanded(action, body, fresh) ? send(action, { ...body, expectedVersion: fresh.version }) : undefined;
    },
    onSuccess: ({ data }) => {
      onLanded?.(data);
      queryClient.setQueryData(matchDetailKey(matchId), data);
    },
  });

  const problem = useMemo(() => (mutation.problem ? problemOf(mutation.problem) : null), [mutation.problem]);
  const run = (action: MatchAction, body: MatchWrite['body']) => mutation.run({ action, body });

  return {
    busy: mutation.busy,
    problem,
    clearProblem: mutation.clearProblem,
    start: (expectedVersion: number) => run('start', { expectedVersion }),
    unStart: (expectedVersion: number) => run('un-start', { expectedVersion }),
    saveProgress: (expectedVersion: number, games: GameScore[]) => run('save-progress', { expectedVersion, games }),
    confirm: (body: ConfirmBody) => run('confirm', body),
    amend: (expectedVersion: number, games: GameScore[], reason: string) => run('amend-scores', { expectedVersion, games, reason }),
    reopen: (body: ReopenBody) => run('reopen', body),
  };
}

export type MatchActions = ReturnType<typeof useMatchActions>;
