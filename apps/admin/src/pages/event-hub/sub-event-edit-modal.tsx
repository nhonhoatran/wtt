import { ENTRY_FEE_MAX_VND, TEAM_ROSTER_MAX_LIMIT, TEAM_TIE_FORMATS } from '@kamito/shared';
import { useQueryClient } from '@tanstack/react-query';
import { App, Form, Input, InputNumber, Modal, Switch } from 'antd';
import { useEffect, useState } from 'react';
import { ApiError, apiFetch } from '../../api/http-client';
import { showWarnings, warningsOf } from '../../api/write-warnings';
import { RulesLockedAlert } from '../../components/rules-locked-alert';
import { drawsOverviewKey, overallDrawState } from './draw-labels';
import type { DrawRef } from './draw-types';
import { SubEventFormatFields } from './sub-event-format-fields';
import { SubEventRankingField } from './sub-event-ranking-field';
import { feeExtraText, feeInputFormatter, feeInputParser, subEventRulesLockedText, subEventTitle, type SubEventFormat, type SubEventRecord } from './sub-event-labels';

interface SubEventEditModalProps {
  eventId: string;
  subEvent: SubEventRecord | null;
  /** Draws of this sub-event from the draws overview; undefined while it loads. */
  draws?: DrawRef[];
  /** The overview is still loading: rule fields stay read-only until it is known. */
  drawsLoading?: boolean;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}

interface EditValues {
  name?: string | null;
  format: SubEventFormat;
  matchFormatId?: string;
  groupScoringRuleId?: string | null;
  hasQualifying: boolean;
  hasThirdPlaceMatch: boolean;
  maxEntries?: number | null;
  entryFeeVnd?: number | null;
  rankingListId?: string | null;
  teamFormat?: SubEventRecord['teamFormat'];
  teamSideByLot?: boolean;
  teamRosterMax?: number | null;
}

export function SubEventEditModal({ eventId, subEvent, draws, drawsLoading, onClose, onSaved }: SubEventEditModalProps) {
  const locked = overallDrawState(draws) !== 'NONE';
  const readOnly = Boolean(drawsLoading) || locked;
  // The 3P switch is read when the main draw is generated, so only a main draw freezes it (a group draw does not).
  const mainDrawExists = draws?.some((draw) => draw.kind === 'MAIN') ?? false;
  // Team sub-events take a tie format and no ranking list or qualifying round (the API refuses both).
  const team = subEvent?.discipline.competitorKind === 'TEAM';
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<EditValues>();
  const [saving, setSaving] = useState(false);
  const watchedFormat = Form.useWatch('teamFormat', form);
  const preset = TEAM_TIE_FORMATS[watchedFormat ?? subEvent?.teamFormat ?? 'FIVE_SINGLES'];

  // A draw can appear while the modal is open; drop edits to rule fields that are now frozen.
  useEffect(() => {
    if (locked) form.resetFields(['format', 'matchFormatId', 'groupScoringRuleId', 'hasQualifying', 'teamFormat', 'teamSideByLot']);
  }, [form, locked]);
  useEffect(() => {
    if (mainDrawExists) form.resetFields(['hasThirdPlaceMatch']);
  }, [form, mainDrawExists]);

  const save = async (values: EditValues) => {
    if (!subEvent) return;
    setSaving(true);
    try {
      const response = await apiFetch(`/admin/events/${eventId}/sub-events/${subEvent.id}`, {
        method: 'PATCH',
        body: {
          ...values,
          name: values.name?.trim() || null,
          maxEntries: values.maxEntries ?? null,
          entryFeeVnd: values.entryFeeVnd ?? 0,
          rankingListId: values.rankingListId ?? null,
          groupScoringRuleId: values.format === 'GROUP_KNOCKOUT' ? values.groupScoringRuleId : null,
          ...(team && { teamRosterMax: values.teamRosterMax ?? null }),
        },
      });
      await onSaved();
      message.success('Đã lưu nội dung');
      showWarnings(message, warningsOf(response));
      onClose();
    } catch (error) {
      if (error instanceof ApiError && error.errors) {
        form.setFields(Object.entries(error.errors).map(([name, text]) => ({ name: name as keyof EditValues, errors: [text] })));
        // A lock conflict means a draw appeared meanwhile: say why, and reload the overview so the switch locks.
        // A roster refusal is a field error only; any other 409 means a draw appeared meanwhile.
        if (error.statusCode === 409 && error.code !== 'TEAM_ROSTER_MAX_TOO_LOW') {
          message.error(error.message);
          void queryClient.invalidateQueries({ queryKey: drawsOverviewKey(eventId) });
        }
      } else {
        message.error(error instanceof Error ? error.message : 'Không lưu được');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={subEvent ? `Sửa nội dung: ${subEventTitle(subEvent)}` : 'Sửa nội dung'}
      open={subEvent !== null}
      onCancel={onClose}
      onOk={() => form.submit()}
      okText="Lưu"
      cancelText="Hủy"
      confirmLoading={saving}
      destroyOnHidden
    >
      {subEvent && locked && <RulesLockedAlert message={subEventRulesLockedText(draws)} />}
      {subEvent && (
        <Form form={form} layout="vertical" preserve={false} onFinish={save} initialValues={{ ...subEvent, matchFormatId: subEvent.matchFormatId }}>
          <Form.Item name="name" label="Tên hiển thị" extra="Để trống thì dùng tên theo nội dung và nhóm tuổi / trình độ.">
            <Input maxLength={200} />
          </Form.Item>
          <SubEventFormatFields form={form} disabled={readOnly} team={team} />
          {team && (
            <>
              <Form.Item
                name="teamSideByLot"
                label="Bốc thăm bên A-B-C / X-Y-Z từng trận"
                valuePropName="checked"
                extra={locked ? 'Đã khóa vì nội dung đã có bốc thăm.' : 'Tắt: đội ghi trước luôn là A-B-C. Khóa khi nội dung đã có bốc thăm.'}
              >
                <Switch disabled={readOnly} />
              </Form.Item>
              <Form.Item name="teamRosterMax" label="Số VĐV tối đa mỗi đội" extra="Để trống thì theo thể thức đồng đội.">
                <InputNumber min={preset.minPlayers} max={TEAM_ROSTER_MAX_LIMIT} precision={0} placeholder={`Theo thể thức (${preset.maxPlayers})`} style={{ width: '100%' }} />
              </Form.Item>
            </>
          )}
          {!team && (
            <SubEventRankingField
              form={form}
              targets={[{ kind: subEvent.discipline.competitorKind, genderRule: subEvent.discipline.genderRule, categoryId: subEvent.category?.id ?? null }]}
              current={subEvent.rankingList}
            />
          )}
          <Form.Item name="maxEntries" label="Số lượng tối đa" extra="Để trống nếu không giới hạn.">
            <InputNumber min={1} precision={0} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="entryFeeVnd" label="Lệ phí" extra={feeExtraText(team)}>
            <InputNumber min={0} max={ENTRY_FEE_MAX_VND} precision={0} suffix="đ" formatter={feeInputFormatter} parser={feeInputParser} style={{ width: '100%' }} />
          </Form.Item>
          {!team && (
            <Form.Item name="hasQualifying" label="Có vòng loại" valuePropName="checked">
              <Switch disabled={readOnly} />
            </Form.Item>
          )}
          <Form.Item name="hasThirdPlaceMatch" label="Có trận tranh hạng Ba" valuePropName="checked" extra={mainDrawExists ? 'Đã khóa vì nội dung đã có nhánh chính.' : 'Khóa khi nội dung đã có nhánh chính.'}>
            <Switch disabled={Boolean(drawsLoading) || mainDrawExists} />
          </Form.Item>
        </Form>
      )}
    </Modal>
  );
}
