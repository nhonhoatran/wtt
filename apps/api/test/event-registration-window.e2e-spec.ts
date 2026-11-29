import { randomUUID } from 'node:crypto';
import { SSR_SECRET_HEADER } from '@kamito/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { openRevalidateQueue, removeOwn, tagsSince } from './support/revalidate-queue-probe.js';

const EVENTS = '/api/v1/admin/events';
const HCM = 'Asia/Ho_Chi_Minh';
const WINDOW = { opensDate: '2026-12-01', opensTime: '08:00', closesDate: '2026-12-10', closesTime: '20:00' };

describe('event registration window (real Postgres + Redis)', () => {
  let kit: AuthTestKit;
  let adminCookie: string;
  let operatorCookie: string;
  let eventTypeId: string;
  let eventId: string;
  let slug: string;
  let sessionStart: Date;
  const tag = `RW${randomUUID().slice(0, 6)}`;
  const startedAt = Date.now();
  const queue = openRevalidateQueue();

  const patch = (body: object) => kit.write('patch', `${EVENTS}/${eventId}`, adminCookie, body);
  const stored = () => kit.prisma.event.findUniqueOrThrow({ where: { id: eventId }, select: { registrationOpensAt: true, registrationClosesAt: true, timezone: true } });
  const iso = (value: Date | null) => value?.toISOString() ?? null;

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    adminCookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    operatorCookie = await kit.signIn(await kit.createUser({ role: 'RESULTS_OPERATOR' }));
    eventTypeId = (await kit.prisma.eventType.findFirstOrThrow({ where: { isActive: true } })).id;
  });

  afterAll(async () => {
    await removeOwn(queue, startedAt, tag);
    await queue.close();
    if (eventId) {
      await kit.prisma.auditLog.deleteMany({ where: { entity: 'Event', entityId: eventId } });
      await kit.prisma.event.deleteMany({ where: { id: eventId } });
    }
    await kit.close();
  });

  it('create stores the event-timezone wall clock as UTC instants and GET returns what was typed', async () => {
    const created = await kit
      .write('post', EVENTS, adminCookie, {
        name: `Cửa sổ ${tag}`,
        slug: tag.toLowerCase(),
        eventTypeId,
        startDate: '2099-06-01',
        endDate: '2099-06-02',
        timezone: HCM,
        registrationWindow: WINDOW,
      })
      .expect(201);
    eventId = created.body.data.id;
    slug = created.body.data.slug;
    expect(created.body.data.registrationWindow).toEqual({ ...WINDOW, opensAt: '2026-12-01T01:00:00.000Z', closesAt: '2026-12-10T13:00:00.000Z' });
    expect(created.body.data).not.toHaveProperty('registrationOpensAt');
    expect(iso((await stored()).registrationOpensAt)).toBe('2026-12-01T01:00:00.000Z');

    const got = await kit.get(`${EVENTS}/${eventId}`, adminCookie).expect(200);
    expect(got.body.data.registrationWindow).toMatchObject(WINDOW);
    const list = await kit.get(`${EVENTS}?q=${tag}`, adminCookie).expect(200);
    expect(list.body.data[0].registrationWindow).toMatchObject(WINDOW);

    const session = await kit.prisma.eventSession.create({
      data: { eventId, date: new Date('2099-06-01'), code: 'S01', startTime: new Date('2099-06-01T02:00:00Z') },
    });
    sessionStart = session.startTime;
  });

  it('a timezone-only PATCH keeps the wall clock, shifts the instants and audits the change', async () => {
    const res = await patch({ timezone: 'Asia/Tokyo' }).expect(200);
    expect(res.body.data.registrationWindow).toMatchObject(WINDOW);
    expect(res.body.data.registrationWindow.opensAt).toBe('2026-11-30T23:00:00.000Z');
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: eventId, action: 'event.update' }, orderBy: { createdAt: 'desc' } });
    expect(audit.after).toMatchObject({ timezone: 'Asia/Tokyo', registrationOpensAt: '2026-11-30T23:00:00.000Z' });
    expect(audit.before).toMatchObject({ timezone: HCM, registrationOpensAt: '2026-12-01T01:00:00.000Z' });
    // Sessions keep their wall clock too (09:00 stays 09:00), so their instant moved.
    const session = await kit.prisma.eventSession.findFirstOrThrow({ where: { eventId } });
    expect(session.startTime.toISOString()).not.toBe(sessionStart.toISOString());
    sessionStart = session.startTime;
  });

  it('a window body together with a timezone change reads the wall clock in the new timezone', async () => {
    const res = await patch({ timezone: HCM, registrationWindow: WINDOW }).expect(200);
    expect(res.body.data.registrationWindow.opensAt).toBe('2026-12-01T01:00:00.000Z');
    const session = await kit.prisma.eventSession.findFirstOrThrow({ where: { eventId } });
    sessionStart = session.startTime;
  });

  it('saves a same-day edit (full timestamp comparison) and leaves sessions alone', async () => {
    const res = await patch({ registrationWindow: { ...WINDOW, opensTime: '09:30' } }).expect(200);
    expect(res.body.data.registrationWindow).toMatchObject({ opensTime: '09:30', opensAt: '2026-12-01T02:30:00.000Z' });
    expect(iso((await stored()).registrationOpensAt)).toBe('2026-12-01T02:30:00.000Z');
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: eventId, action: 'event.update' }, orderBy: { createdAt: 'desc' } });
    expect(audit.after).toEqual({ registrationOpensAt: '2026-12-01T02:30:00.000Z' });
    expect((await kit.prisma.eventSession.findFirstOrThrow({ where: { eventId } })).startTime.toISOString()).toBe(sessionStart.toISOString());
    const same = await patch({ registrationWindow: { ...WINDOW, opensTime: '09:30' } }).expect(200);
    expect(same.body.data.registrationWindow.opensTime).toBe('09:30');
  });

  it('refreshes the public event page and exposes ISO instants on the public payload', async () => {
    await kit.prisma.event.update({ where: { id: eventId }, data: { publishStatus: 'PUBLISHED', publishedAt: new Date() } });
    const since = Date.now();
    await patch({ registrationWindow: WINDOW }).expect(200);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect((await tagsSince(queue, since, tag)).has(`event-${slug}`)).toBe(true);

    const res = await kit.http.get(`/api/v1/public/events/${slug}`).set(SSR_SECRET_HEADER, process.env.SSR_INTERNAL_SECRET!);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.registration).toEqual({ opensAt: '2026-12-01T01:00:00.000Z', closesAt: '2026-12-10T13:00:00.000Z' });
  });

  it('null clears the window; the public payload then has no registration', async () => {
    const res = await patch({ registrationWindow: null }).expect(200);
    expect(res.body.data.registrationWindow).toBeNull();
    expect(await stored()).toMatchObject({ registrationOpensAt: null, registrationClosesAt: null });
    const pub = await kit.http.get(`/api/v1/public/events/${slug}`).set(SSR_SECRET_HEADER, process.env.SSR_INTERNAL_SECRET!).expect(200);
    expect(pub.body.data.registration ?? null).toBeNull();
  });

  it('rejects reversed, partial and out-of-range windows with 422 fields', async () => {
    const reversed = await patch({ registrationWindow: { ...WINDOW, closesDate: '2026-11-30' } }).expect(422);
    expect(Object.keys(reversed.body.error.fields).some((key) => key.startsWith('registrationWindow'))).toBe(true);
    const equal = await patch({ registrationWindow: { ...WINDOW, closesDate: WINDOW.opensDate, closesTime: WINDOW.opensTime } }).expect(422);
    expect(Object.keys(equal.body.error.fields).some((key) => key.startsWith('registrationWindow'))).toBe(true);
    await patch({ registrationWindow: { opensDate: '2026-12-01', opensTime: '08:00' } }).expect(422);
    await patch({ registrationWindow: { ...WINDOW, closesTime: '24:00' } }).expect(422);
    await patch({ registrationWindow: { ...WINDOW, opensDate: '2026-02-30' } }).expect(422);
    expect(await stored()).toMatchObject({ registrationOpensAt: null, registrationClosesAt: null });
  });

  it('forbids the results operator', async () => {
    await kit.write('patch', `${EVENTS}/${eventId}`, operatorCookie, { registrationWindow: WINDOW }).expect(403);
  });
});
