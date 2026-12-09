import { useQuery } from '@tanstack/react-query';
import { CatchAllNavigate } from '@refinedev/react-router';
import { Button, Result, Skeleton } from 'antd';
import { Outlet } from 'react-router';
import { useCopy } from '../i18n/define-copy';
import { COMMON_COPY } from './common-copy';
import { loadCurrentUser } from '../providers/current-user';

/** Signed out (401) goes to /login; any other failure of /auth/me shows a retry screen instead of a false sign-out. */
export function AuthGate() {
  const t = useCopy(COMMON_COPY);
  const me = useQuery({ queryKey: ['auth-gate'], queryFn: () => loadCurrentUser(), retry: false, gcTime: 0 });

  if (me.isPending) return <Skeleton active />;
  if (me.isError) {
    return (
      <Result
        status="error"
        title={t.gateTitle}
        subTitle={t.gateText}
        extra={<Button type="primary" loading={me.isFetching} onClick={() => void me.refetch()}>{t.retry}</Button>}
      />
    );
  }
  return me.data ? <Outlet /> : <CatchAllNavigate to="/login" />;
}
