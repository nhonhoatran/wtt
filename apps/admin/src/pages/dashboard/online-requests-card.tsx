import { useCan } from '@refinedev/core';
import { useQuery } from '@tanstack/react-query';
import { Card, Flex, Skeleton, Tag, Typography } from 'antd';
import { Link } from 'react-router';
import { apiFetch } from '../../api/http-client';

const PENDING_REGISTRATIONS_PATH = '/admin/registrations?page=1&pageSize=1&filter%5Bstatus%5D=PENDING';
const PENDING_CLAIMS_PATH = '/admin/player-claims?page=1&pageSize=1&filter%5Bstatus%5D=PENDING';

/** `total` of a one-row page is the cheapest way to count what waits for a decision. */
const countOf = async (path: string) => (await apiFetch<{ total: number }>(path)).total;

interface CountRowProps {
  label: string;
  to: string;
  unit: string;
  count: number | undefined;
}

function CountRow({ label, to, unit, count }: CountRowProps) {
  return (
    <Flex justify="space-between" align="center" gap="small">
      <Link to={to}>{label}</Link>
      <Tag color="gold">{`${count ?? 0} ${unit}`}</Tag>
    </Flex>
  );
}

/** Visitor requests waiting for the organiser; hidden from roles that can decide neither kind. */
export function OnlineRequestsCard() {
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
    <Card title="Yêu cầu trực tuyến">
      {loading ? (
        <Skeleton active paragraph={{ rows: 1 }} />
      ) : failed ? (
        <Typography.Text type="secondary">Không tải được yêu cầu trực tuyến.</Typography.Text>
      ) : (
        <Flex vertical gap="small">
          {canRegistrations && <CountRow label="Đăng ký thi đấu chờ duyệt" to="/events" unit="đăng ký" count={registrations.data} />}
          {canClaims && <CountRow label="Liên kết VĐV chờ duyệt" to="/player-claims" unit="yêu cầu" count={claims.data} />}
        </Flex>
      )}
    </Card>
  );
}
