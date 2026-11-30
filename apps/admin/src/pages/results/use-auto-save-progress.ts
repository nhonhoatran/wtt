import { useEffect, useRef, useState } from 'react';
import type { GameScore } from '@kamito/competition-engine';
import type { MatchDetail } from './match-types';
import type { DraftAnalysis } from './score-draft';
import type { MatchActions } from './use-match-actions';

interface AutoSaveOptions {
  base: MatchDetail;
  analysis: DraftAnalysis;
  /** Permission and state: the match takes typed scores and the person may update it. */
  enabled: boolean;
  actions: Pick<MatchActions, 'saveProgress' | 'busy'>;
  onSaved: (startedMatch: boolean) => void;
}

const sameGames = (saved: MatchDetail['games'], entered: readonly GameScore[]) =>
  saved.length === entered.length && saved.every((game, index) => game.score1 === entered[index]?.score1 && game.score2 === entered[index]?.score2);

/** The finished games typed so far; a game still in play, or anything after a bad game, is not saved. */
function gamesToSave({ entered, gameErrors, unfinishedGame }: DraftAnalysis): GameScore[] {
  if (Object.keys(gameErrors).length > 0) return [];
  return unfinishedGame === null ? entered : entered.slice(0, unfinishedGame - 1);
}

/**
 * Saves the typed games when the person leaves a finished game (the first one also starts a scheduled match).
 * One request at a time, always based on the latest saved copy; a game left meanwhile is re-checked after it lands.
 */
export function useAutoSaveProgress({ base, analysis, enabled, actions, onSaved }: AutoSaveOptions) {
  const [saving, setSaving] = useState(false);
  const latest = useRef({ base, analysis, enabled, actions, onSaved });
  latest.current = { base, analysis, enabled, actions, onSaved };
  const flying = useRef(false);
  const left = useRef(0);

  const attempt = async (): Promise<void> => {
    const { base: saved, analysis: now, enabled: allowed, actions: api, onSaved: done } = latest.current;
    const games = gamesToSave(now);
    if (left.current > 0 && sameGames(saved.games, games)) left.current = 0;
    if (flying.current || !allowed || api.busy || left.current === 0 || left.current > games.length) return;
    flying.current = true;
    setSaving(true);
    left.current = 0;
    try {
      const response = await api.saveProgress(saved.version, games);
      if (response) done(saved.status === 'SCHEDULED');
    } finally {
      flying.current = false;
      setSaving(false);
    }
  };

  // A game left while a request was running (or another action was busy) is saved once that is over.
  useEffect(() => {
    if (left.current > 0) void attempt();
  }, [saving, actions.busy, base.version]);

  /** Called when focus leaves the given game (1-based) for another game's cell. */
  const onGameDone = (number: number) => {
    left.current = Math.max(left.current, number);
    void attempt();
  };

  return { saving, onGameDone };
}
