import '@ant-design/v5-patch-for-react-19';
import { Refine, type DataProvider } from '@refinedev/core';
import { App } from 'antd';
import { createRoot } from 'react-dom/client';
import { NewProfileReviewModal } from '../../src/resources/player-claims/new-profile-review-modal';

// Same modal as the admin page, but with `players.create` denied: access control is the only difference.
const dataProvider = { getList: async () => ({ data: [], total: 0 }) } as unknown as DataProvider;
const accessControlProvider = { can: async ({ resource, action }: { resource?: string; action: string }) => ({ can: !(resource === 'players' && action === 'create') }) };

const claim = {
  id: 'claim-new',
  kind: 'NEW_PROFILE',
  status: 'PENDING',
  createdAt: '2026-11-28T03:00:00.000Z',
  reviewedAt: null,
  note: null,
  publicUser: { id: 'u1', email: 'visitor@example.test', name: 'Visitor' },
  player: null,
  proposed: { fullName: 'Phạm Thu Hà', gender: 'FEMALE', birthYear: 2010, club: 'CLB Z' },
  otherActiveClaims: 0,
} as const;

createRoot(document.getElementById('root')!).render(
  <Refine dataProvider={dataProvider} accessControlProvider={accessControlProvider} options={{ disableTelemetry: true }}>
    <App>
      <NewProfileReviewModal claim={claim} onClose={() => undefined} onDone={() => undefined} />
    </App>
  </Refine>,
);
