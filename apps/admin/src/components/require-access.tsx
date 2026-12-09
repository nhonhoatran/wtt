import { CanAccess } from '@refinedev/core';
import { Button, Result } from 'antd';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useCopy } from '../i18n/define-copy';
import { COMMON_COPY } from './common-copy';

/** Typing the URL of a page the role cannot use shows this instead; the API refuses it anyway. */
export function RequireAccess({ resource, action, children }: { resource: string; action: string; children: ReactNode }) {
  const t = useCopy(COMMON_COPY);
  return (
    <CanAccess
      resource={resource}
      action={action}
      fallback={
        <Result
          status="403"
          title={t.noAccessTitle}
          extra={
            <Link to="/">
              <Button type="primary">{t.goHome}</Button>
            </Link>
          }
        />
      }
    >
      {children}
    </CanAccess>
  );
}
