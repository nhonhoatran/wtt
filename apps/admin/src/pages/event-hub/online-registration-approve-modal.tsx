import { DECISION_NOTE_MAX, formatVnd, type AdminPlayerCandidate, type AdminRegistrationRow, type PartnerDecisionBody, type RegistrationAnswer } from '@kamito/shared';
import { useCan } from '@refinedev/core';
import { Alert, Descriptions, Flex, Form, Input, Modal, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { useConfirmAction } from '../../components/confirm-action-button';
import { createPlayerBody, type NewProfileFormValues } from '../../resources/player-claims/new-profile-form-values';
import { CLAIM_ACTION_LABELS, DUPLICATE_CHECK_PROMPT } from '../../resources/player-claims/player-claim-labels';
import { OVERRIDE_REASON_HELP, REGISTRATION_FIELD_LABELS, overrideReasonReady, proposedPartnerName } from './online-registration-labels';
import { RegistrationPartnerReview, usePartnerReview } from './registration-partner-review';
import { RegistrationPaymentSummary } from './registration-payment-summary';
import { useRegistrationDecision, type RegistrationDecision, type RegistrationDecisionBody } from './use-online-registrations';

const MODAL_WIDTH = 640;
/** Room for the create fields beside the candidates table. */
const PARTNER_MODAL_WIDTH = 900;
/** The API names a field of the create body `partner.create.<field>`; the form field is just `<field>`. */
const PARTNER_FIELD_PREFIX = 'partner.create.';

interface FormValues extends Partial<Omit<NewProfileFormValues, 'note'>> {
  note?: string;
  overrideReason?: string;
}

/** `createPlayerBody` without the claim note; the form validated the fields before this runs. */
const partnerCreateOf = (values: FormValues): PartnerDecisionBody => ({
  create: createPlayerBody({ fullName: values.fullName ?? '', gender: values.gender, birthDate: values.birthDate, club: values.club ?? '', note: '' }),
});

/** Keeps a long answer from squeezing its label. */
const ANSWER_LABEL_WIDTH = '40%';

const answerText = (answer: RegistrationAnswer): string => (typeof answer.value === 'boolean' ? (answer.value ? 'Có' : 'Không') : answer.value.trim() || '—');

/** What the registrant answered to the event's questions, under the label they were asked with. */
function AnswersSummary({ answers }: { answers: readonly RegistrationAnswer[] }) {
  if (answers.length === 0) return null;
  return (
    <Descriptions
      size="small"
      bordered
      column={1}
      title="Câu trả lời"
      styles={{ label: { width: ANSWER_LABEL_WIDTH } }}
      items={answers.map((answer) => ({ key: answer.questionId, label: answer.label, children: <span style={{ whiteSpace: 'pre-wrap' }}>{answerText(answer)}</span> }))}
    />
  );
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
    (errors) =>
      form.setFields(
        Object.entries(errors)
          .filter(([key]) => key.startsWith(PARTNER_FIELD_PREFIX))
          .map(([key, text]) => ({ name: key.slice(PARTNER_FIELD_PREFIX.length) as keyof FormValues, errors: [text] })),
      ),
  );
  const reason = Form.useWatch('overrideReason', form) ?? '';
  const asking = decision === 'approve' && canOverride && Boolean(feedback?.ineligible && feedback.overridable);
  const approving = decision === 'approve';
  const names = [...registration.players.map((player) => player.fullName), ...(registration.proposedPartner ? [proposedPartnerName(registration.proposedPartner)] : [])].join(' / ');

  const confirm = useConfirmAction();
  const canCreate = useCan({ resource: 'players', action: 'create' }).data?.can ?? false;
  const partnerMode = approving && Boolean(registration.proposedPartner);
  const partnerReview = usePartnerReview(registration.id, partnerMode);
  const candidates = partnerReview.data?.candidates.length ?? 0;
  /** The decision the API last refused for eligibility: an override sends this again, never a different one. */
  const [lastPartner, setLastPartner] = useState<PartnerDecisionBody | 'create' | null>(null);
  const reasonReady = overrideReasonReady(reason);

  // A review that cannot load means the row on screen is stale (decided elsewhere): refresh the table once.
  const refresh = useRef(onDone);
  refresh.current = onDone;
  const loadFailed = partnerReview.isError;
  useEffect(() => {
    if (loadFailed) void Promise.resolve(refresh.current()).catch(() => undefined);
  }, [loadFailed]);

  const bodyOf = (values: Pick<FormValues, 'note' | 'overrideReason'>): RegistrationDecisionBody => ({
    note: values.note?.trim() || undefined,
    ...(asking ? { overrideReason: values.overrideReason?.trim() } : {}),
  });
  const send = async (values: FormValues) => {
    if (!partnerMode) return void (await submit(bodyOf(values)));
    if (asking && lastPartner) return void (await submit({ ...bodyOf(values), partner: lastPartner === 'create' ? partnerCreateOf(values) : lastPartner }));
    const create = async () => {
      setLastPartner('create');
      await submit({ ...bodyOf(values), partner: partnerCreateOf(values) });
    };
    if (candidates === 0) return create();
    confirm({ ...DUPLICATE_CHECK_PROMPT, onConfirm: create });
  };
  const link = async (candidate: AdminPlayerCandidate) => {
    setLastPartner({ playerId: candidate.id });
    await submit({ ...bodyOf(form.getFieldsValue(['note', 'overrideReason'])), partner: { playerId: candidate.id } });
  };
  const resendsLink = asking && typeof lastPartner === 'object' && lastPartner !== null;
  // Switch membership.requiredForEntry: a profile created by the approval can never hold a membership, so only linking works.
  const createBlocked = partnerMode && Boolean(partnerReview.data?.membershipRequired) && !resendsLink;

  return (
    <Modal
      open
      title={`${approving ? 'Duyệt' : 'Từ chối'} đăng ký · ${registration.subEvent.code}`}
      okText={asking ? 'Duyệt với lý do ghi đè' : partnerMode ? CLAIM_ACTION_LABELS.createAndApprove : approving ? 'Duyệt' : 'Từ chối'}
      cancelText="Hủy"
      okButtonProps={{
        danger: asking || !approving,
        loading: saving,
        disabled: (asking && !reasonReady) || createBlocked || (partnerMode && (!partnerReview.data || (!canCreate && !resendsLink))),
      }}
      onCancel={onClose}
      onOk={() => form.submit()}
      destroyOnHidden
      width={partnerMode ? PARTNER_MODAL_WIDTH : MODAL_WIDTH}
    >
      <Form form={form} layout="vertical" onFinish={send} disabled={saving}>
        <Flex vertical gap="middle">
          <Flex vertical gap="small">
            <Typography.Text strong>{names}</Typography.Text>
            <RegistrationPaymentSummary row={registration} />
            <AnswersSummary answers={registration.answers} />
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
          {partnerMode && <RegistrationPartnerReview review={partnerReview} onLink={link} disabled={saving || (asking && !reasonReady)} />}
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
