import { Alert, Button, Checkbox, DatePicker, Flex, List, Modal, Tag, Typography } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useState } from 'react';
import type { SessionPresetKey, SessionPresetView } from '@kamito/shared';
import { ApiError, apiFetch } from '../../api/http-client';
import { DISPLAY_DATE_FORMAT, type EventRecord } from '../../resources/events/event-labels';
import type { SessionRecord } from './schedule-types';
import { useSessionPresets } from './use-session-presets';
import { useVenueTables } from './use-venue-tables';

const API_DATE_FORMAT = 'YYYY-MM-DD';

interface PresetResult {
  preset: SessionPresetView;
  session?: SessionRecord;
  error?: string;
}

/** Session code of a quick-created session, e.g. D1503-SANG. */
export const quickSessionCode = (date: string, preset: Pick<SessionPresetView, 'codeSuffix'>) => `D${date.slice(8, 10)}${date.slice(5, 7)}-${preset.codeSuffix}`;

interface Props {
  event: EventRecord;
  defaultDate: string | undefined;
  /** Sessions the event already has: presets whose start time is taken that day are not offered again. */
  existing: SessionRecord[];
  onClose: () => void;
  /** Called once with the sessions that were created, when the modal closes. */
  onCreated: (created: SessionRecord[]) => void;
}

/** "Tạo nhanh 3 buổi": one `POST /sessions` per ticked preset on one day, every active table of the venue; a failed one (code taken) does not stop the others. */
export function SessionQuickCreateModal({ event, defaultDate, existing, onClose, onCreated }: Props) {
  const presets = useSessionPresets();
  const tables = useVenueTables(event.venueId);
  const [date, setDate] = useState<Dayjs | null>(dayjs(defaultDate ?? event.startDate));
  const [picked, setPicked] = useState<SessionPresetKey[]>(['MORNING', 'AFTERNOON', 'EVENING']);
  const [results, setResults] = useState<PresetResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const created = (results ?? []).flatMap((r) => (r.session ? [r.session] : []));
  const noVenue = !event.venueId;
  const noTables = tables.data?.length === 0;
  const day = date?.format(API_DATE_FORMAT);
  const onDay = existing.filter((item) => item.date === day);
  const taken = (preset: SessionPresetView) => onDay.some((item) => item.startTime === preset.startTime);
  const chosen = (presets.data ?? []).filter((p) => picked.includes(p.key) && !taken(p));
  const ready = Boolean(date && chosen.length > 0 && tables.data && !noVenue && !noTables);

  const create = async () => {
    if (!date || !presets.data || !tables.data) return;
    setBusy(true);
    const out: PresetResult[] = [];
    for (const preset of chosen) {
      try {
        const body = { date: day, code: quickSessionCode(day!, preset), name: preset.name, nameEn: preset.nameEn, startTime: preset.startTime, endTime: null, venueId: event.venueId, tableIds: tables.data.map((t) => t.id) };
        const res = await apiFetch<{ data: SessionRecord }>(`/admin/events/${event.id}/sessions`, { method: 'POST', body });
        out.push({ preset, session: res.data });
      } catch (error) {
        out.push({ preset, error: error instanceof ApiError ? (error.errors ? Object.values(error.errors)[0] : undefined) ?? error.message : 'Không tạo được buổi' });
      }
    }
    setResults(out);
    setBusy(false);
  };

  // Closing mid-loop would leave sessions being created behind a list that never reloads.
  const close = () => busy ? undefined : (created.length > 0 ? onCreated(created) : onClose());
  return (
    <Modal
      open
      title="Tạo nhanh 3 buổi"
      onCancel={close}
      destroyOnHidden
      maskClosable={false}
      keyboard={!busy}
      closable={!busy}
      width={520}
      footer={results ? <Button type="primary" onClick={close}>Đóng</Button> : [
        <Button key="cancel" disabled={busy} onClick={onClose}>Hủy</Button>,
        <Button key="ok" type="primary" loading={busy} disabled={!ready} onClick={() => void create()}>Tạo buổi</Button>,
      ]}
    >
      {noVenue && <Alert type="warning" showIcon message="Chọn địa điểm cho giải trước khi tạo buổi nhanh." style={{ marginBottom: 16 }} />}
      {noTables && <Alert type="error" showIcon message="Địa điểm chưa có bàn nào đang dùng. Thêm bàn cho địa điểm trước khi tạo buổi." style={{ marginBottom: 16 }} />}
      {!results && onDay.length > 0 && (
        <Alert type="info" showIcon style={{ marginBottom: 16 }} message={`Ngày này đã có ${onDay.length} buổi: ${onDay.map((item) => `${item.code} ${item.startTime}`).join(', ')}. Buổi trùng giờ bắt đầu không được tạo lại.`} />
      )}
      {results ? (
        <List
          dataSource={results}
          renderItem={({ preset, session, error }) => (
            <List.Item>
              <Flex gap="small" align="center" wrap>
                <Typography.Text strong>{preset.name} {preset.startTime}</Typography.Text>
                {session ? <Tag color="green">Đã tạo {session.code}</Tag> : <Tag color="red">{error}</Tag>}
              </Flex>
            </List.Item>
          )}
        />
      ) : (
        <Flex vertical gap="middle">
          <DatePicker aria-label="Ngày" value={date} format={DISPLAY_DATE_FORMAT} allowClear={false} onChange={setDate}
            disabledDate={(day) => day.isBefore(dayjs(event.startDate), 'day') || day.isAfter(dayjs(event.endDate), 'day')} />
          <Checkbox.Group
            value={picked}
            onChange={(keys) => setPicked(keys as SessionPresetKey[])}
            options={(presets.data ?? []).map((p) => ({ value: p.key, label: `${p.name} ${p.startTime}`, disabled: taken(p) }))}
          />
          <Typography.Text type="secondary">
            {tables.data ? `Dùng tất cả ${tables.data.length} bàn của địa điểm. Sửa từng buổi sau nếu cần.` : 'Đang tải bàn...'}
          </Typography.Text>
        </Flex>
      )}
    </Modal>
  );
}
