import { effectiveRosterMax, TEAM_TIE_FORMATS, type TeamView } from '@kamito/shared';
import { Button, Flex, Modal, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { genderForRule, type EntryRecord, type EntrySubEvent } from './entry-labels';
import { TeamMemberAddRow } from './team-member-add-row';
import { TeamRenameForm } from './team-rename-form';
import { TeamRosterRows } from './team-roster-rows';
import { useTeamRoster } from './use-team-roster';

/** The hub's wider modal width, so the lookup and its button stay on one line. */
const MODAL_WIDTH = 640;

interface TeamRosterModalProps {
  /** The team entry whose roster is open; null = closed. */
  entry: EntryRecord | null;
  subEvent: EntrySubEvent;
  canOverride: boolean;
  /** Without tournaments.update the roster is listed only: no add, remove, captain or rename. */
  readOnly: boolean;
  onClose: () => void;
  onChanged: () => void;
}

/** "Thành viên" dialog of a team entry: each add, remove, captain change and rename is its own write. */
export function TeamRosterModal({ entry, subEvent, canOverride, readOnly, onClose, onChanged }: TeamRosterModalProps) {
  // Kept through the close animation, so the title and rows do not blank out while the dialog fades.
  const [shown, setShown] = useState<EntryRecord | null>(null);
  const [teamName, setTeamName] = useState('');
  if (entry && entry !== shown) {
    setShown(entry);
    setTeamName(entry.team?.name ?? '');
  }
  const team = shown?.team;
  return (
    <Modal
      title={`Thành viên · ${teamName}`}
      open={Boolean(entry?.team)}
      onCancel={onClose}
      afterClose={() => setShown(null)}
      width={MODAL_WIDTH}
      destroyOnHidden
      footer={<Button onClick={onClose}>Đóng</Button>}
    >
      {shown && team && (
        <RosterBody key={shown.id} entry={{ ...shown, team }} subEvent={subEvent} canOverride={canOverride} readOnly={readOnly} onChanged={onChanged} onRenamed={setTeamName} />
      )}
    </Modal>
  );
}

interface RosterBodyProps {
  entry: EntryRecord & { team: TeamView };
  subEvent: EntrySubEvent;
  canOverride: boolean;
  readOnly: boolean;
  onChanged: () => void;
  onRenamed: (name: string) => void;
}

function RosterBody({ entry, subEvent, canOverride, readOnly, onChanged, onRenamed }: RosterBodyProps) {
  const roster = useTeamRoster(entry, onChanged);
  const format = subEvent.teamFormat ? TEAM_TIE_FORMATS[subEvent.teamFormat] : undefined;
  const members = roster.team.members;
  const rosterMax = format ? effectiveRosterMax(format, subEvent.teamRosterMax) : 0;
  const full = Boolean(format) && members.length >= rosterMax;
  const fullLine = useRef<HTMLElement>(null);
  const wasFull = useRef(full);
  // The add row gives way to the full line; keep focus in the dialog by moving it there (not when the dialog opens already full).
  useEffect(() => {
    if (full && !wasFull.current) fullLine.current?.focus();
    wasFull.current = full;
  }, [full]);
  const rename = async (name: string, club: string | null) => {
    const refused = await roster.rename(name, club);
    if (!refused) onRenamed(name);
    return refused;
  };

  return (
    <Flex vertical gap="middle">
      {format && (
        <Typography.Text type="secondary">
          Cần {format.minPlayers}–{rosterMax} VĐV theo {subEvent.teamRosterMax != null ? 'nội dung' : 'thể thức'}.
        </Typography.Text>
      )}
      {!readOnly && <TeamRenameForm team={roster.team} saving={roster.saving} onSave={rename} />}
      {members.length === 0 && <Typography.Text type="secondary">Chưa có thành viên</Typography.Text>}
      <TeamRosterRows members={members} saving={roster.saving} readOnly={readOnly} onCaptain={roster.setCaptain} onClearCaptain={roster.clearCaptain} onRemove={roster.removeMember} />
      {!readOnly &&
        (format && full ? (
          <Typography.Text type="secondary" ref={fullLine} tabIndex={-1} role="status">
            Đã đủ {rosterMax} VĐV.
          </Typography.Text>
        ) : (
          <TeamMemberAddRow roster={roster} gender={genderForRule(subEvent.discipline.genderRule)} canOverride={canOverride} />
        ))}
    </Flex>
  );
}
