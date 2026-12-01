import { Image, Typography, theme } from 'antd';
import { useState } from 'react';
import { apiUrl } from '../../api/api-url';

/** The receipt is private: the same-origin admin cookie authenticates the image request, so no blob is fetched. */
export function RegistrationReceiptPreview({ registrationId, code }: { registrationId: string; code: string }) {
  const { token } = theme.useToken();
  const [failed, setFailed] = useState(false);
  if (failed) return <Typography.Text type="secondary">Không tải được ảnh chuyển khoản.</Typography.Text>;
  return (
    <Image
      src={apiUrl(`/admin/registrations/${registrationId}/receipt`)}
      alt={`Ảnh chuyển khoản ${code}`}
      style={{ maxHeight: token.controlHeight * 3, objectFit: 'contain' }}
      onError={() => setFailed(true)}
    />
  );
}
