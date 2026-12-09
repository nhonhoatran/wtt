import { App, Button, type ButtonProps } from 'antd';
import { useCallback, type ReactNode } from 'react';
import { ApiError } from '../api/http-client';
import { pickCopy, useCopy } from '../i18n/define-copy';
import { COMMON_COPY } from './common-copy';

/** Vietnamese names for the dependant counts the API returns with a 409 IN_USE (English ones live in `COMMON_COPY`). Unknown keys are shown raw. */
export const DEPENDANT_LABELS: Readonly<Record<string, string>> = COMMON_COPY.vi.dependants;

export interface ConfirmActionOptions {
  title: string;
  content?: ReactNode;
  okText: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
  /** Runs when the prompt is dismissed without confirming (Hủy, Esc, close). */
  onCancel?: () => void;
  /** When given, an IN_USE refusal offers "Ẩn thay vì xóa" which runs this. */
  onHide?: () => Promise<void>;
}

function DependantList({ dependants }: { dependants: Record<string, number> }) {
  const t = useCopy(COMMON_COPY);
  const entries = Object.entries(dependants);
  return (
    <>
      <p>{t.inUseIntro}</p>
      <ul>
        {entries.map(([key, count]) => (
          <li key={key}>
            {count} {t.dependants[key] ?? key}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Opens a confirm modal; a 409 IN_USE answer turns into a second modal that offers hiding instead. */
export function useConfirmAction(): (options: ConfirmActionOptions) => void {
  const { modal, message } = App.useApp();

  return useCallback(
    (options: ConfirmActionOptions) => {
      const t = pickCopy(COMMON_COPY);
      const fail = (error: unknown) => message.error(error instanceof ApiError ? error.message : t.cannotDo);

      const offerHide = (error: ApiError) => {
        const content = <DependantList dependants={error.dependants ?? {}} />;
        if (!options.onHide) {
          modal.info({ title: t.inUseTitle, content, okText: t.understood });
          return;
        }
        const hide = options.onHide;
        modal.confirm({
          title: t.inUseTitle,
          content,
          okText: t.hideInstead,
          cancelText: t.close,
          onOk: async () => {
            try {
              await hide();
            } catch (hideError) {
              fail(hideError);
            }
          },
        });
      };

      modal.confirm({
        title: options.title,
        content: options.content,
        okText: options.okText,
        cancelText: t.cancel,
        okButtonProps: { danger: options.danger },
        onCancel: options.onCancel,
        onOk: async () => {
          try {
            await options.onConfirm();
          } catch (error) {
            if (error instanceof ApiError && error.statusCode === 409 && error.code === 'IN_USE') offerHide(error);
            else fail(error);
          }
        },
      });
    },
    [modal, message],
  );
}

export interface ConfirmActionButtonProps {
  label: ReactNode;
  title: string;
  content?: ReactNode;
  okText: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
  onHide?: () => Promise<void>;
  buttonProps?: ButtonProps;
}

export function ConfirmActionButton({ label, title, content, okText, danger, onConfirm, onHide, buttonProps }: ConfirmActionButtonProps) {
  const confirm = useConfirmAction();
  return (
    <Button {...buttonProps} danger={danger ?? buttonProps?.danger} onClick={() => confirm({ title, content, okText, danger, onConfirm, onHide })}>
      {label}
    </Button>
  );
}
