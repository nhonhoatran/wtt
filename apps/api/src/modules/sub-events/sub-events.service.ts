import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { lockSubEvent, Prisma } from '@kamito/db';
import { AuditService } from '../../common/audit/audit.service.js';
import { CommittedWriteRunner } from '../../common/write/committed-write-runner.js';
import { lockDisciplinesKeyShare } from '../disciplines/discipline-kind-lock.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AppSettingsService } from '../settings/app-settings.service.js';
import { CACHE_TAGS, type CacheTagMutation } from '../revalidation/cache-tags.js';
import type { BulkSubEventsBody, CreateSubEventBody, UpdateSubEventBody } from './sub-event-dtos.js';
import { assertRosterMaxFits } from './sub-event-roster-max-guard.js';
import { assertFeeAllowed } from './sub-event-fee-guard.js';
import { resolveFormat } from './sub-event-format.js';
import { resolveItems, singleCreateData, SUB_EVENT_INCLUDE } from './sub-event-items.js';
import { compareSubEvents } from './sub-event-order.js';
import { assertRankingListFits } from './sub-event-ranking-list.js';
import { resolveRuleUpdate } from './sub-event-rules-lock.js';
import { assertTeamRules, teamRuleValuesAfterUpdate } from './sub-event-team-rules.js';

@Injectable()
export class SubEventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly committed: CommittedWriteRunner,
    private readonly audit: AuditService,
    private readonly settings: AppSettingsService,
  ) {}

  async list(eventId: string) {
    await this.requireEvent(eventId);
    const data = await this.prisma.subEvent.findMany({
      where: { eventId },
      orderBy: [{ order: 'asc' }, { code: 'asc' }],
      include: SUB_EVENT_INCLUDE,
    });
    // Same `order` falls back to the code with numbers compared as numbers (MS-2 before MS-10), which SQL cannot do.
    data.sort(compareSubEvents);
    return { data, total: data.length, page: 1, pageSize: data.length };
  }

  async create(eventId: string, body: CreateSubEventBody) {
    await this.requireEvent(eventId);
    const [item] = await resolveItems(this.prisma, [body], false);
    const format = await resolveFormat(this.prisma, body);
    await assertTeamRules(this.prisma, [item!.disciplineId], body);
    await assertRankingListFits(this.prisma, body.rankingListId, [item!.disciplineId]);
    await assertFeeAllowed(this.settings, body.entryFeeVnd, 'entryFeeVnd');
    try {
      return await this.committed.run(async (tx) => {
        // Discipline lock first, then re-check the team rules against the kind as committed.
        await lockDisciplinesKeyShare(tx, [item!.disciplineId]);
        await assertTeamRules(tx, [item!.disciplineId], body);
        await assertRankingListFits(tx, body.rankingListId, [item!.disciplineId]);
        const order = body.order ?? (await nextOrder(tx, eventId));
        const row = await tx.subEvent.create({ data: singleCreateData(eventId, item!, format, body, order), include: SUB_EVENT_INCLUDE });
        await this.audit.record({ action: 'subEvent.create', entity: 'SubEvent', entityId: row.id, after: { eventId, code: row.code, format: row.format } }, tx);
        return { data: row, tags: () => this.publicTags('subEvent.create', eventId, [row.code]) };
      });
    } catch (error) {
      throw mapDuplicate(error, [item!.code]);
    }
  }

  async bulkCreate(eventId: string, body: BulkSubEventsBody) {
    await this.requireEvent(eventId);
    const items = await resolveItems(this.prisma, body.items, true);
    const format = await resolveFormat(this.prisma, body.defaults);
    await assertTeamRules(this.prisma, items.map((item) => item.disciplineId), body.defaults, 'defaults.');
    await assertRankingListFits(this.prisma, body.defaults.rankingListId, items.map((item) => item.disciplineId));
    await assertFeeAllowed(this.settings, body.defaults.entryFeeVnd, 'defaults.entryFeeVnd');
    const codes = items.map((item) => item.code);
    const existing = await this.prisma.subEvent.findMany({ where: { eventId, code: { in: codes } }, select: { code: true } });
    const seen = new Set<string>();
    const repeated = codes.filter((code) => seen.size === seen.add(code).size);
    const conflicts = [...new Set([...existing.map((row) => row.code), ...repeated])];
    if (conflicts.length) throw duplicateCodes(conflicts);

    try {
      return await this.committed.run(async (tx) => {
        const disciplineIds = items.map((item) => item.disciplineId);
        await lockDisciplinesKeyShare(tx, disciplineIds);
        await assertTeamRules(tx, disciplineIds, body.defaults, 'defaults.');
        await assertRankingListFits(tx, body.defaults.rankingListId, disciplineIds);
        const start = await nextOrder(tx, eventId);
        const { hasQualifying, maxEntries, rankingListId, entryFeeVnd, teamFormat, teamSideByLot, teamRosterMax } = body.defaults;
        const ids: string[] = [];
        for (const [index, item] of items.entries()) {
          const row = await tx.subEvent.create({
            data: { eventId, ...item, ...format, format: body.defaults.format, hasQualifying, maxEntries, rankingListId, entryFeeVnd, teamFormat, teamSideByLot, teamRosterMax, order: start + index },
            select: { id: true },
          });
          ids.push(row.id);
        }
        await this.audit.record(
          { action: 'subEvent.bulkCreate', entity: 'Event', entityId: eventId, after: { codes, format: body.defaults.format, ...format } },
          tx,
        );
        const data = await tx.subEvent.findMany({ where: { id: { in: ids } }, orderBy: { order: 'asc' }, include: SUB_EVENT_INCLUDE });
        return { data, extra: { total: data.length, page: 1, pageSize: data.length }, tags: () => this.publicTags('subEvent.create', eventId, codes) };
      });
    } catch (error) {
      throw mapDuplicate(error, codes);
    }
  }

  async update(eventId: string, id: string, body: UpdateSubEventBody) {
    const current = await this.requireSubEvent(eventId, id);
    const listChanged = body.rankingListId !== undefined && body.rankingListId !== current.rankingListId;
    await assertTeamRules(this.prisma, [current.disciplineId], teamRuleValuesAfterUpdate(current, body));
    if (listChanged) await assertRankingListFits(this.prisma, body.rankingListId, [current.disciplineId]);
    await assertFeeAllowed(this.settings, body.entryFeeVnd, 'entryFeeVnd', current.entryFeeVnd);
    return this.committed.run(async (tx) => {
      // Same lock order as draw generation, so an edit and a first draw cannot interleave.
      await lockSubEvent(tx, id);
      const locked = await tx.subEvent.findUnique({ where: { id } });
      if (!locked) throw new NotFoundException({ code: 'SUB_EVENT_NOT_FOUND', message: 'Sub-event not found' });
      // The locked row is the truth: re-check the team rules (roster range) against it.
      await assertTeamRules(tx, [locked.disciplineId], teamRuleValuesAfterUpdate(locked, body));
      const data = await resolveRuleUpdate(tx, locked, body);
      await assertRosterMaxFits(tx, locked, body);
      const row = await tx.subEvent.update({ where: { id }, data, include: SUB_EVENT_INCLUDE });
      await this.audit.record(
        {
          action: 'subEvent.update',
          entity: 'SubEvent',
          entityId: id,
          before: { entryFeeVnd: locked.entryFeeVnd, hasThirdPlaceMatch: locked.hasThirdPlaceMatch, format: locked.format, matchFormatId: locked.matchFormatId, groupScoringRuleId: locked.groupScoringRuleId, rankingListId: locked.rankingListId, teamFormat: locked.teamFormat, teamSideByLot: locked.teamSideByLot, teamRosterMax: locked.teamRosterMax },
          after: data,
        },
        tx,
      );
      return { data: row, rankingSubEventIds: listChanged ? [id] : [], tags: () => this.publicTags('subEvent.update', eventId, [current.code, row.code]) };
    });
  }

  // Phase 06+ will also refuse deletion once draws or matches exist.
  async remove(eventId: string, id: string) {
    const current = await this.requireSubEvent(eventId, id);
    return this.committed.run(async (tx) => {
      if ((await tx.entry.count({ where: { subEventId: id } })) > 0) {
        throw new ConflictException({ code: 'SUB_EVENT_HAS_ENTRIES', message: 'Nội dung đã có đăng ký, không xóa được' });
      }
      if ((await tx.registration.count({ where: { subEventId: id, paidAt: { not: null } } })) > 0) {
        throw new ConflictException({ code: 'SUB_EVENT_HAS_PAYMENTS', message: 'Nội dung có đăng ký đã thanh toán, không xóa được' });
      }
      const { count } = await tx.subEvent.deleteMany({ where: { id, event: { publishStatus: 'DRAFT' } } });
      if (count === 0) {
        throw new ConflictException({ code: 'EVENT_PUBLISHED', message: 'Giải đã công bố, hãy hủy công bố trước khi xóa nội dung thi đấu' });
      }
      await this.audit.record({ action: 'subEvent.delete', entity: 'SubEvent', entityId: id, before: { eventId, code: current.code } }, tx);
      return { data: { id }, tags: () => this.publicTags('subEvent.delete', eventId, [current.code]) };
    });
  }

  /** Read after commit, inside the runner's fail-soft tail. */
  private async publicTags(mutation: SubEventMutation, eventId: string, subEventCodes: string[]) {
    const event = await this.prisma.event.findUniqueOrThrow({ where: { id: eventId }, select: { slug: true } });
    return CACHE_TAGS[mutation]({ eventSlug: event.slug, subEventCodes: [...new Set(subEventCodes)] });
  }

  private async requireEvent(eventId: string) {
    const event = await this.prisma.event.findUnique({ where: { id: eventId }, select: { id: true } });
    if (!event) throw new NotFoundException({ code: 'EVENT_NOT_FOUND', message: 'Event not found' });
  }

  private async requireSubEvent(eventId: string, id: string) {
    const row = await this.prisma.subEvent.findFirst({ where: { id, eventId } });
    if (!row) throw new NotFoundException({ code: 'SUB_EVENT_NOT_FOUND', message: 'Sub-event not found' });
    return row;
  }
}

type SubEventMutation = Extract<CacheTagMutation, `subEvent.${string}`>;

async function nextOrder(tx: Pick<Prisma.TransactionClient, 'subEvent'>, eventId: string): Promise<number> {
  const { _max } = await tx.subEvent.aggregate({ where: { eventId }, _max: { order: true } });
  return (_max.order ?? -1) + 1;
}

function duplicateCodes(codes: string[]) {
  const message = `Nội dung đã tồn tại hoặc bị trùng: ${codes.join(', ')}`;
  return new UnprocessableEntityException({ code: 'DUPLICATE_CODES', message, fields: { items: message } });
}

/** A concurrent insert can still hit @@unique([eventId, code]); report it like the pre-check does. */
function mapDuplicate(error: unknown, codes: string[]): unknown {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002' ? duplicateCodes(codes) : error;
}

