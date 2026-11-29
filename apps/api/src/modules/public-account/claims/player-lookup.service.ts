import { Injectable } from '@nestjs/common';
import { normalizePersonName, PUBLIC_LOOKUP_LIMIT, playerLookupQuery, type PublicPlayerLookupItem } from '@kamito/shared';
import { parseBody } from '../../../common/validation/parse-body.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { publicScope } from '../../public-scope/public-scope.js';
import { lookupVisiblePlayerWhere } from '../common/player-lookup-visibility.js';
import { PLAYER_BRIEF_SELECT, toPlayerBrief } from '../common/public-player-brief.js';
import { visitorError } from '../common/visitor-errors.js';

@Injectable()
export class PlayerLookupService {
  constructor(private readonly prisma: PrismaService) {}

  /** Matches the effective public name only; never returns gender, code, birth data or an alias player's legal name. */
  async lookup(rawQuery: unknown): Promise<PublicPlayerLookupItem[]> {
    const query = parseBody(playerLookupQuery, rawQuery);
    const needle = normalizePersonName(query.q);
    if (needle.length < 3) return [];
    const gender = query.purpose === 'partner' ? await this.partnerGender(query.subEventId!) : undefined;
    const rows = await this.prisma.player.findMany({
      where: { AND: [lookupVisiblePlayerWhere(), { normalizedPublicName: { contains: needle } }, ...(gender ? [{ gender }] : [])] },
      select: PLAYER_BRIEF_SELECT,
      orderBy: [{ normalizedPublicName: 'asc' }, { id: 'asc' }],
      take: PUBLIC_LOOKUP_LIMIT,
    });
    return rows.map(toPlayerBrief);
  }

  private async partnerGender(subEventId: string): Promise<'MALE' | 'FEMALE' | undefined> {
    const subEvent = await this.prisma.subEvent.findFirst({ where: { id: subEventId, event: publicScope.events }, select: { discipline: { select: { genderRule: true } } } });
    if (!subEvent) throw visitorError('SUB_EVENT_NOT_FOUND');
    const rule = subEvent.discipline.genderRule;
    return rule === 'MEN' ? 'MALE' : rule === 'WOMEN' ? 'FEMALE' : undefined;
  }
}
