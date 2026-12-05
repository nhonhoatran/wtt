import { PlusOutlined } from '@ant-design/icons';
import { App, Button, Flex, Input } from 'antd';
import { useState } from 'react';
import { apiFetch } from '../../api/http-client';
import { UnitSelect } from '../../components/unit-select';
import { AddEntryFeedbackText } from './add-entry-feedback';
import { showWarnings, TEAM_CLUB_INPUT_WIDTH, TEAM_NAME_INPUT_WIDTH, TEAM_TEXT_MAX, type EntryRecord, type EntrySubEvent, type EntryWriteResult } from './entry-labels';
import type { AddEntryFeedback } from './use-add-entry';
import { refusalFeedback } from './use-team-roster';

interface AddTeamEntryFormProps {
  subEvent: EntrySubEvent;
  /** Called with the new entry; the tab opens its roster. */
  onAdded: (entry: EntryRecord) => Promise<unknown>;
}

/** Adds a team by name (and club); members are added in the roster dialog that opens next. */
export function AddTeamEntryForm({ subEvent, onAdded }: AddTeamEntryFormProps) {
  const { message } = App.useApp();
  const [name, setName] = useState('');
  const [club, setClub] = useState('');
  const [unitId, setUnitId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<AddEntryFeedback | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const teamName = name.trim();
    if (!teamName || saving) return;
    setSaving(true);
    try {
      const res = await apiFetch<EntryWriteResult<EntryRecord>>(`/admin/sub-events/${subEvent.id}/team-entries`, {
        method: 'POST',
        body: { name: teamName, club: club.trim() || null, ...(unitId && { unitId }) },
      });
      setFeedback(null);
      setName('');
      setClub('');
      setUnitId(null);
      message.success(`Đã thêm ${res.data.competitor.displayName}`);
      showWarnings(message, res.warnings);
      await onAdded(res.data);
    } catch (error) {
      setFeedback(refusalFeedback(error, 'Không thêm được, thử lại'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Flex vertical gap="small">
      <Flex gap="small" wrap align="center">
        <Input
          aria-label="Tên đội"
          placeholder="Tên đội"
          autoFocus
          maxLength={TEAM_TEXT_MAX}
          value={name}
          status={feedback ? 'error' : undefined}
          onChange={(event) => {
            setFeedback(null);
            setName(event.target.value);
          }}
          onPressEnter={() => void submit()}
          style={{ width: TEAM_NAME_INPUT_WIDTH }}
        />
        <Input
          aria-label="CLB"
          placeholder="CLB (không bắt buộc)"
          maxLength={TEAM_TEXT_MAX}
          value={club}
          onChange={(event) => setClub(event.target.value)}
          onPressEnter={() => void submit()}
          style={{ width: TEAM_CLUB_INPUT_WIDTH }}
        />
        <UnitSelect value={unitId} onChange={setUnitId} placeholder="Đơn vị (không bắt buộc)" aria-label="Đơn vị" style={{ width: TEAM_CLUB_INPUT_WIDTH }} />
        <Button type="primary" icon={<PlusOutlined />} disabled={!name.trim()} loading={saving} onClick={() => void submit()}>
          Thêm đội
        </Button>
      </Flex>
      {feedback && <AddEntryFeedbackText feedback={feedback} canOverride={false} saving={saving} onOverride={async () => false} />}
    </Flex>
  );
}
