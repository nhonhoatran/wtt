import { sideSlots, TEAM_TIE_FORMATS, type TeamMemberView, type TieView } from '@kamito/shared';
import { Alert, Button, Flex, Select, Tag, Typography } from 'antd';
import { useCallback, useEffect, useRef, useState } from 'react';
import { slotTitle } from './tie-rubber-labels';
import { TieSideLotPicker } from './tie-side-lot-picker';

type Side = 1 | 2;

interface TieLineupEditorProps {
  tie: TieView;
  names: Record<Side, string>;
  /** May change the order (`matches.update`, own tie, not decided); otherwise the order is text. */
  editable: boolean;
  busy: boolean;
  onSave: (side: Side, slots: Record<string, string>) => void;
  onDirtyChange: (side: Side, dirty: boolean) => void;
  /** Records which team drew A-B-C (sub-events with the lot switch); without it the lot is shown as text. */
  onSetSides?: (abcSide: Side) => void;
}

const LOT_FIRST = 'Nhập kết quả bốc thăm bên A-B-C trước khi xếp thứ tự thi đấu';

const NO_PLAYER = '—';
const sameSlots = (a: Record<string, string>, b: Record<string, string>) => Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([slot, id]) => b[slot] === id);
const FREE_PAIR = ['D1', 'D2'];
/** Slots that may not hold the same player as `slot`: the other singles slots, or the other half of the free pair. */
const rivalSlots = (slot: string, slots: readonly string[]) =>
  FREE_PAIR.includes(slot) ? FREE_PAIR.filter((other) => other !== slot) : slots.filter((other) => other !== slot && !FREE_PAIR.includes(other));
/** Both teams' order of play, side by side like the versus panel: a letter tag and the player picked from that team's roster. */
export function TieLineupEditor({ tie, names, editable, busy, onSave, onDirtyChange, onSetSides }: TieLineupEditorProps) {
  const preset = TEAM_TIE_FORMATS[tie.format];
  // The lot cannot change under an unsaved pick: its letters would no longer belong to the column.
  const [dirtySides, setDirtySides] = useState<Record<Side, boolean>>({ 1: false, 2: false });
  const dirtyChange = useCallback(
    (side: Side, dirty: boolean) => {
      setDirtySides((current) => (current[side] === dirty ? current : { ...current, [side]: dirty }));
      onDirtyChange(side, dirty);
    },
    [onDirtyChange],
  );
  // Stable per side, so a column's dirty effect re-runs only when its own state changes.
  const dirtyOf = { 1: useCallback((dirty: boolean) => dirtyChange(1, dirty), [dirtyChange]), 2: useCallback((dirty: boolean) => dirtyChange(2, dirty), [dirtyChange]) };
  const sides = [
    { side: 1 as const, slots: sideSlots(preset, 1, tie.abcSide), saved: tie.lineup.side1, locked: tie.lockedSlots.side1, roster: tie.rosters.side1 },
    { side: 2 as const, slots: sideSlots(preset, 2, tie.abcSide), saved: tie.lineup.side2, locked: tie.lockedSlots.side2, roster: tie.rosters.side2 },
  ];
  return (
    <Flex vertical gap="small">
      <Typography.Text strong>Thứ tự thi đấu</Typography.Text>
      {tie.sideByLot && <TieSideLotPicker tie={tie} names={names} editable={editable && onSetSides !== undefined} blocked={dirtySides[1] || dirtySides[2]} busy={busy} onSave={(abcSide) => onSetSides?.(abcSide)} />}
      {tie.sidesPending && editable && <Alert type="info" showIcon message={LOT_FIRST} />}
      <Flex wrap gap="middle">
        {sides.map((item) => (
          // A server refresh updates a clean column but never remounts over an unsaved pick.
          <LineupColumn key={item.side} {...item} team={names[item.side]} editable={editable && !tie.sidesPending} busy={busy} onSave={(slots) => onSave(item.side, slots)} onDirtyChange={dirtyOf[item.side]} />
        ))}
      </Flex>
    </Flex>
  );
}

interface LineupColumnProps {
  team: string;
  slots: string[];
  saved: Record<string, string>;
  locked: string[];
  roster: TeamMemberView[];
  editable: boolean;
  busy: boolean;
  onSave: (slots: Record<string, string>) => void;
  onDirtyChange: (dirty: boolean) => void;
}

function LineupColumn({ team, slots, saved, locked, roster, editable, busy, onSave, onDirtyChange }: LineupColumnProps) {
  const [picked, setPicked] = useState<Record<string, string>>(saved);
  const previousSaved = useRef({ ...saved });
  const dirty = !sameSlots(picked, saved);
  // Refetching must preserve editable picks, but a server-locked slot cannot keep a hidden unsaved value.
  useEffect(() => {
    setPicked((current) => {
      const wasClean = sameSlots(current, previousSaved.current);
      previousSaved.current = { ...saved };
      if (wasClean) return saved;
      const next = { ...current };
      for (const slot of locked) {
        if (saved[slot]) next[slot] = saved[slot];
        else delete next[slot];
      }
      return sameSlots(current, next) ? current : next;
    });
  }, [saved, locked]);
  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
  const options = roster.map((member) => ({ value: member.playerId, label: member.fullName }));
  // A player plays one singles slot, and the free pair is two different players (the API refuses both): those are left out.
  const optionsFor = (slot: string) => {
    const taken = new Set(rivalSlots(slot, slots).map((other) => picked[other]));
    return options.filter((option) => !taken.has(option.value));
  };
  const nameOf = (id: string | undefined) => (id ? (roster.find((member) => member.playerId === id)?.fullName ?? NO_PLAYER) : NO_PLAYER);
  const open = editable && slots.some((slot) => !locked.includes(slot));
  const pick = (slot: string, playerId: string | undefined) =>
    setPicked((current) => {
      const next = { ...current };
      if (playerId) next[slot] = playerId;
      else delete next[slot];
      return next;
    });

  return (
    <Flex vertical gap="small" style={{ flex: '1 1 200px', minWidth: 0 }}>
      <Typography.Text strong style={{ overflowWrap: 'anywhere' }}>
        {team}
      </Typography.Text>
      {slots.map((slot) => (
        <Flex key={slot} align="center" gap="small">
          <Tag style={{ flex: 'none', marginInlineEnd: 0 }}>{slotTitle(slot)}</Tag>
          {open && !locked.includes(slot) ? (
            <Select
              aria-label={`${slotTitle(slot)} · ${team}`}
              showSearch
              optionFilterProp="label"
              allowClear
              placeholder="Chọn VĐV"
              options={optionsFor(slot)}
              value={picked[slot]}
              onChange={(value?: string) => pick(slot, value)}
              style={{ flex: 1, minWidth: 0 }}
            />
          ) : (
            <Typography.Text style={{ overflowWrap: 'anywhere' }}>{nameOf(saved[slot])}</Typography.Text>
          )}
        </Flex>
      ))}
      {open && (
        <Button type="primary" disabled={!dirty} loading={busy && dirty} onClick={() => onSave(picked)} style={{ alignSelf: 'flex-start' }}>
          Lưu thứ tự thi đấu
        </Button>
      )}
    </Flex>
  );
}
