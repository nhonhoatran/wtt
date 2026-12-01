import { randomInt, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Page } from '@playwright/test';
import { test as contentTest, type ContentWorld } from './content-fixture';
import { withContentAdmin } from './content-admin';
import { deleteMailsTo } from './mailpit';

const TIMEZONE = 'Asia/Ho_Chi_Minh';
const HOUR_MS = 3_600_000;
export const VISITOR_PASSWORD = 'Correct-Horse-9';

export type PlayerKey = 'alias' | 'hidden' | 'female' | 'partner' | 'single' | 'locker' | 'viewer' | 'mate';
export interface WorldPlayer { id: string; legalName: string; publicName: string }
type Json = Record<string, unknown>;

/** Wall clock of `instant` in the event timezone, as the window form sends it (YYYY-MM-DD, HH:mm). */
function wallClock(instant: number): { date: string; time: string } {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(instant)).map((part) => [part.type, part.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

/** Holds one temporary admin session open for the whole worker; `release()` deletes the admin. */
export async function openAdminSession(cms: ContentWorld, request: Parameters<typeof withContentAdmin>[1]): Promise<{ cookie: string; release: () => Promise<void> }> {
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  const ready = new Promise<string>((resolve, reject) => {
    withContentAdmin(cms, request, async (cookie) => { resolve(cookie); await held; }).catch(reject);
  });
  const done = ready.then(() => held);
  const cookie = await ready;
  return { cookie, release: async () => { release(); await done; } };
}

/** Event with an open online-registration window (MS + MD), four players and helpers that act as BTC through the real admin API. */
export class OnlineRegistrationWorld {
  readonly tag = `or${randomUUID().slice(0, 8)}`;
  readonly slug = `${this.tag}-cup`;
  eventId = '';
  eventName = `Giải Đăng ký ${this.tag}`;
  readonly subEvents: Record<'MS' | 'MD', { id: string; name: string }> = { MS: { id: '', name: '' }, MD: { id: '', name: '' } };
  readonly players = {} as Record<PlayerKey, WorldPlayer>;
  private readonly userIds: string[] = [];
  private readonly emails: string[] = [];
  private readonly extraPlayerIds: string[] = [];

  private constructor(private readonly cms: ContentWorld, private readonly cookie: string) {}

  static async create(cms: ContentWorld, adminCookie: string): Promise<OnlineRegistrationWorld> {
    const world = new OnlineRegistrationWorld(cms, adminCookie);
    try {
      await world.seed();
      return world;
    } catch (error) {
      await world.close().catch(() => undefined);
      throw error;
    }
  }

  private async admin(method: 'GET' | 'POST', route: string, body?: Json): Promise<Json> {
    const api = process.env.API_INTERNAL_URL!.replace(/\/+$/, '');
    const response = await fetch(`${api}/api/v1/admin/${route}`, {
      method,
      headers: { Cookie: this.cookie, Origin: new URL(process.env.ADMIN_PUBLIC_URL!).origin, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await response.json().catch(() => ({})) as Json;
    if (!response.ok) throw new Error(`admin ${method} ${route} answered ${response.status}: ${JSON.stringify(json)}`);
    return json;
  }

  private async seed(): Promise<void> {
    const { db } = this.cms;
    const now = Date.now();
    const opens = wallClock(now - HOUR_MS);
    const closes = wallClock(now + 24 * HOUR_MS);
    const eventType = await db.eventType.findFirstOrThrow({ where: { isActive: true } });
    const created = await this.admin('POST', 'events', {
      name: this.eventName, slug: this.slug, eventTypeId: eventType.id, startDate: '2099-06-01', endDate: '2099-06-02', timezone: TIMEZONE,
      registrationWindow: { opensDate: opens.date, opensTime: opens.time, closesDate: closes.date, closesTime: closes.time },
    });
    this.eventId = (created.data as { id: string }).id;
    const disciplines = await db.discipline.findMany({ where: { code: { in: ['MS', 'MD'] } }, select: { id: true, code: true } });
    const bulk = await this.admin('POST', `events/${this.eventId}/sub-events/bulk`, {
      items: disciplines.map((row) => ({ disciplineId: row.id })), defaults: { format: 'KNOCKOUT' },
    });
    for (const row of bulk.data as Array<{ id: string; code: 'MS' | 'MD'; name: string }>) this.subEvents[row.code] = { id: row.id, name: row.name };
    await db.event.update({ where: { id: this.eventId }, data: { publishStatus: 'PUBLISHED', publishedAt: new Date() } });

    const make = async (key: PlayerKey, gender: 'MALE' | 'FEMALE', surname: string, extra: Json = {}) => {
      const legalName = `${surname} Pháp Danh ${this.tag}`;
      const res = await this.admin('POST', 'players', { fullName: legalName, gender, birthYear: 1995, club: `CLB ${this.tag}`, ...extra });
      const id = (res.data as { id: string }).id;
      this.extraPlayerIds.push(id);
      this.players[key] = { id, legalName, publicName: (extra.publicDisplayName as string | undefined) ?? legalName };
    };
    await make('alias', 'MALE', 'Lê', { publicDisplayName: `Biệt Danh ${this.tag}`, isPublicProfile: true });
    await make('hidden', 'MALE', 'Kín', { isPublicProfile: false });
    await make('female', 'FEMALE', 'Nữ', { isPublicProfile: true });
    await make('partner', 'MALE', 'Đồng', { isPublicProfile: true });
    await make('single', 'MALE', 'Đơn', { isPublicProfile: true });
    await make('locker', 'MALE', 'Khóa', { isPublicProfile: true });
    await make('viewer', 'MALE', 'Xem', { isPublicProfile: true });
    // Nobody else enters this one into a sub-event: the typed-partner spec picks it from the search.
    await make('mate', 'MALE', 'Bạn', { isPublicProfile: true });
    await this.cms.refresh(['events']);
  }

  /** Verified visitor created in the database (sign-up and mail are covered by public-account.spec); sign in through the UI. */
  async visitor(label: string): Promise<{ id: string; email: string; name: string }> {
    const id = randomUUID();
    const email = `${this.tag}-${label}-${randomUUID().slice(0, 6)}@test.kamito.local`;
    const requireApi = createRequire(path.resolve(import.meta.dirname, '../../../../api/package.json'));
    const { hashPassword } = await import(pathToFileURL(requireApi.resolve('better-auth/crypto')).href) as { hashPassword: (value: string) => Promise<string> };
    await this.cms.db.publicUser.create({ data: {
      id, email, name: `Khán giả ${label}`, emailVerified: true, privacyAcceptedAt: new Date(),
      accounts: { create: { id: randomUUID(), accountId: id, providerId: 'credential', password: await hashPassword(VISITOR_PASSWORD) } },
    } });
    this.userIds.push(id);
    this.emails.push(email);
    return { id, email, name: `Khán giả ${label}` };
  }

  async claimIdFor(email: string, playerId?: string): Promise<string> {
    const claim = await this.cms.db.playerClaim.findFirstOrThrow({ where: { publicUser: { email }, ...(playerId ? { playerId } : {}) }, orderBy: { createdAt: 'desc' } });
    return claim.id;
  }

  async registrationIdFor(email: string, code: 'MS' | 'MD'): Promise<string> {
    const row = await this.cms.db.registration.findFirstOrThrow({ where: { registrant: { email }, subEventId: this.subEvents[code].id }, orderBy: { createdAt: 'desc' } });
    return row.id;
  }

  /** Test-data shortcut for pages that only need an approved link; the claim journeys go through the UI. */
  async grantPlayer(publicUserId: string, key: PlayerKey): Promise<void> {
    await this.cms.db.playerClaim.create({ data: { publicUserId, playerId: this.players[key].id, kind: 'CLAIM_EXISTING', status: 'APPROVED', locale: 'vi' } });
  }

  async dropClaims(publicUserId: string): Promise<void> { await this.cms.db.playerClaim.deleteMany({ where: { publicUserId } }); }

  async approveClaim(claimId: string, note?: string): Promise<void> { await this.admin('POST', `player-claims/${claimId}/approve`, note ? { note } : {}); }

  async approveRegistration(registrationId: string, body: { note?: string; overrideReason?: string } = {}): Promise<void> {
    await this.admin('POST', `registrations/${registrationId}/approve`, body);
  }

  /** `GET :id/review` then create-player with the proposed values, optionally edited (BTC corrects club, etc). */
  async createPlayerFromRequest(claimId: string, edits: { club?: string; fullName?: string } = {}): Promise<string> {
    const review = (await this.admin('GET', `player-claims/${claimId}/review`)).data as { proposed: { fullName: string; gender: string; birthDate: string; club: string | null } };
    const { proposed } = review;
    await this.admin('POST', `player-claims/${claimId}/create-player`, {
      fullName: edits.fullName ?? proposed.fullName, gender: proposed.gender, birthDate: proposed.birthDate, club: edits.club ?? proposed.club,
    });
    const playerId = await this.cms.db.playerClaim.findUniqueOrThrow({ where: { id: claimId }, select: { playerId: true } }).then((row) => row.playerId);
    if (playerId) this.extraPlayerIds.push(playerId);
    return playerId ?? '';
  }

  /** A published draw is what locks a sub-event for online registration (same row the publish flow writes). */
  async publishDraw(code: 'MS' | 'MD'): Promise<void> {
    await this.cms.db.draw.create({ data: { subEventId: this.subEvents[code].id, kind: 'MAIN', randomSeed: this.tag, size: 4, status: 'PUBLISHED' } });
    await this.cms.refresh(['events', `event-${this.slug}`]);
  }

  /** Undoes `publishDraw`, so a test that closed a sub-event leaves the shared world as it found it. */
  async unpublishDraw(code: 'MS' | 'MD'): Promise<void> {
    await this.cms.db.draw.deleteMany({ where: { subEventId: this.subEvents[code].id, randomSeed: this.tag } });
    await this.cms.refresh(['events', `event-${this.slug}`]);
  }

  async close(): Promise<void> {
    const { db } = this.cms;
    for (const email of this.emails) await deleteMailsTo(email).catch(() => undefined);
    const subEventIds = (await db.subEvent.findMany({ where: { eventId: this.eventId }, select: { id: true } })).map((row) => row.id);
    const playerIds = [...new Set(this.extraPlayerIds)];
    const newcomerIds = (await db.playerClaim.findMany({ where: { publicUserId: { in: this.userIds }, playerId: { not: null } }, select: { playerId: true } })).map((row) => row.playerId!);
    const allPlayers = [...new Set([...playerIds, ...newcomerIds])];
    await db.registration.deleteMany({ where: { OR: [{ registrantId: { in: this.userIds } }, { subEventId: { in: subEventIds } }] } });
    await db.playerClaim.deleteMany({ where: { publicUserId: { in: this.userIds } } });
    await db.publicUser.deleteMany({ where: { id: { in: this.userIds } } });
    const pairs = await db.pair.findMany({ where: { OR: [{ playerAId: { in: allPlayers } }, { playerBId: { in: allPlayers } }] }, select: { id: true } });
    await db.entry.deleteMany({ where: { subEventId: { in: subEventIds } } });
    await db.draw.deleteMany({ where: { subEventId: { in: subEventIds } } });
    await db.competitor.deleteMany({ where: { OR: [{ playerId: { in: allPlayers } }, { pairId: { in: pairs.map((row) => row.id) } }] } });
    await db.pair.deleteMany({ where: { id: { in: pairs.map((row) => row.id) } } });
    await db.auditLog.deleteMany({ where: { entityId: { in: [this.eventId, ...subEventIds, ...allPlayers, ...pairs.map((row) => row.id)] } } });
    await db.player.deleteMany({ where: { id: { in: allPlayers } } });
    await db.event.deleteMany({ where: { id: this.eventId } });
    await this.cms.refresh(['events']);
  }
}

/** Signs a world visitor in through the real form; stays on the current sign-in page (keeps its `next`) when already there. */
export async function signInThroughForm(page: Page, email: string): Promise<void> {
  if (!new URL(page.url()).pathname.endsWith('/sign-in')) await page.goto('/vi/sign-in');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(VISITOR_PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
}

type Visitor = Awaited<ReturnType<OnlineRegistrationWorld['visitor']>>;

/** Content fixture plus one registration world per worker, a fresh verified visitor per test and an own client IP per test. */
export const test = contentTest.extend<{ visitor: Visitor }, { reg: OnlineRegistrationWorld }>({
  reg: [async ({ cms, playwright }, use) => {
    const request = await playwright.request.newContext();
    const admin = await openAdminSession(cms, request);
    let world: OnlineRegistrationWorld | undefined;
    try {
      world = await OnlineRegistrationWorld.create(cms, admin.cookie);
      await use(world);
    } finally {
      try { await world?.close(); } finally { await admin.release(); await request.dispose(); }
    }
  }, { scope: 'worker', timeout: 120_000 }],
  page: async ({ page }, use) => {
    // Per-IP auth and lookup limits must never couple tests together.
    await page.setExtraHTTPHeaders({ 'x-real-ip': `198.19.${randomInt(1, 255)}.${randomInt(1, 255)}` });
    await use(page);
  },
  visitor: async ({ reg }, use) => { await use(await reg.visitor('v')); },
});
