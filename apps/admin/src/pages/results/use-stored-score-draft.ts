import { useCallback, useEffect, useRef } from 'react';
import { useConfirmAction } from '../../components/confirm-action-button';
import { browserStorage, clearStoredDraft, readStoredDraft, writeStoredDraft } from './match-draft-storage';
import type { MatchDetail } from './match-types';
import { draftFromDetail, draftGamesText, sameDraft, type GameDraft } from './score-draft';

interface StoredScoreDraftOptions {
  base: MatchDetail;
  draft: readonly GameDraft[];
  dirty: boolean;
  /** False for matches that take no typed scores (official, not ready, no permission). */
  enabled: boolean;
  onRestore: (games: GameDraft[]) => void;
}

/**
 * Keeps what was typed on this machine: written while the draft differs from the saved copy, offered back
 * once when the match is opened again at the same version, dropped when older, expired or declined.
 */
export function useStoredScoreDraft({ base, draft, dirty, enabled, onRestore }: StoredScoreDraftOptions): { clear: () => void } {
  const confirmAction = useConfirmAction();
  const matchId = base.id;
  const started = useRef(false);
  const settled = useRef(false);
  const latest = useRef({ base, onRestore });
  latest.current = { base, onRestore };

  const clear = useCallback(() => clearStoredDraft(browserStorage(), matchId), [matchId]);

  useEffect(() => {
    // Permissions arrive after the first render: wait for them rather than treating "not yet" as "not allowed".
    if (started.current || !enabled) return;
    started.current = true;
    const stored = readStoredDraft(browserStorage(), matchId);
    const current = latest.current.base;
    const usable = stored !== null && stored.version === current.version && stored.games.length === current.format.bestOf && !sameDraft(stored.games, draftFromDetail(current));
    if (!stored || !usable) {
      settled.current = true;
      return clear();
    }
    // Persistence stays off until the prompt is answered: writing or clearing now would lose the stored copy.
    confirmAction({
      title: 'Khôi phục tỷ số đang nhập?',
      content: `Tỷ số đã nhập trên máy này: ${draftGamesText(stored.games)}.`,
      okText: 'Khôi phục',
      onConfirm: async () => {
        settled.current = true;
        if (latest.current.base.version === stored.version) latest.current.onRestore(stored.games);
        else clear();
      },
      onCancel: () => {
        settled.current = true;
        clear();
      },
    });
    // Once per opened match (the drawer body is keyed by match id), as soon as scores can be entered.
  }, [enabled]);

  useEffect(() => {
    if (!settled.current) return;
    if (dirty) writeStoredDraft(browserStorage(), matchId, base.version, draft);
    else clear();
  }, [dirty, draft, base.version, matchId, clear]);

  return { clear };
}
