import type { AdminPlayerCandidate } from '@kamito/shared';
import { Space, Table, Tag, Typography } from 'antd';
import { ConfirmActionButton } from '../../components/confirm-action-button';
import { GENDER_LABELS } from '../players/player-labels';
import { CLAIM_ACTION_LABELS } from './player-claim-labels';
import { StatusTag } from '../../components/status-tag';

const MATCH_LABELS: Record<AdminPlayerCandidate['match'], string> = { NAME: 'Trùng tên', NAME_YEAR: 'Trùng tên và năm sinh' };
const MATCH_COLORS: Record<AdminPlayerCandidate['match'], string> = { NAME: 'gold', NAME_YEAR: 'red' };

interface Props {
  candidates: AdminPlayerCandidate[];
  /** Links the claim to this profile; resolves once the API answered, the caller shows failures. */
  onLink: (candidate: AdminPlayerCandidate) => Promise<void>;
  disabled: boolean;
}

/** Existing profiles that look like the proposed one, each with "Liên kết hồ sơ này". */
export function NewProfileCandidates({ candidates, onLink, disabled }: Props) {
  if (candidates.length === 0) return <Typography.Text type="secondary">Không có hồ sơ nào có thể trùng.</Typography.Text>;
  return (
    <Table<AdminPlayerCandidate> size="small" rowKey="id" dataSource={candidates} pagination={false} scroll={{ x: 'max-content' }}>
      <Table.Column<AdminPlayerCandidate> dataIndex="code" title="Mã" />
      <Table.Column<AdminPlayerCandidate>
        key="name"
        title="Họ tên"
        render={(_, candidate) => (
          <Space direction="vertical" size={0}>
            <Typography.Text>{candidate.fullName}</Typography.Text>
            {candidate.publicDisplayName && <Typography.Text type="secondary">{candidate.publicDisplayName}</Typography.Text>}
          </Space>
        )}
      />
      <Table.Column<AdminPlayerCandidate> dataIndex="club" title="CLB" render={(club: string | null) => club ?? '—'} />
      <Table.Column<AdminPlayerCandidate> dataIndex="gender" title="Giới tính" render={(gender: AdminPlayerCandidate['gender']) => GENDER_LABELS[gender]} />
      <Table.Column<AdminPlayerCandidate> dataIndex="birthYear" title="Năm sinh" render={(year: number | null) => year ?? '—'} />
      <Table.Column<AdminPlayerCandidate>
        key="flags"
        title="Trạng thái"
        render={(_, candidate) => (
          <Space size="small" wrap>
            <StatusTag status={candidate.match} labels={MATCH_LABELS} colors={MATCH_COLORS} />
            {candidate.isPublicProfile ? <Tag color="blue">Hồ sơ công khai</Tag> : <Tag>Ẩn hồ sơ</Tag>}
            {candidate.linkedToAccount && <Tag color="orange">Đã liên kết tài khoản</Tag>}
          </Space>
        )}
      />
      <Table.Column<AdminPlayerCandidate>
        key="actions"
        title="Thao tác"
        render={(_, candidate) => (
          <ConfirmActionButton
            label={CLAIM_ACTION_LABELS.linkExisting}
            title={`Liên kết với ${candidate.code} – ${candidate.fullName}?`}
            okText={CLAIM_ACTION_LABELS.linkExisting}
            onConfirm={() => onLink(candidate)}
            buttonProps={{ size: 'small', disabled }}
          />
        )}
      />
    </Table>
  );
}
