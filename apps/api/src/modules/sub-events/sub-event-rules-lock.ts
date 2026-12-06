import { ConflictException } from '@nestjs/common';
import type { Prisma, SubEvent } from '@kamito/db';
import { lockedFieldErrors } from '../../common/crud/rule-catalog-lock.js';
import type { UpdateSubEventBody } from './sub-event-dtos.js';
import { resolveFormat } from './sub-event-format.js';

/** Fields that shape a draw; frozen once the sub-event has one. */
export const SUB_EVENT_RULE_FIELDS = ['format', 'matchFormatId', 'groupScoringRuleId', 'hasQualifying', 'teamFormat', 'teamSideByLot'] as const;

const LOCKED_FIELD = 'Đã khóa vì nội dung đã có bốc thăm';
const LOCKED_MAIN_FIELD = 'Đã khóa vì nội dung đã có nhánh chính';

/** The 3P switch is read when the MAIN draw is generated, so it locks on the MAIN draw, with its own wording. */
function thirdPlaceLockedError(published: boolean): ConflictException {
  const fields = lockedFieldErrors(['hasThirdPlaceMatch'], LOCKED_MAIN_FIELD);
  return published
    ? new ConflictException({
        code: 'SUB_EVENT_RULES_LOCKED',
        message: 'Không đổi được trận tranh hạng Ba khi nhánh chính đã công bố. Hủy công bố và xóa nhánh chính trước.',
        fields,
      })
    : new ConflictException({
        code: 'SUB_EVENT_HAS_DRAFT_DRAW',
        message: 'Không đổi được trận tranh hạng Ba khi đã có nhánh chính nháp. Xóa bản nháp nhánh chính ở tab Bốc thăm, đổi cài đặt rồi bốc lại.',
        fields,
      });
}

function rulesLockedError(published: boolean, changed: string[]): ConflictException {
  const fields = lockedFieldErrors(changed, LOCKED_FIELD);
  return published
    ? new ConflictException({
        code: 'SUB_EVENT_RULES_LOCKED',
        message: 'Nội dung đã có bốc thăm nên không đổi được thể thức. Muốn đổi thể thức trận cho một vòng loại trực tiếp, chọn ở tab Bốc thăm.',
        fields,
      })
    : new ConflictException({
        code: 'SUB_EVENT_HAS_DRAFT_DRAW',
        message: 'Nội dung đã có nhánh nháp nên không đổi được thể thức. Bấm “Xóa bản nháp” ở tab Bốc thăm, sửa thể thức rồi bốc lại.',
        fields,
      });
}

/**
 * Data to write for a sub-event PATCH. Runs inside the sub-event lock.
 * Without a draw the defaults are resolved as before; with one, a changed rule field is a 409 and the
 * rule fields are dropped from the write so a legacy null rule is never re-resolved.
 */
export async function resolveRuleUpdate(tx: Prisma.TransactionClient, row: SubEvent, body: UpdateSubEventBody): Promise<Prisma.SubEventUncheckedUpdateInput> {
  const draws = await tx.draw.findMany({ where: { subEventId: row.id }, select: { kind: true, status: true } });
  // The 3P switch is read when the MAIN draw is generated, so it stays editable until a MAIN draw exists.
  const mainDraws = draws.filter((draw) => draw.kind === 'MAIN');
  if (mainDraws.length > 0 && body.hasThirdPlaceMatch !== undefined && body.hasThirdPlaceMatch !== row.hasThirdPlaceMatch) {
    throw thirdPlaceLockedError(mainDraws.some((draw) => draw.status === 'PUBLISHED'));
  }
  if (draws.length === 0) {
    const resolved = await resolveFormat(
      tx,
      {
        format: body.format ?? row.format,
        matchFormatId: body.matchFormatId ?? row.matchFormatId,
        groupScoringRuleId: body.groupScoringRuleId ?? row.groupScoringRuleId,
      },
      { matchFormatId: row.matchFormatId, groupScoringRuleId: row.groupScoringRuleId ?? undefined },
    );
    return { ...body, ...resolved };
  }
  const changed = SUB_EVENT_RULE_FIELDS.filter((field) => body[field] !== undefined && body[field] !== row[field]);
  if (changed.length > 0) throw rulesLockedError(draws.some((draw) => draw.status === 'PUBLISHED'), changed);
  return omitRuleFields(body);
}

/** The body without the rule fields (a locked row never re-resolves them). */
function omitRuleFields(body: UpdateSubEventBody): Omit<UpdateSubEventBody, (typeof SUB_EVENT_RULE_FIELDS)[number]> {
  const { format, matchFormatId, groupScoringRuleId, hasQualifying, teamFormat, teamSideByLot, ...rest } = body;
  void [format, matchFormatId, groupScoringRuleId, hasQualifying, teamFormat, teamSideByLot];
  return rest;
}
