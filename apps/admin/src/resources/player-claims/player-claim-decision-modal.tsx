import { DECISION_NOTE_MAX, type AdminPlayerClaimRow } from '@kamito/shared';
import { Alert, App, Flex, Form, Input, Modal } from 'antd';
import { useState } from 'react';
import { ApiError, apiFetch } from '../../api/http-client';
import { showWarnings, warningsOf } from '../../api/write-warnings';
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
  const { message } = App.useApp();
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const kind = decision?.kind;
  const copy = kind ? DECISION_TEXT[kind] : null;
  const isRevoke = kind === 'revoke';
  const tooShort = isRevoke && text.trim().length < REVOKE_REASON_MIN;

  const submit = async () => {
    if (!decision) return;
    setSaving(true);
    setError(null);
    const trimmed = text.trim();
    try {
      const body = isRevoke ? { reason: trimmed } : { note: trimmed || undefined };
      const response = await apiFetch(`/admin/player-claims/${decision.claim.id}/${decision.kind}`, { method: 'POST', body });
      message.success(DECISION_TEXT[decision.kind].success);
      showWarnings(message, warningsOf(response));
      onDone();
      onClose();
    } catch (failure) {
      setError(failure instanceof ApiError ? (CLAIM_ERROR_MESSAGES[failure.code] ?? failure.message) : 'Không thực hiện được');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(decision)}
      title={copy?.title}
      okText={copy?.okText}
      cancelText="Hủy"
      okButtonProps={{ danger: copy?.danger, loading: saving, disabled: tooShort }}
      onOk={submit}
      onCancel={onClose}
      afterClose={() => {
        setText('');
        setError(null);
      }}
      width={MODAL_WIDTH}
      destroyOnHidden
    >
      <Flex vertical gap="middle">
        {error && <Alert type="error" showIcon message={error} />}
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
