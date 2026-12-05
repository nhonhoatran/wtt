import { CloseOutlined } from '@ant-design/icons';
import type { TeamMemberView } from '@kamito/shared';
import { Button, Flex, Tag, Tooltip, Typography, theme } from 'antd';

interface TeamRosterRowsProps {
  members: TeamMemberView[];
  saving: boolean;
  /** List only: the captain tag stays; the captain links and remove button go. */
  readOnly: boolean;
  onCaptain: (member: TeamMemberView) => void;
  onClearCaptain: (member: TeamMemberView) => void;
  onRemove: (member: TeamMemberView) => void;
}

const PLAYED_REASON = 'Đã thi đấu trong trận đồng đội, không bỏ được';

/** Numbered member rows, written like the registration questions list: name, code · birth year, captain, remove. */
export function TeamRosterRows({ members, saving, readOnly, onCaptain, onClearCaptain, onRemove }: TeamRosterRowsProps) {
  const { token } = theme.useToken();
  return (
    <Flex vertical gap="small">
      {members.map((member, index) => {
        const remove = (
          <Button
            type="text"
            size="small"
            danger
            icon={<CloseOutlined />}
            disabled={member.hasPlayed || saving}
            onClick={() => onRemove(member)}
            aria-label={`Bỏ khỏi đội: ${member.fullName}`}
          />
        );
        return (
          <Flex
            key={member.playerId}
            gap="small"
            align="center"
            wrap
            style={{ padding: token.paddingXS, border: `${token.lineWidth}px ${token.lineType} ${token.colorBorderSecondary}`, borderRadius: token.borderRadius }}
          >
            <Typography.Text type="secondary">{index + 1}.</Typography.Text>
            <Typography.Text>{member.fullName}</Typography.Text>
            <Typography.Text type="secondary">{[member.code, member.birthYear].filter(Boolean).join(' · ')}</Typography.Text>
            <Flex gap="small" align="center" style={{ marginInlineStart: 'auto' }}>
              {member.isCaptain && <Tag style={{ marginInlineEnd: 0 }}>Đội trưởng</Tag>}
              {!readOnly && member.isCaptain && (
                <Button type="link" size="small" disabled={saving} onClick={() => onClearCaptain(member)} aria-label={`Bỏ đội trưởng: ${member.fullName}`}>
                  Bỏ đội trưởng
                </Button>
              )}
              {!readOnly && !member.isCaptain && (
                <Button type="link" size="small" disabled={saving} onClick={() => onCaptain(member)} aria-label={`Đặt làm đội trưởng: ${member.fullName}`}>
                  Đặt làm đội trưởng
                </Button>
              )}
              {!readOnly &&
                (member.hasPlayed ? (
                  <Tooltip title={PLAYED_REASON}>
                    <span>{remove}</span>
                  </Tooltip>
                ) : (
                  remove
                ))}
            </Flex>
          </Flex>
        );
      })}
    </Flex>
  );
}
