import { randomUUID } from 'node:crypto';
import { HttpException, Inject, Injectable, Logger } from '@nestjs/common';
import { lockRegistrationForUpdate, ownedPlayerIds, type Prisma } from '@kamito/db';
import { PAYMENT_RECEIPT_MAX_BYTES, PAYMENT_RECEIPT_TYPES, registrationPaymentState, type PublicRegistrationView } from '@kamito/shared';
import { receiptKeyFor } from '@kamito/shared/media';
import type { ObjectStorage } from '@kamito/shared/object-storage';
import type { Request, Response } from 'express';
import { AuditService } from '../../../common/audit/audit.service.js';
import { receiveUpload } from '../../media/media-upload-stream.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { OBJECT_STORAGE } from '../../storage/object-storage.provider.js';
import { visitorError } from '../common/visitor-errors.js';
import { receiptMimeMatches } from './receipt-image-sniff.js';
import { RECEIPT_STORAGE_BUDGET_MS, StorageDeadlineError, withDeadline } from './receipt-storage-deadline.js';
import { REGISTRATION_VIEW_SELECT, toRegistrationView } from './public-registration-view.js';
import { RegistrationPaymentContextService } from './registration-payment-context.service.js';

type Tx = Prisma.TransactionClient;
const RECEIPT_TYPES: readonly string[] = PAYMENT_RECEIPT_TYPES;

@Injectable()
export class RegistrationReceiptService {
  private readonly logger = new Logger(RegistrationReceiptService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly paymentContext: RegistrationPaymentContextService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  /**
   * Stores the receipt privately and swaps it in under the row lock. Order: cheap refusals first (storage, type, visibility,
   * AWAITING), then the capped stream, the magic-byte check, and the DB swap; the old object goes only after the commit.
   */
  async upload(id: string, userId: string, req: Request, res: Response): Promise<{ data: PublicRegistrationView }> {
    const payment = await this.paymentContext.load();
    if (!payment.receiptsEnabled) throw visitorError('RECEIPT_UPLOAD_UNAVAILABLE');
    const mime = (req.headers['content-type'] ?? '').split(';')[0]!.trim().toLowerCase();
    if (!RECEIPT_TYPES.includes(mime)) throw visitorError('RECEIPT_INVALID');
    // Declared size over the cap: refuse without reading; Node discards the unread body so the client still gets the 413.
    if (Number(req.headers['content-length']) > PAYMENT_RECEIPT_MAX_BYTES) throw visitorError('RECEIPT_TOO_LARGE');
    await this.assertUploadable(this.prisma, id, userId);

    const key = receiptKeyFor(id, randomUUID());
    // Store and read back within one budget (the client gives up at 5 s): past it nothing is recorded, and the object is removed
    // as soon as the slow write settles, so a receipt is never accepted without its object.
    const stored = this.storeAndVerify(req, res, key, mime);
    let size: number;
    try {
      ({ size } = await withDeadline(stored, RECEIPT_STORAGE_BUDGET_MS));
    } catch (error) {
      if (error instanceof StorageDeadlineError) {
        void stored.then(() => this.discard(key), () => this.discard(key));
        this.logger.warn(`receipt storage over ${RECEIPT_STORAGE_BUDGET_MS} ms for registration ${id}`);
        throw visitorError('SERVICE_UNAVAILABLE');
      }
      await this.discard(key);
      throw this.asVisitorError(error);
    }

    try {
      const { view, replacedKey } = await this.prisma.$transaction(async (tx) => {
        const owned = await ownedPlayerIds(tx, userId);
        if (!(await lockRegistrationForUpdate(tx, id))) throw visitorError('REGISTRATION_NOT_FOUND');
        const current = await this.assertUploadable(tx, id, userId, owned);
        await tx.registration.update({ where: { id }, data: { receiptKey: key, receiptMime: mime, receiptUploadedAt: new Date() } });
        await this.audit.record(
          { action: 'registration.receipt.upload', entity: 'Registration', entityId: id, after: { mime, size }, actorPublicUserId: userId },
          tx,
        );
        const row = await tx.registration.findUniqueOrThrow({ where: { id }, select: REGISTRATION_VIEW_SELECT });
        return { view: toRegistrationView(row, userId, new Set(owned), payment), replacedKey: current.receiptKey };
      });
      if (replacedKey) await this.discard(replacedKey);
      return { data: view };
    } catch (error) {
      await this.discard(key);
      throw error;
    }
  }

  /** Streams the body into storage, then checks the stored bytes really are the declared image type. */
  private async storeAndVerify(req: Request, res: Response, key: string, mime: string): Promise<{ size: number }> {
    const size = await receiveUpload(req, res, this.storage, { key, declaredMime: mime, maxBytes: PAYMENT_RECEIPT_MAX_BYTES });
    if (!receiptMimeMatches(await this.storage.get(key), mime)) throw visitorError('RECEIPT_INVALID');
    return { size };
  }

  /** Visible to the caller (registrant or owner of a named player), AWAITING and before the due time; otherwise 404 or 409. */
  private async assertUploadable(db: Tx | PrismaService, id: string, userId: string, ownedIds?: string[]) {
    const owned = ownedIds ?? (await ownedPlayerIds(db, userId));
    const row = await db.registration.findFirst({
      where: { id, OR: [{ registrantId: userId }, { playerAId: { in: owned } }, { playerBId: { in: owned } }] },
      select: { status: true, feeVnd: true, paidAt: true, refundedAt: true, paymentDueAt: true, receiptKey: true },
    });
    if (!row) throw visitorError('REGISTRATION_NOT_FOUND');
    // The due time is the deadline: a row the sweep has not reached yet is already closed to receipts.
    if (registrationPaymentState(row) !== 'AWAITING' || !row.paymentDueAt || row.paymentDueAt <= new Date()) throw visitorError('PAYMENT_NOT_AWAITING');
    return row;
  }

  /** The stream helper raises admin-style bodies; a visitor only ever sees the fixed codes. */
  private asVisitorError(error: unknown): unknown {
    if (!(error instanceof HttpException)) return error;
    const response = error.getResponse();
    const code = typeof response === 'object' && response !== null ? (response as { code?: unknown }).code : undefined;
    if (code === 'PAYLOAD_TOO_LARGE') return visitorError('RECEIPT_TOO_LARGE');
    if (code === 'EMPTY_UPLOAD' || code === 'CONTENT_TYPE_MISMATCH') return visitorError('RECEIPT_INVALID');
    return error;
  }

  /** Best effort: a leftover object is logged by key (registration id + random uuid, no personal data). */
  private async discard(key: string): Promise<void> {
    try {
      await this.storage.delete(key);
    } catch (error) {
      this.logger.warn(`orphan receipt object ${key}: ${error instanceof Error ? error.name : 'delete failed'}`);
    }
  }
}
