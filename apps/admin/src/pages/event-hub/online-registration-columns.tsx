import type { AdminRegistrationRow } from '@kamito/shared';
import { Button, Flex, Space, Tag, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Link } from 'react-router';
import { dateTime } from '../../resources/content/content-labels';
import {
  approveBlockedReason,
  paymentActionsOf,
  proposedPartnerName,
  REGISTRATION_STATUS_COLORS,
  REGISTRATION_STATUS_LABELS,
  registrationFlagColor,
  registrationFlagLabel,
  visibleFlags,
  type OnlineRegistrationStatus,
} from './online-registration-labels';
import { RegistrationPaymentActions } from './registration-payment-actions';
import { RegistrationPaymentCell } from './registration-payment-cell';
import type { RegistrationDecision } from './use-online-registrations';

export interface RegistrationColumnHandlers {
  onDecide: (registration: AdminRegistrationRow, decision: RegistrationDecision) => void;
  /** Refetches the table and the counts after a payment write. */
  onChanged: () => Promise<unknown>;
}

function actionsCell(row: AdminRegistrationRow, { onDecide, onChanged }: RegistrationColumnHandlers) {
  const payments = paymentActionsOf(row).length > 0 ? <RegistrationPaymentActions row={row} onChanged={onChanged} /> : null;
  if (row.status === 'PENDING') {
    const blocked = approveBlockedReason(row);
    return (
      <Space size="small" wrap>
        <Tooltip title={blocked}>
          <Button size="small" type="primary" disabled={blocked !== undefined} onClick={() => onDecide(row, 'approve')}>
            Duyệt
          </Button>
        </Tooltip>
        {payments}
        <Button size="small" danger onClick={() => onDecide(row, 'reject')}>
          Từ chối
        </Button>
      </Space>
    );
  }
  if (!payments) return row.note ?? '—';
  return (
    <Flex vertical gap="small">
      {payments}
      {row.note && <Typography.Text>{row.note}</Typography.Text>}
    </Flex>
  );
}

/** Columns of the online-registration inbox: people, flags, status, payment, then the actions last. */
export function registrationColumns(handlers: RegistrationColumnHandlers, showPayment: boolean): ColumnsType<AdminRegistrationRow> {
  const paymentColumn: ColumnsType<AdminRegistrationRow> = showPayment ? [{ key: 'payment', title: 'Thanh toán', render: (_, row) => <RegistrationPaymentCell row={row} /> }] : [];
  return [
    {
      key: 'players',
      title: 'VĐV',
      render: (_, row) => (
        <Flex vertical>
          {row.players.map((player) => (
            <Flex key={player.id} vertical>
              <Link to={`/players/${player.id}/edit`}>{player.fullName}</Link>
              <Typography.Text type="secondary">{[player.code, player.birthYear].filter(Boolean).join(' · ')}</Typography.Text>
            </Flex>
          ))}
          {row.proposedPartner && (
            <Flex vertical>
              <Typography.Text>{proposedPartnerName(row.proposedPartner)}</Typography.Text>
              <Typography.Text type="secondary">{[row.proposedPartner.club, row.proposedPartner.birthYear].filter(Boolean).join(' · ')}</Typography.Text>
            </Flex>
          )}
        </Flex>
      ),
    },
    {
      key: 'registrant',
      title: 'Người đăng ký',
      render: (_, row) => (
        <Flex vertical>
          <Typography.Text>{row.registrant.name}</Typography.Text>
          <Typography.Text type="secondary">{row.registrant.email}</Typography.Text>
        </Flex>
      ),
    },
    {
      key: 'flags',
      title: 'Lưu ý',
      render: (_, row) =>
        visibleFlags(row).length === 0 ? (
          '—'
        ) : (
          <Space size="small" wrap>
            {visibleFlags(row).map((flag) => (
              <Tag key={`${flag.code}:${flag.playerId ?? ''}`} color={registrationFlagColor(flag.code)}>
                {registrationFlagLabel(flag.code)}
              </Tag>
            ))}
          </Space>
        ),
    },
    {
      key: 'status',
      title: 'Trạng thái',
      render: (_, row) => (
        <Flex vertical>
          <span>
            <Tag color={REGISTRATION_STATUS_COLORS[row.status as OnlineRegistrationStatus]}>{REGISTRATION_STATUS_LABELS[row.status as OnlineRegistrationStatus] ?? row.status}</Tag>
          </span>
          <Typography.Text type="secondary">{dateTime(row.reviewedAt ?? row.createdAt)}</Typography.Text>
        </Flex>
      ),
    },
    ...paymentColumn,
    { key: 'actions', title: 'Thao tác', render: (_, row) => actionsCell(row, handlers) },
  ];
}
