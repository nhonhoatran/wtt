import { ELO_INITIAL_MAX, ELO_INITIAL_MIN, ELO_K_MAX, ELO_K_MIN, RANKING_METHODS, UNIT_AGGREGATIONS, UNIT_KINDS, UNIT_PAIR_COUNTINGS, UNIT_TOP_N_MAX, UNIT_TOP_N_MIN } from '@kamito/shared';
import { z } from 'zod';
import { codeField, nameField, optionalText, orderField } from '../../common/crud/catalog-fields.js';

export const COMPETITOR_KINDS = ['SINGLES', 'DOUBLES'] as const;
export const GENDER_RULES = ['MEN', 'WOMEN', 'MIXED', 'OPEN'] as const;

export const createRankingListBody = z.object({
  code: codeField,
  name: nameField,
  nameEn: optionalText(120),
  competitorKind: z.enum(COMPETITOR_KINDS),
  genderRule: z.enum(GENDER_RULES),
  categoryId: z.string().uuid('Nhóm tuổi không hợp lệ').nullable().optional(),
  // Omitted on create: the service fills the `ranking.defaultValidityDays` setting.
  validityDays: z.number().int().min(1, 'Tối thiểu 1 ngày').max(3650, 'Tối đa 3650 ngày').optional(),
  groupStageByRank: z.boolean().optional(),
  // Unit ranking table (06a); applies from the next draft.
  unitTableEnabled: z.boolean().optional(),
  unitAggregation: z.enum(UNIT_AGGREGATIONS).optional(),
  unitTopN: z
    .number()
    .int('Nhập số nguyên')
    .min(UNIT_TOP_N_MIN, `Tối thiểu ${UNIT_TOP_N_MIN} VĐV`)
    .max(UNIT_TOP_N_MAX, `Tối đa ${UNIT_TOP_N_MAX} VĐV`)
    .nullable()
    .optional(),
  unitTableKind: z.enum(UNIT_KINDS).nullable().optional(),
  // Phase 08 options; omitted = keep (create: defaults PER_PLAYER / false / true).
  unitPairCounting: z.enum(UNIT_PAIR_COUNTINGS).optional(),
  unitKindFallback: z.boolean().optional(),
  unitIncludeHidden: z.boolean().optional(),
  // Phase 09b: how points are built; applies from the next draft. Omitted = keep (create: PLACEMENT, 32, 1500).
  method: z.enum(RANKING_METHODS).optional(),
  eloK: z.number().int('Nhập số nguyên').min(ELO_K_MIN, `Tối thiểu ${ELO_K_MIN}`).max(ELO_K_MAX, `Tối đa ${ELO_K_MAX}`).optional(),
  eloInitialRating: z
    .number()
    .int('Nhập số nguyên')
    .min(ELO_INITIAL_MIN, `Tối thiểu ${ELO_INITIAL_MIN} điểm`)
    .max(ELO_INITIAL_MAX, `Tối đa ${ELO_INITIAL_MAX} điểm`)
    .optional(),
  order: orderField.optional(),
  isActive: z.boolean().optional(),
});
export const updateRankingListBody = createRankingListBody.partial();
