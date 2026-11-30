import { useEffect, useMemo, useState } from 'react';
import { gamesArePrefix } from './match-write-reconcile';
import type { MatchDetail } from './match-types';
import { analyzeDraft, draftFromDetail, sameDraft, type GameDraft } from './score-draft';

/**
 * The typed draft and the server copy it belongs to (`base`). `latest` is the newest copy the drawer fetched:
 * - a clean draft takes it silently;
 * - our own earlier save (a LIVE copy holding only games typed here) just moves `base` on, the draft stays;
 * - anything else leaves a dirty draft alone and raises `newerElsewhere`, for the banner.
 */
export function useScoreDraftState(latest: MatchDetail) {
  const [detail, setBase] = useState(latest);
  const [draft, setDraft] = useState<GameDraft[]>(() => draftFromDetail(latest));
  const analysis = useMemo(() => analyzeDraft(draft, detail.format), [draft, detail.format]);
  const dirty = detail.status !== 'OFFICIAL' && !sameDraft(draft, draftFromDetail(detail));
  const newerElsewhere = latest.version > detail.version;
  const ownSave = latest.status === 'LIVE' && gamesArePrefix(latest.games, analysis.entered);

  useEffect(() => {
    if (!newerElsewhere) return;
    if (!dirty) {
      setBase(latest);
      setDraft(draftFromDetail(latest));
    } else if (ownSave) setBase(latest);
  }, [newerElsewhere, dirty, ownSave, latest]);

  /** Replace both with a server copy (after a conflict or "Tải lại"). */
  const reseed = (fresh: MatchDetail) => {
    setBase(fresh);
    setDraft(draftFromDetail(fresh));
  };

  return { detail, setBase, draft, setDraft, analysis, dirty, newerElsewhere, reseed };
}
