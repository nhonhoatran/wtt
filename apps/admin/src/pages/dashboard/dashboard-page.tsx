import { CheckCircleOutlined, ClockCircleOutlined, EditOutlined, PlusOutlined, TeamOutlined, TrophyOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Button, Col, Result, Row, Tag, theme } from 'antd';
import { Link } from 'react-router';
import { apiFetch } from '../../api/http-client';
import { useCopy } from '../../i18n/define-copy';
import { DASHBOARD_COPY } from './dashboard-copy';
import { useAdminLocale } from '../../i18n/admin-locale-store';
import { PageHeader } from '../../components/page-header';
import { StatCard } from '../../components/stat-card';
import type { CurrentUser } from '../../providers/current-user';
import { DASHBOARD_SUMMARY_KEY, type DashboardSummary } from './dashboard-types';
import { FailedJobsCard } from './failed-jobs-card';
import { LiveEventsCard } from './live-events-card';
import { todayText } from './pending-match-status';
import { OnlineRequestsCard } from './online-requests-card';
import { PendingMatchesTable } from './pending-matches-table';
import { QuickActionsCard } from './quick-actions-card';
import { RecentActivityCard } from './recent-activity-card';

/** Home for roles that manage tournaments: every number comes from /admin/dashboard, nothing is counted in the browser. */
export function DashboardPage({ user }: { user: CurrentUser }) {
  const { token } = theme.useToken();
  const t = useCopy(DASHBOARD_COPY);
  const locale = useAdminLocale();
  const has = (key: CurrentUser['permissions'][number]) => user.permissions.includes(key);
  const canSeeSummary = has('tournaments.list');
  const summary = useQuery({
    queryKey: DASHBOARD_SUMMARY_KEY,
    queryFn: async () => (await apiFetch<{ data: DashboardSummary }>('/admin/dashboard/summary')).data,
    enabled: canSeeSummary,
    refetchOnWindowFocus: true,
  });
  const data = summary.data;
  const subtitle = [
    todayText(new Date(), undefined, locale),
    data && (data.liveEvents > 0 ? t.liveToday(data.liveEvents) : t.noLiveToday),
  ].filter(Boolean).join(' · ');

  return (
    <>
      <PageHeader
        title={t.title}
        subtitle={subtitle}
        actions={
          <>
            {has('matches.list') && <Link to="/results"><Button icon={<EditOutlined />}>{t.enterResults}</Button></Link>}
            {has('tournaments.create') && <Link to="/events/create"><Button type="primary" icon={<PlusOutlined />}>{t.addEvent}</Button></Link>}
          </>
        }
      />
      {summary.isError && (
        <Result status="warning" title={t.summaryFailed} extra={<Button onClick={() => summary.refetch()}>{t.retry}</Button>} />
      )}
      {canSeeSummary && !summary.isError && (
        <Row gutter={[token.margin, token.margin]} style={{ marginBottom: token.margin }}>
          <Col xs={24} sm={12} xl={6}><StatCard label={t.statLive} value={data?.liveEvents ?? 0} icon={<TrophyOutlined />} loading={!data} /></Col>
          <Col xs={24} sm={12} xl={6}>
            <StatCard
              label={t.statPending}
              value={data?.pendingToday ?? 0}
              icon={<ClockCircleOutlined />}
              loading={!data}
              note={data && data.overdueToday > 0 ? <Tag color="gold" style={{ marginInlineEnd: 0, width: 'fit-content' }}>{t.needsAttention(data.overdueToday)}</Tag> : undefined}
            />
          </Col>
          <Col xs={24} sm={12} xl={6}><StatCard label={t.statFinished} value={data?.finishedToday ?? 0} icon={<CheckCircleOutlined />} loading={!data} /></Col>
          <Col xs={24} sm={12} xl={6}><StatCard label={t.statPlayers} value={data?.activePlayers ?? 0} icon={<TeamOutlined />} loading={!data} /></Col>
        </Row>
      )}
      <Row gutter={[token.margin, token.margin]} align="top">
        <Col xs={24} xl={16}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: token.margin }}>
            {data && data.events.length > 0 && (
              <LiveEventsCard events={data.events} total={data.liveEvents} canEdit={has('tournaments.update')} />
            )}
            {has('matches.list') && <PendingMatchesTable showEvent={(data?.liveEvents ?? 0) > 1} />}
          </div>
        </Col>
        <Col xs={24} xl={8}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: token.margin }}>
            <QuickActionsCard permissions={user.permissions} />
            <OnlineRequestsCard />
            <FailedJobsCard />
            {has('audit-logs.list') && data && data.recentActivityLimit > 0 && <RecentActivityCard limit={data.recentActivityLimit} />}
          </div>
        </Col>
      </Row>
    </>
  );
}
