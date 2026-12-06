import { ConflictException } from '@nestjs/common';
import type { Prisma, SubEvent } from '@kamito/db';
import { effectiveRosterMax, TEAM_TIE_FORMATS, type TeamTieFormatCode } from '@kamito/shared';
import type { UpdateSubEventBody } from './sub-event-dtos.js';

/**
 * A lower roster maximum never trims a roster: when the effective maximum after the PATCH is below the largest
 * current roster of the sub-event, the write is refused. Runs inside the sub-event lock (roster writes take it too).
 */
export async function assertRosterMaxFits(tx: Pick<Prisma.TransactionClient, 'team'>, current: SubEvent, body: UpdateSubEventBody): Promise<void> {
  if (body.teamRosterMax === undefined && body.teamFormat === undefined) return;
  const code = body.teamFormat !== undefined ? body.teamFormat : current.teamFormat;
  const format = code ? TEAM_TIE_FORMATS[code as TeamTieFormatCode] : undefined;
  if (!format) return;
  const limit = effectiveRosterMax(format, body.teamRosterMax !== undefined ? body.teamRosterMax : current.teamRosterMax);
  const teams = await tx.team.findMany({
    where: { competitor: { entries: { some: { subEventId: current.id } } } },
    select: { name: true, _count: { select: { members: true } } },
  });
  const over = teams.filter((team) => team._count.members > limit).sort((a, b) => b._count.members - a._count.members)[0];
  if (!over) return;
  const message = `Đội ${over.name} đã có ${over._count.members} VĐV, nhiều hơn mức mới.`;
  throw new ConflictException({ code: 'TEAM_ROSTER_MAX_TOO_LOW', message, fields: { teamRosterMax: message } });
}
