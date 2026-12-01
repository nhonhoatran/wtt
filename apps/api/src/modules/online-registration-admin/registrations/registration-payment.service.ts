import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { lockRegistrationForUpdate, type Prisma, type Registration } from '@kamito/db';
import { PAYMENT_RECEIPT_TYPES, type registrationPaymentActionBody } from '@kamito/shared';
import { PAYMENT_RECEIPT_PREFIX } from '@kamito/shared/media';
import type { ObjectStorage } from '@kamito/shared/object-storage';
import type { z } from 'zod';
import { AuditService } from '../../../common/audit/audit.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { OBJECT_STORAGE } from '../../storage/object-storage.provider.js';
import { registrationNotFound, registrationNotPending } from './registration-rejection.service.js';

type ActionBody = z.infer<typeof registrationPaymentActionBody>;
type Locked<T> = (tx: Prisma.TransactionClient, row: Registration) => Promise<T>;

/** ENOENT (local driver) and NoSuchKey / NotFound / HTTP 404 (S3 driver). */
function isMissingObject(error: unknown): boolean {
  const { code, name, $metadata } = error as { code?: string; name?: string; $metadata?: { httpStatusCode?: number } };
  return code === 'ENOENT' || name === 'NoSuchKey' || name === 'NotFound' || $metadata?.httpStatusCode === 404;
}

const receiptNotFound = () => new NotFoundException({ code: 'RECEIPT_NOT_FOUND', message: 'Chưa có ảnh chuyển khoản' });
const notRequired = () => new ConflictException({ code: 'PAYMENT_NOT_REQUIRED', message: 'Đăng ký này không thu lệ phí' });
const refundNotNeeded = () => new ConflictException({ code: 'REFUND_NOT_NEEDED', message: 'Đăng ký này không có khoản cần hoàn tiền' });

/**
 * "Đã nhận tiền", its undo and "Đã hoàn tiền". Each takes only the Registration row lock (the last step of the
 * online-registration lock order, like reject) and is idempotent: a repeat answers 200 and writes no second audit row.
 */
@Injectable()
export class RegistrationPaymentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  confirm(id: string, body: ActionBody, adminId: string) {
    return this.locked(id, async (tx, row) => {
      if (row.feeVnd === 0) throw notRequired();
      if (row.status !== 'PENDING') throw registrationNotPending();
      if (row.paidAt) return { data: { id, state: 'PAID' as const, paidAt: row.paidAt.toISOString() }, alreadyConfirmed: true };
      const paidAt = new Date();
      await tx.registration.update({ where: { id }, data: { paidAt, paidById: adminId } });
      await this.audit.record(
        { action: 'registration.payment.confirm', entity: 'Registration', entityId: id, before: { paidAt: null }, after: { paidAt: paidAt.toISOString(), feeVnd: row.feeVnd, code: row.paymentCode }, reason: body.note },
        tx,
      );
      return { data: { id, state: 'PAID' as const, paidAt: paidAt.toISOString() } };
    });
  }

  /** Undoes a mistaken "Đã nhận tiền" until approval or a recorded refund, so a paid REJECTED/CANCELLED row can leave the refund list without a fake refund. */
  unconfirm(id: string, body: ActionBody) {
    return this.locked(id, async (tx, row) => {
      if (row.feeVnd === 0) throw notRequired();
      if (row.status === 'APPROVED' || row.refundedAt) throw registrationNotPending();
      const state = row.status === 'PENDING' ? ('AWAITING' as const) : ('UNPAID' as const);
      if (!row.paidAt) return { data: { id, state } };
      await tx.registration.update({ where: { id }, data: { paidAt: null, paidById: null } });
      await this.audit.record(
        { action: 'registration.payment.unconfirm', entity: 'Registration', entityId: id, before: { paidAt: row.paidAt.toISOString(), status: row.status }, after: { paidAt: null }, reason: body.note },
        tx,
      );
      return { data: { id, state } };
    });
  }

  refunded(id: string, body: ActionBody, adminId: string) {
    return this.locked(id, async (tx, row) => {
      if (row.feeVnd === 0 || !row.paidAt || (row.status !== 'REJECTED' && row.status !== 'CANCELLED')) throw refundNotNeeded();
      if (row.refundedAt) return { data: { id, state: 'REFUNDED' as const, refundedAt: row.refundedAt.toISOString() } };
      const refundedAt = new Date();
      await tx.registration.update({ where: { id }, data: { refundedAt, refundedById: adminId } });
      await this.audit.record(
        { action: 'registration.payment.refund', entity: 'Registration', entityId: id, before: { refundedAt: null }, after: { refundedAt: refundedAt.toISOString(), status: row.status }, reason: body.note },
        tx,
      );
      return { data: { id, state: 'REFUNDED' as const, refundedAt: refundedAt.toISOString() } };
    });
  }

  /** Receipt bytes for an admin; the key must sit in this registration folder under the private prefix and the type must be an allowed image. */
  async receipt(id: string): Promise<{ bytes: Buffer; mime: string; code: string }> {
    const row = await this.prisma.registration.findUnique({ where: { id }, select: { receiptKey: true, receiptMime: true, paymentCode: true } });
    if (!row) throw registrationNotFound();
    const { receiptKey, receiptMime, paymentCode } = row;
    const allowedType = !!receiptMime && (PAYMENT_RECEIPT_TYPES as readonly string[]).includes(receiptMime);
    if (!receiptKey || !receiptKey.startsWith(`${PAYMENT_RECEIPT_PREFIX}${id}/`) || !allowedType || !paymentCode) throw receiptNotFound();
    try {
      return { bytes: await this.storage.get(receiptKey), mime: receiptMime, code: paymentCode };
    } catch (error) {
      // Only a missing object is a 404; an outage or a misconfigured bucket reaches the global filter (500, logged, reported).
      if (isMissingObject(error)) throw receiptNotFound();
      throw error;
    }
  }

  private locked<T>(id: string, work: Locked<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      if (!(await lockRegistrationForUpdate(tx, id))) throw registrationNotFound();
      return work(tx, await tx.registration.findUniqueOrThrow({ where: { id } }));
    });
  }
}
