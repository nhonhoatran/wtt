import { VideoCameraOutlined } from '@ant-design/icons';
import { useCan } from '@refinedev/core';
import { Button, Flex, Input, Typography } from 'antd';
import { useState } from 'react';
import { apiFetch } from '../../api/http-client';
import { useApiMutation } from '../../api/use-api-mutation';
import { scheduleKey } from '../event-hub/schedule-types';
import { streamFieldErrors } from './match-stream-errors';
import { matchDetailKey, matchesKey, type MatchDetail, type MatchWriteResponse } from './match-types';

const FIELD_MAX_WIDTH = 320;
const LABEL_MAX = 60;

interface StreamDraft {
  streamUrl: string | null;
  streamLabel: string | null;
}

function FieldError({ text }: { text?: string }) {
  return text ? <Typography.Text type="danger" role="alert">{text}</Typography.Text> : null;
}

/** Desk staff paste a YouTube, Facebook or TikTok link for the match; empty means nothing is shown publicly. Any status, any time. */
function StreamForm({ detail }: { detail: MatchDetail }) {
  const saved = detail.stream ?? null;
  const [url, setUrl] = useState(saved?.url ?? '');
  const [label, setLabel] = useState(saved?.label ?? '');
  // An edit hides the message of its own input until the next failed save.
  const [edited, setEdited] = useState({ url: false, label: false });
  const { run, busy, problem } = useApiMutation<StreamDraft, MatchWriteResponse>({
    call: (body) => apiFetch<MatchWriteResponse>(`/admin/matches/${detail.id}/stream`, { method: 'PUT', body }),
    successText: (_data, body) => (body.streamUrl ? 'Đã lưu link trực tiếp' : 'Đã xóa link trực tiếp'),
    invalidate: [matchDetailKey(detail.id), matchesKey(detail.eventId), scheduleKey(detail.eventId)],
    toastErrors: false,
  });
  const errors = streamFieldErrors(problem);

  const save = async (draft: StreamDraft) => {
    setEdited({ url: false, label: false });
    const result = await run(draft);
    if (!result) return;
    // Show what the server stored (normalized link), so a no-op save does not leave the form looking unsaved.
    setUrl(result.data?.stream?.url ?? '');
    setLabel(result.data?.stream?.label ?? '');
  };
  const dirty = url.trim() !== (saved?.url ?? '') || label.trim() !== (saved?.label ?? '');
  const urlError = edited.url ? undefined : errors.url;
  const labelError = edited.label ? undefined : errors.label;

  return (
    <Flex vertical gap={4} style={{ width: '100%', maxWidth: FIELD_MAX_WIDTH }}>
      <Typography.Text type="secondary">Link trực tiếp</Typography.Text>
      <Input
        aria-label="Link trực tiếp"
        prefix={<VideoCameraOutlined />}
        placeholder="Dán link YouTube, Facebook hoặc TikTok"
        value={url}
        maxLength={2048}
        status={urlError ? 'error' : undefined}
        disabled={busy}
        onChange={(event) => {
          setUrl(event.target.value);
          setEdited((current) => ({ ...current, url: true }));
        }}
      />
      <FieldError text={urlError} />
      {url.trim() !== '' && (
        <>
          <Input
            aria-label="Nhãn link"
            placeholder="Nhãn (tùy chọn), ví dụ: Kênh VTTF"
            value={label}
            maxLength={LABEL_MAX}
            status={labelError ? 'error' : undefined}
            disabled={busy}
            onChange={(event) => {
              setLabel(event.target.value);
              setEdited((current) => ({ ...current, label: true }));
            }}
          />
          <FieldError text={labelError} />
        </>
      )}
      <FieldError text={errors.general} />
      <Flex gap="small">
        <Button size="small" type="primary" loading={busy} disabled={!dirty || url.trim() === ''} onClick={() => void save({ streamUrl: url.trim(), streamLabel: label.trim() || null })}>
          Lưu
        </Button>
        {saved && (
          <Button size="small" disabled={busy} onClick={() => void save({ streamUrl: null, streamLabel: null })}>
            Xóa link
          </Button>
        )}
      </Flex>
    </Flex>
  );
}

export function MatchStreamField({ detail }: { detail: MatchDetail }) {
  const canEdit = useCan({ resource: 'matches', action: 'amend' }).data?.can ?? false;
  if (!canEdit) return null;
  // Remount when the saved link changes (another desk edits it, or after our own save) so the inputs follow the server.
  return <StreamForm key={`${detail.id}:${detail.stream?.url ?? ''}:${detail.stream?.label ?? ''}`} detail={detail} />;
}
