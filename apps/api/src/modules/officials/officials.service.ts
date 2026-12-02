import { Injectable } from '@nestjs/common';
import type { OfficialOption, UserRoleName } from '@kamito/shared';
import { PrismaService } from '../prisma/prisma.service.js';

/** Sanity bound on the picker, not a business rule: a federation has tens of officials. */
const LOOKUP_CAP = 500;

const ROLE_ORDER: UserRoleName[] = ['UMPIRE', 'CHIEF_REFEREE', 'RESULTS_OPERATOR', 'ADMIN'];

@Injectable()
export class OfficialsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Active users who can be picked as an umpire: umpires first, then chief referees, operators, admins; never an e-mail. */
  async list(): Promise<{ data: OfficialOption[] }> {
    // Role by role so the cap drops admins before it drops umpires.
    const data: OfficialOption[] = [];
    for (const role of ROLE_ORDER) {
      if (data.length >= LOOKUP_CAP) break;
      data.push(
        ...(await this.prisma.user.findMany({
          where: { isActive: true, role },
          select: { id: true, name: true, role: true },
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          take: LOOKUP_CAP - data.length,
        })),
      );
    }
    return { data };
  }
}
