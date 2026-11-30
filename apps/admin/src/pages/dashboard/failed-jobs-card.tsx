import { useCan } from '@refinedev/core';
import { useQuery } from '@tanstack/react-query';
import { Card, Flex, Skeleton, Typography } from 'antd';
import { apiFetch } from '../../api/http-client';
import { QUEUE_DASHBOARD_PATH } from '../../layout/menu-groups';
import { CountRow } from './count-row';
import { jobQueueLabel } from './job-queue-labels';

interface JobHealth {
  queues: { name: string; failed: number; waiting: number }[];
  worker: { status: 'up' | 'stale'; lastBeatAt: number | null };
}

/** Failed jobs per queue for roles that may read the queue dashboard; the API enforces the same permission. */
export function FailedJobsCard() {
  const canRead = useCan({ resource: 'queues', action: 'read' }).data?.can ?? false;
  const { data, isLoading, isError } = useQuery({
    queryKey: ['dashboard-job-health'],
    queryFn: async () => (await apiFetch<{ data: JobHealth }>('/admin/job-health')).data,
    enabled: canRead,
    refetchOnWindowFocus: true,
  });

  if (!canRead) return null;
  return (
    <Card title="Hàng đợi xử lý" extra={<a href={QUEUE_DASHBOARD_PATH} target="_blank" rel="noopener noreferrer">Xem tất cả</a>}>
      {isLoading ? (
        <Skeleton active paragraph={{ rows: 1 }} />
      ) : isError || !data ? (
        <Typography.Text type="secondary">Không tải được hàng đợi xử lý.</Typography.Text>
      ) : (
        <Flex vertical gap="small">
          {data.queues.map((queue) => (
            <CountRow key={queue.name} label={jobQueueLabel(queue.name)} unit="lỗi" count={queue.failed} />
          ))}
          {data.worker.status === 'stale' && <Typography.Text type="secondary">Tiến trình nền không phản hồi.</Typography.Text>}
        </Flex>
      )}
    </Card>
  );
}
