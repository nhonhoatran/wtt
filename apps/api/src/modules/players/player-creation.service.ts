import { ConflictException, Injectable } from '@nestjs/common';
import { allocatePlayerIdentity, Prisma } from '@kamito/db';
import { playerSettings } from '@kamito/shared';
import { AuditService } from '../../common/audit/audit.service.js';
import { assertReadyMedia } from '../../common/crud/ready-media.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CACHE_TAGS } from '../revalidation/cache-tags.js';
import { RevalidationEnqueueService } from '../revalidation/revalidation-enqueue.service.js';
import { AppSettingsService } from '../settings/app-settings.service.js';
import { resolveBirth } from './player-birth.js';
import type { CreatePlayerBody } from './player-dtos.js';
import { auditFields } from './player-views.js';

export interface PreparedPlayerCreate {
  prefix: string;
  digits: number;
  defaultCountry: string;
}

/** The single admin player-create path: shared by `POST /admin/players` and new-profile claim approval. */
@Injectable()
export class PlayerCreationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: AppSettingsService,
    private readonly revalidation: RevalidationEnqueueService,
  ) {}

  /** Reads that must happen outside the transaction. */
  async prepare(body: CreatePlayerBody): Promise<PreparedPlayerCreate> {
    await assertReadyMedia(this.prisma, { photoMediaId: body.photoMediaId });
    const [prefix, digits, defaultCountry] = await Promise.all([
      this.settings.get(playerSettings.codePrefix),
      this.settings.get(playerSettings.codeDigits),
      this.settings.get(playerSettings.defaultCountryCode),
    ]);
    return { prefix, digits, defaultCountry };
  }

  async createInTx(tx: Prisma.TransactionClient, body: CreatePlayerBody, prepared: PreparedPlayerCreate): Promise<{ id: string; slug: string }> {
    const birth = resolveBirth(null, body);
    const identity = await allocatePlayerIdentity(tx, { fullName: body.fullName, fullNameEn: body.fullNameEn }, { prefix: prepared.prefix, digits: prepared.digits });
    const row = await tx.player.create({
      data: {
        ...identity,
        gender: body.gender,
        countryCode: body.countryCode ?? prepared.defaultCountry,
        publicDisplayName: body.publicDisplayName,
        ...birth,
        club: body.club,
        city: body.city,
        handedness: body.handedness,
        gripStyle: body.gripStyle,
        playStyle: body.playStyle,
        photoMediaId: body.photoMediaId,
        bio: body.bio,
        bioEn: body.bioEn,
        phone: body.phone,
        email: body.email,
        // BTC keeps consent evidence externally; omitted flags never opt a new player in.
        isPublicProfile: body.isPublicProfile ?? false,
        noindex: body.noindex,
        isActive: body.isActive,
      },
    });
    await this.audit.record({ action: 'player.create', entity: 'Player', entityId: row.id, after: { code: row.code, slug: row.slug, ...auditFields(row) } }, tx);
    return { id: row.id, slug: row.slug };
  }

  tags(slug: string): string[] {
    return CACHE_TAGS['player.create']({ playerSlugs: [slug], events: [] });
  }

  /** For callers that run their own transaction (registration approval, claim approval); returns revalidation warnings. */
  afterCommit(slug: string): Promise<string[]> {
    return this.revalidation.enqueue(() => this.tags(slug));
  }
}

/** A concurrent creator of the same name can take the slug between lookup and insert. */
export function mapPlayerSlugConflict(error: unknown): unknown {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    return new ConflictException({ code: 'PLAYER_CONFLICT', message: 'Hồ sơ vừa được tạo bởi người khác, hãy thử lại' });
  }
  return error;
}
