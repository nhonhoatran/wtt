import { useLogin } from '@refinedev/core';
import { Alert, Button, Card, Flex, Form, Input, Typography, theme } from 'antd';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useCopy } from '../i18n/define-copy';
import { clearSignedOutReason, peekSignedOutReason } from '../providers/current-user';
import { LOGIN_COPY, REASON_MESSAGES_VI } from './login-copy';

/** Vietnamese reason texts by sign-out code; the screen itself reads the active language from `LOGIN_COPY`. */
export const REASON_MESSAGES: Record<string, string> = REASON_MESSAGES_VI;

interface LoginValues {
  email: string;
  password: string;
}

export function LoginPage() {
  const { token } = theme.useToken();
  const t = useCopy(LOGIN_COPY);
  const [params] = useSearchParams();
  const [reasonCode] = useState(() => peekSignedOutReason() ?? '');
  const reason = t.reasons[reasonCode] ?? null;
  useEffect(() => clearSignedOutReason(), []);
  const [error, setError] = useState<string | null>(null);
  const { mutate: login, isPending } = useLogin<LoginValues & { to?: string }>();

  const submit = (values: LoginValues) => {
    setError(null);
    login(
      { ...values, to: params.get('to') ?? undefined },
      { onSuccess: (result) => !result.success && setError(result.error?.message ?? t.loginFailed) },
    );
  };

  return (
    <Flex justify="center" align="center" style={{ minHeight: '100vh' }}>
      <Card style={{ width: '100%', maxWidth: 400 }}>
        <Typography.Title level={3}>{t.loginTitle}</Typography.Title>
        {reason && !error && <Alert type="info" showIcon message={reason} style={{ marginBottom: token.margin }} />}
        {error && <Alert type="error" showIcon message={error} style={{ marginBottom: token.margin }} />}
        <Form<LoginValues> layout="vertical" onFinish={submit} requiredMark={false}>
          <Form.Item
            name="email"
            label={t.email}
            rules={[
              { required: true, message: t.enterEmail },
              { type: 'email', message: t.invalidEmail },
            ]}
          >
            <Input autoComplete="username" autoFocus />
          </Form.Item>
          <Form.Item name="password" label={t.password} rules={[{ required: true, message: t.enterPassword }]}>
            <Input.Password autoComplete="current-password" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={isPending}>
            {t.signIn}
          </Button>
        </Form>
        <Typography.Paragraph type="secondary" style={{ marginTop: token.margin, marginBottom: 0 }}>
          {t.forgot}
        </Typography.Paragraph>
      </Card>
    </Flex>
  );
}
