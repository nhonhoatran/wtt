import { Form, Input, Modal } from 'antd';
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { ApiError, apiFetch } from '../api/http-client';
import { pickCopy, useCopy } from '../i18n/define-copy';
import { COMMON_COPY } from './common-copy';

type RunWithStepUp = <T>(action: () => Promise<T>) => Promise<T>;

// antd lifts modals opened inside a drawer/modal (1200+), while this one lives at the app root (1000); stay above them but below toasts (2010).
export const STEP_UP_Z_INDEX = 2000;

const StepUpContext = createContext<RunWithStepUp | null>(null);

/**
 * Wraps a sensitive call: if the API answers STEP_UP_REQUIRED, asks for the password in a small
 * modal and retries the same call, so whatever the user was typing on the page stays untouched.
 */
export function StepUpProvider({ children }: { children: ReactNode }) {
  const t = useCopy(COMMON_COPY);
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form] = Form.useForm<{ password: string }>();
  const waiter = useRef<{ resolve: () => void; reject: (error: Error) => void } | null>(null);

  const run = useCallback<RunWithStepUp>(async (action) => {
    try {
      return await action();
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== 'STEP_UP_REQUIRED') throw error;
      await new Promise<void>((resolve, reject) => {
        waiter.current = { resolve, reject };
        setOpen(true);
      });
      return action();
    }
  }, []);

  const submit = async () => {
    const { password } = await form.validateFields();
    setSubmitting(true);
    try {
      await apiFetch('/auth/step-up', { method: 'POST', body: { password } });
      setOpen(false);
      waiter.current?.resolve();
    } catch (error) {
      const message = error instanceof ApiError ? (error.errors?.password ?? error.message) : pickCopy(COMMON_COPY).stepUpFailed;
      form.setFields([{ name: 'password', errors: [message] }]);
    } finally {
      setSubmitting(false);
    }
  };

  const cancel = () => {
    setOpen(false);
    waiter.current?.reject(new Error(pickCopy(COMMON_COPY).stepUpCancelled));
  };

  return (
    <StepUpContext.Provider value={run}>
      {children}
      <Modal
        open={open}
        title={t.stepUpTitle}
        okText={t.stepUpOk}
        cancelText={t.cancel}
        confirmLoading={submitting}
        onOk={submit}
        onCancel={cancel}
        zIndex={STEP_UP_Z_INDEX}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" preserve={false} onFinish={submit}>
          <Form.Item name="password" label={t.stepUpField} rules={[{ required: true, message: t.enterPassword }]}>
            <Input.Password autoFocus autoComplete="current-password" />
          </Form.Item>
        </Form>
      </Modal>
    </StepUpContext.Provider>
  );
}

export function useStepUp(): RunWithStepUp {
  const run = useContext(StepUpContext);
  if (!run) throw new Error('useStepUp must be used inside StepUpProvider');
  return run;
}
