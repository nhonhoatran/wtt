import { randomUUID } from 'node:crypto';
import { cleanupFixtures, createEventFixtures, createPlayer, API, type Fixtures } from './entries-fixtures.js';
import { useTempUploadDir } from './media-test-kit.js';
import { cleanupAccountLinks, createClaim, createRegistration, openEventForRegistration } from './online-registration-fixtures.js';
import { PublicAccountKit, type Visitor } from './public-account-kit.js';
import { createAwaitingRegistration } from './registration-payment-fixtures.js';

/** Shared setup of the admin payment specs: an open event with one sub-event per discipline, an admin, an operator and a registrant. */
export class AdminRegistrationPaymentKit {
  readonly regIds: string[] = [];
  /** Set by specs that configure the receiving bank account; restored on close. */
  restoreBank: (() => Promise<void>) | undefined;

  private constructor(
    readonly kit: PublicAccountKit,
    readonly adminCookie: string,
    readonly operatorCookie: string,
    readonly fx: Fixtures,
    readonly visitor: Visitor,
    readonly upload: Awaited<ReturnType<typeof useTempUploadDir>> | undefined,
  ) {}

  /** `withUpload` points the local storage driver at a temp dir before the app boots (receipt specs). */
  static async start(withUpload = false): Promise<AdminRegistrationPaymentKit> {
    const upload = withUpload ? await useTempUploadDir() : undefined;
    const kit = await PublicAccountKit.start();
    const adminCookie = await kit.adminCookie();
    const operatorCookie = await kit.operatorCookie();
    const fx = await createEventFixtures(kit.admin, adminCookie);
    await openEventForRegistration(kit.prisma, fx.eventId);
    const visitor = await kit.visitor('payadm');
    return new AdminRegistrationPaymentKit(kit, adminCookie, operatorCookie, fx, visitor, upload);
  }

  prisma = () => this.kit.prisma;
  pay = (id: string, action: string, cookie = this.adminCookie, body: object = {}) =>
    this.kit.admin.write('post', `${API}/registrations/${id}/payment/${action}`, cookie, body);
  approve = (id: string) => this.kit.admin.write('post', `${API}/registrations/${id}/approve`, this.adminCookie, {});
  reject = (id: string) => this.kit.admin.write('post', `${API}/registrations/${id}/reject`, this.adminCookie, {});
  list = (query: string) => this.kit.admin.http.get(`${API}/registrations?${query}`).set('Cookie', this.adminCookie);
  audits = (id: string, action: string): Promise<number> => this.prisma().auditLog.count({ where: { entityId: id, action } });
  patchSub = (id: string, body: object) => this.kit.admin.write('patch', `${API}/events/${this.fx.eventId}/sub-events/${id}`, this.adminCookie, body);

  /** A PENDING registration (default 150k) for a fresh player the visitor owns. */
  make = async (opts: { fee?: number; subEvent?: string; dueAt?: Date; code?: string } = {}) => {
    const player = await createPlayer(this.kit.admin, this.adminCookie, this.fx, { fullName: `Pay ${randomUUID().slice(0, 6)} ${this.fx.tag}`, gender: 'MALE' });
    await createClaim(this.prisma(), { publicUserId: this.visitor.id, playerId: player.id, status: 'APPROVED' });
    const subEventId = opts.subEvent ?? this.fx.subEvents.MS!;
    const row =
      opts.fee === 0
        ? await createRegistration(this.prisma(), { registrantId: this.visitor.id, subEventId, playerIds: [player.id] })
        : await createAwaitingRegistration(this.prisma(), { registrantId: this.visitor.id, subEventId, playerAId: player.id, feeVnd: opts.fee ?? 150_000, dueAt: opts.dueAt, code: opts.code });
    this.regIds.push(row.id);
    return row;
  };

  async close(): Promise<void> {
    await this.restoreBank?.();
    await this.prisma().auditLog.deleteMany({ where: { entityId: { in: this.regIds } } });
    await cleanupAccountLinks(this.prisma(), { publicUserIds: [this.visitor.id] });
    await this.prisma().draw.deleteMany({ where: { subEventId: this.fx.subEvents.WS } });
    await cleanupFixtures(this.kit.admin, this.fx);
    await this.kit.close();
    await this.upload?.cleanup();
  }
}
