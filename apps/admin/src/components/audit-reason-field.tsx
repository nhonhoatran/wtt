import { Form, Input } from 'antd';

interface AuditReasonFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** The server's limits for this action; the server stays authoritative. */
  min: number;
  max: number;
  label?: string;
  /** Links the label to the input (needed when the same screen has other labelled fields). */
  id?: string;
  autoFocus?: boolean;
  /** The server's refusal of the reason; shown instead of the length hint until the reason changes. */
  serverError?: string | null;
}

/** True once the trimmed reason reaches the minimum length; callers gate the submit button on it. */
export const auditReasonReady = (reason: string, min: number): boolean => reason.trim().length >= min;

/** The reason box every audited action shares: required, length-limited, and a hint once something is typed but too short. */
export function AuditReasonField({ value, onChange, min, max, label = 'Lý do', id, autoFocus, serverError }: AuditReasonFieldProps) {
  const tooShort = value.length > 0 && !auditReasonReady(value, min);
  const help = serverError ?? (tooShort ? `Lý do tối thiểu ${min} ký tự` : undefined);
  return (
    <Form.Item label={label} htmlFor={id} required extra="Ghi vào nhật ký thao tác." validateStatus={help ? 'error' : undefined} help={help}>
      <Input.TextArea id={id} rows={2} autoFocus={autoFocus} value={value} onChange={(event) => onChange(event.target.value)} maxLength={max} />
    </Form.Item>
  );
}
