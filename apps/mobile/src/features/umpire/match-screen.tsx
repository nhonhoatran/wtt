import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Notice, Screen, s } from '../../components/ui';
import { useLocale } from '../../i18n/locale';
import type { StaffMatchDetail } from './contracts';
import { errorText, useUmpireCopy } from './copy';
import { GameEditor } from './game-editor';
import { PointScoring } from './point-scoring';
import { ResultActions } from './result-actions';
import { useStaffSession } from './session';
import { useStaffData } from './use-staff-data';
import { usePointQueue } from './use-point-queue';

function ScoreEntry({ match, refresh, disabled, denied }: {
  match: StaffMatchDetail; refresh: () => void; disabled: boolean; denied: boolean;
}) {
  const t = useUmpireCopy();
  // One scoped owner also hydrates its durable base when the live endpoint is offline.
  const live = usePointQueue(match.id);
  const [dirty, setDirty] = useState(false);
  if (!live.state.server) return <>
    {live.state.problem && <Notice text={live.state.problem === 'storage' ? t.storage : t.offline} />}
    <Button label={t.retry} disabled={live.state.loading} onPress={() => void live.queue.reload()} />
  </>;
  // A mode switch cannot discard an unsaved GAME draft through conditional unmount.
  const holdingGameDraft = dirty && live.state.server.mode !== 'GAME';
  if (!holdingGameDraft && (live.state.server.mode === 'POINT' || live.state.pending > 0))
    return <PointScoring match={match} onSaved={refresh} live={live} denied={denied} />;
  const gameDisabled = disabled || !live.state.active || live.state.loading
    || live.state.problem !== null || live.state.pending > 0 || live.state.server.mode !== 'GAME';
  return <>
    {holdingGameDraft && <Notice text={t.modeChanged} />}
    {live.state.problem && <Notice text={live.state.problem === 'storage' ? t.storage : t.offline} />}
    <GameEditor match={match} disabled={gameDisabled} onSaved={refresh} onDirty={setDirty} />
    <ResultActions match={match} games={match.games} disabled={gameDisabled || dirty} onSaved={refresh} />
  </>;
}
export function UmpireMatchScreen({ id }: { id: string }) {
  const t = useUmpireCopy();
  const { t: publicCopy } = useLocale();
  const { session, mode } = useStaffSession();
  const detail = useStaffData<{ data: StaffMatchDetail }>(`/umpire/matches/${encodeURIComponent(id)}`, 10_000);
  const match = detail.data?.data;
  const disabled = mode !== 'ready' || Boolean(detail.error) || !match?.canEnter || match?.status === 'OFFICIAL'
    || !session?.user.permissions.includes('matches.update');
  return <Screen title={match ? `${publicCopy.match} #${match.matchNo}` : t.umpire}
    subtitle={match ? `${match.eventName ?? ''} · ${match.subEventName}` : undefined}
    refresh={detail.refresh} refreshing={detail.loading}>
    {detail.error && <Notice text={errorText(detail.error, t)!} />}
    {!match && detail.loading && <Text style={s.body}>{publicCopy.loading}</Text>}
    {match && <>
      <View style={s.card}>
        <Text style={s.heading}>{match.side1?.displayName ?? publicCopy.pending}</Text>
        <Text style={s.heading}>{match.side2?.displayName ?? publicCopy.pending}</Text>
        <Text style={s.muted}>{publicCopy[match.status]} · {match.tableName ?? '—'}</Text>
      </View>
      {!match.ready && <Notice text={t.notReady} />}
      {disabled && <Notice text={t.readOnly} />}
      {match.isTie ? <Notice text={t.tieUnsupported} />
        : <ScoreEntry match={match} refresh={detail.refresh} disabled={disabled || !match.ready}
          denied={Boolean(detail.error && !['NETWORK', 'UNAVAILABLE', 'TOO_MANY_REQUESTS'].includes(detail.error))} />}
    </>}
  </Screen>;
}
