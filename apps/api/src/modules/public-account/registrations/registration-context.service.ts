import { Injectable } from '@nestjs/common';
import { ownedPlayerIds } from '@kamito/db';
import { registrationWindowState, subEventRegistrationOpen, type PublicRegistrationContext } from '@kamito/shared';
import { PrismaService } from '../../prisma/prisma.service.js';
import { publicScope } from '../../public-scope/public-scope.js';
import { subEventNames } from '../../public-competition/public-bracket.serializer.js';
import { PLAYER_BRIEF_SELECT, toPlayerBrief } from '../common/public-player-brief.js';
import { visitorError } from '../common/visitor-errors.js';
import { readEventQuestions } from '../../events/stored-registration-questions.js';

@Injectable()
export class RegistrationContextService {
  constructor(private readonly prisma: PrismaService) {}

  /** Everything the registration form needs: window state (never cached), open sub-events, the caller's own players. */
  async get(slug: string, userId: string): Promise<{ data: PublicRegistrationContext }> {
    const event = await this.prisma.event.findFirst({
      where: publicScope.event(slug),
      select: {
        id: true,
        slug: true,
        name: true,
        nameEn: true,
        timezone: true,
        registrationOpensAt: true,
        registrationClosesAt: true,
        paymentDeadlineHours: true,
        registrationQuestions: true,
        subEvents: {
          // Team sub-events take no online registration (BTC adds the teams).
          where: { discipline: { competitorKind: { not: 'TEAM' } } },
          orderBy: [{ discipline: { order: 'asc' } }, { code: 'asc' }],
          select: {
            id: true,
            code: true,
            name: true,
            nameEn: true,
            entryFeeVnd: true,
            discipline: { select: { name: true, nameEn: true, competitorKind: true, genderRule: true } },
            category: { select: { name: true, nameEn: true } },
            draws: { where: publicScope.draw, select: { id: true }, take: 1 },
          },
        },
      },
    });
    if (!event) throw visitorError('EVENT_NOT_FOUND');

    const window = event.registrationOpensAt && event.registrationClosesAt ? { opensAt: event.registrationOpensAt, closesAt: event.registrationClosesAt } : null;
    const windowState = registrationWindowState(window, new Date());
    const owned = await ownedPlayerIds(this.prisma, userId);
    const players = await this.prisma.player.findMany({
      where: { id: { in: owned }, isActive: true, mergedIntoId: null },
      select: PLAYER_BRIEF_SELECT,
      orderBy: { fullName: 'asc' },
    });

    return {
      data: {
        event: {
          slug: event.slug,
          name: event.name,
          nameEn: event.nameEn,
          timezone: event.timezone,
          registration: window ? { opensAt: window.opensAt.toISOString(), closesAt: window.closesAt.toISOString() } : null,
          paymentDeadlineHours: event.paymentDeadlineHours,
        },
        windowState,
        subEvents: event.subEvents.map((subEvent) => ({
          id: subEvent.id,
          code: subEvent.code,
          ...subEventNames(subEvent),
          competitorKind: subEvent.discipline.competitorKind,
          genderRule: subEvent.discipline.genderRule,
          open: subEventRegistrationOpen(windowState, subEvent.draws.length > 0),
          feeVnd: subEvent.entryFeeVnd,
        })),
        questions: readEventQuestions(event.id, event.registrationQuestions),
        myPlayers: players.map(toPlayerBrief),
      },
    };
  }
}
