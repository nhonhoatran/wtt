import type { AdminPlayerClaimRow } from '@kamito/shared';
import { List, useTable } from '@refinedev/antd';
import { Alert, Flex, Space, Table, Tag, Typography } from 'antd';
import { useState } from 'react';
import { Link } from 'react-router';
import { ListFilterBar } from '../../components/list-filter-bar';
import { useTableScroll } from '../../components/use-table-scroll';
import { useListPageSize } from '../../providers/use-list-page-size';
import { dateTime } from '../content/content-labels';
import { GENDER_LABELS, playerCodeName } from '../players/player-labels';
import { NewProfileReviewModal } from './new-profile-review-modal';
import { PlayerClaimActions } from './player-claim-actions';
import { PlayerClaimDecisionModal, type ClaimDecision } from './player-claim-decision-modal';
import { DEFAULT_CLAIM_FILTERS } from './player-claim-filters';
import {
  CLAIM_KIND_COLORS,
  CLAIM_KIND_LABELS,
  CLAIM_KIND_OPTIONS,
  CLAIM_STATUS_COLORS,
  CLAIM_STATUS_LABELS,
  CLAIM_STATUS_OPTIONS,
  CLAIM_VERIFY_BANNER,
  OTHER_CLAIMS_LABEL,
} from './player-claim-labels';
import { StatusTag } from '../../components/status-tag';

type Row = AdminPlayerClaimRow;

const joinParts = (parts: (string | number | null | undefined)[]) => parts.filter((part) => part !== null && part !== undefined && part !== '').join(' · ') || '—';

/** Existing profile (link + code), or the visitor's proposal: name, gender, birth year, club only. */
function PlayerCell({ claim }: { claim: Row }) {
  const { player, proposed } = claim;
  if (player) {
    return (
      <Flex vertical>
        <Space size="small" wrap>
          <Link to={`/players/${player.id}/edit`}>{playerCodeName(player)}</Link>
          {player.merged ? <Tag>Đã gộp</Tag> : !player.isActive ? <Tag>Ngừng hoạt động</Tag> : null}
        </Space>
        <Typography.Text type="secondary">{joinParts([player.publicDisplayName, player.club, player.birthYear])}</Typography.Text>
      </Flex>
    );
  }
  if (!proposed) return <>—</>;
  return (
    <Flex vertical>
      <Typography.Text>{proposed.fullName}</Typography.Text>
      <Typography.Text type="secondary">{joinParts([proposed.gender ? GENDER_LABELS[proposed.gender] : null, proposed.birthYear, proposed.club])}</Typography.Text>
    </Flex>
  );
}

export function PlayerClaimList() {
  const tableScroll = useTableScroll();
  const pageSize = useListPageSize();
  const [decision, setDecision] = useState<ClaimDecision | null>(null);
  const [reviewing, setReviewing] = useState<Row | null>(null);
  const { tableProps, searchFormProps, filters, setFilters, setCurrentPage, tableQuery } = useTable<Row>({
    resource: 'player-claims',
    syncWithLocation: true,
    pagination: { pageSize },
    filters: { initial: DEFAULT_CLAIM_FILTERS },
    sorters: { initial: [{ field: 'createdAt', order: 'desc' }] },
  });
  const refresh = () => void tableQuery.refetch();

  return (
    <List title="Yêu cầu liên kết VĐV">
      <Flex vertical gap="middle">
        <Alert type="warning" showIcon message={CLAIM_VERIFY_BANNER} />
        <ListFilterBar
          searchForm={searchFormProps.form}
          filters={filters}
          setFilters={setFilters}
          setCurrentPage={setCurrentPage}
          fields={[
            { kind: 'search', field: 'q', placeholder: 'Tìm theo tên, email, mã VĐV' },
            { kind: 'select', field: 'status', placeholder: 'Trạng thái', options: CLAIM_STATUS_OPTIONS },
            { kind: 'select', field: 'kind', placeholder: 'Loại yêu cầu', options: CLAIM_KIND_OPTIONS },
          ]}
        />
        <Table {...tableProps} rowKey="id" scroll={tableScroll}>
          <Table.Column<Row> dataIndex="createdAt" title="Gửi lúc" sorter render={dateTime} />
          <Table.Column<Row> dataIndex="kind" title="Loại" render={(kind: Row['kind']) => <StatusTag status={kind} labels={CLAIM_KIND_LABELS} colors={CLAIM_KIND_COLORS} />} />
          <Table.Column<Row>
            key="account"
            title="Tài khoản"
            render={(_, claim) => (
              <Flex vertical>
                <Typography.Text>{claim.publicUser.name}</Typography.Text>
                <Typography.Text type="secondary">{claim.publicUser.email}</Typography.Text>
              </Flex>
            )}
          />
          <Table.Column<Row> key="player" title="Hồ sơ VĐV" render={(_, claim) => <PlayerCell claim={claim} />} />
          <Table.Column<Row> dataIndex="otherActiveClaims" title="Lưu ý" render={(count: number) => (count > 0 ? <Tag color="orange">{OTHER_CLAIMS_LABEL}</Tag> : '—')} />
          <Table.Column<Row> dataIndex="status" title="Trạng thái" render={(status: Row['status']) => <StatusTag status={status} labels={CLAIM_STATUS_LABELS} colors={CLAIM_STATUS_COLORS} />} />
          <Table.Column<Row>
            key="actions"
            title="Thao tác"
            render={(_, claim) => <PlayerClaimActions claim={claim} onDecide={(kind, row) => setDecision({ kind, claim: row })} onReview={setReviewing} />}
          />
        </Table>
      </Flex>
      <PlayerClaimDecisionModal decision={decision} onClose={() => setDecision(null)} onDone={refresh} />
      <NewProfileReviewModal claim={reviewing} onClose={() => setReviewing(null)} onDone={refresh} />
    </List>
  );
}
