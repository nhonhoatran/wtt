import { Injectable } from '@nestjs/common';
import type { Prisma } from '@kamito/db';
import { matchScopeOf, normalizePersonName, tournamentSettings, type PaginationQueryShape, type UserRoleName } from '@kamito/shared';
import { buildListWhere, idFilter, invalidQuery, prismaListQuery, type ListDelegate, type ListSpec } from '../../common/crud/prisma-list-query.js';
import { umpireMatchWhere } from '../officials/effective-umpire.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ScheduleConflictService } from '../scheduling/schedule-conflict.service.js';
import { ScheduleForecastService, withForecast } from '../scheduling/schedule-forecast-loader.js';
import { AppSettingsService } from '../settings/app-settings.service.js';
import { matchNotFound } from '../match-results/match-result-errors.js';
import { MATCH_DETAIL_INCLUDE, MATCH_RESULT_INCLUDE, toMatchDetail, toMatchResultItem, type MatchResultRow } from './match-result-view.js';
import { teamIdsNamed } from '../teams/team-name-search.js';
import { resolveMatchPeople } from './match-people.js';
import { MATCH_VIEW_INCLUDE, toMatchView } from './match-view.js';
import { loadTieView } from './tie-view.js';
import { assertMobileMatchReadable } from './mobile-match-scope.js';

const STATUSES = ['SCHEDULED', 'LIVE', 'OFFICIAL'];

export const EVENT_MATCH_LIST_SPEC = {
  sortable: ['matchNo', 'scheduledAt', 'orderInSession'],
  defaultSort: { field: 'matchNo', direction: 'asc' },
  filters: {
    status: (value: string) => {
      const values = value === 'OPEN' ? ['SCHEDULED', 'LIVE'] : value.split(',');
      if (!values.every((v) => STATUSES.includes(v))) throw invalidQuery('Unknown status');
      return { status: { in: values } };
    },
    subEventId: idFilter('subEventId'),
    roundId: idFilter('roundId'),
    sessionId: idFilter('sessionId'),
    tableId: idFilter('tableId'),
    // Only validates (and lets the query parser accept the key): there is no umpireId column; the service applies it through umpireMatchWhere.
    umpireId: (value: string) => {
      idFilter('umpireId')(value);
      return {};
    },
    unscheduled: (value: string) => {
      if (value !== 'true' && value !== 'false') throw invalidQuery('unscheduled must be true or false');
      return { sessionId: value === 'true' ? null : { not: null } };
    },
  },
} satisfies ListSpec;

const NOT_BYE: Prisma.MatchWhereInput = { OR: [{ resultType: null }, { resultType: { not: 'BYE' } }] };

function sideSearch(q: string, teamIds: string[]): Prisma.EntryWhereInput {
  const name = normalizePersonName(q);
  return {
    competitor: {
      OR: [
        { displayName: { contains: q, mode: 'insensitive' } },
        ...(teamIds.length ? [{ teamId: { in: teamIds } }] : []),
        { player: { normalizedName: { contains: name } } },
        { pair: { OR: [{ playerA: { normalizedName: { contains: name } } }, { playerB: { normalizedName: { contains: name } } }] } },
      ],
    },
  };
}

/** The trimmed search without a leading "#"; empty when there is none. */
const searchTerm = (q: string | undefined): string => q?.trim().replace(/^#/, '') ?? '';

function searchWhere(term: string, teamIds: string[] = []): Prisma.MatchWhereInput {
  if (!term) return {};
  if (/^\d+$/.test(term)) return { matchNo: Number(term) };
  return { OR: [{ side1Entry: sideSearch(term, teamIds) }, { side2Entry: sideSearch(term, teamIds) }] };
}

@Injectable()
export class MatchQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly conflicts: ScheduleConflictService,
    private readonly settings: AppSettingsService,
    private readonly forecasts: ScheduleForecastService,
  ) {}

  /** One joined query; ordered the way the bracket and round-robin screens read them. */
  async listForDraw(drawId: string, extraWhere: Prisma.MatchWhereInput = {}, db: Pick<Prisma.TransactionClient, 'match'> = this.prisma) {
    const rows = await db.match.findMany({
      where: { drawId, ...extraWhere },
      include: MATCH_VIEW_INCLUDE,
      orderBy: [{ round: { scopeKey: 'asc' } }, { round: { number: 'asc' } }, { orderInRound: 'asc' }],
    });
    return rows.map(toMatchView);
  }

  /**
   * Result-entry and scheduling list of an event: published draws only; BYEs and voided group matches never listed.
   * Filtered by session it returns the whole session unpaged (capped by a setting) with `conflicts[]` per match, as the
   * schedule grid needs; other lists carry conflicts only with `include=conflicts`; `include=none` drops them from a session list too (the results list never shows them). The computation spans the whole event.
   */
  async listForEvent(
    eventId: string,
    rawQuery: PaginationQueryShape,
    options: { includeConflicts?: boolean; skipConflicts?: boolean; viewer?: { id: string; role: UserRoleName } } = {},
  ) {
    const { umpireId, ...filter } = rawQuery.filter;
    const query = { ...rawQuery, filter };
    const term = searchTerm(query.q);
    const base: Prisma.MatchWhereInput = { AND: [{ eventId, isVoided: false, draw: { status: 'PUBLISHED' } }, NOT_BYE, searchWhere(term, await this.teamsNamed(eventId, term)), ...(await this.umpireScope(eventId, options.viewer, umpireId))] };
    const page = query.filter.sessionId ? await this.listSession(query, base) : await prismaListQuery<MatchResultRow>(this.prisma, this.prisma.match as unknown as ListDelegate<MatchResultRow>, { ...query, q: undefined }, EVENT_MATCH_LIST_SPEC, { baseWhere: base, include: MATCH_RESULT_INCLUDE });
    const people = await resolveMatchPeople(this.prisma, page.data);
    const forecast = await this.forecasts.forSessions(page.data.flatMap((m) => (m.sessionId ? [m.sessionId] : [])));
    const items = page.data.map((m) => withForecast(toMatchResultItem(m, people.get(m.id)!), forecast.get(m.id)));
    if (options.skipConflicts || (!query.filter.sessionId && !options.includeConflicts)) return { ...page, data: items };
    const conflicts = await this.conflicts.forEvent(eventId);
    return { ...page, data: items.map((m) => ({ ...m, conflicts: conflicts.get(m.id) ?? [] })) };
  }

  /** All events on the phone, with the same scope and search as desktop result entry. */
  async listForMobile(query: PaginationQueryShape, viewer: { id: string; role: UserRoleName }, eventId?: string) {
    const term = searchTerm(query.q);
    const include = { ...MATCH_RESULT_INCLUDE, event: { select: { name: true, timezone: true } } } as const;
    type Row = Prisma.MatchGetPayload<{ include: typeof include }>;
    const base: Prisma.MatchWhereInput = {
      AND: [
        { ...(eventId && { eventId }), isVoided: false, draw: { status: 'PUBLISHED' } },
        NOT_BYE, searchWhere(term, eventId ? await this.teamsNamed(eventId, term) : []),
        ...(await this.umpireScope(eventId, viewer, undefined)),
      ],
    };
    const page = await prismaListQuery<Row>(
      this.prisma, this.prisma.match as unknown as ListDelegate<Row>, { ...query, q: undefined },
      { ...EVENT_MATCH_LIST_SPEC, defaultSort: { field: 'scheduledAt', direction: 'asc' } },
      { baseWhere: base, include },
    );
    const people = await resolveMatchPeople(this.prisma, page.data, { names: false, viewer });
    return {
      ...page,
      data: page.data.map((m) => ({ ...toMatchResultItem(m, people.get(m.id)!), eventName: m.event.name, eventTimezone: m.event.timezone })),
    };
  }

  async detailForMobile(id: string, viewer: { id: string; role: UserRoleName }) {
    return this.prisma.$transaction(async (tx) => {
      await assertMobileMatchReadable(tx, id, viewer);
      const data = await this.detail(id, tx);
      const event = await tx.event.findUniqueOrThrow({ where: { id: data.eventId }, select: { name: true, timezone: true } });
      return { ...data, eventName: event.name, eventTimezone: event.timezone };
    }, { isolationLevel: 'RepeatableRead' });
  }

  /** Teams of the event whose name matches the search without accents; empty (and no query) while the switch is off. */
  private async teamsNamed(eventId: string, term: string): Promise<string[]> {
    if (!term || /^[0-9]+$/.test(term) || !(await this.settings.get(tournamentSettings.teamNamesIgnoreAccents))) return [];
    return teamIdsNamed(this.prisma, normalizePersonName(term), { eventId });
  }

  /** An umpire sees only the matches they umpire (always ANDed in); any caller may narrow to one umpire with filter[umpireId]. */
  private async umpireScope(eventId: string | undefined, viewer: { id: string; role: UserRoleName } | undefined, umpireIds: string | undefined): Promise<Prisma.MatchWhereInput[]> {
    const scope: Prisma.MatchWhereInput[] = [];
    if (viewer && matchScopeOf(viewer.role) === 'assigned') scope.push(await umpireMatchWhere(this.prisma, viewer.id, eventId));
    if (umpireIds) {
      EVENT_MATCH_LIST_SPEC.filters.umpireId(umpireIds); // throws 400 on a malformed id
      scope.push({ OR: await Promise.all(umpireIds.split(',').map((id) => umpireMatchWhere(this.prisma, id, eventId))) });
    }
    return scope;
  }

  private async listSession(query: PaginationQueryShape, base: Prisma.MatchWhereInput) {
    const cap = await this.settings.get(tournamentSettings.scheduleSessionMatchCap);
    const where = buildListWhere({ ...query, q: undefined }, EVENT_MATCH_LIST_SPEC, base as Record<string, unknown>);
    // Play order unless the caller asked for another (whitelisted) sort; play order and match number break its ties.
    const orderBy: Prisma.MatchOrderByWithRelationInput[] = [{ orderInSession: 'asc' }, { matchNo: 'asc' }];
    if (query.sort) orderBy.unshift({ [query.sort.field]: query.sort.direction });
    const [data, total] = await this.prisma.$transaction([
      this.prisma.match.findMany({ where: where as Prisma.MatchWhereInput, include: MATCH_RESULT_INCLUDE, orderBy, take: cap }),
      this.prisma.match.count({ where: where as Prisma.MatchWhereInput }),
    ]);
    return { data, total, page: 1, pageSize: Math.max(data.length, 1), truncated: total > data.length };
  }

  async detail(id: string, client: Pick<Prisma.TransactionClient, 'match' | 'user' | 'eventSessionTable'> = this.prisma) {
    const row = await client.match.findUnique({ where: { id }, include: MATCH_DETAIL_INCLUDE });
    if (!row) throw matchNotFound();
    const people = await resolveMatchPeople(client, [row], { names: true });
    return toMatchDetail(row, people.get(row.id)!, await loadTieView(client, row));
  }
}
