import { useIsFocused } from 'expo-router/react-navigation';
import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { Button, Notice, colors, s } from '../../components/ui';
import { useLocale } from '../../i18n/locale';
import type { StaffMatchDetail } from './contracts';
import { StaffField } from './controls';
import { errorText, useUmpireCopy } from './copy';
import { useGameOperation } from './game-operation';
import { StaffError } from './staff-api';
import { QueueStatus } from './queue-status';
import { ResultActions } from './result-actions';
import { useStaffSession } from './session';
import type { usePointQueue } from './use-point-queue';

export function PointScoring({ match, onSaved, live, denied }: {
  match: StaffMatchDetail; onSaved: () => void; live: ReturnType<typeof usePointQueue>; denied: boolean;
}) {
  const { queue, state } = live;
  const operation = useGameOperation(match.id);
  const { mode, session } = useStaffSession();
  const focused = useIsFocused();
  const t = useUmpireCopy();
  const { t: publicCopy } = useLocale();
  const [editing, setEditing] = useState(false);
  const [scores, setScores] = useState(['', '']);
  const [editError, setEditError] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const view = state.view;
  const server = state.server;
  const editable = !denied && match.canEnter && match.ready && session?.user.permissions.includes('matches.update');
  const disabled = !editable || state.block !== null || mode !== 'ready' || !focused || operation.busy;
  const mutate = async (action: () => Promise<boolean>) => {
    setActionError(null);
    try { return await operation.run(() => action()); }
    catch (error) { setActionError(errorText(error instanceof StaffError ? error.code : 'NETWORK', t)); return false; }
  };
  const game = view?.current;
  const saveEdit = async () => {
    if (!scores.every((score) => /^\d{1,2}$/.test(score))) { setEditError(true); return; }
    if (await mutate(() => queue.setGame(Number(scores[0]), Number(scores[1])))) { setEditing(false); setEditError(false); }
    else setEditError(true);
  };
  const currentMatch = server ? { ...match, status: server.status as StaffMatchDetail['status'],
    version: server.version, finishedAt: server.finishedAt ?? null, games: server.games } : match;
  return <View style={s.section}>
    <Text accessibilityRole="header" style={s.heading}>{t.pointsMode}</Text>
    <QueueStatus queue={queue} state={state} />
    {actionError && <Notice text={actionError} />}
    {state.loading && !server && <Text style={s.body}>{publicCopy.loading}</Text>}
    <Text style={s.muted}>{publicCopy.game} {game?.gameNo ?? view?.games.length ?? 1}
      {view && ` · ${view.gamesWon[0]}–${view.gamesWon[1]}`}</Text>
    <View style={{ flexDirection: 'row', gap: 12 }}>
      {([1, 2] as const).map((side) => {
        const name = (side === 1 ? match.side1 : match.side2)?.displayName ?? publicCopy.pending;
        return <Pressable key={side} accessibilityRole="button" accessibilityLabel={`${t.addPoint} ${name}`}
          accessibilityState={{ disabled }} disabled={disabled} onPress={() => void mutate(() => queue.tap(side))}
          style={[s.card, { flex: 1, minHeight: 180, alignItems: 'center', justifyContent: 'center',
            borderColor: colors.navy, opacity: disabled ? 0.55 : 1, padding: 12 }]}>
          <Text style={[s.body, { textAlign: 'center', fontWeight: '700' }]}>{name}</Text>
          <Text style={[s.title, { fontSize: 52, lineHeight: 64 }]}>{side === 1 ? game?.score1 ?? '—' : game?.score2 ?? '—'}</Text>
          <Text style={s.muted}>+1</Text>
        </Pressable>;
      })}
    </View>
    <View style={s.row}>
      <Button label={t.undo} disabled={!editable || !focused || mode !== 'ready' || operation.busy || !view?.lastSeq
        || (state.block !== null && !['decided', 'finished', 'queue-full'].includes(state.block))}
        onPress={() => void mutate(() => queue.undo())} />
      <Button label={t.edit} disabled={!editable || operation.busy || !game || (state.block !== null && state.block !== 'needs-set')}
        onPress={() => { setScores([String(game!.score1), String(game!.score2)]); setEditError(false); setEditing(true); }} />
    </View>
    <Text accessibilityLiveRegion="polite" style={s.small}>
      {server?.current && `${publicCopy.updated}: ${server.current.score1}–${server.current.score2}`}
    </Text>
    {view && <View style={s.card}>
      <Text style={s.heading}>{t.savedGames}</Text>
      {view.games.map((saved, i) => <Text key={i} style={s.body}>{publicCopy.game} {i + 1}: {saved.score1}–{saved.score2}</Text>)}
    </View>}
    <ResultActions match={currentMatch} games={server ? [...server.games,
      ...(server.current && (server.current.score1 > 0 || server.current.score2 > 0) ? [server.current] : [])] : match.games}
      allowUnfinish={!denied && state.block === 'finished' && state.problem === null && !state.sending && state.active}
      disabled={denied || !server || !focused || !state.active || state.loading || state.sending || state.pending > 0
        || state.problem !== null || (state.block !== null && !['decided', 'finished', 'closed'].includes(state.block))}
      onSaved={() => { void queue.reload(); onSaved(); }} />
    <Modal visible={editing && mode === 'ready' && focused} transparent animationType="fade" onRequestClose={() => setEditing(false)}>
      <View style={{ flex: 1, padding: 20, backgroundColor: '#0008', justifyContent: 'center' }}>
        <View accessibilityViewIsModal style={[s.card, { maxWidth: 620, width: '100%', alignSelf: 'center' }]}>
          <Text accessibilityRole="header" style={s.heading}>{t.edit}</Text>
          {([0, 1] as const).map((side) => <StaffField key={side} label={side === 0 ? t.score1 : t.score2}
            value={scores[side]} onChangeText={(value) => setScores((old) => old.map((score, i) => i === side ? value : score))}
            keyboardType="number-pad" maxLength={2} />)}
          {editError && <Notice text={t.invalidScore} />}
          <Button label={t.apply} disabled={!editable || operation.busy || (state.block !== null && state.block !== 'needs-set')}
            onPress={() => void saveEdit()} />
          <Button label={t.cancel} onPress={() => setEditing(false)} />
        </View>
      </View>
    </Modal>
  </View>;
}
