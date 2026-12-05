import { Alert, App, Flex, Form, InputNumber, Modal, Typography, theme } from 'antd';
import { useState } from 'react';
import { DRAW_REASON_MAX_LENGTH, DRAW_REASON_MIN_LENGTH as MIN_REASON_LENGTH } from '@kamito/shared';
import { ApiError, apiFetch } from '../../api/http-client';
import type { GroupRecord, GroupStanding } from './draw-types';
import type { DrawCall } from './use-draw-call';
import { manualRanksPayload } from './manual-tiebreak-payload';
import { AuditReasonField } from '../../components/audit-reason-field';

const RANK_INPUT_WIDTH = 96;

interface ManualTiebreakModalProps {
  group: GroupRecord | null;
  call: DrawCall;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}

/** A run of rows whose ranks are settled together: one open tie, or consecutive lot-decided ranks with equal points. */
interface TieRange {
  low: number;
  high: number;
  rows: GroupStanding[];
}

function tieRanges(group: GroupRecord | null): TieRange[] {
  const rows = (group?.standings ?? []).filter((row) => row.needsManualTiebreak || row.byLot).sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
  const ranges: TieRange[] = [];
  for (const row of rows) {
    const last = ranges[ranges.length - 1];
    const prev = last?.rows[last.rows.length - 1];
    const lotRun = row.byLot && !row.needsManualTiebreak;
    const sameRun = prev && (lotRun ? prev.byLot && prev.rank !== null && row.rank === prev.rank + 1 && prev.matchPoints === row.matchPoints : prev.needsManualTiebreak && prev.rank === row.rank);
    if (last && sameRun) last.rows.push(row);
    else ranges.push({ low: row.rank ?? 1, high: row.rank ?? 1, rows: [row] });
    const current = ranges[ranges.length - 1]!;
    current.high = current.low + current.rows.length - 1;
  }
  return ranges;
}

/** Players still tied after every criterion, or ordered by the automatic lot, get a hand-picked rank; the ranks must fill each tied range exactly once. */
export function ManualTiebreakModal({ group, call, onClose, onSaved }: ManualTiebreakModalProps) {
  const { token } = theme.useToken();
  const { message } = App.useApp();
  const [edited, setEdited] = useState<Record<string, number | null>>({});
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ranges = tieRanges(group);
  const tied = ranges.flatMap((range) => range.rows.map((row) => ({ row, low: range.low, high: range.high, range })));
  const names = new Map(group?.members.map((member) => [member.entryId, member.entry.displayName]));
  const byLotOnly = tied.length > 0 && tied.every(({ row }) => row.byLot);
  const valueOf = (entryId: string, manualRank: number | null) => (entryId in edited ? edited[entryId]! : manualRank);

  const values = tied.map(({ row }) => valueOf(row.entryId, row.manualRank));
  const fieldError = (value: number | null, index: number): string | null => {
    const { low, high, range } = tied[index]!;
    if (value === null) return `Nhập thứ hạng từ ${low} đến ${high}`;
    if (value < low || value > high) return `Thứ hạng phải từ ${low} đến ${high}`;
    const taken = tied.some((other, otherIndex) => other.range === range && otherIndex !== index && values[otherIndex] === value);
    return taken ? 'Thứ hạng này đã dùng cho người khác' : null;
  };
  const invalid = tied.length === 0 || values.some((value, index) => fieldError(value, index) !== null) || reason.trim().length < MIN_REASON_LENGTH;

  const submit = async () => {
    if (!group) return;
    setSaving(true);
    setError(null);
    try {
      const ranks = manualRanksPayload(group.standings, tied.map(({ row }, index) => ({ entryId: row.entryId, rank: values[index] ?? null })));
      await call(() => apiFetch(`/admin/groups/${group.id}/manual-ranks`, { method: 'PATCH', body: { ranks, reason: reason.trim(), expectedVersion: group.version } }));
      message.success(`Đã lưu thứ hạng bảng ${group.code}`);
      await onSaved();
      onClose();
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : 'Không lưu được thứ hạng, thử lại');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(group)}
      title={group ? `${byLotOnly ? 'Xếp tay' : 'Phá hòa'} bảng ${group.code}` : 'Phá hòa'}
      okText="Lưu thứ hạng"
      cancelText="Hủy"
      okButtonProps={{ loading: saving, disabled: invalid }}
      onOk={submit}
      onCancel={onClose}
      afterClose={() => {
        setEdited({});
        setReason('');
        setError(null);
      }}
      width={640}
      destroyOnHidden
    >
      <Flex vertical gap={token.margin}>
        {error && <Alert type="error" showIcon message={error} />}
        <Typography.Text>
          {byLotOnly
            ? 'Các VĐV dưới đây đang xếp bằng bốc thăm tự động. Nhập thứ hạng khác để thay bằng thứ tự do BTC quyết định; mỗi nhóm giữ nguyên các hạng của nó, mỗi người một hạng.'
            : 'Các VĐV dưới đây hòa nhau sau mọi tiêu chí hoặc đang xếp bằng bốc thăm. Mỗi nhóm hạng liền nhau được xếp lại trong chính các hạng của nó, mỗi người một hạng.'}
        </Typography.Text>
        <Form layout="vertical">
          {tied.map(({ row, low, high }, index) => {
            const problem = values[index] === null && !(row.entryId in edited) ? null : fieldError(values[index]!, index);
            return (
              <Form.Item
                key={row.entryId}
                label={`${names.get(row.entryId) ?? '—'} (${row.won}-${row.lost}, ván ${row.gamesFor}-${row.gamesAgainst}; hạng ${low}-${high})`}
                validateStatus={problem ? 'error' : undefined}
                help={problem ?? undefined}
              >
                <InputNumber<number>
                  min={low}
                  max={high}
                  precision={0}
                  value={values[index]}
                  onChange={(next) => setEdited((current) => ({ ...current, [row.entryId]: next }))}
                  style={{ width: RANK_INPUT_WIDTH }}
                  aria-label={`Thứ hạng của ${names.get(row.entryId) ?? ''}`}
                />
              </Form.Item>
            );
          })}
          <AuditReasonField value={reason} onChange={setReason} min={MIN_REASON_LENGTH} max={DRAW_REASON_MAX_LENGTH} />
        </Form>
      </Flex>
    </Modal>
  );
}
