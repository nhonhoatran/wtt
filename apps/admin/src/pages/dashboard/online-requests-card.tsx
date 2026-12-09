import { useCan } from '@refinedev/core';
import { useQuery } from '@tanstack/react-query';
import { Card, Flex, Skeleton, Typography } from 'antd';
import { apiFetch } from '../../api/http-client';
import { useCopy } from '../../i18n/define-copy';
import { DASHBOARD_COPY } from './dashboard-copy';
import { CountRow } from './count-row';

const PENDING_REGISTRATIONS_PATH = '/admin/registrations?page=1&pageSize=1&filter%5Bstatus%5D=PENDING';
const PENDING_CLAIMS_PATH = '/admin/player-claims?page=1&pageSize=1&filter%5Bstatus%5D=PENDING';

/** `total` of a one-row page is the cheapest way to count what waits for a decision. */
const countOf = async (path: string) => (await apiFetch<{ total: number }>(path)).total;

/** Visitor requests waiting for the organiser; hidden from roles that can decide neither kind. */
export function OnlineRequestsCard() {
  const t = useCopy(DASHBOARD_COPY);
  const canRegistrations = useCan({ resource: 'tournaments', action: 'update' }).data?.can ?? false;
  const canClaims = useCan({ resource: 'players', action: 'update' }).data?.can ?? false;
  const registrations = useQuery({
    queryKey: ['dashboard-pending-registrations'],
    queryFn: () => countOf(PENDING_REGISTRATIONS_PATH),
    enabled: canRegistrations,
    refetchOnWindowFocus: true,
  });
  const claims = useQuery({
    queryKey: ['dashboard-pending-player-claims'],
    queryFn: () => countOf(PENDING_CLAIMS_PATH),
    enabled: canClaims,
    refetchOnWindowFocus: true,
  });

  if (!canRegistrations && !canClaims) return null;
  const queries = [canRegistrations && registrations, canClaims && claims].filter((query) => query !== false);
  const loading = queries.some((query) => query.isLoading);
  const failed = queries.some((query) => query.isError);

  return (
    <Card title={t.requestsTitle}>
      {loading ? (
        <Skeleton active paragraph={{ rows: 1 }} />
      ) : failed ? (
        <Typography.Text type="secondary">{t.requestsFailed}</Typography.Text>
      ) : (
        <Flex vertical gap="small">
          {canRegistrations && <CountRow label={t.pendingRegistrations} to="/events" unit={t.registrationUnit} count={registrations.data} />}
          {canClaims && <CountRow label={t.pendingClaims} to="/player-claims" unit={t.claimUnit} count={claims.data} />}
        </Flex>
      )}
    </Card>
  );
}
