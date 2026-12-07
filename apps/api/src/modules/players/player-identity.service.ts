import { BadRequestException, ConflictException, Inject, Injectable, InternalServerErrorException, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '@kamito/db';
import { maskCccd, normalizeCccd } from '@kamito/shared';
import { cccdHash, decryptCccd, encryptCccd, type IdentityKeys } from '@kamito/shared/player-identity-crypto';
import { AuditService } from '../../common/audit/audit.service.js';
import { API_ENV } from '../../common/config/app-config.module.js';
import type { ApiEnv } from '../../common/config/env-schema.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { identityKeysOrNull } from './player-identity-env.js';

export interface IdentityView {
  masked: string;
}
type IdentityReader = Pick<Prisma.TransactionClient, 'playerIdentity'>;

/** The only API-side place that reads or writes ciphertext (plus the merge move below). */
@Injectable()
export class PlayerIdentityService {
  private readonly logger = new Logger(PlayerIdentityService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(API_ENV) private readonly env: ApiEnv,
  ) {}

  /** Throws 503 when the owner has not configured the encryption keys. */
  requireKeys(): IdentityKeys {
    const keys = identityKeysOrNull(this.env);
    if (!keys) throw new ServiceUnavailableException({ code: 'IDENTITY_NOT_CONFIGURED', message: 'Chưa cấu hình mã hóa CCCD trên máy chủ' });
    return keys;
  }

  /** Masked view per player id; only `cccdLast4` is selected. */
  async loadMasked(db: IdentityReader, playerIds: string[]): Promise<Map<string, IdentityView>> {
    if (!playerIds.length) return new Map();
    const rows = await db.playerIdentity.findMany({ where: { playerId: { in: playerIds } }, select: { playerId: true, cccdLast4: true } });
    return new Map(rows.map((row) => [row.playerId, { masked: maskCccd(row.cccdLast4) }]));
  }

  async set(playerId: string, input: string | null, adminUserId: string): Promise<{ data: { identity: IdentityView | null } }> {
    const digits = input === null ? null : normalizeCccd(input);
    if (input !== null && digits === null) throw new BadRequestException({ code: 'CCCD_INVALID', message: 'Số CCCD phải gồm đúng 12 chữ số' });
    // Clearing needs no key: removing personal data must always be possible.
    const keys = digits === null ? null : this.requireKeys();
    try {
      return await this.prisma.$transaction(async (tx) => {
        const player = await tx.player.findUnique({ where: { id: playerId }, select: { id: true, mergedIntoId: true } });
        if (!player) throw new NotFoundException({ code: 'PLAYER_NOT_FOUND', message: 'Không tìm thấy VĐV' });
        if (player.mergedIntoId) throw new ConflictException({ code: 'PLAYER_MERGED', message: 'Hồ sơ này đã được gộp vào hồ sơ khác, không sửa được' });
        const had = (await tx.playerIdentity.count({ where: { playerId } })) > 0;
        if (digits === null || !keys) {
          if (had) await tx.playerIdentity.delete({ where: { playerId } });
          if (had) await this.audit.record({ action: 'player.identity.set', entity: 'Player', entityId: playerId, before: { identity: 'set' }, after: { identity: 'cleared' } }, tx);
          return { data: { identity: null } };
        }
        const hash = cccdHash(digits, keys.hmacKey);
        const holder = await tx.playerIdentity.findUnique({ where: { cccdHash: hash }, select: { playerId: true, player: { select: { code: true } } } });
        if (holder && holder.playerId !== playerId) throw duplicate(holder.player.code);
        const enc = encryptCccd(digits, playerId, keys);
        const data = { cccdCiphertext: new Uint8Array(enc.ciphertext), cccdKeyVersion: enc.keyVersion, cccdHash: hash, cccdLast4: digits.slice(-4), updatedById: adminUserId };
        await tx.playerIdentity.upsert({ where: { playerId }, create: { playerId, ...data }, update: data });
        await this.audit.record({ action: 'player.identity.set', entity: 'Player', entityId: playerId, before: { identity: had ? 'set' : 'none' }, after: { identity: 'set' } }, tx);
        return { data: { identity: { masked: maskCccd(data.cccdLast4) } } };
      });
    } catch (error) {
      // Two admins saving the same number at once: the unique hash index decides.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw duplicate();
      throw error;
    }
  }

  /** Merge: the source's national ID follows the target, re-encrypted with the target id as AAD. The caller has refused the both-have-one case. */
  async moveIdentity(tx: Prisma.TransactionClient, sourceId: string, targetId: string): Promise<boolean> {
    const row = await tx.playerIdentity.findUnique({ where: { playerId: sourceId }, select: { cccdCiphertext: true, cccdKeyVersion: true } });
    if (!row) return false;
    const keys = this.requireKeys();
    const digits = decryptCccd(row, sourceId, keys);
    const enc = encryptCccd(digits, targetId, keys);
    await tx.playerIdentity.update({ where: { playerId: sourceId }, data: { playerId: targetId, cccdCiphertext: new Uint8Array(enc.ciphertext), cccdKeyVersion: enc.keyVersion } });
    return true;
  }

  /** Full number for one profile; writes the audit row (no value) before returning it. */
  async reveal(playerId: string): Promise<{ data: { cccd: string } }> {
    const keys = this.requireKeys();
    const row = await this.prisma.playerIdentity.findUnique({ where: { playerId }, select: { cccdCiphertext: true, cccdKeyVersion: true } });
    if (!row) throw new NotFoundException({ code: 'IDENTITY_NOT_FOUND', message: 'VĐV này chưa có số CCCD' });
    let cccd: string;
    try {
      cccd = decryptCccd(row, playerId, keys);
    } catch {
      this.logger.error({ playerId, keyVersion: row.cccdKeyVersion }, 'player identity decrypt failed');
      throw new InternalServerErrorException({ code: 'IDENTITY_DECRYPT_FAILED', message: 'Không giải mã được số CCCD (kiểm tra khóa mã hóa)' });
    }
    await this.audit.record({ action: 'player.identity.reveal', entity: 'Player', entityId: playerId });
    return { data: { cccd } };
  }
}

const duplicate = (playerCode?: string) =>
  new ConflictException({ code: 'IDENTITY_DUPLICATE', message: playerCode ? `CCCD này đã thuộc VĐV mã ${playerCode}` : 'CCCD này đã thuộc VĐV khác', ...(playerCode && { playerCode }) });
