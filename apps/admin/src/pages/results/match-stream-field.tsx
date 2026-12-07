import { useCan } from '@refinedev/core';
import { Button, Flex, Input, Typography } from 'antd';
import { useState } from 'react';
import { apiFetch } from '../../api/http-client';
import { useApiMutation } from '../../api/use-api-mutation';
import { matchDetailKey, matchesKey, type MatchDetail, type MatchWriteResponse } from './match-types';

const FIELD_MAX_WIDTH = 320;
const LABEL_MAX = 60;

interface StreamDraft {
  streamUrl: string | null;
  streamLabel: string | null;
}

/** Desk staff paste a YouTube, Facebook or TikTok link for the match; empty means nothing is shown publicly. Any status, any time. */
function StreamForm({ detail }: { detail: MatchDetail }) {
  const saved = detail.stream ?? null;
  const [url, setUrl] = useState(saved?.url ?? '');
  const [label, setLabel] = useState(saved?.label ?? '');
  const { run, busy, problem, clearProblem } = useApiMutation<StreamDraft, MatchWriteResponse>({
    call: (body) => apiFetch<MatchWriteResponse>(`/admin/matches/${detail.id}/stream`, { method: 'PUT', body }),
    successText: (_data, body) => (body.streamUrl ? 'Đã lưu link trực tiếp' : 'Đã xóa link trực tiếp'),
    invalidate: [matchDetailKey(detail.id), matchesKey(detail.eventId)],
    toastErrors: false,
  });

  const save = async (draft: StreamDraft) => {
    const data = await run(draft);
    if (data && !draft.streamUrl) {
      setUrl('');
      setLabel('');
    }
  };
  const dirty = url.trim() !== (saved?.url ?? '') || label.trim() !== (saved?.label ?? '');

  return (
    <Flex vertical gap={4} style={{ width: '100%', maxWidth: FIELD_MAX_WIDTH }}>
      <Input
        aria-label="Link trực tiếp"
        placeholder="Dán link YouTube, Facebook hoặc TikTok"
        value={url}
        maxLength={2048}
        status={problem ? 'error' : undefined}
        disabled={busy}
        onChange={(event) => {
          setUrl(event.target.value);
          clearProblem();
        }}
      />
      {url.trim() !== '' && (
        <Input aria-label="Nhãn link" placeholder="Nhãn (tùy chọn), ví dụ: Kênh VTTF" value={label} maxLength={LABEL_MAX} disabled={busy} onChange={(event) => setLabel(event.target.value)} />
      )}
      {problem && <Typography.Text type="danger" role="alert">{problem.text}</Typography.Text>}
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
