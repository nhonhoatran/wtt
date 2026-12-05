import { CloseOutlined } from '@ant-design/icons';
import type { TeamMemberView } from '@kamito/shared';
import { Button, Flex, Tag, Tooltip, Typography, theme } from 'antd';
import { useEffect, useRef, useState } from 'react';

interface TeamRosterRowsProps {
  members: TeamMemberView[];
  saving: boolean;
  /** List only: the captain tag stays; the captain links and remove button go. */
  readOnly: boolean;
  onCaptain: (member: TeamMemberView) => void | Promise<unknown>;
  onClearCaptain: (member: TeamMemberView) => void | Promise<unknown>;
  onRemove: (member: TeamMemberView) => void;
}

const PLAYED_REASON = 'Đã thi đấu trong trận đồng đội, không bỏ được';

/** Numbered member rows, written like the registration questions list: name, code · birth year, captain, remove. */
export function TeamRosterRows({ members, saving, readOnly, onCaptain, onClearCaptain, onRemove }: TeamRosterRowsProps) {
  const { token } = theme.useToken();
  // A captain button turns into its counterpart after the write; focus follows it so the dialog keeps focus.
  const buttons = useRef(new Map<string, HTMLElement | null>());
  const pendingFocus = useRef<string | null>(null);
  const [, refocus] = useState(0);
  useEffect(() => {
    const key = pendingFocus.current;
    if (!key) return;
    const button = buttons.current.get(key);
    button?.focus();
    if (button && document.activeElement === button) pendingFocus.current = null;
    // The target is gone (the row was dropped as stale) and no write is pending: nothing left to focus.
    else if (!button && !saving) pendingFocus.current = null;
  });
  /** On success focus goes to `next`; a refused write brings it back to the clicked button once it is enabled again. */
  const change = (own: string, next: string, write: () => void | Promise<unknown>) => {
    pendingFocus.current = next;
    void Promise.resolve(write()).then((saved) => {
      if (saved !== false) return;
      pendingFocus.current = own;
      refocus((n) => n + 1); // run the focus effect even when the list did not re-render
    });
  };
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
                <Button ref={(node) => void buttons.current.set(`clear-${member.playerId}`, node)} type="link" size="small" disabled={saving} onClick={() => change(`clear-${member.playerId}`, `set-${member.playerId}`, () => onClearCaptain(member))} aria-label={`Bỏ đội trưởng: ${member.fullName}`}>
                  Bỏ đội trưởng
                </Button>
              )}
              {!readOnly && !member.isCaptain && (
                <Button ref={(node) => void buttons.current.set(`set-${member.playerId}`, node)} type="link" size="small" disabled={saving} onClick={() => change(`set-${member.playerId}`, `clear-${member.playerId}`, () => onCaptain(member))} aria-label={`Đặt làm đội trưởng: ${member.fullName}`}>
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
