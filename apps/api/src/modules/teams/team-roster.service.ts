import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { Prisma } from '@kamito/db';
import { effectiveRosterMax, TEAM_TIE_FORMATS, type AddTeamMemberBody, type TeamTieFormatCode, type TeamView, type UserRoleName } from '@kamito/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { fieldError } from '../../common/validation/parse-body.js';
import { issueSummary } from '../entries/entry-creation.service.js';
import { EntryEligibilityService, type SubEventRules } from '../entries/entry-eligibility.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CACHE_TAGS } from '../revalidation/cache-tags.js';
import { loadEntryTagContext } from '../revalidation/public-tag-context.js';
import { RevalidationEnqueueService } from '../revalidation/revalidation-enqueue.service.js';
import { lockTeamEntry } from './team-entry.service.js';
import { clearUnstartedTieRows, lockEntryTies } from './team-tie-rows-cleanup.js';
import { TEAM_SELECT, toTeamView } from './team-view.js';

type Tx = Prisma.TransactionClient;

/** Ties of this team entry with a started rubber (a member in their line-up has played). */
const startedTiesOf = (entryId: string): Prisma.MatchWhereInput => ({
  OR: [{ side1EntryId: entryId }, { side2EntryId: entryId }],
  teamRubbers: { some: { status: { not: 'SCHEDULED' } } },
});

/** loadPlayers reports a bad player under `playerIds`; the roster body field is `playerId`. */
function rekeyPlayerField(error: unknown): never {
  const body = error instanceof UnprocessableEntityException ? (error.getResponse() as { fields?: Record<string, string> }) : null;
  const message = body?.fields?.playerIds;
  throw message ? fieldError('playerId', message) : error;
}

function maxPlayers(subEvent: SubEventRules): number {
  const format = subEvent.teamFormat ? TEAM_TIE_FORMATS[subEvent.teamFormat as TeamTieFormatCode] : undefined;
  if (!format) throw new UnprocessableEntityException({ code: 'TEAM_FORMAT_REQUIRED', message: 'Nội dung chưa chọn thể thức đồng đội' });
  return effectiveRosterMax(format, subEvent.teamRosterMax);
}

/** Roster writes (members, captain). Each runs under the sub-event + entry locks of `lockTeamEntry`. */
@Injectable()
export class TeamRosterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly eligibility: EntryEligibilityService,
    private readonly revalidation: RevalidationEnqueueService,
  ) {}

  async addMember(entryId: string, body: AddTeamMemberBody, role: UserRoleName) {
    const { playerId } = body;
    return this.write(entryId, [playerId], async (tx, team, subEventId) => {
      const subEvent = await this.eligibility.loadSubEvent(tx, subEventId);
      const limit = maxPlayers(subEvent);
      const [player] = await this.eligibility.loadPlayers(tx, [playerId]).catch(rekeyPlayerField);
      const taken = await tx.teamMember.findFirst({
        where: { playerId, team: { competitor: { entries: { some: { subEventId } } } } },
        select: { team: { select: { id: true, name: true } } },
      });
      if (taken) {
        const message = taken.team.id === team.id ? `${player!.fullName} đã là thành viên của đội` : `${player!.fullName} đã có trong đội ${taken.team.name} của nội dung này`;
        throw new ConflictException({ code: 'TEAM_MEMBER_TAKEN', message });
      }
      if ((await tx.teamMember.count({ where: { teamId: team.id } })) >= limit) {
        throw new ConflictException({ code: 'TEAM_FULL', message: `Đội đã đủ ${limit} VĐV, tối đa của ${subEvent.teamRosterMax === null ? 'thể thức' : 'nội dung'} này` });
      }
      // Not overridable (even by ADMIN): waive the year on /memberships instead.
      const gate = await this.eligibility.membershipIssues(tx, subEvent, [player!]);
      if (gate.length > 0) throw new UnprocessableEntityException({ code: 'TEAM_MEMBER_NOT_ELIGIBLE', message: gate[0]!.message, issues: gate.map((issue) => ({ ...issueSummary([issue])[0], overridable: false })) });
      const issues = await this.eligibility.assessTeamMember(subEvent, player!);
      if (issues.length > 0 && body.overrideReason === undefined) {
        throw new UnprocessableEntityException({ code: 'TEAM_MEMBER_NOT_ELIGIBLE', message: issues[0]!.message, issues: issueSummary(issues) });
      }
      const override = this.eligibility.resolveOverride(issues, body.overrideReason, role);
      await tx.teamMember.create({ data: { teamId: team.id, playerId } });
      await this.audit.record(
        { action: 'team.member.add', entity: 'Team', entityId: team.id, reason: override?.reason, after: { entryId, playerId, ...(override && { issues: issueSummary(override.issues) }) } },
        tx,
      );
    });
  }

  /** Refused once the player is in the line-up of a started tie; line-up rows of unstarted ties go with the member. */
  async removeMember(entryId: string, playerId: string) {
    return this.write(entryId, [playerId], async (tx, team) => {
      const member = await tx.teamMember.findUnique({ where: { teamId_playerId: { teamId: team.id, playerId } } });
      if (!member) throw new NotFoundException({ code: 'TEAM_MEMBER_NOT_FOUND', message: 'VĐV không có trong đội' });
      // Under the tie locks: a rubber cannot start (nor a line-up be saved) between this check and the cleanup.
      await lockEntryTies(tx, entryId);
      if ((await tx.teamTieLineup.count({ where: { playerId, match: startedTiesOf(entryId) } })) > 0) {
        throw new ConflictException({ code: 'TEAM_MEMBER_HAS_PLAYED', message: 'VĐV đã thi đấu cho đội, không xóa khỏi danh sách được' });
      }
      await clearUnstartedTieRows(tx, entryId, { playerId });
      await tx.teamMember.delete({ where: { teamId_playerId: { teamId: team.id, playerId } } });
      const wasCaptain = team.captainPlayerId === playerId;
      if (wasCaptain) await tx.team.update({ where: { id: team.id }, data: { captainPlayerId: null } });
      await this.audit.record({ action: 'team.member.remove', entity: 'Team', entityId: team.id, before: { entryId, playerId, wasCaptain } }, tx);
    });
  }

  /** `null` clears the captain; otherwise the captain must be a member. */
  async setCaptain(entryId: string, playerId: string | null) {
    return this.write(entryId, playerId ? [playerId] : [], async (tx, team) => {
      if (playerId && !(await tx.teamMember.findUnique({ where: { teamId_playerId: { teamId: team.id, playerId } } }))) {
        throw fieldError('playerId', 'Đội trưởng phải là thành viên của đội');
      }
      if (team.captainPlayerId === playerId) return;
      await tx.team.update({ where: { id: team.id }, data: { captainPlayerId: playerId } });
      await this.audit.record(
        { action: 'team.captain.set', entity: 'Team', entityId: team.id, before: { captainPlayerId: team.captainPlayerId }, after: { entryId, captainPlayerId: playerId } },
        tx,
      );
    });
  }

  /** Locks, runs the change, returns the team view; public pages are refreshed after commit. */
  private async write(
    entryId: string,
    playerIds: string[],
    change: (tx: Tx, team: Awaited<ReturnType<typeof lockTeamEntry>>['team'], subEventId: string) => Promise<void>,
  ): Promise<{ data: TeamView; warnings?: string[] }> {
    const { data, subEventId } = await this.prisma.$transaction(async (tx) => {
      const { team, subEventId } = await lockTeamEntry(tx, entryId);
      await change(tx, team, subEventId);
      const row = await tx.team.findUniqueOrThrow({ where: { id: team.id }, select: TEAM_SELECT });
      return { data: toTeamView(row, entryId), subEventId };
    });
    // Members and captain show on the team page (event + schedule tags) and on the players' profiles; ties are untouched.
    const warnings = await this.revalidation.enqueue(async () => CACHE_TAGS['entry.update'](await loadEntryTagContext(this.prisma, subEventId, playerIds)));
    return warnings.length > 0 ? { data, warnings } : { data };
  }
}
