import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CmsTestKit } from './support/cms-test-kit.js';
import { ContentQueryService } from '../src/modules/content/content-query.service.js';
import type { PrismaService } from '../src/modules/prisma/prisma.service.js';

const T0 = new Date('2030-01-01T00:00:00Z');
const T1 = new Date('2030-01-02T00:00:00Z');
const T2 = new Date('2030-01-03T00:00:00Z');
const PAST = new Date('2020-01-01T00:00:00Z');
/** Tied rows are inserted in descending id order so heap order differs from the expected id order. */
const rev = <T,>(rows: readonly T[]): T[] => [...rows].reverse();

describe('content and audit lists: filters, sorts, ties and paging (real Postgres + Redis)', () => {
  let cms: CmsTestKit;
  let tag: string;
  let actor: { id: string; name: string };
  let eventSlug: string;
  const uid = (n: number) => `${tag}-0000-4000-8000-00000000000${n}`;
  const rowsOf = async (path: string) => (await cms.get(path).expect(200)).body as { data: Array<{ id: string }>; total: number; page: number; pageSize: number };
  const idsOf = async (path: string) => (await rowsOf(path)).data.map((row) => row.id);

  beforeAll(async () => {
    cms = await CmsTestKit.start();
    tag = cms.tag;
    const { prisma } = cms.kit;
    const user = await cms.kit.createUser({ role: 'ADMIN' });
    actor = { id: user.id, name: (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).name };
    const event = await cms.event('PUBLISHED');
    eventSlug = event.slug;

    // Articles 1..5: 2..4 share createdAt (tie). 1 and 5 are public; 1 is linked to the event, 3 has a category.
    const articleRows = [[1, T0, 'PUBLISHED'], [2, T1, 'DRAFT'], [3, T1, 'DRAFT'], [4, T1, 'DRAFT'], [5, T2, 'PUBLISHED']] as const;
    for (const [n, createdAt, status] of rev(articleRows)) {
      await prisma.article.create({ data: { id: uid(n), slug: `art-${tag}-${n}`, title: `Art ${tag} ${n}`, body: '<p>x</p>', status, createdAt, publishedAt: status === 'PUBLISHED' ? new Date(PAST.getTime() + n) : null, category: n === 3 ? 'cat-x' : null } });
      cms.ids.articles.push(uid(n));
    }
    await prisma.articleEvent.create({ data: { articleId: uid(1), eventId: event.id } });

    // Videos 1..4: 2,3 tie; 1 and 4 public; 4 linked to the event.
    for (const [n, createdAt, status] of rev([[1, T0, 'PUBLISHED'], [2, T1, 'DRAFT'], [3, T1, 'DRAFT'], [4, T2, 'PUBLISHED']] as const)) {
      await prisma.video.create({ data: { id: uid(n), slug: `vid-${tag}-${n}`, title: `Vid ${tag} ${n}`, url: 'https://youtu.be/Abcdef_1234', provider: 'youtube', embedId: 'Abcdef_1234', status, createdAt, publishedAt: status === 'PUBLISHED' ? new Date(PAST.getTime() + n) : null, eventId: n === 4 ? event.id : null } });
      cms.ids.videos.push(uid(n));
    }

    // Sponsors: default order is order, name, id.
    for (const [n, name, order, isActive] of rev([[1, 'B', 5, true], [2, 'B', 5, false], [3, 'C', 1, true], [4, 'A', 9, true]] as const)) {
      await prisma.sponsor.create({ data: { id: uid(n), name: `${name} ${tag}`, order, isActive } });
      cms.ids.sponsors.push(uid(n));
    }

    // Static pages 1..4: 2,3 tie on both createdAt and updatedAt.
    for (const [n, createdAt, status] of rev([[1, T0, 'PUBLISHED'], [2, T1, 'DRAFT'], [3, T1, 'DRAFT'], [4, T2, 'PUBLISHED']] as const)) {
      await prisma.staticPage.create({ data: { id: uid(n), slug: `page-${tag}-${n}`, title: `Page ${tag} ${n}`, body: '<p>x</p>', status, createdAt, updatedAt: createdAt, footerOrder: n === 4 ? 1 : 2 } });
      cms.ids['static-pages'].push(uid(n));
    }

    // Contact messages 1..4: 1..3 tie on createdAt; 3 is READ.
    for (const [n, createdAt] of rev([[1, T1], [2, T1], [3, T1], [4, T2]] as const)) {
      const email = `p40b-${tag}-${n}@example.test`;
      cms.contactEmails.add(email);
      await prisma.contactMessage.create({ data: { id: uid(n), name: `Contact ${n}`, email, organization: n === 2 ? `Org ${tag}` : null, message: `hello ${tag}`, ipHash: `p40b-${tag}`, createdAt, status: n === 3 ? 'READ' : 'NEW' } });
    }

    // Audit rows: 1,2 tie on createdAt.
    for (const [n, createdAt, action] of rev([[1, T1, 'p40b.one'], [2, T1, 'p40b.two'], [3, T2, 'p40b.three'], [4, T0, 'other.four']] as const)) {
      await prisma.auditLog.create({ data: { id: uid(n), actorType: 'USER', actorId: actor.id, action, entity: `p40b_${tag}`, entityId: uid(n), createdAt } });
    }
  }, 90_000);

  afterAll(async () => {
    if (!cms) return;
    await cms.kit.prisma.auditLog.deleteMany({ where: { entity: `p40b_${tag}` } });
    await cms.close();
  }, 60_000);

  it('articles: filter, search, sort both ways, paging and tie order by id', async () => {
    const q = `q=${tag}`;
    expect(await idsOf(`articles?${q}&sort=createdAt:desc&pageSize=2&page=1`)).toEqual([uid(5), uid(2)]);
    expect(await idsOf(`articles?${q}&sort=createdAt:desc&pageSize=2&page=2`)).toEqual([uid(3), uid(4)]);
    expect(await idsOf(`articles?${q}&sort=createdAt:desc&pageSize=2&page=3`)).toEqual([uid(1)]);
    expect(await idsOf(`articles?${q}&sort=createdAt:asc`)).toEqual([uid(1), uid(2), uid(3), uid(4), uid(5)]);
    expect(await idsOf(`articles?${q}`)).toEqual([uid(5), uid(2), uid(3), uid(4), uid(1)]);
    expect(await idsOf(`articles?${q}&sort=title:desc`)).toEqual([uid(5), uid(4), uid(3), uid(2), uid(1)]);
    expect(await idsOf(`articles?${q}&filter[status]=PUBLISHED&sort=publishedAt:desc`)).toEqual([uid(5), uid(1)]);
    expect(await idsOf(`articles?${q}&filter[category]=cat-x`)).toEqual([uid(3)]);
    const linked = await rowsOf(`articles?${q}&filter[eventId]=${cms.eventIds[0]}`);
    expect(linked.data.map((row) => row.id)).toEqual([uid(1)]);
    expect(linked.data[0]).toHaveProperty('events.0.event.slug', eventSlug);
    const paged = await rowsOf(`articles?${q}&pageSize=2&page=2`);
    expect(paged).toMatchObject({ total: 5, page: 2, pageSize: 2 });
    expect(((await cms.get(`articles/${uid(1)}`).expect(200)).body.data.events as Array<{ eventId: string }>)[0]!.eventId).toBe(cms.eventIds[0]);
  });

  it('videos: filter, search, sort and tie order', async () => {
    const q = `q=${tag}`;
    expect(await idsOf(`videos?${q}`)).toEqual([uid(4), uid(2), uid(3), uid(1)]);
    expect(await idsOf(`videos?${q}&sort=createdAt:asc&pageSize=3`)).toEqual([uid(1), uid(2), uid(3)]);
    expect(await idsOf(`videos?${q}&sort=title:asc`)).toEqual([uid(1), uid(2), uid(3), uid(4)]);
    expect(await idsOf(`videos?${q}&filter[status]=PUBLISHED&sort=publishedAt:desc`)).toEqual([uid(4), uid(1)]);
    expect(await idsOf(`videos?${q}&filter[eventId]=${cms.eventIds[0]}`)).toEqual([uid(4)]);
    expect((await rowsOf(`videos?${q}&pageSize=1&page=2`))).toMatchObject({ total: 4, page: 2, pageSize: 1 });
  });

  it('sponsors: default order, sorts, isActive filter and paging', async () => {
    const q = `q=${tag}`;
    expect(await idsOf(`sponsors?${q}`)).toEqual([uid(3), uid(1), uid(2), uid(4)]);
    expect(await idsOf(`sponsors?${q}&sort=name:asc`)).toEqual([uid(4), uid(1), uid(2), uid(3)]);
    expect(await idsOf(`sponsors?${q}&sort=order:desc`)).toEqual([uid(4), uid(1), uid(2), uid(3)]);
    expect(await idsOf(`sponsors?${q}&filter[isActive]=false`)).toEqual([uid(2)]);
    expect(await rowsOf(`sponsors?${q}&pageSize=3&page=2`)).toMatchObject({ total: 4, data: [{ id: uid(4) }] });
  });

  it('static pages: filter, search, sort and tie order', async () => {
    const q = `q=${tag}`;
    expect(await idsOf(`static-pages?${q}&sort=createdAt:desc`)).toEqual([uid(4), uid(2), uid(3), uid(1)]);
    expect(await idsOf(`static-pages?${q}&sort=footerOrder:asc`)).toEqual([uid(4), uid(1), uid(2), uid(3)]);
    expect(await idsOf(`static-pages?${q}&sort=title:asc&pageSize=2&page=2`)).toEqual([uid(3), uid(4)]);
    expect(await idsOf(`static-pages?${q}&filter[status]=PUBLISHED&sort=updatedAt:asc`)).toEqual([uid(1), uid(4)]);
    expect(await idsOf(`static-pages?${q}`)).toEqual([uid(4), uid(2), uid(3), uid(1)]);
  });

  it('contact messages: newest first with id tiebreak, status filter, search and newCount', async () => {
    const body = await rowsOf(`contact-messages?q=${tag}`);
    expect(body.data.map((row) => row.id)).toEqual([uid(4), uid(1), uid(2), uid(3)]);
    expect(Object.keys(body.data[0]!).sort()).toEqual(['createdAt', 'email', 'id', 'message', 'name', 'organization', 'phone', 'status']);
    expect(body.total).toBe(4);
    expect((body as unknown as { newCount: number }).newCount).toBe(await cms.kit.prisma.contactMessage.count({ where: { status: 'NEW' } }));
    expect(await idsOf(`contact-messages?q=${tag}&filter[status]=READ`)).toEqual([uid(3)]);
    expect(await idsOf(`contact-messages?q=p40b-${tag}-2`)).toEqual([uid(2)]);
    expect(await idsOf(`contact-messages?q=${tag}&pageSize=2&page=2`)).toEqual([uid(2), uid(3)]);
  });

  it('audit list: filters, tie order, actor names and the from/to 400', async () => {
    const base = `audit-logs?filter[entity]=p40b_${tag}`;
    const all = await rowsOf(base);
    expect(all.data.map((row) => row.id)).toEqual([uid(3), uid(1), uid(2), uid(4)]);
    expect(all.total).toBe(4);
    expect(all.data.every((row) => (row as unknown as { actorName: string }).actorName === actor.name)).toBe(true);
    expect(await idsOf(`${base}&sort=createdAt:asc`)).toEqual([uid(4), uid(1), uid(2), uid(3)]);
    expect(await idsOf(`${base}&filter[action]=p40b.`)).toEqual([uid(3), uid(1), uid(2)]);
    expect(await idsOf(`${base}&filter[actorId]=${actor.id}&filter[from]=${T1.toISOString()}&filter[to]=${T1.toISOString()}`)).toEqual([uid(1), uid(2)]);
    expect(await idsOf(`${base}&filter[from]=${T2.toISOString()}`)).toEqual([uid(3)]);
    expect(await idsOf(`${base}&pageSize=2&page=2`)).toEqual([uid(2), uid(4)]);
    for (const field of ['from', 'to']) {
      const res = await cms.get(`${base}&filter[${field}]=not-a-date`).expect(400);
      expect(res.body.error).toMatchObject({ code: 'INVALID_QUERY' });
    }
  });

  it('public articles and videos: totals match the published rows and event filter narrows the page', async () => {
    const { prisma } = cms.kit;
    const published = { status: 'PUBLISHED' as const, publishedAt: { not: null, lte: new Date() } };
    const articles = (await cms.publicGet('articles').expect(200)).body.data;
    expect(articles.total).toBe(await prisma.article.count({ where: published }));
    expect(articles.total).toBeGreaterThanOrEqual(2);
    const byEvent = (await cms.publicGet(`articles?event=${eventSlug}`).expect(200)).body.data;
    expect(byEvent).toMatchObject({ total: 1, page: 1 });
    expect(byEvent.data.map((row: { slug: string }) => row.slug)).toEqual([`art-${tag}-1`]);
    expect(byEvent.data[0].eventSlugs).toEqual([eventSlug]);
    const videos = (await cms.publicGet('videos').expect(200)).body.data;
    expect(videos.total).toBe(await prisma.video.count({ where: published }));
    expect(videos.data.map((row: { slug: string }) => row.slug)).toEqual(expect.arrayContaining([`vid-${tag}-1`, `vid-${tag}-4`]));
    expect((await cms.publicGet(`articles/art-${tag}-1`).expect(200)).body.data).toMatchObject({ slug: `art-${tag}-1` });
    expect((await cms.publicGet(`videos/vid-${tag}-2`).expect(200)).body.data).toBeNull();
  });


  it('reads page and count from one snapshot even when a row commits between the two statements', async () => {
    const { prisma } = cms.kit;
    // Holds the transaction open between page and count so a second client can commit in the gap.
    const slowTx = new Proxy(prisma, { get: (target, key, receiver) => key === '$transaction'
      ? async (ops: never[], options?: never) => { const [page, , count] = await target.$transaction([ops[0]!, prisma.$queryRaw`SELECT pg_sleep(1)::text`, ops[1]!] as never, options) as unknown[]; return [page, count]; }
      : Reflect.get(target, key, receiver) as unknown }) as PrismaService;
    const before = await prisma.staticPage.count({ where: { title: { contains: tag } } });
    const pending = new ContentQueryService(slowTx).pages({ page: 1, pageSize: 50, filter: {}, q: tag });
    await new Promise((resolve) => setTimeout(resolve, 400));
    const late = await prisma.staticPage.create({ data: { id: uid(9), slug: `page-${tag}-late`, title: `Page ${tag} late`, body: '<p>x</p>' } });
    cms.ids['static-pages'].push(late.id);
    const result = await pending;
    expect(result.total).toBe(before);
    expect(result.data).toHaveLength(before);
    expect(result.data.map((row) => row.id)).not.toContain(late.id);
  });

  it('forbids a results operator on every admin content list and the audit list', async () => {
    for (const path of ['articles', 'videos', 'sponsors', 'static-pages', 'contact-messages', 'audit-logs']) {
      await cms.get(path, cms.operator).expect(403);
    }
  });
});
