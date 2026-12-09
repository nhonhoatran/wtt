import { useGetIdentity } from '@refinedev/core';
import { Card, Col, Empty, Row, theme, Typography } from 'antd';
import { Link } from 'react-router';
import { useCopy } from '../i18n/define-copy';
import { useAdminLocale } from '../i18n/admin-locale-store';
import { homeKind, visibleMenuGroups } from '../layout/menu-groups';
import { localizeMenuGroups } from '../layout/menu-labels-en';
import type { CurrentUser } from '../providers/current-user';
import { DashboardPage } from './dashboard/dashboard-page';
import { LOGIN_COPY } from './login-copy';
import { ResultsEntryPage } from './results/results-entry-page';

/** Result operators land straight on score entry; tournament managers get the dashboard; others get shortcuts to what they can open. */
export function RoleHomePage() {
  const { data: user } = useGetIdentity<CurrentUser>();
  const { token } = theme.useToken();
  const t = useCopy(LOGIN_COPY);
  const locale = useAdminLocale();
  if (!user) return null;
  if (homeKind(user.role) === 'results') return <ResultsEntryPage />;
  if (user.permissions.includes('tournaments.list')) return <DashboardPage user={user} />;
  const items = localizeMenuGroups(visibleMenuGroups(user.role), locale).flatMap((group) => group.items.filter((item) => !item.external));

  return (
    <>
      <Typography.Title level={3}>{t.hello(user.name)}</Typography.Title>
      {items.length === 0 ? (
        <Empty description={t.noScreens} />
      ) : (
        <Row gutter={[token.margin, token.margin]}>
          {items.map((item) => (
            <Col key={item.key} xs={24} sm={12} lg={8}>
              <Link to={item.path}>
                <Card hoverable>
                  <Typography.Text strong>{item.label}</Typography.Text>
                </Card>
              </Link>
            </Col>
          ))}
        </Row>
      )}
    </>
  );
}
