import { useEffect, useRef, useState } from 'react';
import { Modal, ScrollView, Text, View } from 'react-native';
import { Button, Notice, Pills, s } from '../../components/ui';
import type { StaffMatchDetail } from './contracts';
import { ConfirmAction } from './controls';
import { gameError, useGameCopy } from './game-copy';
import { useGameOperation } from './game-operation';
import { confirmationBody, gameReviewKey, gameServerKey, type MobileResultType } from './game-state';
import { StaffError } from './staff-api';

type Games = { score1: number; score2: number }[];
interface Review { match: StaffMatchDetail; games: Games; key: string }

export function ResultActions({ match, games, disabled, onSaved, allowUnfinish = false }: {
  match: StaffMatchDetail; games: Games; disabled: boolean; onSaved: () => void; allowUnfinish?: boolean;
}) {
  const t = useGameCopy();
  const operation = useGameOperation(match.id);
  const [error, setError] = useState<string | null>(null);
  const [needsReload, setNeedsReload] = useState(false);
  const [verifiedKey, setVerifiedKey] = useState<string | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [resultType, setResultType] = useState<MobileResultType>('NORMAL');
  const [winnerSide, setWinnerSide] = useState<1 | 2 | null>(null);
  const latest = useRef({ match, games, disabled, allowUnfinish });
  latest.current = { match, games, disabled, allowUnfinish };
  const currentKey = gameServerKey(match);
  const unavailable = operation.busy || !operation.available || needsReload || Boolean(verifiedKey && verifiedKey !== currentKey)
    || match.isTie || !match.ready || !match.canEnter || match.status === 'OFFICIAL';
  const blocked = disabled || unavailable;
  const mayUpdate = operation.session?.user.permissions.includes('matches.update');
  const mayConfirm = operation.session?.user.permissions.includes('matches.confirm');
  const reviewChanged = Boolean(review && review.key !== gameReviewKey(match, games));
  const body = review ? confirmationBody(review.match, review.games, resultType, winnerSide) : null;
  useEffect(() => { setReview(null); }, [match.id, operation.session?.user.id]);
  useEffect(() => { if (verifiedKey === currentKey) setVerifiedKey(null); }, [verifiedKey, currentKey]);

  async function write(action: 'finish' | 'unfinish' | 'confirm') {
    if ((action === 'unfinish' && allowUnfinish ? unavailable : blocked)
      || (action === 'confirm' ? !mayConfirm || !review || !body || reviewChanged : !mayUpdate)) return;
    const snapshot = action === 'confirm' ? review!.match : match;
    let submitted = false;
    setError(null);
    try {
      await operation.run(async (signal) => {
        const current = await operation.controller.request<{ data: StaffMatchDetail }>(`/umpire/matches/${match.id}`, { signal });
        if (gameServerKey(current.data) !== gameServerKey(snapshot)
          || latest.current.disabled && !(action === 'unfinish' && latest.current.allowUnfinish)
          || gameServerKey(latest.current.match) !== gameServerKey(snapshot)) throw new StaffError(409, 'STALE_DRAFT');
        if (!current.data.canEnter || !current.data.ready || current.data.isTie) throw new StaffError(403, 'MATCH_NOT_ASSIGNED');
        if (action === 'confirm' && review!.key !== gameReviewKey(latest.current.match, latest.current.games))
          throw new StaffError(409, 'STALE_DRAFT');
        submitted = true;
        const path = action === 'unfinish' ? 'finish' : action;
        return operation.controller.request(`/umpire/matches/${match.id}/${path}`, {
          method: action === 'unfinish' ? 'DELETE' : 'POST', signal,
          ...(action === 'confirm' ? { body } : {}),
        });
      });
      setReview(null);
      // Parent reload is required even for finish, which does not increment the score version.
      setNeedsReload(true);
      onSaved();
      await reload();
    } catch (failure) {
      setError(gameError(failure, t));
      if (submitted || failure instanceof StaffError && failure.statusCode === 409) setNeedsReload(true);
    }
  }
  async function reload() {
    try {
      const current = await operation.run((signal) => operation.controller.request<{ data: StaffMatchDetail }>(
        `/umpire/matches/${match.id}`, { signal }));
      setVerifiedKey(gameServerKey(current.data));
      setNeedsReload(false);
      setError(null);
      setReview(null);
      onSaved();
    } catch (failure) { setError(gameError(failure, t)); }
  }
  return <View style={s.section}>
    {error && <Notice text={error} />}
    {(needsReload || verifiedKey && verifiedKey !== currentKey) && <Button label={t.reload}
      disabled={operation.busy || !operation.available} onPress={() => void reload()} />}
    {match.status === 'LIVE' && <>
      {match.finishedAt ? <>
        <Notice text={t.finished} />
        <ConfirmAction label={t.unfinish} description={t.unfinishHelp} disabled={(allowUnfinish ? unavailable : blocked) || !mayUpdate}
          onConfirm={() => void write('unfinish')} />
      </> : <>
        <ConfirmAction label={t.finish} description={t.finishHelp} disabled={blocked || !mayUpdate}
          onConfirm={() => void write('finish')} />
        <Text style={s.muted}>{t.finishFirst}</Text>
      </>}
      <Button label={t.review} disabled={blocked || !mayConfirm || !match.finishedAt} onPress={() => {
        setResultType('NORMAL'); setWinnerSide(null); setError(null);
        setReview({ match, games: games.map((game) => ({ ...game })), key: gameReviewKey(match, games) });
      }} />
    </>}
    <Modal visible={Boolean(review) && operation.available} transparent animationType="fade" onRequestClose={() => setReview(null)}>
      <View style={{ flex: 1, padding: 20, backgroundColor: '#0008', justifyContent: 'center' }}>
        <ScrollView accessibilityViewIsModal style={{ maxHeight: '90%', width: '100%', maxWidth: 620, alignSelf: 'center' }}>
          <View style={s.card}>
            <Text accessibilityRole="header" style={s.heading}>{t.reviewTitle}</Text>
            <Text style={s.body}>{review?.match.side1?.displayName} — {review?.match.side2?.displayName}</Text>
            {review?.games.map((game, index) => <Text key={index} style={s.body}>
              {t.game} {index + 1}: {game.score1}–{game.score2}
            </Text>)}
            <Text style={s.body}>{t.result}</Text>
            <Pills value={resultType} onChange={(value) => { if (!operation.busy) setResultType(value); }}
              items={[{ value: 'NORMAL', label: t.normal }, { value: 'RETIRED', label: t.retired }]} />
            {resultType === 'RETIRED' && <>
              <Text style={s.body}>{t.winner}</Text>
              <Pills value={String(winnerSide ?? '')} onChange={(side) => { if (!operation.busy) setWinnerSide(side === '1' ? 1 : 2); }}
                items={([{ value: '1', label: review?.match.side1?.displayName ?? '1' },
                  { value: '2', label: review?.match.side2?.displayName ?? '2' }])} />
            </>}
            {body && <Text style={s.body}>{t.winner}: {body.winnerSide === 1 ? review?.match.side1?.displayName : review?.match.side2?.displayName}</Text>}
            {!body && <Notice text={t.invalidResult} />}
            {reviewChanged && <Notice text={t.reviewChanged} />}
            {error && <Notice text={error} />}
            <Text style={s.body}>{t.confirmHelp}</Text>
            <Button label={operation.busy ? t.saving : t.confirm} disabled={blocked || !mayConfirm || !body || reviewChanged}
              onPress={() => void write('confirm')} />
            <Button label={t.dismiss} disabled={operation.busy} onPress={() => setReview(null)} />
          </View>
        </ScrollView>
      </View>
    </Modal>
  </View>;
}
