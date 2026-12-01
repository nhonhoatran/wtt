import { PUBLIC_ACCOUNT_ROUTES, type RegistrationQuestion } from '@kamito/shared';
import { API, cleanupFixtures, createEventFixtures, createPlayer, type Fixtures } from './entries-fixtures.js';
import { cleanupAccountLinks, createClaim, openEventForRegistration } from './online-registration-fixtures.js';
import { PublicAccountKit, type Visitor } from './public-account-kit.js';

export const R = PUBLIC_ACCOUNT_ROUTES;
export const SECRET_PHONE = '0912345678';

/** One question of each interesting type; no `labelEn` on the first three so omitted and null stay equivalent. */
export const PLAIN_QUESTIONS = [
  { label: 'Size áo', type: 'CHOICE', required: true, options: ['S', 'M', 'L'] },
  { label: 'Số điện thoại', type: 'PHONE', required: true },
  { label: 'Ghi chú', type: 'PARAGRAPH', required: false },
  { label: 'Đồng ý điều lệ', type: 'YES_NO', required: true },
];

export const binary = (res: NodeJS.ReadableStream, done: (error: Error | null, body?: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => done(null, Buffer.concat(chunks)));
};

/** Event with an open registration window, an admin session and helpers; every spec sets up the questions it needs. */
export class QuestionsHarness {
  questions: RegistrationQuestion[] = [];
  readonly visitors: Visitor[] = [];
  readonly regIds: string[] = [];

  private constructor(readonly kit: PublicAccountKit, readonly admin: string, readonly fx: Fixtures, readonly slug: string) {}

  static async start(): Promise<QuestionsHarness> {
    const kit = await PublicAccountKit.start();
    const admin = await kit.adminCookie();
    const fx = await createEventFixtures(kit.admin, admin);
    await openEventForRegistration(kit.prisma, fx.eventId);
    const { slug } = await kit.prisma.event.findUniqueOrThrow({ where: { id: fx.eventId }, select: { slug: true } });
    return new QuestionsHarness(kit, admin, fx, slug);
  }

  async visitor(label: string): Promise<Visitor> {
    const v = await this.kit.visitor(label);
    this.visitors.push(v);
    return v;
  }

  /** A public player the visitor owns (approved claim). */
  async owned(v: Visitor, label: string) {
    const p = await createPlayer(this.kit.admin, this.admin, this.fx, { fullName: `${label} ${this.fx.tag}`, gender: 'MALE' });
    await this.kit.prisma.player.update({ where: { id: p.id }, data: { isPublicProfile: true } });
    await createClaim(this.kit.prisma, { publicUserId: v.id, playerId: p.id, status: 'APPROVED' });
    return p;
  }

  patchEvent(body: object, cookie = this.admin) {
    return this.kit.admin.write('patch', `${API}/events/${this.fx.eventId}`, cookie, body);
  }

  /** Saves the questions (ids assigned by the API) and remembers them. */
  async setQuestions(input: object[] = PLAIN_QUESTIONS): Promise<RegistrationQuestion[]> {
    const res = await this.patchEvent({ registrationQuestions: input }).expect(200);
    this.questions = res.body.data.registrationQuestions;
    return this.questions;
  }

  idOf(label: string): string {
    return this.questions.find((q) => q.label === label)!.id;
  }

  goodAnswers(): Record<string, string | boolean> {
    return { [this.idOf('Size áo')]: 'M', [this.idOf('Số điện thoại')]: '0912 345.678', [this.idOf('Đồng ý điều lệ')]: true, [this.idOf('Ghi chú')]: 'dòng 1\ndòng 2', unknownid: 'dropped' };
  }

  submit(v: Visitor, code: string, playerIds: string[], answers?: unknown, extra: object = {}) {
    return this.kit.post(R.registrations, { subEventId: this.fx.subEvents[code], playerIds, answers, locale: 'vi', ...extra }, v.cookie);
  }

  exportUrl(subEventId?: string) {
    return `${API}/exports/registrations?eventId=${this.fx.eventId}${subEventId ? `&subEventId=${subEventId}` : ''}`;
  }

  async close(): Promise<void> {
    const { kit, fx } = this;
    try {
      const rows = await kit.prisma.registration.findMany({ where: { registrantId: { in: this.visitors.map((x) => x.id) } }, select: { id: true } });
      await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: [fx.eventId, ...this.regIds, ...rows.map((r) => r.id)] }, action: { in: ['registration.create', 'registration.export', 'event.update'] } } });
      await cleanupAccountLinks(kit.prisma, { publicUserIds: this.visitors.map((x) => x.id) });
      const made = await kit.prisma.player.findMany({ where: { fullName: { contains: fx.tag } }, select: { id: true } });
      fx.playerIds.push(...made.map((p) => p.id));
      await cleanupFixtures(kit.admin, fx);
    } finally {
      await kit.close();
    }
  }
}
