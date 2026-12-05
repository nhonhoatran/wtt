import type { TeamMemberView, TeamView } from '@kamito/shared';
import { App } from 'antd';
import { useRef, useState } from 'react';
import { ApiError, apiFetch, type ApiFetchInit } from '../../api/http-client';
import type { Gender } from '../../resources/players/player-labels';
import { showWarnings, type EntryRecord, type EntryWriteResult } from './entry-labels';
import { createLookupPlayer, type AddEntryFeedback } from './use-add-entry';

/** A refused team write as feedback under the field; only an ineligible member (gender/age) can be overridden with a reason. */
export function refusalFeedback(error: unknown, fallback: string): AddEntryFeedback {
  if (!(error instanceof ApiError)) return { messages: [fallback], overridable: false };
  if (error.issues?.length) {
    // The roster route sends no per-issue flag (every gender/age issue is overridable); honour one if it ever does.
    const overridable = error.code === 'TEAM_MEMBER_NOT_ELIGIBLE' && error.issues.every((issue) => issue.overridable !== false);
    return { messages: error.issues.map((issue) => issue.message), overridable };
  }
  return { messages: [Object.values(error.errors ?? {})[0] ?? error.message], overridable: false };
}

/** A refusal that means the dialog's copy of the roster is out of date (someone else changed it). */
const isStaleRefusal = (error: unknown) => error instanceof ApiError && [404, 409, 422].includes(error.statusCode);

/**
 * Roster writes of one team entry. Each answers with the team, which replaces the local copy; the entries list is
 * refreshed after every write (and after a refusal that shows the copy was stale) so the row follows.
 */
export function useTeamRoster(entry: EntryRecord & { team: TeamView }, onChanged: () => void) {
  const { message } = App.useApp();
  const [team, setTeam] = useState<TeamView>(entry.team);
  const [feedback, setFeedback] = useState<AddEntryFeedback | null>(null);
  const [saving, setSaving] = useState(false);
  // A second Enter before the first answer must not send a second POST.
  const busy = useRef(false);
  const lastPlayerId = useRef<string | null>(null);

  const send = async <T>(path: string, init: ApiFetchInit, success: string, apply: (data: T) => void) => {
    busy.current = true;
    setSaving(true);
    try {
      const res = await apiFetch<EntryWriteResult<T>>(`/admin/entries/${entry.id}/${path}`, init);
      apply(res.data);
      message.success(success);
      showWarnings(message, res.warnings);
      onChanged();
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };
  const write = (path: string, init: ApiFetchInit, success: string) => send<TeamView>(path, init, success, setTeam);
  const patchMember = (playerId: string, change: ((row: TeamMemberView) => TeamMemberView) | null) =>
    setTeam((current) => ({
      ...current,
      members: current.members.flatMap((row) => (row.playerId !== playerId ? [row] : change ? [change(row)] : [])),
    }));

  const addMember = async (playerId: string, overrideReason?: string): Promise<boolean> => {
    if (busy.current) return false;
    lastPlayerId.current = playerId;
    try {
      await write('team-members', { method: 'POST', body: { playerId, ...(overrideReason && { overrideReason }) } }, 'Đã thêm vào đội');
      setFeedback(null);
      return true;
    } catch (error) {
      setFeedback(refusalFeedback(error, 'Không thêm được, thử lại'));
      if (isStaleRefusal(error)) onChanged();
      return false;
    }
  };

  /** Never rejects; resolves true once the write was saved, false when it was refused. */
  const run = (path: string, init: ApiFetchInit, success: string, member: TeamMemberView): Promise<boolean> =>
    write(path, init, success).then(() => true, (error: unknown) => {
      message.error(error instanceof ApiError ? error.message : 'Không thực hiện được');
      if (!(error instanceof ApiError)) return false;
      // The member played after the dialog opened: lock the remove button.
      if (error.code === 'TEAM_MEMBER_HAS_PLAYED') patchMember(member.playerId, (row) => ({ ...row, hasPlayed: true }));
      // Someone else removed the player meanwhile (remove → NOT_FOUND, captain → field error on playerId): drop the stale row.
      if (error.code === 'TEAM_MEMBER_NOT_FOUND' || error.errors?.playerId) patchMember(member.playerId, null);
      if (isStaleRefusal(error)) onChanged();
      return false;
    });

  /** Rename / club change; the answer is the entry, whose team replaces the local copy. Resolves the refusal, or null once saved. */
  const rename = (name: string, club: string | null): Promise<AddEntryFeedback | null> =>
    send<EntryRecord>('team', { method: 'PATCH', body: { name, club } }, 'Đã đổi tên đội', (data) => data.team && setTeam(data.team)).then(
      () => null,
      (error: unknown) => {
        if (isStaleRefusal(error)) onChanged();
        return refusalFeedback(error, 'Không đổi được tên đội');
      },
    );

  return {
    team,
    feedback,
    saving,
    clearFeedback: () => setFeedback(null),
    addMember,
    addWithReason: (reason: string) => (lastPlayerId.current ? addMember(lastPlayerId.current, reason) : Promise.resolve(false)),
    removeMember: (member: TeamMemberView) => run(`team-members/${member.playerId}`, { method: 'DELETE' }, 'Đã bỏ khỏi đội', member),
    setCaptain: (member: TeamMemberView) => run('team-captain', { method: 'PUT', body: { playerId: member.playerId } }, 'Đã đặt đội trưởng', member),
    clearCaptain: (member: TeamMemberView) => run('team-captain', { method: 'PUT', body: { playerId: null } }, 'Đã bỏ đội trưởng', member),
    rename,
    createPlayer: (fullName: string, gender: Gender) => createLookupPlayer(message, fullName, gender, setFeedback),
  };
}
