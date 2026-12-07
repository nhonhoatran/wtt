import { EyeOutlined } from '@ant-design/icons';
import { maskCccd } from '@kamito/shared';
import { useCan } from '@refinedev/core';
import { Alert, App, Button, Card, Flex, Input, Space, Typography, theme } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../../api/http-client';
import { useApiMutation } from '../../api/use-api-mutation';
import { ConfirmActionButton } from '../../components/confirm-action-button';
import { PLAYER_FORM_MAX_WIDTH } from './player-labels';

/** The full number stays on screen this long, then goes back to the masked form. */
const REVEAL_VISIBLE_MS = 30_000;
const NOT_CONFIGURED = 'IDENTITY_NOT_CONFIGURED';
const FIELD_ERRORS = ['IDENTITY_DUPLICATE', 'CCCD_INVALID'];

interface PlayerIdentityFieldProps {
  playerId: string;
  /** `identity.masked` from the player record; null when the profile has no number. */
  masked: string | null;
  /** False when the server has no encryption keys: a notice replaces the input and the reveal button. */
  configured: boolean;
  /** False for a merged profile or a role that may only view players. */
  canWrite: boolean;
  onChanged: () => void;
}

/** National ID (CCCD) of one profile: masked by default, changed through its own endpoint, revealed only on request (audited, step-up). */
export function PlayerIdentityField({ playerId, masked, configured, canWrite, onChanged }: PlayerIdentityFieldProps) {
  const { token } = theme.useToken();
  const { message } = App.useApp();
  const canReveal = useCan({ resource: 'players', action: 'viewIdentity' }).data?.can ?? false;
  const [input, setInput] = useState('');
  const [revealed, setRevealed] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const base = `/admin/players/${encodeURIComponent(playerId)}/identity`;

  const hide = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setRevealed(null);
  };
  useEffect(() => hide, []);
  // A different profile or a changed number never keeps the old digits on screen.
  useEffect(hide, [playerId, masked]);

  const reveal = useApiMutation<void, { data: { cccd: string } }>({
    call: () => apiFetch<{ data: { cccd: string } }>(`${base}/reveal`, { method: 'POST' }),
    stepUp: true,
    toastErrors: false,
  });
  const save = useApiMutation<string | null, unknown>({
    call: (cccd) => apiFetch(base, { method: 'PUT', body: { cccd } }),
    successText: (_, cccd) => (cccd === null ? 'Đã xóa số CCCD' : 'Đã lưu số CCCD'),
    toastErrors: false,
    onSuccess: () => {
      setInput('');
      onChanged();
    },
  });

  const show = async () => {
    const result = await reveal.run();
    if (!result) return;
    hide();
    setRevealed(result.data.cccd);
    timer.current = setTimeout(hide, REVEAL_VISIBLE_MS);
  };

  const notConfigured = !configured || [reveal.problem, save.problem].some((problem) => problem?.code === NOT_CONFIGURED);
  const fieldError = save.problem && FIELD_ERRORS.includes(save.problem.code) ? save.problem.text : null;
  const otherError = [reveal.problem, save.problem].find((problem) => problem && problem.code !== NOT_CONFIGURED && !FIELD_ERRORS.includes(problem.code));
  // Failures that belong to no field (merged profile, expired step-up, server error) toast like the other admin actions.
  useEffect(() => {
    if (otherError) message.error(otherError.text);
  }, [otherError, message]);

  return (
    <Card title="Số CCCD (riêng tư)" style={{ maxWidth: PLAYER_FORM_MAX_WIDTH }}>
      <Flex vertical gap={token.margin}>
        {notConfigured && <Alert type="warning" showIcon message="Máy chủ chưa cấu hình mã hóa CCCD" description="Liên hệ quản trị hệ thống để bật tính năng này." />}
        <Flex gap="small" align="center" wrap>
          {masked || revealed ? <Typography.Text code>{revealed ?? masked}</Typography.Text> : <Typography.Text type="secondary">Chưa có số CCCD</Typography.Text>}
          {masked && canReveal && configured && !revealed && (
            <Button size="small" icon={<EyeOutlined />} loading={reveal.busy} onClick={() => void show()}>
              Xem đầy đủ
            </Button>
          )}
          {revealed && (
            <Button size="small" onClick={hide}>
              Ẩn
            </Button>
          )}
        </Flex>
        {canWrite && configured && (
          <Flex vertical gap={token.marginXXS}>
            <label htmlFor="player-identity-input">Số CCCD mới (12 số)</label>
            <Space.Compact style={{ maxWidth: 360 }}>
              <Input
                id="player-identity-input"
                value={input}
                maxLength={20}
                inputMode="numeric"
                autoComplete="off"
                status={fieldError ? 'error' : undefined}
                aria-invalid={fieldError ? true : undefined}
                placeholder={masked ? maskCccd('____') : 'Nhập 12 chữ số'}
                onChange={(event) => {
                  setInput(event.target.value);
                  save.clearProblem();
                }}
                onPressEnter={() => input.trim() && void save.run(input.trim())}
              />
              <Button type="primary" loading={save.busy} disabled={!input.trim()} onClick={() => void save.run(input.trim())}>
                {masked ? 'Đổi CCCD' : 'Lưu CCCD'}
              </Button>
            </Space.Compact>
            {fieldError && (
              <Typography.Text type="danger" role="alert">
                {fieldError}
              </Typography.Text>
            )}
          </Flex>
        )}
        {canWrite && masked && (
          <div>
            <ConfirmActionButton
              label="Xóa CCCD"
              title="Xóa số CCCD của VĐV này?"
              content="Số đã lưu bị xóa hẳn khỏi hệ thống; bạn có thể nhập lại sau."
              okText="Xóa"
              danger
              onConfirm={async () => {
                await save.run(null);
              }}
            />
          </div>
        )}
      </Flex>
    </Card>
  );
}
