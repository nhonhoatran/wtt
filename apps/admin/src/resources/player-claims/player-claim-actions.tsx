import type { AdminPlayerClaimRow } from '@kamito/shared';
import { useCan } from '@refinedev/core';
import { Button, Space } from 'antd';
import { Link } from 'react-router';
import type { DecisionKind } from './player-claim-labels';

interface Props {
  claim: AdminPlayerClaimRow;
  onDecide: (kind: DecisionKind, claim: AdminPlayerClaimRow) => void;
  onReview: (claim: AdminPlayerClaimRow) => void;
}

/** Row buttons by kind and status; the API enforces `players.update`, the gate only hides. */
export function PlayerClaimActions({ claim, onDecide, onReview }: Props) {
  const canUpdate = useCan({ resource: 'players', action: 'update' }).data?.can ?? false;
  if (!canUpdate) return <>—</>;
  const pending = claim.status === 'PENDING';
  const buttons = [];
  if (pending && claim.kind === 'CLAIM_EXISTING') {
    buttons.push(
      <Button key="approve" size="small" type="primary" onClick={() => onDecide('approve', claim)}>
        Duyệt
      </Button>,
      <Button key="reject" size="small" danger onClick={() => onDecide('reject', claim)}>
        Từ chối
      </Button>,
    );
  }
  if (pending && claim.kind === 'NEW_PROFILE') {
    buttons.push(
      <Button key="review" size="small" type="primary" onClick={() => onReview(claim)}>
        Xem xét
      </Button>,
    );
  }
  if (claim.status === 'APPROVED') {
    buttons.push(
      <Button key="revoke" size="small" danger onClick={() => onDecide('revoke', claim)}>
        Gỡ liên kết
      </Button>,
    );
    if (claim.player) buttons.push(<Link key="player" to={`/players/${claim.player.id}/edit`}>Mở hồ sơ</Link>);
  }
  return buttons.length ? (
    <Space size="small" wrap>
      {buttons}
    </Space>
  ) : (
    <>—</>
  );
}
