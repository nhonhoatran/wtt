import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { publicCacheTags } from '@kamito/shared';
import { AuthTestKit } from './support/auth-test-kit.js';
import { API } from './support/entries-fixtures.js';
import { cleanupPublicWorld, publicGet, type PublicWorld, setupPublicWorld } from './support/public-api-kit.js';
import { openRevalidateQueue, removeOwn, tagsSince } from './support/revalidate-queue-probe.js';

const YT_LIVE = 'https://www.youtube.com/live/Abcdef_1234?si=share';
const YT_WATCH = 'https://www.youtube.com/watch?v=Abcdef_1234';
const TIKTOK = 'https://www.tiktok.com/@vttf/live';

describe('per-match livestream link (real Postgres + Redis)', () => {
  let kit: AuthTestKit;
  let admin: string;
  let operator: string;
  let umpire: string;
  let world: PublicWorld;
  let match: { id: string; matchNo: number };
  const queue = openRevalidateQueue();
  const startedAt = Date.now();

  const put = (cookie: string, id: string, body: object) => kit.write('put', `${API}/matches/${id}/stream`, cookie, body);
  const publicDetail = async () => (await publicGet(kit, world.secret, `events/${world.slug}/matches/${match.matchNo}`).expect(200)).body.data;
  const version = async () => (await kit.prisma.match.findUniqueOrThrow({ where: { id: match.id }, select: { version: true } })).version;

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    admin = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    operator = await kit.signIn(await kit.createUser({ role: 'RESULTS_OPERATOR' }));
    umpire = await kit.signIn(await kit.createUser({ role: 'UMPIRE' }));
    world = await setupPublicWorld(kit, admin);
    match = await kit.prisma.match.findFirstOrThrow({
      where: { drawId: world.wsDrawId, status: 'SCHEDULED', side1EntryId: { not: null }, side2EntryId: { not: null }, resultType: null },
      select: { id: true, matchNo: true },
    });
  }, 180_000);

  afterAll(async () => {
    if (!kit) return;
    await removeOwn(queue, startedAt, world.slug).catch(() => undefined);
    await queue.close();
    await kit.prisma.auditLog.deleteMany({ where: { entityId: match?.id } });
    await cleanupPublicWorld(kit, world);
    await kit.close();
  }, 60_000);

  it('shows nothing by default', async () => {
    const detail = await publicDetail();
    expect(detail.stream).toBeUndefined();
    const list = (await publicGet(kit, world.secret, `events/${world.slug}/matches?state=upcoming`).expect(200)).body.data.items;
    expect(list.every((m: { hasStream?: boolean }) => m.hasStream === undefined)).toBe(true);
  });

  it('refuses umpires and accepts the results operator without bumping the version', async () => {
    await put(umpire, match.id, { streamUrl: YT_LIVE }).expect(403);
    const before = await version();
    const since = Date.now();
    const res = await put(operator, match.id, { streamUrl: YT_LIVE, streamLabel: '  Kênh VTTF ' }).expect(200);
    expect(res.body.warnings).toBeUndefined();
    expect(res.body.data.stream).toEqual({ url: YT_WATCH, label: 'Kênh VTTF' });
    expect(await version()).toBe(before);
    const audit = await kit.prisma.auditLog.findFirstOrThrow({ where: { entityId: match.id, action: 'match.stream.set' } });
    expect(audit.after).toEqual({ streamUrl: YT_WATCH, streamLabel: 'Kênh VTTF' });
    const tags = await tagsSince(queue, since, world.slug);
    expect(tags.has(publicCacheTags.match(world.slug, match.matchNo))).toBe(true);
    expect(tags.has(publicCacheTags.schedule(world.slug))).toBe(true);
    // Player pages render the card icon, so the match's players are purged too.
    const side = await kit.prisma.match.findUniqueOrThrow({ where: { id: match.id }, select: { side1Entry: { select: { competitor: { select: { player: { select: { slug: true } } } } } } } });
    expect(tags.has(publicCacheTags.player(side.side1Entry!.competitor.player!.slug!))).toBe(true);
  });

  it('exposes an embed for YouTube on the detail and hasStream on cards', async () => {
    const detail = await publicDetail();
    expect(detail.stream).toEqual({ url: YT_WATCH, label: 'Kênh VTTF', embed: { provider: 'youtube', embedId: 'Abcdef_1234' } });
    const items = (await publicGet(kit, world.secret, `events/${world.slug}/matches?state=upcoming&pageSize=100`).expect(200)).body.data.items;
    expect(items.find((m: { matchNo: number }) => m.matchNo === match.matchNo).hasStream).toBe(true);
    expect(items.filter((m: { hasStream?: boolean }) => m.hasStream).length).toBe(1);
  });

  it('keeps TikTok as a link without an embed', async () => {
    await put(admin, match.id, { streamUrl: TIKTOK }).expect(200);
    expect((await publicDetail()).stream).toEqual({ url: TIKTOK, label: null, embed: null });
  });

  it('does not write, audit or enqueue when nothing changed', async () => {
    const count = () => kit.prisma.auditLog.count({ where: { entityId: match.id, action: 'match.stream.set' } });
    const before = await count();
    await new Promise((resolve) => setTimeout(resolve, 25));
    const since = Date.now();
    await put(admin, match.id, { streamUrl: TIKTOK }).expect(200);
    expect(await count()).toBe(before);
    expect((await tagsSince(queue, since, world.slug)).size).toBe(0);
  });

  it.each([
    ['unknown host', 'https://example.com/live'],
    ['http scheme', 'http://www.youtube.com/watch?v=Abcdef_1234'],
    ['script scheme', 'javascript:alert(1)'],
    ['userinfo', 'https://user:pw@www.tiktok.com/@a'],
    ['too long', `https://www.tiktok.com/${'a'.repeat(2100)}`],
    ['non-ASCII TikTok that grows past 2048 once encoded', `https://www.tiktok.com/@${'ệ'.repeat(300)}`],
    ['non-ASCII Facebook slug that grows past 2048 once encoded', `https://www.facebook.com/${'ệ'.repeat(300)}/videos/123456789012/`],
  ])('rejects %s with fields.streamUrl', async (_name, streamUrl) => {
    const res = await put(admin, match.id, { streamUrl }).expect(422);
    expect(res.body.code ?? res.body.error?.code).toBe('VALIDATION_FAILED');
    expect(JSON.stringify(res.body)).toContain('Chỉ nhận link YouTube, Facebook hoặc TikTok (https://)');
    expect((await kit.prisma.match.findUniqueOrThrow({ where: { id: match.id } })).streamUrl).toBe(TIKTOK);
  });

  it('rejects an unsafe or long label', async () => {
    for (const streamLabel of ['x'.repeat(61), 'a\u202eb']) {
      const res = await put(admin, match.id, { streamUrl: TIKTOK, streamLabel }).expect(422);
      expect(JSON.stringify(res.body)).toContain('streamLabel');
      expect(JSON.stringify(res.body)).not.toContain('streamUrl');
    }
  });

  it('answers 404 for an unknown match and refuses a BYE', async () => {
    await put(admin, '00000000-0000-4000-8000-000000000000', { streamUrl: TIKTOK }).expect(404);
    await put(admin, 'not-a-uuid', { streamUrl: TIKTOK }).expect(404);
    const bye = await kit.prisma.match.findFirstOrThrow({ where: { eventId: world.fx.eventId, resultType: 'BYE' }, select: { id: true } });
    const res = await put(admin, bye.id, { streamUrl: TIKTOK }).expect(409);
    expect(JSON.stringify(res.body)).toContain('MATCH_STATE_INVALID');
  });

  it('also works on an official match (replay link)', async () => {
    const played = await kit.prisma.match.findFirstOrThrow({ where: { eventId: world.fx.eventId, status: 'OFFICIAL', resultType: 'NORMAL' }, select: { id: true } });
    await put(operator, played.id, { streamUrl: YT_WATCH }).expect(200);
    await kit.prisma.auditLog.deleteMany({ where: { entityId: played.id } });
  });

  it('clears with null (and with an empty string); a label alone is dropped', async () => {
    const res = await put(admin, match.id, { streamUrl: null, streamLabel: 'orphan' }).expect(200);
    expect(res.body.data.stream).toBeNull();
    expect(await kit.prisma.match.findUniqueOrThrow({ where: { id: match.id }, select: { streamUrl: true, streamLabel: true } })).toEqual({ streamUrl: null, streamLabel: null });
    expect((await publicDetail()).stream).toBeUndefined();
    await put(admin, match.id, { streamUrl: YT_WATCH }).expect(200);
    await put(admin, match.id, { streamUrl: '' }).expect(200);
    expect((await kit.prisma.match.findUniqueOrThrow({ where: { id: match.id } })).streamUrl).toBeNull();
  });

  it('degrades a stored link on a host that left VIDEO_EMBED_HOSTS to a plain link, never an iframe', async () => {
    const saved = process.env.VIDEO_EMBED_HOSTS;
    process.env.VIDEO_EMBED_HOSTS = 'facebook.com';
    try {
      await kit.prisma.match.update({ where: { id: match.id }, data: { streamUrl: YT_WATCH } });
      expect((await publicDetail()).stream).toEqual({ url: YT_WATCH, label: null, embed: null });
    } finally {
      if (saved === undefined) delete process.env.VIDEO_EMBED_HOSTS;
      else process.env.VIDEO_EMBED_HOSTS = saved;
    }
  });
});
