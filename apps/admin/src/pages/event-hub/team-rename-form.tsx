import type { TeamView } from '@kamito/shared';
import { Button, Flex, Input } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { AddEntryFeedbackText } from './add-entry-feedback';
import { TEAM_CLUB_INPUT_WIDTH, TEAM_TEXT_MAX } from './entry-labels';
import type { AddEntryFeedback } from './use-add-entry';

interface TeamRenameFormProps {
  team: TeamView;
  saving: boolean;
  /** Resolves null once the API saved the new name and club, or the refusal to show under the inputs. */
  onSave: (name: string, club: string | null) => Promise<AddEntryFeedback | null>;
}

/** "Đổi tên đội" link in the roster dialog; opens the add panel's two inputs, the name stretching to fit the dialog. */
export function TeamRenameForm({ team, saving, onSave }: TeamRenameFormProps) {
  const [draft, setDraft] = useState<{ name: string; club: string } | null>(null);
  const [feedback, setFeedback] = useState<AddEntryFeedback | null>(null);
  const link = useRef<HTMLAnchorElement | HTMLButtonElement>(null);
  // After the form closes focus returns to the link, so a following Esc still reaches the dialog.
  const refocus = useRef(false);
  useEffect(() => {
    if (!draft && refocus.current) {
      refocus.current = false;
      link.current?.focus();
    }
  }, [draft]);

  if (!draft) {
    return (
      <Button ref={link} type="link" size="small" style={{ padding: 0, alignSelf: 'flex-start' }} onClick={() => setDraft({ name: team.name, club: team.club ?? '' })}>
        Đổi tên đội
      </Button>
    );
  }

  const name = draft.name.trim();
  const club = draft.club.trim() || null;
  const unchanged = name === team.name && club === (team.club ?? null);
  const edit = (change: Partial<typeof draft>) => {
    setFeedback(null);
    setDraft({ ...draft, ...change });
  };
  const save = async () => {
    if (!name || unchanged || saving) return;
    const refused = await onSave(name, club);
    setFeedback(refused);
    if (!refused) {
      refocus.current = true;
      setDraft(null);
    }
  };
  const cancel = () => {
    refocus.current = true;
    setFeedback(null);
    setDraft(null);
  };

  return (
    <Flex vertical gap="small">
      {/* Esc cancels the rename only; the dialog stays open. */}
      <Flex
        gap="small"
        wrap
        align="center"
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.stopPropagation();
          // Esc ends an IME composition (Vietnamese typing), and an in-flight save must settle first.
          if (event.nativeEvent.isComposing || saving) return;
          cancel();
        }}
      >
        <Input
          aria-label="Tên đội"
          placeholder="Tên đội"
          autoFocus
          maxLength={TEAM_TEXT_MAX}
          value={draft.name}
          status={feedback ? 'error' : undefined}
          onChange={(event) => edit({ name: event.target.value })}
          onPressEnter={() => void save()}
          style={{ flex: '1 1 200px', width: 'auto' }}
        />
        <Input
          aria-label="CLB"
          placeholder="CLB (không bắt buộc)"
          maxLength={TEAM_TEXT_MAX}
          value={draft.club}
          onChange={(event) => edit({ club: event.target.value })}
          onPressEnter={() => void save()}
          style={{ width: TEAM_CLUB_INPUT_WIDTH }}
        />
        <Button type="primary" disabled={!name || unchanged} loading={saving} onClick={() => void save()}>
          Lưu
        </Button>
        <Button disabled={saving} onClick={cancel}>Hủy</Button>
      </Flex>
      {feedback && <AddEntryFeedbackText feedback={feedback} canOverride={false} saving={saving} onOverride={async () => false} />}
    </Flex>
  );
}
