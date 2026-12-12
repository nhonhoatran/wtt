import { usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Modal, Text, View } from 'react-native';
import type { AdminLiveState } from '@kamito/shared';
import { Button, Notice, s } from '../../components/ui';
import type { StaffMatchDetail } from './contracts';
import { ConfirmAction, StaffField } from './controls';
import { gameError, useGameCopy } from './game-copy';
import { useGameOperation } from './game-operation';
import { editGameDraft, gameServerKey, makeGameDraft, syncGameDraft, validProgress } from './game-state';
import { StaffError } from './staff-api';

export function GameEditor({ match, disabled, onSaved, onDirty }: {
  match: StaffMatchDetail; disabled: boolean; onSaved: () => void; onDirty: (dirty: boolean) => void;
}) {
  const t = useGameCopy();
  const operation = useGameOperation(match.id);
  const [draft, setDraft] = useState(() => makeGameDraft(match));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [ownBusy, setOwnBusy] = useState(false);
  const [leave, setLeave] = useState<(() => void) | null>(null);
  const latest = useRef({ match, disabled });
  latest.current = { match, disabled };
  const stale = draft.matchId !== match.id || draft.needsReload || draft.serverKey !== gameServerKey(match);
  const unavailable = disabled || operation.busy || !operation.available
    || !match.canEnter || !match.ready || match.isTie || !match.format
    || !operation.session?.user.permissions.includes('matches.update');
  const blocked = unavailable || match.status !== 'LIVE';
  useEffect(() => {
    if (!operation.busy) setDraft((old) => syncGameDraft(old, match));
  }, [match, operation.busy]);
  useEffect(() => {
    onDirty(draft.dirty || draft.needsReload || ownBusy || draft.version > match.version);
  }, [draft.dirty, draft.needsReload, draft.version, match.version, ownBusy, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);
  usePreventRemove(draft.dirty || draft.needsReload || operation.busy, ({ repeat }) => {
    if (operation.busy) setError(t.wait);
    else setLeave(() => repeat);
  });

  const edit = (rows: typeof draft.rows) => {
    if (blocked || stale) return;
    setDraft((old) => editGameDraft(old, rows));
    setSaved(false);
    setError(null);
  };
  async function write(start = false) {
    if (unavailable || stale || (start ? match.status !== 'SCHEDULED' : blocked || !draft.dirty)) return;
    const games = start ? null : validProgress(draft.rows, match);
    if (!start && !games) { setError(t.invalid); return; }
    let submitted = false;
    setOwnBusy(true);
    setSaved(false);
    setError(null);
    try {
      const result = await operation.run(async (signal) => {
        const live = await operation.controller.request<{ data: AdminLiveState }>(`/umpire/matches/${match.id}/live`, { signal });
        if (live.data.mode !== 'GAME') throw new StaffError(409, 'STALE_DRAFT');
        const current = await operation.controller.request<{ data: StaffMatchDetail }>(`/umpire/matches/${match.id}`, { signal });
        if (gameServerKey(current.data) !== draft.serverKey || latest.current.disabled
          || gameServerKey(latest.current.match) !== draft.serverKey) throw new StaffError(409, 'STALE_DRAFT');
        if (!current.data.canEnter || current.data.status !== (start ? 'SCHEDULED' : 'LIVE') || current.data.isTie)
          throw new StaffError(403, 'MATCH_NOT_ASSIGNED');
        submitted = true;
        return operation.controller.request<{ data: StaffMatchDetail }>(`/umpire/matches/${match.id}/${start ? 'start' : 'save-progress'}`, {
          method: 'POST', body: { expectedVersion: draft.version, ...(!start && { games }) }, signal,
        });
      });
      setDraft(makeGameDraft(result.data));
      setSaved(true);
      onSaved();
    } catch (failure) {
      setError(gameError(failure, t));
      if (failure instanceof StaffError && failure.statusCode === 409
        || submitted && (!(failure instanceof StaffError) || failure.statusCode === 0 || failure.statusCode >= 500 || failure.statusCode === 408)) {
        // A lost response can follow a committed write. Do not retry before reading server state.
        setDraft((old) => ({ ...old, needsReload: true }));
      }
    } finally { setOwnBusy(false); }
  }
  async function reload() {
    setOwnBusy(true);
    setError(null);
    setSaved(false);
    try {
      const current = await operation.run((signal) => operation.controller.request<{ data: StaffMatchDetail }>(
        `/umpire/matches/${match.id}`, { signal }));
      setDraft(makeGameDraft(current.data));
      onSaved();
    } catch (failure) { setError(gameError(failure, t)); }
    finally { setOwnBusy(false); }
  }
  return <View style={s.section}>
    <Text accessibilityRole="header" style={s.heading}>{t.title}</Text>
    {match.status === 'SCHEDULED' && <Button label={t.start} disabled={unavailable || stale} onPress={() => void write(true)} />}
    {draft.dirty && <Notice text={t.draft} />}
    {stale && <Notice text={t.changed} />}
    {error && <Notice text={error} />}
    {saved && <Text accessibilityLiveRegion="polite" style={s.body}>{t.saved}</Text>}
    {!draft.rows.length && <Text style={s.muted}>{t.empty}</Text>}
    {draft.rows.map((row, index) => <View key={index} style={s.card}>
      <Text accessibilityRole="header" style={s.heading}>{t.game} {index + 1}</Text>
      <View style={s.row}>
        {(['score1', 'score2'] as const).map((side) => <StaffField key={side}
          label={`${side === 'score1' ? match.side1?.displayName ?? '1' : match.side2?.displayName ?? '2'} · ${t.score}`}
          keyboardType="number-pad" inputMode="numeric" maxLength={3} value={row[side]}
          editable={!blocked && !stale} selectTextOnFocus
          onChangeText={(value) => edit(draft.rows.map((item, i) => i === index ? { ...item, [side]: value } : item))} />)}
      </View>
    </View>)}
    <View style={s.row}>
      <Button label={t.add} disabled={blocked || stale || draft.rows.length >= (match.format?.bestOf ?? 0)}
        onPress={() => edit([...draft.rows, { score1: '', score2: '' }])} />
      <Button label={t.remove} disabled={blocked || stale || !draft.rows.length}
        onPress={() => edit(draft.rows.slice(0, -1))} />
    </View>
    <Button label={operation.busy ? t.saving : t.save} disabled={blocked || stale || !draft.dirty} onPress={() => void write()} />
    <ConfirmAction label={t.reload} title={t.reloadTitle} description={t.reloadHelp}
      disabled={operation.busy || !operation.available} onConfirm={() => void reload()} />
    <Modal visible={Boolean(leave) && operation.available} transparent animationType="fade" onRequestClose={() => setLeave(null)}>
      <View style={{ flex: 1, padding: 20, backgroundColor: '#0008', justifyContent: 'center' }}>
        <View accessibilityViewIsModal style={[s.card, { maxWidth: 620, width: '100%', alignSelf: 'center' }]}>
          <Text accessibilityRole="header" style={s.heading}>{t.leaveTitle}</Text>
          <Text style={s.body}>{t.leaveHelp}</Text>
          <Button label={t.leave} disabled={operation.busy} onPress={() => {
            setDraft((old) => ({ ...old, dirty: false, needsReload: false }));
            onDirty(false);
            const repeat = leave;
            setLeave(null);
            repeat?.();
          }} />
          <Button label={t.cancel} onPress={() => setLeave(null)} />
        </View>
      </View>
    </Modal>
  </View>;
}
