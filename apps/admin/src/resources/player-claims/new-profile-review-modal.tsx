import { DECISION_NOTE_MAX, type AdminClaimReview, type AdminPlayerCandidate, type AdminPlayerClaimRow } from '@kamito/shared';
import { useQuery } from '@tanstack/react-query';
import { useCan } from '@refinedev/core';
import { Alert, App, Button, Col, Flex, Form, Input, Modal, Row, Skeleton, Space, theme } from 'antd';
import { useState } from 'react';
import { ApiError, apiFetch } from '../../api/http-client';
import { useConfirmAction } from '../../components/confirm-action-button';
import { showWarnings, warningsOf } from '../../api/write-warnings';
import { NewProfileCandidates } from './new-profile-candidates';
import { NewProfileFormFields } from './new-profile-form-fields';
import { createPlayerBody, formValuesFromProposed, type NewProfileFormValues } from './new-profile-form-values';
import { CLAIM_ACTION_LABELS, CLAIM_ERROR_MESSAGES, DECISION_TEXT, DUPLICATE_CHECK_PROMPT, NEW_PROFILE_BANNER, NOTE_FIELD_LABEL } from './player-claim-labels';

const MODAL_WIDTH = 900;
const noteOf = (values: Pick<NewProfileFormValues, 'note'>) => values.note?.trim() || undefined;

interface BodyProps {
  claim: AdminPlayerClaimRow;
  review: AdminClaimReview;
  onClose: () => void;
  onDone: () => void;
}

function ReviewBody({ claim, review, onClose, onDone }: BodyProps) {
  const { token } = theme.useToken();
  const { message } = App.useApp();
  const confirm = useConfirmAction();
  const canCreate = useCan({ resource: 'players', action: 'create' }).data?.can ?? false;
  const [form] = Form.useForm<NewProfileFormValues>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Runs one write; on success closes, on failure shows the message in the modal. Always resolves. */
  const run = async (path: string, body: unknown, success: string) => {
    setBusy(true);
    setError(null);
    try {
      const response = await apiFetch(`/admin/player-claims/${claim.id}/${path}`, { method: 'POST', body });
      message.success(success);
      showWarnings(message, warningsOf(response));
      onDone();
      onClose();
    } catch (failure) {
      if (failure instanceof ApiError && failure.errors) {
        form.setFields(Object.entries(failure.errors).map(([name, errors]) => ({ name: name as keyof NewProfileFormValues, errors: [errors] })));
      }
      setError(failure instanceof ApiError ? (CLAIM_ERROR_MESSAGES[failure.code] ?? failure.message) : 'Không thực hiện được');
    } finally {
      setBusy(false);
    }
  };

  const link = (candidate: AdminPlayerCandidate) => run('link', { playerId: candidate.id, note: noteOf(form.getFieldsValue()) }, 'Đã liên kết với hồ sơ có sẵn');
  const reject = () => run('reject', { note: noteOf(form.getFieldsValue()) }, DECISION_TEXT.reject.success);

  const create = async () => {
    let values: NewProfileFormValues;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    const submit = () => run('create-player', createPlayerBody(values), 'Đã tạo hồ sơ và duyệt yêu cầu');
    if (review.candidates.length === 0) return void submit();
    confirm({ ...DUPLICATE_CHECK_PROMPT, onConfirm: submit });
  };

  return (
    <Flex vertical gap="middle">
      <Alert type="warning" showIcon message={NEW_PROFILE_BANNER} />
      {error && <Alert type="error" showIcon message={error} />}
      <Row gutter={[token.margin, token.margin]}>
        <Col xs={24} md={10}>
          <Form form={form} layout="vertical" initialValues={formValuesFromProposed(review.proposed)} disabled={busy}>
            <NewProfileFormFields />
            <Form.Item name="note" label={NOTE_FIELD_LABEL}>
              <Input.TextArea rows={2} maxLength={DECISION_NOTE_MAX} />
            </Form.Item>
          </Form>
        </Col>
        <Col xs={24} md={14}>
          <NewProfileCandidates candidates={review.candidates} onLink={link} disabled={busy} />
        </Col>
      </Row>
      <Flex justify="end">
        <Space size="small" wrap>
          <Button onClick={onClose}>Hủy</Button>
          <Button danger loading={busy} onClick={() => void reject()}>Từ chối</Button>
          {canCreate && <Button type="primary" loading={busy} onClick={() => void create()}>{CLAIM_ACTION_LABELS.createAndApprove}</Button>}
        </Space>
      </Flex>
    </Flex>
  );
}

interface Props {
  claim: AdminPlayerClaimRow | null;
  onClose: () => void;
  onDone: () => void;
}

/** Opens on "Xem xét": loads the review (full date of birth) per open and never keeps it in the cache. */
export function NewProfileReviewModal({ claim, onClose, onDone }: Props) {
  const review = useQuery({
    queryKey: ['player-claim-review', claim?.id],
    enabled: Boolean(claim),
    gcTime: 0,
    retry: false,
    queryFn: async () => (await apiFetch<{ data: AdminClaimReview }>(`/admin/player-claims/${claim!.id}/review`)).data,
  });
  const loadError = review.error instanceof ApiError ? (CLAIM_ERROR_MESSAGES[review.error.code] ?? review.error.message) : review.error ? 'Không tải được thông tin xem xét' : null;

  return (
    <Modal open={Boolean(claim)} title="Xem xét hồ sơ mới" footer={null} onCancel={onClose} width={MODAL_WIDTH} destroyOnHidden>
      {loadError && <Alert type="error" showIcon message={loadError} />}
      {claim && review.isLoading && <Skeleton active paragraph={{ rows: 4 }} />}
      {claim && review.data && <ReviewBody claim={claim} review={review.data} onClose={onClose} onDone={onDone} />}
    </Modal>
  );
}
