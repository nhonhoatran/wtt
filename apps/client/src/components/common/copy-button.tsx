'use client';

import { useEffect, useRef, useState } from 'react';

interface CopyButtonProps {
  value: string;
  /** "Sao chép"; stays the same after a copy. */
  label: string;
  /** "Đã sao chép", shown as text next to the button. */
  copiedLabel: string;
  /** "Không sao chép được. Hãy sao chép thủ công.", shown when neither copy method works. */
  failedLabel: string;
  /** What is copied, read after the label by screen readers ("Sao chép: Số tài khoản"). */
  subject: string;
  className?: string;
  statusClassName?: string;
  errorClassName?: string;
}

const SHOWN_MS = 3000;

/** Older WebViews and insecure contexts have no async clipboard; a temporary textarea and execCommand still work there. */
function copyWithSelection(value: string): boolean {
  const field = document.createElement('textarea');
  field.value = value;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.appendChild(field);
  try {
    field.select();
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
  }
}

async function copyText(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Permission refused: fall through to the selection method.
  }
  return copyWithSelection(value);
}

export function CopyButton({ value, label, copiedLabel, failedLabel, subject, className, statusClassName, errorClassName }: CopyButtonProps) {
  const [result, setResult] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copy = async () => {
    const ok = await copyText(value);
    setResult(ok ? 'copied' : 'failed');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setResult('idle'), SHOWN_MS);
  };
  return (
    <>
      <button type="button" className={className} onClick={() => void copy()}>
        {label}<span className="visually-hidden">: {subject}</span>
      </button>
      <span role="status" className={statusClassName}>{result === 'copied' ? copiedLabel : ''}</span>
      {result === 'failed' && <span role="alert" className={errorClassName}>{failedLabel}</span>}
    </>
  );
}
