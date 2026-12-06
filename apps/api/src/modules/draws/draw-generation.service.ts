import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { isStructureLocked, lockDraw, lockSubEvent, Prisma } from '@kamito/db';
import { AuditService } from '../../common/audit/audit.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { DrawParamsBody, GenerateDrawBody } from './draw-dtos.js';
import { placementFailureToHttp } from './draw-format-rules.js';
import { alreadyPublished, engineToHttp, structureLocked, versionConflict } from './draw-errors.js';
import { DrawParamsService } from './draw-params.service.js';
import { DrawPersistenceService } from './draw-persistence.service.js';
import { planDraw } from './draw-planner.js';
import { buildUnitOutlook, unitWarnings } from './draw-unit-outlook.js';
import { drawAuditFields, toDrawSummary } from './draw-view.js';

@Injectable()
export class DrawGenerationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly params: DrawParamsService,
    private readonly persistence: DrawPersistenceService,
  ) {}

  async preview(subEventId: string, body: DrawParamsBody) {
    const resolved = await this.params.resolve(this.prisma, subEventId, body);
    const { preview, params, defaults, existing, entries, warnings } = resolved;
    const unitOutlook = params.kind === 'GROUP' ? await buildUnitOutlook(this.prisma, entries, preview.groupCount) : undefined;
    return { data: { ...preview, params, defaults, existingDraw: existing, ...(unitOutlook && { unitOutlook }) }, ...(warnings.length > 0 && { warnings }) };
  }

  /** Creates the DRAFT of `kind`, or replaces the existing DRAFT of that kind (the old one is audited first). */
  async generate(subEventId: string, body: GenerateDrawBody) {
    return this.prisma.$transaction(
      async (tx) => {
        await lockSubEvent(tx, subEventId);
        const resolved = await this.params.resolve(tx, subEventId, body);
        const { subEvent, entries, preview, params } = resolved;
        const previous = await tx.draw.findUnique({ where: { subEventId_kind: { subEventId, kind: body.kind } } });
        if (previous) {
          await lockDraw(tx, previous.id);
          const locked = await tx.draw.findUniqueOrThrow({ where: { id: previous.id } });
          if (locked.status === 'PUBLISHED') throw alreadyPublished();
          if (body.expectedVersion !== locked.version) throw versionConflict(locked.version);
          if (await isStructureLocked(tx, locked.id)) throw structureLocked();
        }

        const randomSeed = randomBytes(16).toString('hex');
        const plan = planOrRefuse(params, entries, randomSeed);
        const fields = {
          status: 'DRAFT' as const,
          size: plan.size,
          seedCount: params.seedCount,
          qualifierCount: params.qualifierCount,
          groupCount: params.groupCount,
          advancePerGroup: params.advancePerGroup,
          // Never store 0: null means no best-placed slots (DB CHECK > 0).
          bestPlacedCount: params.kind === 'GROUP' ? params.bestPlacedCount || null : null,
          groupSeedingMode: params.groupSeedingMode ?? 'POT_ORDER',
          separateByUnit: params.separateByUnit,
          pins: params.pins ? (params.pins as unknown as Prisma.InputJsonArray) : Prisma.DbNull,
          balanceByesByHalf: params.balanceByesByHalf,
          randomSeed,
          publishedAt: null,
        };

        let draw;
        if (previous) {
          await this.audit.record({ action: 'draw.discard', entity: 'Draw', entityId: previous.id, before: drawAuditFields(previous) }, tx);
          await this.persistence.clearStructure(tx, previous.id);
          draw = await tx.draw.update({ where: { id: previous.id }, data: { ...fields, version: { increment: 1 } } });
        } else {
          draw = await tx.draw.create({ data: { subEventId, kind: body.kind, ...fields } });
        }
        const { matchCount } = await this.persistence.insertStructure(tx, { id: draw.id, eventId: subEvent.eventId, subEventId }, plan);
        const warnings = [
          ...resolved.warnings,
          ...unitWarnings(params.separateByUnit, plan.unitCollisions, plan.unitCollisionFloor),
          // MAIN only (GROUP keeps RELAXED / INCOMPLETE above): a same-unit pair is left in the first round.
          ...((plan.unitFirstRoundPairs ?? 0) > 0 ? ['UNIT_SEPARATION_FIRST_ROUND'] : []),
        ];
        await this.audit.record(
          {
            action: 'draw.generate',
            entity: 'Draw',
            entityId: draw.id,
            after: {
              ...drawAuditFields(draw),
              requested: body,
              effective: params,
              byeCount: plan.byeCount,
              replacedDraft: Boolean(previous),
              ...(plan.relaxed !== undefined && { separationRelaxed: plan.relaxed }),
              ...(plan.unitCollisions !== undefined && { unitCollisions: plan.unitCollisions, unitCollisionFloor: plan.unitCollisionFloor }),
              ...(plan.unitCost !== undefined && { unitCost: plan.unitCost, unitFirstRoundPairs: plan.unitFirstRoundPairs }),
              ...(warnings.length > 0 && { warnings }),
            },
          },
          tx,
        );
        return {
          data: {
            ...toDrawSummary(draw, false),
            byeCount: plan.byeCount,
            matchCount,
            params,
            sectionSizes: preview.sectionSizes,
            ...(plan.unitCollisions !== undefined && { unitCollisions: plan.unitCollisions, unitCollisionFloor: plan.unitCollisionFloor }),
            ...(plan.unitCost !== undefined && { unitCost: plan.unitCost, unitFirstRoundPairs: plan.unitFirstRoundPairs }),
          },
          ...(warnings.length > 0 && { warnings }),
        };
      },
      { timeout: 30_000 },
    );
  }
}

/** Engine failures become 422s; a placement dead end gets a Vietnamese message with a redraw hint. */
function planOrRefuse(...args: Parameters<typeof planDraw>): ReturnType<typeof planDraw> {
  try {
    return planDraw(...args);
  } catch (error) {
    // Only a group-fed placement dead end is a "redraw" case; other CANNOT_PLACE keep their handling.
    throw engineToHttp(args[0].groupCodes ? placementFailureToHttp(error) : error);
  }
}
