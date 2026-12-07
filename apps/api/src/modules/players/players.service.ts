import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, refreshCompetitorNames, type Player } from '@kamito/db';
import { cleanPersonName, normalizePersonName, stripDiacritics, type PaginationQueryShape, type UserRoleName } from '@kamito/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { assertReadyMedia } from '../../common/crud/ready-media.js';
import { CommittedWriteRunner } from '../../common/write/committed-write-runner.js';
import { booleanFilter, enumFilter, invalidQuery, prismaListQuery, type ListSpec } from '../../common/crud/prisma-list-query.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CACHE_TAGS } from '../revalidation/cache-tags.js';
import { loadPlayerTagContext } from '../revalidation/public-tag-context.js';
import type { CreatePlayerBody, LookupQuery, UpdatePlayerBody } from './player-dtos.js';
import { loadCurrentUnits } from '../units/unit-brief.js';
import { resolveBirth } from './player-birth.js';
import { mapPlayerSlugConflict, PlayerCreationService } from './player-creation.service.js';
import { PlayerIdentityService } from './player-identity.service.js';
import { auditFields, canSeePlayerPii, countEntriesByPlayer, diffFields, PLAYER_LOOKUP_SELECT, toPlayerDetail, toPlayerListItem } from './player-views.js';

/** Player fields that bracket, groups, entries, schedule and match pages print next to a competitor. */
const PUBLIC_SIDE_FIELDS = ['fullName', 'fullNameEn', 'publicDisplayName', 'club'] as const;

export const PLAYER_LIST_SPEC = {
  sortable: ['code', 'fullName', 'createdAt', 'birthYear'],
  defaultSort: { field: 'createdAt', direction: 'desc' },
  filters: {
    gender: enumFilter('gender', ['MALE', 'FEMALE']),
    club: (value: string) => ({ club: { equals: value, mode: 'insensitive' } }),
    isActive: booleanFilter('isActive'),
    merged: (value: string) => {
      if (value !== 'true' && value !== 'false') throw invalidQuery('merged must be true or false');
      return { mergedIntoId: value === 'true' ? { not: null } : null };
    },
  },
} satisfies ListSpec;

type PlayerWhere = Prisma.PlayerWhereInput;

function searchWhere(q: string | undefined): PlayerWhere {
  if (!q) return {};
  return { OR: [{ normalizedName: { contains: normalizePersonName(q) } }, { code: { contains: q.trim(), mode: 'insensitive' } }] };
}

@Injectable()
export class PlayersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly committed: CommittedWriteRunner,
    private readonly audit: AuditService,
    private readonly creation: PlayerCreationService,
    private readonly identity: PlayerIdentityService,
  ) {}

  async list(query: PaginationQueryShape, role: UserRoleName) {
    const unmergedByDefault: PlayerWhere = query.filter.merged === undefined ? { mergedIntoId: null } : {};
    const page = await prismaListQuery<Player>(
      this.prisma,
      this.prisma.player,
      { ...query, q: undefined },
      PLAYER_LIST_SPEC,
      { baseWhere: { AND: [unmergedByDefault, searchWhere(query.q)] } },
    );
    const counts = await countEntriesByPlayer(this.prisma, page.data.map((player) => player.id));
    const identities = canSeePlayerPii(role) ? await this.identity.loadMasked(this.prisma, page.data.map((player) => player.id)) : new Map();
    return { ...page, data: page.data.map((player) => toPlayerListItem(player, counts.get(player.id) ?? 0, role, identities.get(player.id) ?? null)) };
  }

  async get(id: string, role: UserRoleName, db: Pick<Prisma.TransactionClient, 'player' | 'entry' | 'playerUnitHistory' | 'playerIdentity'> = this.prisma) {
    const player = await db.player.findUnique({
      where: { id },
      include: { mergedInto: { select: { id: true, code: true, fullName: true } }, _count: { select: { pairsAsA: true, pairsAsB: true } } },
    });
    if (!player) throw notFound();
    const counts = await countEntriesByPlayer(db, [id]);
    const unit = (await loadCurrentUnits(db, [id])).get(id) ?? null;
    const identity = canSeePlayerPii(role) ? ((await this.identity.loadMasked(db, [id])).get(id) ?? null) : null;
    return toPlayerDetail(
      player,
      { entryCount: counts.get(id) ?? 0, pairCount: player._count.pairsAsA + player._count.pairsAsB, mergedInto: player.mergedInto, unit, identity, identityConfigured: this.identity.isConfigured() },
      role,
    );
  }

  async lookup(query: LookupQuery) {
    return { data: await this.withCurrentUnit(await this.lookupRows(query)) };
  }

  /** Add-entry forms prefill the unit from here. */
  private async withCurrentUnit<T extends { id: string }>(rows: T[]) {
    const units = await loadCurrentUnits(this.prisma, rows.map((row) => row.id));
    return rows.map((row) => ({ ...row, unit: units.get(row.id) ?? null }));
  }

  private async lookupRows(query: LookupQuery) {
    const base: PlayerWhere = { isActive: true, mergedIntoId: null, ...(query.gender && { gender: query.gender }) };
    const select = PLAYER_LOOKUP_SELECT;
    const q = query.q?.trim();
    if (!q) {
      return await this.prisma.player.findMany({ where: base, select, orderBy: [{ normalizedName: 'asc' }, { id: 'asc' }], take: query.limit });
    }
    const exact = await this.prisma.player.findMany({ where: { ...base, code: { equals: q, mode: 'insensitive' } }, select, take: query.limit });
    const rest = await this.prisma.player.findMany({
      where: { AND: [base, searchWhere(q), { id: { notIn: exact.map((player) => player.id) } }] },
      select,
      orderBy: [{ normalizedName: 'asc' }, { id: 'asc' }],
      take: query.limit - exact.length,
    });
    return [...exact, ...rest];
  }

  async create(body: CreatePlayerBody, role: UserRoleName) {
    const prepared = await this.creation.prepare(body);
    return this.committed
      .run(async (tx) => {
        const created = await this.creation.createInTx(tx, body, prepared);
        return { data: await this.get(created.id, role, tx), tags: () => this.creation.tags(created.slug) };
      })
      .catch((error: unknown) => {
        throw mapPlayerSlugConflict(error);
      });
  }

  async update(id: string, body: UpdatePlayerBody, role: UserRoleName) {
    const current = await this.prisma.player.findUnique({ where: { id } });
    if (!current) throw notFound();
    if (current.mergedIntoId) throw merged();
    if (body.photoMediaId && body.photoMediaId !== current.photoMediaId) await assertReadyMedia(this.prisma, { photoMediaId: body.photoMediaId });
    const data = this.buildUpdate(current, body);

    const showsOnEventPages = PUBLIC_SIDE_FIELDS.some((key) => data[key] !== undefined && data[key] !== current[key]);
    return this.committed.run(async (tx) => {
      const fresh = await tx.player.findUniqueOrThrow({ where: { id } });
      if (fresh.mergedIntoId) throw merged();
      const row = await tx.player.update({ where: { id }, data });
      const renamed = data.fullName !== undefined && data.fullName !== current.fullName;
      if (renamed) await refreshCompetitorNames(tx, id);
      const { before, after, changed } = diffFields(auditFields(fresh), auditFields(row));
      if (changed) await this.audit.record({ action: 'player.update', entity: 'Player', entityId: id, before, after }, tx);
      return {
        data: await this.get(id, role, tx),
        tags: async () => CACHE_TAGS['player.update'](showsOnEventPages ? await loadPlayerTagContext(this.prisma, [id]) : { playerSlugs: [current.slug], events: [] }),
      };
    });
  }

  private buildUpdate(current: Player, body: UpdatePlayerBody): Prisma.PlayerUncheckedUpdateInput {
    const { fullName, ...rest } = body;
    const plain = Object.fromEntries(Object.entries(rest).filter(([key]) => key !== 'birthDate' && key !== 'birthYear'));
    const data: Prisma.PlayerUncheckedUpdateInput = { ...plain, ...resolveBirth(current, body) };
    if (fullName !== undefined) {
      const cleaned = cleanPersonName(fullName);
      data.fullName = cleaned;
      data.normalizedName = normalizePersonName(cleaned);
      const wasDerived = !current.fullNameEn || current.fullNameEn === stripDiacritics(current.fullName);
      if (body.fullNameEn === undefined && wasDerived) data.fullNameEn = stripDiacritics(cleaned);
    }
    if (body.fullNameEn === null) data.fullNameEn = stripDiacritics(cleanPersonName(fullName ?? current.fullName));
    return data;
  }
}

const notFound = () => new NotFoundException({ code: 'PLAYER_NOT_FOUND', message: 'Không tìm thấy VĐV' });
const merged = () => new ConflictException({ code: 'PLAYER_MERGED', message: 'Hồ sơ này đã được gộp vào hồ sơ khác, không sửa được' });
