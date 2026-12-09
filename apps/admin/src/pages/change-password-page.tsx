import { useGetIdentity, useInvalidateAuthStore } from '@refinedev/core';
import { Alert, App, Button, Card, Flex, Form, Input, Typography, theme } from 'antd';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError, apiFetch } from '../api/http-client';
import { useCopy } from '../i18n/define-copy';
import { type CurrentUser, loadCurrentUser } from '../providers/current-user';
import { LOGIN_COPY } from './login-copy';

interface ChangePasswordValues {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export function ChangePasswordPage() {
  const { token } = theme.useToken();
  const t = useCopy(LOGIN_COPY);
  const { data: user } = useGetIdentity<CurrentUser>();
  const [form] = Form.useForm<ChangePasswordValues>();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { message } = App.useApp();
  const navigate = useNavigate();
  const invalidateAuth = useInvalidateAuthStore();
  const forced = Boolean(user?.mustChangePassword);

  const submit = async ({ currentPassword, newPassword }: ChangePasswordValues) => {
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } });
      await loadCurrentUser(true);
      await invalidateAuth();
      message.success(t.changed);
      navigate('/', { replace: true });
    } catch (failure) {
      if (failure instanceof ApiError && failure.errors) {
        form.setFields(Object.entries(failure.errors).map(([name, text]) => ({ name: name as keyof ChangePasswordValues, errors: [text] })));
      } else {
        setError(failure instanceof Error ? failure.message : t.changeFailed);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Flex justify="center" align="center" style={{ minHeight: '100vh' }}>
      <Card style={{ width: '100%', maxWidth: 400 }}>
        <Typography.Title level={3}>{t.changeTitle}</Typography.Title>
        {forced && !error && (
          <Alert
            type="warning"
            showIcon
            message={t.tempWarning}
            style={{ marginBottom: token.margin }}
          />
        )}
        {error && <Alert type="error" showIcon message={error} style={{ marginBottom: token.margin }} />}
        <Form form={form} layout="vertical" onFinish={submit} requiredMark={false}>
          <Form.Item
            name="currentPassword"
            label={forced ? t.tempPassword : t.currentPassword}
            rules={[{ required: true, message: t.enterCurrent }]}
          >
            <Input.Password autoComplete="current-password" autoFocus />
          </Form.Item>
          <Form.Item name="newPassword" label={t.newPassword} rules={[{ required: true, message: t.enterNew }]}>
            <Input.Password autoComplete="new-password" />
          </Form.Item>
          <Form.Item
            name="confirmPassword"
            label={t.confirmNew}
            dependencies={['newPassword']}
            rules={[
              { required: true, message: t.enterConfirm },
              ({ getFieldValue }) => ({
                validator: (_, value) =>
                  !value || value === getFieldValue('newPassword')
                    ? Promise.resolve()
                    : Promise.reject(new Error(t.mismatch)),
              }),
            ]}
          >
            <Input.Password autoComplete="new-password" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={submitting}>
            {t.changeTitle}
          </Button>
        </Form>
        {!forced && (
          <Typography.Paragraph type="secondary" style={{ marginTop: token.margin, marginBottom: 0 }}>
            <Link to="/">{t.backHome}</Link>
          </Typography.Paragraph>
        )}
      </Card>
    </Flex>
  );
}
