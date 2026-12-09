import { useLogout } from '@refinedev/core';
import { useQueryClient } from '@tanstack/react-query';
import { Alert, Form, Input, Modal, Typography, theme } from 'antd';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ApiError, apiFetch } from '../api/http-client';
import { pickCopy, useCopy } from '../i18n/define-copy';
import { setReloginHandler } from '../api/relogin-request';
import { LOGIN_COPY } from '../pages/login-copy';
import { loginErrorMessage } from '../providers/auth-provider';
import { forgetCurrentUser, loadCurrentUser, rememberSignedOutReason, type CurrentUser } from '../providers/current-user';
import { COMMON_COPY } from './common-copy';
import { STEP_UP_Z_INDEX } from './step-up-modal';

type Waiter = (signedBack: boolean) => void;

/** The sentence for a lost session; codes without their own text (UNAUTHORIZED) read as an expired session. */
export const signedOutText = (code: string): string => {
  const reasons = pickCopy(LOGIN_COPY).reasons;
  return reasons[code] ?? reasons['SESSION_EXPIRED'] ?? '';
};

/**
 * Opens when a call finds the session gone (idle, expired): asks for the password of the same account and
 * resolves the callers that wait, so they retry the same request and whatever the user typed stays on the page.
 * One modal, one waiter list, however many calls fail at once.
 */
export function ReloginProvider({ children }: { children: ReactNode }) {
  const { token } = theme.useToken();
  const t = useCopy(COMMON_COPY);
  useCopy(LOGIN_COPY); // re-render (reason text) when the language changes
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const queryClient = useQueryClient();
  const { mutate: logout } = useLogout();
  const [form] = Form.useForm<{ password: string }>();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [open, setOpen] = useState(false);
  const [reasonCode, setReasonCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const waiters = useRef<Waiter[]>([]);
  // Set while the user is being sent to /login, so late 401s do not put this modal over the login page.
  const signingOut = useRef(false);
  const loginSeen = useRef(false);

  useEffect(() => {
    if (pathname.startsWith('/login')) loginSeen.current = true;
    else if (loginSeen.current) {
      loginSeen.current = false;
      signingOut.current = false;
    }
  }, [pathname]);

  const settle = useCallback((signedBack: boolean) => {
    const pending = waiters.current;
    waiters.current = [];
    setOpen(false);
    pending.forEach((resolve) => resolve(signedBack));
  }, []);

  const signOutToLogin = useCallback((code: string) => {
    signingOut.current = true;
    rememberSignedOutReason(code);
    forgetCurrentUser();
    logout();
  }, [logout]);

  const handle = useCallback(async (code: string): Promise<boolean> => {
    if (signingOut.current) return false;
    const known = await loadCurrentUser().catch(() => null);
    if (!known) {
      signOutToLogin(code);
      return false;
    }
    if (waiters.current.length === 0) {
      // A 401 can be a late answer to a request sent before the last sign-in: ask again before bothering the user.
      try {
        await apiFetch('/auth/me', { background: true });
        return true;
      } catch (error) {
        if (!(error instanceof ApiError) || error.statusCode !== 401) return false;
      }
    }
    return new Promise<boolean>((resolve) => {
      waiters.current.push(resolve);
      if (waiters.current.length === 1) {
        setReasonCode(code);
        setUser(known);
        setOpen(true);
      }
    });
  }, [signOutToLogin]);

  useEffect(() => {
    setReloginHandler(handle);
    return () => setReloginHandler(null);
  }, [handle]);

  const submit = async () => {
    if (!user) return;
    const { password } = await form.validateFields();
    setSubmitting(true);
    try {
      await apiFetch('/auth/sign-in/email', { method: 'POST', body: { email: user.email, password } });
      const fresh = await loadCurrentUser(true);
      if (fresh?.id !== user.id) {
        // Another account owns the cookie now: the drafts on this page are not theirs, start clean.
        settle(false);
        window.location.assign('/');
        return;
      }
      if (fresh.mustChangePassword) {
        settle(false);
        void navigate('/change-password');
        return;
      }
      settle(true);
      void queryClient.invalidateQueries();
    } catch (error) {
      form.setFields([{ name: 'password', errors: [loginErrorMessage(error)] }]);
    } finally {
      setSubmitting(false);
    }
  };

  const cancel = () => {
    signingOut.current = true;
    forgetCurrentUser();
    settle(false);
    logout();
  };

  const reason = signedOutText(reasonCode);

  return (
    <>
      {children}
      <Modal
        open={open}
        title={t.reloginTitle}
        okText={t.signIn}
        cancelText={t.signOut}
        confirmLoading={submitting}
        onOk={submit}
        onCancel={cancel}
        zIndex={STEP_UP_Z_INDEX}
        maskClosable={false}
        keyboard={false}
        closable={false}
        destroyOnHidden
      >
        <Alert type="info" showIcon message={reason} style={{ marginBottom: token.margin }} />
        <Typography.Paragraph>{t.account(user?.email ?? '')}</Typography.Paragraph>
        <Form form={form} layout="vertical" preserve={false} onFinish={submit}>
          {/* Lets password managers pair the saved password with this account. */}
          <input hidden readOnly autoComplete="username" value={user?.email ?? ''} />
          <Form.Item name="password" label={t.password} rules={[{ required: true, message: t.enterPassword }]}>
            <Input.Password autoFocus autoComplete="current-password" />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
