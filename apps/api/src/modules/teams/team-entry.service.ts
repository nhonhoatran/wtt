import { ConflictException, Injectable, InternalServerErrorException, UnprocessableEntityException } from '@nestjs/common';
import { createTeamCompetitor, lockSubEvent, type Prisma } from '@kamito/db';
import type { CreateTeamEntryBody, UpdateTeamBody } from '@kamito/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { EntryEligibilityService, ineligible, type EntryIssue, type SubEventRules } from '../entries/entry-eligibility.service.js';
import { entryNotFound } from '../entries/entry-errors.js';
import { assertUsableUnit } from '../units/assert-usable-unit.js';
import { ENTRY_INCLUDE, entryAuditFields, toEntryView } from '../entries/entry-view.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CACHE_TAGS } from '../revalidation/cache-tags.js';
import { loadEntryTagContext, loadTeamTagContext } from '../revalidation/public-tag-context.js';
import { RevalidationEnqueueService } from '../revalidation/revalidation-enqueue.service.js';
import { isTeamSlugClash, nextTeamSlug } from './team-slug.js';

type Tx = Prisma.TransactionClient;
const SLUG_ATTEMPTS = 3;

/**
 * Re-confirming a withdrawn team (PATCH entry status): no player-count rule, but no member may sit in another team
 * of the sub-event, and the capacity issue applies as for any entry. Runs under the caller's sub-event lock.
 */
export async function teamReconfirmIssues(tx: Tx, eligibility: EntryEligibilityService, subEvent: SubEventRules, entryId: string): Promise<EntryIssue[]> {
  const team = await tx.team.findFirstOrThrow({ where: { competitor: { entries: { some: { id: entryId } } } }, select: { id: true, members: { select: { playerId: true } } } });
  const taken = await tx.teamMember.findFirst({
    where: { playerId: { in: team.members.map((m) => m.playerId) }, teamId: { not: team.id }, team: { competitor: { entries: { some: { subEventId: subEvent.id } } } } },
    select: { player: { select: { fullName: true } }, team: { select: { name: true } } },
  });
  if (taken) {
    throw new ConflictException({ code: 'TEAM_MEMBER_TAKEN', message: `${taken.player.fullName} đã có trong đội ${taken.team.name} của nội dung này` });
  }
  // Membership gate (D3 covers the whole roster): not overridable, so it refuses before capacity like `assess` does.
  const members = await tx.teamMember.findMany({ where: { teamId: team.id }, select: { player: { select: { id: true, fullName: true, gender: true, birthDate: true, birthYear: true } } } });
  const gate = await eligibility.membershipIssues(tx, subEvent, members.map((member) => member.player));
  if (gate.length > 0) throw ineligible(gate);
  return eligibility.capacityIssues(tx, subEvent, entryId);
}

export const notATeamEntry = () =>
  new UnprocessableEntityException({ code: 'NOT_A_TEAM_ENTRY', message: 'Chỉ nội dung đồng đội mới thêm đội và thành viên' });

/**
 * Locks the sub-event, then the entry row (roster writes of one team are serialised, so two adds cannot both pass
 * the size check), and returns its team. A team belongs to exactly one entry; anything else is refused.
 */
export async function lockTeamEntry(tx: Tx, entryId: string) {
  const probe = await tx.entry.findUnique({ where: { id: entryId }, select: { subEventId: true } });
  if (!probe) throw entryNotFound();
  await lockSubEvent(tx, probe.subEventId);
  await tx.$queryRaw`SELECT "id" FROM "Entry" WHERE "id" = ${entryId} FOR UPDATE`;
  const entry = await tx.entry.findUniqueOrThrow({
    where: { id: entryId },
    select: { subEventId: true, competitor: { select: { team: { select: { id: true, name: true, nameEn: true, club: true, unitId: true, captainPlayerId: true } } } } },
  });
  const team = entry.competitor.team;
  if (!team) throw notATeamEntry();
  // Invariant: every team is created with exactly one entry and no other path makes a TEAM competitor.
  if ((await tx.entry.count({ where: { competitor: { teamId: team.id } } })) !== 1) {
    throw new InternalServerErrorException(`Team ${team.id} is attached to more than one entry`);
  }
  return { subEventId: entry.subEventId, team };
}

/** Team entries: the team, its TEAM competitor and the entry are created together; the name is the display name. */
@Injectable()
export class TeamEntryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly eligibility: EntryEligibilityService,
    private readonly revalidation: RevalidationEnqueueService,
  ) {}

  async create(subEventId: string, body: CreateTeamEntryBody) {
    const row = await this.withSlugRetry(() =>
      this.prisma.$transaction(async (tx) => {
        await lockSubEvent(tx, subEventId);
        const subEvent = await this.eligibility.loadSubEvent(tx, subEventId);
        if (subEvent.discipline.competitorKind !== 'TEAM') throw notATeamEntry();
        // Same capacity rule and copy as player entries; the sub-event lock serialises the count.
        const full = await this.eligibility.capacityIssues(tx, subEvent);
        if (full.length > 0) throw ineligible(full);
        const slug = await nextTeamSlug(tx, body.name);
        const unitId = body.unitId ?? null;
        if (unitId) await assertUsableUnit(tx, unitId);
        const team = await tx.team.create({ data: { slug, name: body.name, nameEn: body.nameEn ?? null, club: body.club ?? null, unitId } });
        const competitor = await createTeamCompetitor(tx, team.id, team.name);
        const entry = await tx.entry.create({ data: { subEventId, competitorId: competitor.id, status: 'CONFIRMED', unitId }, include: ENTRY_INCLUDE });
        await this.audit.record(
          { action: 'entry.create', entity: 'Entry', entityId: entry.id, after: { subEventId, competitorId: competitor.id, teamId: team.id, name: team.name, slug, ...entryAuditFields(entry) } },
          tx,
        );
        return entry;
      }),
    );
    const warnings = await this.revalidation.enqueue(async () => CACHE_TAGS['entry.create'](await loadEntryTagContext(this.prisma, subEventId, [])));
    return warnings.length > 0 ? { data: toEntryView(row), warnings } : { data: toEntryView(row) };
  }

  /** Rename / club change; the slug stays (public URLs keep working) and the competitor name follows the team name. */
  async update(entryId: string, body: UpdateTeamBody) {
    const row = await this.prisma.$transaction(async (tx) => {
      const { team } = await lockTeamEntry(tx, entryId);
      const data: Prisma.TeamUpdateInput = {};
      if (body.name !== undefined && body.name !== team.name) data.name = body.name;
      if (body.nameEn !== undefined && (body.nameEn ?? null) !== team.nameEn) data.nameEn = body.nameEn ?? null;
      if (body.club !== undefined && (body.club ?? null) !== team.club) data.club = body.club ?? null;
      const unitChanged = body.unitId !== undefined && (body.unitId ?? null) !== team.unitId;
      if (unitChanged) {
        if (body.unitId) await assertUsableUnit(tx, body.unitId);
        data.unit = body.unitId ? { connect: { id: body.unitId } } : { disconnect: true };
      }
      if (Object.keys(data).length > 0) {
        await tx.team.update({ where: { id: team.id }, data });
        // The entry keeps a snapshot of the team's unit; changing the team's unit here changes it too.
        if (unitChanged) await tx.entry.update({ where: { id: entryId }, data: { unitId: body.unitId ?? null } });
        if (data.name) await tx.competitor.update({ where: { teamId: team.id }, data: { displayName: body.name } });
        await this.audit.record(
          { action: 'team.update', entity: 'Team', entityId: team.id, before: { name: team.name, nameEn: team.nameEn, club: team.club, unitId: team.unitId }, after: { entryId, ...data, ...(unitChanged && { unit: undefined, unitId: body.unitId ?? null }) } },
          tx,
        );
      }
      return tx.entry.findUniqueOrThrow({ where: { id: entryId }, include: ENTRY_INCLUDE });
    });
    // The name shows on the team page and on every tie (schedule, match pages, results strip).
    const warnings = await this.revalidation.enqueue(async () => CACHE_TAGS['team.update'](await loadTeamTagContext(this.prisma, entryId)));
    return warnings.length > 0 ? { data: toEntryView(row), warnings } : { data: toEntryView(row) };
  }

  /** A concurrent create can take the computed slug; the whole transaction is retried with a fresh one. */
  private async withSlugRetry<T>(run: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await run();
      } catch (error) {
        if (attempt >= SLUG_ATTEMPTS || !isTeamSlugClash(error)) throw error;
      }
    }
  }
}
