import { UnprocessableEntityException } from '@nestjs/common';
import type { Prisma, SubEvent } from '@kamito/db';
import { TEAM_ROSTER_MAX_LIMIT, TEAM_TIE_FORMATS, type TeamTieFormatCode } from '@kamito/shared';
import type { UpdateSubEventBody } from './sub-event-dtos.js';

type Reader = Pick<Prisma.TransactionClient, 'discipline'>;

export interface TeamRuleValues {
  teamFormat?: string | null;
  rankingListId?: string | null;
  hasQualifying?: boolean;
  teamSideByLot?: boolean;
  teamRosterMax?: number | null;
}

const refuse = (code: string, field: string, message: string) => new UnprocessableEntityException({ code, message, fields: { [field]: message } });

/**
 * TEAM disciplines need a tie format and take no ranking list (no individual points) and no qualifying;
 * singles/doubles take no tie format. `prefix` is the error field path of a bulk body ("defaults.").
 */
export async function assertTeamRules(db: Reader, disciplineIds: string[], values: TeamRuleValues, prefix = ''): Promise<void> {
  const kinds = await db.discipline.findMany({ where: { id: { in: disciplineIds } }, select: { competitorKind: true } });
  const hasTeam = kinds.some((row) => row.competitorKind === 'TEAM');
  if (values.teamFormat && kinds.some((row) => row.competitorKind !== 'TEAM')) {
    throw refuse('TEAM_FORMAT_NOT_ALLOWED', `${prefix}teamFormat`, 'Chỉ nội dung đồng đội có thể thức đồng đội');
  }
  if (kinds.some((row) => row.competitorKind !== 'TEAM')) {
    if (values.teamSideByLot) throw refuse('TEAM_FORMAT_NOT_ALLOWED', `${prefix}teamSideByLot`, 'Chỉ nội dung đồng đội có bốc thăm bên A-B-C');
    if (values.teamRosterMax != null) throw refuse('TEAM_FORMAT_NOT_ALLOWED', `${prefix}teamRosterMax`, 'Chỉ nội dung đồng đội có số VĐV tối đa mỗi đội');
  }
  if (!hasTeam) return;
  if (!values.teamFormat) throw refuse('TEAM_FORMAT_REQUIRED', `${prefix}teamFormat`, 'Chọn thể thức đồng đội');
  if (values.rankingListId) throw refuse('TEAM_RANKING_NOT_SUPPORTED', `${prefix}rankingListId`, 'Nội dung đồng đội không tính điểm xếp hạng');
  if (values.hasQualifying) throw refuse('TEAM_QUALIFYING_NOT_SUPPORTED', `${prefix}hasQualifying`, 'Nội dung đồng đội không có vòng loại');
  const preset = TEAM_TIE_FORMATS[values.teamFormat as TeamTieFormatCode];
  const max = values.teamRosterMax;
  if (preset && max != null && !(Number.isInteger(max) && max >= preset.minPlayers && max <= TEAM_ROSTER_MAX_LIMIT)) {
    throw refuse('TEAM_ROSTER_MAX_INVALID', `${prefix}teamRosterMax`, `Số VĐV tối đa phải từ ${preset.minPlayers} đến ${TEAM_ROSTER_MAX_LIMIT}.`);
  }
}

/** The values a PATCH would leave on the row (body over current). */
export function teamRuleValuesAfterUpdate(current: SubEvent, body: UpdateSubEventBody): TeamRuleValues {
  const pick = <K extends keyof TeamRuleValues & keyof SubEvent>(key: K) => (body[key] !== undefined ? body[key] : current[key]);
  return {
    teamFormat: pick('teamFormat'),
    rankingListId: pick('rankingListId'),
    hasQualifying: pick('hasQualifying'),
    teamSideByLot: pick('teamSideByLot'),
    teamRosterMax: pick('teamRosterMax'),
  };
}
