import { DECISION_NOTE_MAX, type AdminPlayerClaimRow } from '@kamito/shared';
import { Alert, Flex, Form, Input, Modal } from 'antd';
import { useState } from 'react';
import { apiFetch, MATCH_DAY_WRITE_TIMEOUT_MS } from '../../api/http-client';
import { useApiMutation } from '../../api/use-api-mutation';
import { CLAIM_ERROR_MESSAGES, DECISION_TEXT, NOTE_FIELD_LABEL, REVOKE_REASON_HELP, REVOKE_REASON_LABEL, REVOKE_REASON_MIN, type DecisionKind } from './player-claim-labels';

const MODAL_WIDTH = 640;

export interface ClaimDecision {
  kind: DecisionKind;
  claim: AdminPlayerClaimRow;
}

interface Props {
  decision: ClaimDecision | null;
  onClose: () => void;
  onDone: () => void;
}

/** Approve / reject carry the note shown to the visitor; revoke carries an internal reason of at least 3 characters. */
export function PlayerClaimDecisionModal({ decision, onClose, onDone }: Props) {
  const [text, setText] = useState('');
  const kind = decision?.kind;
  const copy = kind ? DECISION_TEXT[kind] : null;
  const isRevoke = kind === 'revoke';
  const tooShort = isRevoke && text.trim().length < REVOKE_REASON_MIN;
  const { run, busy, problem, clearProblem } = useApiMutation<{ claimId: string; kind: DecisionKind; body: object }, unknown>({
    toastErrors: false,
    messages: CLAIM_ERROR_MESSAGES,
    call: ({ claimId, kind: decided, body }) => apiFetch(`/admin/player-claims/${claimId}/${decided}`, { method: 'POST', body, timeoutMs: MATCH_DAY_WRITE_TIMEOUT_MS }),
    successText: (_data, values) => DECISION_TEXT[values.kind].success,
    // Refine's list queries all start with 'data'; the dialog stays busy until the list is fresh.
    invalidate: [['data']],
    onSuccess: () => {
      onDone();
      onClose();
    },
  });

  const submit = async () => {
    if (!decision) return;
    const trimmed = text.trim();
    await run({ claimId: decision.claim.id, kind: decision.kind, body: isRevoke ? { reason: trimmed } : { note: trimmed || undefined } });
  };

  return (
    <Modal
      open={Boolean(decision)}
      title={copy?.title}
      okText={copy?.okText}
      cancelText="Hủy"
      okButtonProps={{ danger: copy?.danger, loading: busy, disabled: tooShort }}
      onOk={submit}
      onCancel={onClose}
      afterClose={() => {
        setText('');
        clearProblem();
      }}
      width={MODAL_WIDTH}
      destroyOnHidden
    >
      <Flex vertical gap="middle">
        {problem && <Alert type="error" showIcon message={problem.text} />}
        {decision && (
          <div>
            {decision.claim.publicUser.name} ({decision.claim.publicUser.email})
            {decision.claim.player ? ` → ${decision.claim.player.code} – ${decision.claim.player.fullName}` : ''}
          </div>
        )}
        <Form layout="vertical">
          <Form.Item label={isRevoke ? REVOKE_REASON_LABEL : NOTE_FIELD_LABEL} required={isRevoke} help={isRevoke ? REVOKE_REASON_HELP : undefined}>
            <Input.TextArea rows={2} maxLength={DECISION_NOTE_MAX} value={text} onChange={(event) => setText(event.target.value)} />
          </Form.Item>
        </Form>
      </Flex>
    </Modal>
  );
}
