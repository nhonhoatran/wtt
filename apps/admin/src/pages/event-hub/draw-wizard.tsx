import { Alert, App, Button, Flex, Form, Modal, Skeleton, Spin, Steps, Typography, theme } from 'antd';
import { useEffect, useState } from 'react';
import { ApiError, apiFetch } from '../../api/http-client';
import { showWarnings, warningsOf } from '../../api/write-warnings';
import { useConfirmAction } from '../../components/confirm-action-button';
import { DrawParamsStep, paramFieldsFor } from './draw-params-step';
import { DrawSeedsStep } from './draw-seeds-step';
import { drawSummaryText } from './draw-summary-text';
import { DRAW_KIND_LABELS, mainEntryCount, MAX_GROUP_SIZE, THIRD_PLACE_MIN_ENTRIES, thirdPlaceTooSmall } from './draw-labels';
import type { DrawKind, DrawParams } from './draw-types';
import type { EntrySubEvent } from './entry-labels';
import { useDrawPreview, type DrawParamValues, type DrawPreviewInitial } from './use-draw-preview';
import { drawErrorText, type PinEntry } from './draw-pin-rules';
import { usePinEntries } from './use-draw-pins';
import { useDrawWizardBody } from './use-draw-wizard-body';

type StepKey = 'params' | 'seeds' | 'draw';
const STEP_TITLES: Record<StepKey, string> = { params: 'Thông số', seeds: 'Hạt giống', draw: 'Bốc thăm' };

interface DrawWizardProps {
  subEvent: EntrySubEvent;
  kind: DrawKind;
  open: boolean;
  onClose: () => void;
  onDrawn: () => Promise<unknown>;
  /** Redrawing a group draft: its advance, best-placed seats and group count are the starting point. */
  initial?: DrawPreviewInitial;
  /** Redrawing a draft with pins: seed and name of the pinned entries. */
  pinEntries?: PinEntry[];
}

export function DrawWizard({ subEvent, kind, initial, pinEntries, open, onClose, onDrawn }: DrawWizardProps) {
  const [saving, setSaving] = useState(false);
  return (
    <Modal
      open={open}
      title={`Bốc thăm ${DRAW_KIND_LABELS[kind].toLowerCase()}`}
      footer={null}
      closable={!saving}
      maskClosable={!saving}
      keyboard={!saving}
      onCancel={onClose}
      width={640}
      destroyOnHidden
    >
      <WizardBody subEvent={subEvent} kind={kind} initial={initial} pinEntries={pinEntries} onClose={onClose} onDrawn={onDrawn} saving={saving} setSaving={setSaving} />
    </Modal>
  );
}

interface WizardBodyProps extends Omit<DrawWizardProps, 'open'> {
  saving: boolean;
  setSaving: (saving: boolean) => void;
}

const formValuesOf = (params: DrawParams): DrawParamValues => ({
  seedCount: params.seedCount,
  qualifierCount: params.qualifierCount,
  groupCount: params.groupCount,
  groupSize: params.groupSize,
  advancePerGroup: params.advancePerGroup,
  bestPlacedCount: params.bestPlacedCount ?? 0,
  groupSeedingMode: params.groupSeedingMode ?? undefined,
  separateByUnit: params.separateByUnit,
  balanceByesByHalf: params.balanceByesByHalf,
});

/** Mounted only while the modal is open, so closing it resets every step. */
function WizardBody({ subEvent, kind, initial, pinEntries: draftPinEntries, onClose, onDrawn, saving, setSaving }: WizardBodyProps) {
  const { token } = theme.useToken();
  const { message } = App.useApp();
  const confirm = useConfirmAction();
  const [form] = Form.useForm<DrawParamValues>();
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const pinEntries = usePinEntries(draftPinEntries);
  const { defaults, preview, loading, calculating, error: previewError, resetFromDraft, pinsDropped, editFailure, body, schedule, pendingBody, refetch } = useDrawPreview(subEvent.id, kind, initial, pinEntries.entryOf);
  const groupFed = kind === 'MAIN' && paramFieldsFor(kind, subEvent).length === 0;
  const steps: StepKey[] = paramFieldsFor(kind, subEvent).length === 0 ? ['params', 'draw'] : ['params', 'seeds', 'draw'];
  const current = steps[step]!;
  const wizardBody = { kind, groupFed, initial, body, preview, schedule, pendingBody, pinEntries, pinsDropped, editFailure, pinsEditable: current === 'seeds' };
  const { groupField, onParamsChange, pinColumn, pinsNotice } = useDrawWizardBody(wizardBody);
  const existing = preview?.existingDraw ?? null;

  useEffect(() => {
    if (kind !== 'GROUP' || !preview) return;
    const derived = groupField.current === 'groupSize' ? 'groupCount' : 'groupSize';
    const value = preview.params[derived];
    if (value != null && form.getFieldValue(derived) !== value) form.setFieldValue(derived, value);
  }, [kind, preview, form, groupField]);

  const commit = async () => {
    setSaving(true);
    setError(null);
    try {
      const response = await apiFetch(`/admin/sub-events/${subEvent.id}/draws`, { method: 'POST', body: { ...body, ...(existing && { expectedVersion: existing.version }) } });
      message.success(`Đã bốc thăm ${DRAW_KIND_LABELS[kind].toLowerCase()}`);
      showWarnings(message, warningsOf(response));
      await onDrawn();
      onClose();
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'DRAW_VERSION_CONFLICT') {
        void refetch();
        setError('Nhánh nháp vừa được cập nhật ở nơi khác. Đã tải lại, hãy bấm Bốc thăm lần nữa.');
      } else {
        setError(drawErrorText(failure, 'Không bốc thăm được, thử lại', body.pins ?? undefined, pinEntries.entryOf));
      }
    } finally {
      setSaving(false);
    }
  };

  const draw = () => {
    if (existing?.status !== 'DRAFT') return void commit();
    confirm({
      title: 'Thay nhánh nháp hiện có?',
      content: 'Nháp cũ sẽ bị thay bằng kết quả bốc thăm mới. Thao tác được ghi nhật ký.',
      okText: 'Bốc thăm lại',
      onConfirm: commit,
    });
  };

  const summary = preview ? drawSummaryText(kind, preview) : null;
  const feed = preview && { ...preview.params, groupCount: preview.groupCount ?? preview.params.groupCount };
  const thirdPlaceHint =
    !previewError && kind === 'GROUP' && subEvent.hasThirdPlaceMatch && feed && thirdPlaceTooSmall(feed)
      ? `Nội dung có trận tranh hạng Ba, nhưng với thông số này nhánh chính chỉ có ${mainEntryCount(feed)} người đi tiếp. Cần ít nhất ${THIRD_PLACE_MIN_ENTRIES} người.`
      : null;
  const published = existing?.status === 'PUBLISHED';
  const blocked = loading || calculating || Boolean(previewError) || !preview;

  return (
    <Flex vertical gap={token.margin}>
      <Steps size="small" current={step} items={steps.map((key) => ({ title: STEP_TITLES[key] }))} />
      {(error || previewError) && <Alert type="error" showIcon message={error ?? previewError} />}
      {loading && <Skeleton active />}
      {current === 'params' && defaults && (
        <>
          {groupFed && <Typography.Text>Nhánh chính lấy người đi tiếp từ vòng bảng. Chọn có tách đơn vị hay không rồi bốc thăm.</Typography.Text>}
          <DrawParamsStep
            form={form}
            kind={kind}
            subEvent={subEvent}
            initialValues={formValuesOf(defaults.params)}
            groupCount={preview?.groupCount ?? preview?.params.groupCount}
            size={preview?.size}
            entryCount={preview?.params.entryCount}
            unitOutlook={previewError ? undefined : preview?.unitOutlook}
            onChange={onParamsChange}
          />
          {pinsNotice && <Alert type="warning" showIcon message={pinsNotice} />}
          {resetFromDraft && <Alert type="warning" showIcon message={`Số bảng của bản nháp làm một bảng vượt ${MAX_GROUP_SIZE} VĐV; đã tính lại theo số VĐV mỗi bảng mặc định.`} />}
          {thirdPlaceHint && <Alert type="warning" showIcon message={thirdPlaceHint} />}
        </>
      )}
      {current === 'seeds' && <DrawSeedsStep subEvent={subEvent} kind={kind} pins={pinColumn} />}
      {current === 'draw' && existing?.status === 'DRAFT' && <Alert type="warning" showIcon message="Đã có nhánh nháp, bốc mới sẽ thay nháp cũ." />}
      {published && <Alert type="error" showIcon message="Nhánh này đã công bố. Hãy bỏ công bố trước khi bốc thăm lại." />}
      {summary && (
        <Alert
          type="info"
          showIcon
          icon={calculating ? <Spin size="small" /> : undefined}
          message={summary}
        />
      )}
      <Flex justify={step === 0 ? 'end' : 'space-between'}>
        {step > 0 && (
          <Button onClick={() => setStep(step - 1)} disabled={saving}>
            Quay lại
          </Button>
        )}
        {current === 'draw' ? (
          <Button type="primary" loading={saving} disabled={blocked || published} onClick={draw}>
            Bốc thăm
          </Button>
        ) : (
          <Button type="primary" disabled={blocked} onClick={() => setStep(step + 1)}>
            Tiếp tục
          </Button>
        )}
      </Flex>
    </Flex>
  );
}
