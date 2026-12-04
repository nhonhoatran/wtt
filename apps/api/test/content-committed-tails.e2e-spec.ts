import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AuditService } from '../src/common/audit/audit.service.js';
import { PUBLIC_REFRESH_DELAYED, RevalidationEnqueueService } from '../src/modules/revalidation/revalidation-enqueue.service.js';
import { CACHE_TAGS } from '../src/modules/revalidation/cache-tags.js';
import { CmsTestKit } from './support/cms-test-kit.js';
import { openRevalidateQueue, tagsSince } from './support/revalidate-queue-probe.js';

describe('content writes: committed once, public refresh is a fail-soft tail (real Postgres + Redis)', () => {
  let cms: CmsTestKit;
  const queue = openRevalidateQueue();
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const auditCount = (action: string, entityId: string) => cms.kit.prisma.auditLog.count({ where: { action, entityId } });
  const failRefresh = () => vi.spyOn(cms.kit.app.get(RevalidationEnqueueService), 'enqueue').mockRejectedValue(new Error('redis went away'));

  beforeAll(async () => { cms = await CmsTestKit.start(); }, 90_000);
  afterAll(async () => {
    vi.restoreAllMocks();
    if (cms) {
      await cms.kit.prisma.auditLog.deleteMany({ where: { entityId: { in: [...cms.ids.sponsors, ...cms.ids.videos, 'site-wide'] } } });
      await cms.close();
    }
    await queue.close();
  }, 60_000);

  it('queues every content.write tag after commit on a successful create', async () => {
    const since = Date.now();
    const sponsor = await cms.create('sponsors', { name: `Tags ${cms.tag}` });
    await pause(100);
    const tags = await tagsSince(queue, since);
    for (const tag of CACHE_TAGS['content.write']()) expect(tags.has(tag)).toBe(true);
    expect(await auditCount('sponsor.create', sponsor.id)).toBe(1);
  });

  it('keeps a create successful with a warning when the refresh enqueue rejects, and a retry of the update adds no duplicate', async () => {
    const spy = failRefresh();
    const created = await cms.write('post', 'sponsors', { name: `Warn ${cms.tag}` }).expect(201);
    const id = created.body.data.id as string;
    cms.ids.sponsors.push(id);
    expect(created.body.warnings).toEqual([PUBLIC_REFRESH_DELAYED]);
    expect(created.body.data).toMatchObject({ id, name: `Warn ${cms.tag}` });
    const retried = await cms.write('patch', `sponsors/${id}`, { order: 4 }).expect(200);
    const again = await cms.write('patch', `sponsors/${id}`, { order: 4 }).expect(200);
    spy.mockRestore();
    expect(retried.body.warnings).toEqual([PUBLIC_REFRESH_DELAYED]);
    expect(again.body.data.order).toBe(4);
    expect(await cms.kit.prisma.sponsor.count({ where: { name: `Warn ${cms.tag}` } })).toBe(1);
    expect(await auditCount('sponsor.create', id)).toBe(1);
    expect(await auditCount('sponsor.update', id)).toBe(2);
  });

  it('keeps a delete successful with a warning when the refresh tail throws after building its tags, and the retry finds nothing to delete', async () => {
    const video = await cms.create('videos', { slug: `tail-${cms.tag}`, title: `Tail ${cms.tag}`, url: 'https://youtu.be/Abcdef_1234' });
    const spy = vi.spyOn(cms.kit.app.get(RevalidationEnqueueService), 'enqueue').mockImplementation(async (build) => { await build(); throw new Error('boom after build'); });
    const removed = await cms.write('delete', `videos/${video.id}`).expect(200);
    spy.mockRestore();
    expect(removed.body).toMatchObject({ data: { id: video.id }, warnings: [PUBLIC_REFRESH_DELAYED] });
    expect(await cms.kit.prisma.video.count({ where: { id: video.id } })).toBe(0);
    expect(await auditCount('video.delete', video.id)).toBe(1);
    await cms.write('delete', `videos/${video.id}`).expect(404);
    expect(await auditCount('video.delete', video.id)).toBe(1);
  });

  it('commits a sponsor reorder once, warns on a failed refresh, and a repeat changes and audits nothing', async () => {
    const event = await cms.event();
    const first = await cms.create('sponsors', { name: `A ${cms.tag}`, eventId: event.id, order: 0 });
    const second = await cms.create('sponsors', { name: `B ${cms.tag}`, eventId: event.id, order: 1 });
    const before = await cms.kit.prisma.auditLog.count({ where: { action: 'sponsor.reorder', entityId: event.id } });
    const spy = failRefresh();
    const body = { eventId: event.id, orderedIds: [second.id, first.id] };
    const res = await cms.write('post', 'sponsors/reorder', body).expect(201);
    const repeat = await cms.write('post', 'sponsors/reorder', body).expect(201);
    spy.mockRestore();
    expect(res.body).toMatchObject({ data: { changedIds: [second.id, first.id] }, warnings: [PUBLIC_REFRESH_DELAYED] });
    expect(repeat.body).toEqual({ data: { changedIds: [] } });
    const orders = await cms.kit.prisma.sponsor.findMany({ where: { id: { in: [first.id, second.id] } }, orderBy: { order: 'asc' }, select: { id: true } });
    expect(orders.map((row) => row.id)).toEqual([second.id, first.id]);
    expect(await cms.kit.prisma.auditLog.count({ where: { action: 'sponsor.reorder', entityId: event.id } })).toBe(before + 1);
    await cms.kit.prisma.auditLog.deleteMany({ where: { entityId: event.id } });
  });

  it('rolls back the row when the audit write fails: no refresh is queued for an uncommitted write', async () => {
    const refresh = vi.spyOn(cms.kit.app.get(RevalidationEnqueueService), 'enqueue');
    const audit = vi.spyOn(cms.kit.app.get(AuditService), 'record').mockRejectedValueOnce(new Error('audit unavailable'));
    const name = `Rollback ${cms.tag}`;
    await cms.write('post', 'sponsors', { name }).expect(500);
    audit.mockRestore();
    expect(refresh).not.toHaveBeenCalled();
    refresh.mockRestore();
    expect(await cms.kit.prisma.sponsor.count({ where: { name } })).toBe(0);
  });
});
