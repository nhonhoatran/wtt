import { Injectable } from '@nestjs/common';
import { membershipSettings, type AdminPartnerReview } from '@kamito/shared';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AppSettingsService } from '../../settings/app-settings.service.js';
import { findCandidates } from '../claims/player-claim-candidates.js';
import { registrationNotFound } from './registration-rejection.service.js';

@Injectable()
export class RegistrationPartnerReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: AppSettingsService,
  ) {}

  /**
   * What BTC needs to link or create the typed partner: the typed data with its full birth date and possible duplicates (same gender,
   * exact name first). Only a PENDING proposal has gender and birth date left, so anything else is a 404.
   */
  async review(id: string): Promise<{ data: AdminPartnerReview }> {
    const row = await this.prisma.registration.findUnique({
      where: { id },
      select: { status: true, playerAId: true, playerBId: true, partnerFullName: true, partnerGender: true, partnerBirthDate: true, partnerClub: true },
    });
    if (!row || row.status !== 'PENDING' || row.playerBId !== null || !row.partnerFullName || !row.partnerGender || !row.partnerBirthDate) throw registrationNotFound();
    const proposed = {
      fullName: row.partnerFullName,
      gender: row.partnerGender,
      birthDate: row.partnerBirthDate.toISOString().slice(0, 10),
      club: row.partnerClub,
    };
    // The registrant own player is never the partner.
    const candidates = await findCandidates(this.prisma, { fullName: row.partnerFullName, gender: row.partnerGender, birthYear: row.partnerBirthDate.getUTCFullYear() }, [row.playerAId]);
    const membershipRequired = await this.settings.get(membershipSettings.membershipRequiredForEntry);
    return { data: { registrationId: id, proposed, candidates, membershipRequired } };
  }
}
