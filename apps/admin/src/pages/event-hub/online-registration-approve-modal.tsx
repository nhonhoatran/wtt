import { DECISION_NOTE_MAX, formatVnd, type AdminRegistrationRow } from '@kamito/shared';
import { Alert, Flex, Form, Input, Modal, Typography } from 'antd';
import { OVERRIDE_REASON_HELP, REGISTRATION_FIELD_LABELS, overrideReasonReady } from './online-registration-labels';
import { RegistrationPaymentSummary } from './registration-payment-summary';
import { useRegistrationDecision, type RegistrationDecision } from './use-online-registrations';

const MODAL_WIDTH = 640;

interface FormValues {
  note?: string;
  overrideReason?: string;
}

interface DecisionModalProps {
  registration: AdminRegistrationRow;
  decision: RegistrationDecision;
  /** ADMIN only: may approve a request the eligibility rules refuse, with a reason. */
  canOverride: boolean;
  onClose: () => void;
  onDone: () => Promise<unknown>;
}

/** Approve or reject one request; the visitor-facing note is optional, an override reason is asked only after the rules refuse. */
export function OnlineRegistrationDecisionModal({ registration, decision, canOverride, onClose, onDone }: DecisionModalProps) {
  const [form] = Form.useForm<FormValues>();
  const { submit, feedback, saving } = useRegistrationDecision(
    registration.id,
    decision,
    async () => {
      await onDone();
      onClose();
    },
    onDone,
  );
  const reason = Form.useWatch('overrideReason', form) ?? '';
  const asking = decision === 'approve' && canOverride && Boolean(feedback?.ineligible && feedback.overridable);
  const approving = decision === 'approve';
  const names = registration.players.map((player) => player.fullName).join(' / ');

  const send = (values: FormValues) =>
    submit({
      note: values.note?.trim() || undefined,
      ...(asking ? { overrideReason: values.overrideReason?.trim() } : {}),
    });

  return (
    <Modal
      open
      title={`${approving ? 'Duyệt' : 'Từ chối'} đăng ký · ${registration.subEvent.code}`}
      okText={asking ? 'Duyệt với lý do ghi đè' : approving ? 'Duyệt' : 'Từ chối'}
      cancelText="Hủy"
      okButtonProps={{ danger: asking || !approving, loading: saving, disabled: asking && !overrideReasonReady(reason) }}
      onCancel={onClose}
      onOk={() => form.submit()}
      destroyOnHidden
      width={MODAL_WIDTH}
    >
      <Form form={form} layout="vertical" onFinish={send}>
        <Flex vertical gap="middle">
          <Flex vertical gap="small">
            <Typography.Text strong>{names}</Typography.Text>
            <RegistrationPaymentSummary row={registration} />
            {!approving && registration.payment?.state === 'PAID' && (
              <Alert type="warning" showIcon message={`Đăng ký này đã thanh toán ${formatVnd(registration.payment.feeVnd, 'vi')}. Từ chối sẽ chuyển sang Cần hoàn tiền.`} />
            )}
            {feedback && !feedback.ineligible && <Alert type="error" showIcon message={feedback.messages[0]} />}
            {feedback?.ineligible && (
              <Flex vertical gap="small" role="alert">
                {feedback.messages.map((text) => (
                  <Typography.Text key={text} type="danger">
                    {text}
                  </Typography.Text>
                ))}
              </Flex>
            )}
          </Flex>
          <Form.Item name="note" label={REGISTRATION_FIELD_LABELS.btcNote} style={{ marginBottom: 0 }}>
            <Input.TextArea rows={2} maxLength={DECISION_NOTE_MAX} />
          </Form.Item>
          {asking && (
            <Form.Item name="overrideReason" label={REGISTRATION_FIELD_LABELS.overrideReason} help={OVERRIDE_REASON_HELP} style={{ marginBottom: 0 }}>
              <Input.TextArea rows={2} maxLength={DECISION_NOTE_MAX} autoFocus />
            </Form.Item>
          )}
        </Flex>
      </Form>
    </Modal>
  );
}
