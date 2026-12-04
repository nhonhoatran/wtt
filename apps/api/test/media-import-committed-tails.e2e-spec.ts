import { randomUUID } from 'node:crypto';
// Loaded first: media.service reaches app.module through bootstrap-app, so the app graph must start from the test kit.
import { AuthTestKit } from './support/auth-test-kit.js';
import type { ObjectStorage } from '@kamito/shared/object-storage';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AuditService } from '../src/common/audit/audit.service.js';
import { CommittedWriteRunner } from '../src/common/write/committed-write-runner.js';
import { ImportQueue } from '../src/modules/imports/import-queue.js';
import { ImportsService } from '../src/modules/imports/imports.service.js';
import { MediaQueue } from '../src/modules/media/media-queue.js';
import { CACHE_TAGS } from '../src/modules/revalidation/cache-tags.js';
import { PUBLIC_REFRESH_DELAYED } from '../src/modules/revalidation/revalidation-enqueue.service.js';
import { OBJECT_STORAGE } from '../src/modules/storage/object-storage.provider.js';
import { buildXlsx, cleanupImportData, createImportEvent, storeJob, type ImportEventFixture } from './support/import-test-kit.js';
import { deleteMedia, mediaQueue, noisyJpeg, useTempUploadDir } from './support/media-test-kit.js';
import { openRevalidateQueue, removeOwn, tagsSince } from './support/revalidate-queue-probe.js';

const MEDIA = '/api/v1/admin/media';
const IMPORTS = '/api/v1/admin/imports';
/** Nothing listens on port 1: stands in for a Redis outage without touching the shared server. */
const DEAD_ENV = { REDIS_URL: 'redis://127.0.0.1:1', QUEUE_PREFIX: 'kamito-tt:test' } as never;
const FAIL_FAST_MS = 3_000;

describe('media and import writes: committed once, queue tails bounded and reverted (real Postgres + Redis)', () => {
  let kit: AuthTestKit;
  let upload: Awaited<ReturnType<typeof useTempUploadDir>>;
  let admin: string;
  let adminId: string;
  let fixture: ImportEventFixture;
  let storage: ObjectStorage;
  const tag = `T${randomUUID().slice(0, 6)}`;
  const startedAt = Date.now();
  const revalidateQueue = openRevalidateQueue();
  const deadImport = new ImportQueue(DEAD_ENV);
  const probe = mediaQueue();
  const mediaIds: string[] = [];
  const audits = (entityId: string) => kit.prisma.auditLog.findMany({ where: { entityId }, select: { action: true }, orderBy: { createdAt: 'asc' } }).then((rows) => rows.map((row) => row.action));
  const swapQueue = (service: object, queue: object) => {
    const holder = service as { queue: object };
    const original = holder.queue;
    holder.queue = queue;
    return () => void (holder.queue = original);
  };
  const uploaded = async () => {
    const created = await kit.write('post', `${MEDIA}/intents`, admin, { purpose: 'tier-logo', contentType: 'image/jpeg', size: 20_000 }).expect(201);
    const id = created.body.data.mediaId as string;
    mediaIds.push(id);
    await kit.http.put(`${MEDIA}/${id}/content`).set('Origin', kit.origin).set('Cookie', admin).set('Content-Type', 'image/jpeg').send(await noisyJpeg(64, 64)).expect(200);
    return id;
  };
  const importJob = async (status: 'FAILED' | 'VALIDATED') => {
    const id = await storeJob(kit.prisma, storage, { eventId: fixture.eventId, createdById: adminId, bytes: await buildXlsx([]) });
    await kit.prisma.importJob.update({ where: { id }, data: { status } });
    return id;
  };

  beforeAll(async () => {
    upload = await useTempUploadDir();
    kit = await AuthTestKit.start();
    const user = await kit.createUser({ role: 'ADMIN' });
    adminId = user.id;
    admin = await kit.signIn(user);
    storage = kit.app.get<ObjectStorage>(OBJECT_STORAGE);
    fixture = await createImportEvent(kit, admin, tag);
  }, 90_000);
  afterAll(async () => {
    vi.restoreAllMocks();
    await Promise.allSettled([deadImport.onModuleDestroy()]);
    for (const id of mediaIds) await (await probe.getJob(`media-${id}`))?.remove().catch(() => undefined);
    await probe.close();
    await kit.prisma.auditLog.deleteMany({ where: { entityId: { in: mediaIds } } });
    await deleteMedia(kit.prisma, mediaIds);
    await cleanupImportData(kit.prisma, [fixture.eventId], tag);
    await removeOwn(revalidateQueue, startedAt, tag);
    await revalidateQueue.close();
    await kit.close();
    await upload.cleanup();
  }, 60_000);

  it('media update: view comes from the transaction, tags queue after commit, a failing tag builder only adds a warning', async () => {
    const id = await uploaded();
    const since = Date.now();
    const ok = await kit.write('patch', `${MEDIA}/${id}`, admin, { altText: `Alt ${tag}` }).expect(200);
    expect(ok.body.data).toMatchObject({ id, altText: `Alt ${tag}` });
    expect(ok.body.warnings).toBeUndefined();
    await new Promise((resolve) => setTimeout(resolve, 100));
    const tags = await tagsSince(revalidateQueue, since);
    for (const expected of CACHE_TAGS['media.update']({ eventSlugs: [] })) expect(tags.has(expected)).toBe(true);

    const spy = vi.spyOn(kit.prisma.event, 'findMany').mockRejectedValueOnce(new Error('event lookup failed'));
    const warned = await kit.write('patch', `${MEDIA}/${id}`, admin, { altText: `Alt2 ${tag}` }).expect(200);
    spy.mockRestore();
    expect(warned.body).toMatchObject({ data: { id, altText: `Alt2 ${tag}` }, warnings: [PUBLIC_REFRESH_DELAYED] });
    expect((await kit.prisma.mediaAsset.findUniqueOrThrow({ where: { id } })).altText).toBe(`Alt2 ${tag}`);
    expect((await audits(id)).filter((action) => action === 'media.update')).toHaveLength(2);
  });

  it('media update: a failing runner tail leaves the committed write successful', async () => {
    const id = await uploaded();
    const spy = vi.spyOn(kit.app.get(CommittedWriteRunner)['revalidation' as never] as { enqueue: () => Promise<string[]> }, 'enqueue').mockRejectedValue(new Error('redis went away'));
    const res = await kit.write('patch', `${MEDIA}/${id}`, admin, { altText: `Tail ${tag}` }).expect(200);
    spy.mockRestore();
    expect(res.body.warnings).toEqual([PUBLIC_REFRESH_DELAYED]);
    expect((await kit.prisma.mediaAsset.findUniqueOrThrow({ where: { id } })).altText).toBe(`Tail ${tag}`);
  });

  it('media complete: audits with the status move, and a repeat is a 409 with no second audit', async () => {
    const id = await uploaded();
    const res = await kit.write('post', `${MEDIA}/${id}/complete`, admin).expect(200);
    expect(res.body.data.status).toBe('PROCESSING');
    expect(await probe.getJob(`media-${id}`)).toBeTruthy();
    const again = await kit.write('post', `${MEDIA}/${id}/complete`, admin).expect(409);
    expect(again.body.error.code).toBe('NOT_AWAITING_UPLOAD');
    expect((await audits(id)).filter((action) => action === 'media.complete')).toHaveLength(1);
  });

  it('media complete: a hanging BullMQ add hits the 2 s enqueue timeout, returns 503 within 3 s, restores the status and audits both steps', async () => {
    const id = await uploaded();
    const spy = vi.spyOn(kit.app.get(MediaQueue)['queue' as never] as { add: () => Promise<unknown> }, 'add').mockReturnValue(new Promise(() => undefined));
    try {
      const started = Date.now();
      const res = await kit.write('post', `${MEDIA}/${id}/complete`, admin).expect(503);
      expect(Date.now() - started).toBeLessThan(FAIL_FAST_MS);
      expect(res.body.error.code).toBe('QUEUE_UNAVAILABLE');
    } finally {
      spy.mockRestore();
    }
    expect((await kit.prisma.mediaAsset.findUniqueOrThrow({ where: { id } })).status).toBe('AWAITING_UPLOAD');
    expect(await audits(id)).toEqual(expect.arrayContaining(['media.complete', 'media.complete.revert']));
    const retry = await kit.write('post', `${MEDIA}/${id}/complete`, admin).expect(200);
    expect(retry.body.data.status).toBe('PROCESSING');
  });

  it('media complete: a failing revert audit is logged and the client still gets 503', async () => {
    const id = await uploaded();
    const queue = vi.spyOn(kit.app.get(MediaQueue)['queue' as never] as { add: () => Promise<unknown> }, 'add').mockRejectedValue(new Error('queue rejected'));
    const record = kit.app.get(AuditService).record.bind(kit.app.get(AuditService));
    const audit = vi.spyOn(kit.app.get(AuditService), 'record').mockImplementation(async (entry, tx) => {
      if (entry.action === 'media.complete.revert') throw new Error('audit unavailable');
      return record(entry, tx);
    });
    try {
      const res = await kit.write('post', `${MEDIA}/${id}/complete`, admin).expect(503);
      expect(res.body.error.code).toBe('QUEUE_UNAVAILABLE');
    } finally {
      audit.mockRestore();
      queue.mockRestore();
    }
    // The audited revert rolled back as a whole; the stuck row is left to the cleanup sweep.
    expect((await kit.prisma.mediaAsset.findUniqueOrThrow({ where: { id } })).status).toBe('PROCESSING');
    expect(await audits(id)).not.toContain('media.complete.revert');
  });

  it('import revalidate: an audit failure rolls the status move back, so the job is not stuck in VALIDATING', async () => {
    const id = await importJob('FAILED');
    const before = await kit.prisma.importJob.findUniqueOrThrow({ where: { id } });
    const audit = vi.spyOn(kit.app.get(AuditService), 'record').mockRejectedValueOnce(new Error('audit unavailable'));
    try {
      await kit.write('post', `${IMPORTS}/${id}/validate`, admin).expect(500);
    } finally {
      audit.mockRestore();
    }
    const after = await kit.prisma.importJob.findUniqueOrThrow({ where: { id } });
    expect({ status: after.status, attemptNo: after.attemptNo }).toEqual({ status: 'FAILED', attemptNo: before.attemptNo });
  });

  it.each([
    ['revalidate', 'FAILED', 'validate', {}],
    ['commit', 'VALIDATED', 'commit', { overrideReason: 'queue outage rehearsal' }],
  ] as const)('import %s with Redis down: bounded 503 QUEUE_UNAVAILABLE and the job returns to %s', async (_label, status, route, body) => {
    const id = await importJob(status);
    const restore = swapQueue(kit.app.get(ImportsService), deadImport);
    try {
      const started = Date.now();
      const res = await kit.write('post', `${IMPORTS}/${id}/${route}`, admin, body).expect(503);
      expect(Date.now() - started).toBeLessThan(FAIL_FAST_MS);
      expect(res.body.error.code).toBe('QUEUE_UNAVAILABLE');
    } finally {
      restore();
    }
    expect((await kit.prisma.importJob.findUniqueOrThrow({ where: { id } })).status).toBe(status);
  });
});
