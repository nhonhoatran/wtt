import { Injectable } from '@nestjs/common';
import { previewDraw, type DrawEntry, type DrawPreview, type GroupSeedingMode, type SeedPin } from '@kamito/competition-engine';
import type { DrawKind, Prisma } from '@kamito/db';
import { tournamentSettings } from '@kamito/shared';
import { AppSettingsService } from '../settings/app-settings.service.js';
import type { DrawParamsBody } from './draw-dtos.js';
import { conflict, invalid, runEngine, subEventNotFound } from './draw-errors.js';
import { assertGroupFormat, assertThirdPlaceFits, clampDefaultAdvance } from './draw-format-rules.js';
import { resolveMainFromGroups, resolveQualifierCount } from './draw-main-from-groups-params.js';
import { resolvePins } from './draw-pins.js';

type Db = Pick<Prisma.TransactionClient, 'subEvent' | 'entry' | 'draw' | 'group'>;

/** Parameters actually used; echoed to the UI so it never hardcodes defaults. */
export interface EffectiveParams {
  kind: DrawKind;
  entryCount: number;
  seedCount: number;
  qualifierCount: number | null;
  groupCount: number | null;
  groupSize: number | null;
  advancePerGroup: number | null;
  /** GROUP: best next-place slots (0 = none, stored as null); group-fed MAIN: echo of the GROUP draw's count; other draws: null. */
  bestPlacedCount: number | null;
  /** MAIN only: the sub-event switch, so the 3P match is appended. */
  thirdPlaceMatch: boolean;
  /** GROUP only (null for other draws): how seeds are placed into groups. */
  groupSeedingMode: GroupSeedingMode | null;
  /** GROUP: spread entries of one unit over different groups; MAIN: keep units apart in the bracket (group-fed: at placement). */
  separateByUnit: boolean;
  /** MAIN (not group-fed) and GROUP + SNAKE: seeds pinned before the draw; null = none. */
  pins: SeedPin[] | null;
  /** MAIN (not group-fed) only: BYEs per half differ by at most one. */
  balanceByesByHalf: boolean;
  /** Group-fed MAIN only: group codes in table order, the knockout is built from their places. */
  groupCodes?: string[];
}

export interface ResolvedDraw {
  subEvent: { id: string; eventId: string };
  entries: DrawEntry[];
  preview: DrawPreview;
  params: EffectiveParams;
  defaults: { seedPercent: number; groupSize: number; advancePerGroup: number; qualifierCount: number; bestPlacedCount: number };
  existing: { id: string; status: string; version: number } | null;
  /** Pin warnings (PIN_OFF_PATTERN, PIN_OUTSIDE_TIER); the draw is still made. */
  warnings: string[];
}

@Injectable()
export class DrawParamsService {
  constructor(private readonly settings: AppSettingsService) {}

  async resolve(db: Db, subEventId: string, body: DrawParamsBody): Promise<ResolvedDraw> {
    const subEvent = await db.subEvent.findUnique({
      where: { id: subEventId },
      select: { id: true, eventId: true, format: true, hasQualifying: true, hasThirdPlaceMatch: true, discipline: { select: { competitorKind: true } } },
    });
    if (!subEvent) throw subEventNotFound();
    const { kind } = body;
    if (kind === 'GROUP' && (body.bestPlacedCount ?? 0) > 0 && subEvent.discipline.competitorKind === 'TEAM') {
      throw invalid('TEAM_BEST_PLACED_NOT_SUPPORTED', 'Nội dung đồng đội không dùng suất xếp hạng tốt nhất giữa các bảng');
    }
    if (kind === 'QUALIFYING' && !subEvent.hasQualifying) throw invalid('KIND_NOT_ALLOWED', 'Nội dung này không có vòng loại');
    if (kind === 'GROUP' && subEvent.format !== 'GROUP_KNOCKOUT') throw invalid('KIND_NOT_ALLOWED', 'Nội dung này không thi đấu vòng bảng');

    const [seedPercent, groupSize, advancePerGroup, defaultQualifierCount] = await Promise.all([
      this.settings.get(tournamentSettings.defaultSeedPercent),
      this.settings.get(tournamentSettings.defaultGroupSize),
      this.settings.get(tournamentSettings.defaultAdvancePerGroup),
      this.settings.get(tournamentSettings.defaultQualifierCount),
    ]);
    const defaults = { seedPercent, groupSize, advancePerGroup, qualifierCount: defaultQualifierCount, bestPlacedCount: 0 };
    const draws = await db.draw.findMany({
      where: { subEventId },
      select: { id: true, kind: true, status: true, version: true, qualifierCount: true, advancePerGroup: true, bestPlacedCount: true },
    });
    const own = draws.find((d) => d.kind === kind) ?? null;
    if (kind === 'MAIN' && subEvent.format === 'GROUP_KNOCKOUT') {
      const groupDraw = draws.find((d) => d.kind === 'GROUP');
      if (!groupDraw) throw invalid('KIND_NOT_ALLOWED', 'Nhánh chính của thể thức vòng bảng chỉ tạo được sau khi bốc thăm vòng bảng');
      if (groupDraw.status !== 'PUBLISHED') throw conflict('GROUP_DRAW_NOT_PUBLISHED', 'Công bố vòng bảng trước khi tạo nhánh chính');
      const groups = await db.group.findMany({ where: { drawId: groupDraw.id }, orderBy: { order: 'asc' }, select: { code: true } });
      const advance = groupDraw.advancePerGroup ?? advancePerGroup;
      return resolveMainFromGroups(subEvent, groups.map((g) => g.code), advance, groupDraw.bestPlacedCount ?? 0, defaults, own, body);
    }
    const qualifierCount = resolveQualifierCount(kind, subEvent.hasQualifying, body, draws, defaultQualifierCount);

    const entries: DrawEntry[] = await db.entry.findMany({
      where: { subEventId, status: 'CONFIRMED', stage: kind === 'QUALIFYING' ? 'QUALIFYING' : 'MAIN' },
      select: { id: true, seed: true, pointsAtEntry: true, unitId: true },
      orderBy: { id: 'asc' },
    });
    const effectiveGroupSize = body.groupSize ?? groupSize;
    const effectiveAdvance =
      body.advancePerGroup ?? (kind === 'GROUP' ? clampDefaultAdvance(advancePerGroup, { entryCount: entries.length, groupCount: body.groupCount, groupSize: effectiveGroupSize }) : advancePerGroup);
    const effectiveBest = body.bestPlacedCount ?? 0;
    if (kind === 'GROUP') {
      assertGroupFormat({
        entryCount: entries.length,
        groupCount: body.groupCount,
        groupSize: effectiveGroupSize,
        advancePerGroup: effectiveAdvance,
        bestPlacedCount: effectiveBest,
      });
    }
    const preview = runEngine(() =>
      previewDraw({
        kind,
        entryCount: entries.length,
        seedCount: body.seedCount,
        seedRatio: seedPercent / 100,
        qualifierCount,
        groupCount: body.groupCount,
        groupSize: effectiveGroupSize,
        advancePerGroup: effectiveAdvance,
        bestPlacedCount: effectiveBest,
        ...(kind === 'GROUP' && { unitIds: entries.map((e) => e.unitId ?? null) }),
      }),
    );
    const thirdPlaceMatch = kind === 'MAIN' && subEvent.hasThirdPlaceMatch;
    if (thirdPlaceMatch) assertThirdPlaceFits(preview.size, preview.byeCount);
    const isGroup = kind === 'GROUP';
    const groupSeedingMode = isGroup ? (body.groupSeedingMode ?? 'POT_ORDER') : null;
    const pinned = resolvePins(body.pins, { kind, groupFed: false, entries, seedCount: preview.seedCount, size: preview.size, groupCount: preview.groupCount, groupSeedingMode });
    const params: EffectiveParams = {
      kind,
      entryCount: entries.length,
      seedCount: preview.seedCount,
      qualifierCount: isGroup ? null : qualifierCount,
      groupCount: isGroup ? preview.groupCount : null,
      groupSize: isGroup ? effectiveGroupSize : null,
      advancePerGroup: isGroup ? effectiveAdvance : null,
      bestPlacedCount: isGroup ? effectiveBest : null,
      thirdPlaceMatch,
      groupSeedingMode,
      // QUALIFYING ignores the unit and BYE switches (echoed false).
      separateByUnit: kind === 'QUALIFYING' ? false : (body.separateByUnit ?? false),
      pins: pinned.pins,
      balanceByesByHalf: kind === 'MAIN' ? (body.balanceByesByHalf ?? false) : false,
    };
    return { subEvent, entries, preview, params, defaults, existing: own && { id: own.id, status: own.status, version: own.version }, warnings: pinned.warnings };
  }
}
