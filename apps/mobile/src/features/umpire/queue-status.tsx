import { Text, View } from 'react-native';
import { Button, Notice, s } from '../../components/ui';
import { ConfirmAction } from './controls';
import { useUmpireCopy } from './copy';
import type { PointQueue, QueueSnapshot } from './queue/controller';

export function QueueStatus({ queue, state }: { queue: PointQueue; state: QueueSnapshot }) {
  const t = useUmpireCopy();
  const blocks: Partial<Record<NonNullable<QueueSnapshot['block']>, string>> = {
    conflict: t.conflict, finished: t.held, denied: t.unassigned, invalid: t.invalid,
    uncertain: t.uncertain, storage: t.storage, session: t.sessionOffline, owner: t.owner,
    'queue-full': t.queueFull, decided: t.decided, closed: t.closed, 'needs-set': t.needsSet,
  };
  const text = state.block ? blocks[state.block] : state.problem === 'network' ? t.offline
    : state.problem === 'server' ? t.server : null;
  return <View style={s.section}>
    <Text accessibilityRole="status" accessibilityLiveRegion="polite" style={s.body}>
      {state.loading && !state.server ? '…' : state.sending ? t.sending : state.pending ? `${t.pending}: ${state.pending}` : t.synced}
    </Text>
    {text && <Notice text={text} />}
    {(state.problem || state.pending > 0 || state.block === 'conflict') &&
      <Button label={t.retry} disabled={state.sending || !state.active} onPress={() => void queue.reload()} />}
    {state.pending > 0 && <ConfirmAction label={t.discard} title={t.discardTitle} description={t.discardHelp}
      disabled={state.sending || !state.active} onConfirm={() => void queue.discard()}>
      <Text style={s.body}>{t.pending}: {state.pending}</Text>
      {state.queue.slice(0, 8).map((item) => <Text key={item.clientKey} style={s.small}>
        {item.gameNo} · {item.action === 'POINT' ? `${t.addPoint} ${item.side}`
          : item.action === 'SET' ? `${item.score1}–${item.score2}` : t.undo}
      </Text>)}
    </ConfirmAction>}
  </View>;
}
