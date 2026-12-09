import { useQuery } from '@tanstack/react-query';
import { Card, Empty, Flex, List, Skeleton, Typography } from 'antd';
import dayjs from 'dayjs';
import { Link } from 'react-router';
import { apiFetch } from '../../api/http-client';
import { useCopy } from '../../i18n/define-copy';
import { AUDIT_ACTION_LABELS, auditActorText } from '../../resources/audit-logs/audit-log-labels';
import { DASHBOARD_COPY } from './dashboard-copy';
import { recentActivityKey, type RecentActivityRow } from './dashboard-types';

/** Rendered only for roles that may list audit logs; the API enforces the same permission. */
export function RecentActivityCard({ limit }: { limit: number }) {
  const t = useCopy(DASHBOARD_COPY);
  const actorText = (row: RecentActivityRow) => auditActorText(row, t.deletedUser);
  const { data, isLoading, isError } = useQuery({
    queryKey: recentActivityKey(limit),
    queryFn: async () => (await apiFetch<{ data: RecentActivityRow[] }>(`/admin/audit-logs?page=1&pageSize=${limit}&sort=createdAt:desc`)).data,
    refetchOnWindowFocus: true,
  });
  return (
    <Card title={t.activityTitle} extra={<Link to="/audit-logs">{t.viewAll}</Link>}>
      {isLoading ? (
        <Skeleton active paragraph={{ rows: 3 }} />
      ) : isError ? (
        <Typography.Text type="secondary">{t.activityFailed}</Typography.Text>
      ) : !data || data.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t.activityEmpty} />
      ) : (
        <List
          size="small"
          dataSource={data}
          renderItem={(row) => (
            <List.Item style={{ paddingInline: 0 }}>
              <Flex vertical>
                <Typography.Text>{actorText(row)} · {AUDIT_ACTION_LABELS[row.action] ?? row.action}</Typography.Text>
                <Typography.Text type="secondary">{dayjs(row.createdAt).format('HH:mm DD/MM/YYYY')}</Typography.Text>
              </Flex>
            </List.Item>
          )}
        />
      )}
    </Card>
  );
}
