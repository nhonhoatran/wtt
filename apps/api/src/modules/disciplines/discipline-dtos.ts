import { CompetitorKind, GenderRule } from '@kamito/db';
import { z } from 'zod';
import { codeField, nameField, optionalColorHexField, optionalText, orderField } from '../../common/crud/catalog-fields.js';

export const createDisciplineBody = z.object({
  code: codeField,
  name: nameField,
  nameEn: optionalText(120),
  colorHex: optionalColorHexField,
  competitorKind: z.enum(CompetitorKind, { message: 'Chọn đơn, đôi hoặc đồng đội' }),
  genderRule: z.enum(GenderRule, { message: 'Chọn quy định giới tính' }),
  order: orderField.optional(),
  isActive: z.boolean().optional(),
});
export const updateDisciplineBody = createDisciplineBody.partial();
