import type { AdminPartnerReview, AdminPlayerCandidate } from '@kamito/shared';
import { useQuery } from '@tanstack/react-query';
import { Alert, Col, Flex, Form, Row, Skeleton, Typography, theme } from 'antd';
import { useEffect } from 'react';
import { ApiError, apiFetch } from '../../api/http-client';
import { NewProfileCandidates } from '../../resources/player-claims/new-profile-candidates';
import { NewProfileFormFields } from '../../resources/player-claims/new-profile-form-fields';
import { formValuesFromProposed } from '../../resources/player-claims/new-profile-form-values';
import { REGISTRATION_FIELD_LABELS } from './online-registration-labels';

/** Loads the typed partner (full birth date) per open of the approve modal; it is never kept in the cache. */
export function usePartnerReview(registrationId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['registration-partner-review', registrationId],
    enabled,
    gcTime: 0,
    retry: false,
    queryFn: async () => (await apiFetch<{ data: AdminPartnerReview }>(`/admin/registrations/${registrationId}/partner-review`)).data,
  });
}

interface Props {
  review: ReturnType<typeof usePartnerReview>;
  /** Approves with this existing profile as the partner; the caller shows failures. */
  onLink: (candidate: AdminPlayerCandidate) => Promise<void>;
  disabled: boolean;
}

/** The typed partner as editable create fields beside the profiles that may be the same person. Lives inside the approve modal's `Form`. */
export function RegistrationPartnerReview({ review, onLink, disabled }: Props) {
  const { token } = theme.useToken();
  const form = Form.useFormInstance();
  const data = review.data;

  useEffect(() => {
    if (!data) return;
    const { fullName, gender, birthDate, club } = formValuesFromProposed(data.proposed);
    form.setFieldsValue({ fullName, gender, birthDate, club });
  }, [data, form]);

  if (review.isLoading) return <Skeleton active paragraph={{ rows: 4 }} />;
  if (!data) return <Alert type="error" showIcon message={review.error instanceof ApiError ? review.error.message : 'Không tải được thông tin đồng đội'} />;
  return (
    <Flex vertical gap="small">
      <Typography.Text strong>{REGISTRATION_FIELD_LABELS.partnerBlock}</Typography.Text>
      {data.membershipRequired && <Alert type="info" showIcon message={REGISTRATION_FIELD_LABELS.partnerNeedsProfile} />}
      <Row gutter={[token.margin, token.margin]}>
        <Col xs={24} md={10}>
          <NewProfileFormFields last />
        </Col>
        <Col xs={24} md={14}>
          <NewProfileCandidates candidates={data.candidates} onLink={onLink} disabled={disabled} />
        </Col>
      </Row>
    </Flex>
  );
}
