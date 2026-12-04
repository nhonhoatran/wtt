import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthTestKit } from './support/auth-test-kit.js';
import { ImportsService } from '../src/modules/imports/imports.service.js';
import { ImportQueue } from '../src/modules/imports/import-queue.js';
import { MediaQueue } from '../src/modules/media/media-queue.js';
import { MediaService } from '../src/modules/media/media.service.js';
import { buildXlsx, cleanupImportData, createImportEvent, type ImportEventFixture } from './support/import-test-kit.js';
import { deleteMedia, noisyJpeg, useTempUploadDir } from './support/media-test-kit.js';

const IMPORTS = '/api/v1/admin/imports';
const MEDIA = '/api/v1/admin/media';
/** Nothing listens on port 1: stands in for a Redis outage without touching the shared server. */
const DEAD_ENV = { REDIS_URL: 'redis://127.0.0.1:1', QUEUE_PREFIX: 'kamito-tt:test' } as never;
const FAIL_FAST_MS = 3_000;

describe('import and media start with Redis down: 503 QUEUE_UNAVAILABLE and status reverted (real Postgres)', () => {
  let kit: AuthTestKit;
  let upload: Awaited<ReturnType<typeof useTempUploadDir>>;
  let admin: string;
  let fixture: ImportEventFixture;
  const tag = `D${randomUUID().slice(0, 6)}`;
  const deadImport = new ImportQueue(DEAD_ENV);
  const deadMedia = new MediaQueue(DEAD_ENV);
  const mediaIds: string[] = [];
  const swapQueue = (service: object, queue: object) => {
    const holder = service as { queue: object };
    const original = holder.queue;
    holder.queue = queue;
    return () => void (holder.queue = original);
  };

  beforeAll(async () => {
    upload = await useTempUploadDir();
    kit = await AuthTestKit.start();
    admin = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    fixture = await createImportEvent(kit, admin, tag);
  });
  afterAll(async () => {
    await Promise.allSettled([deadImport.onModuleDestroy(), deadMedia.onModuleDestroy()]);
    await deleteMedia(kit.prisma, mediaIds);
    await cleanupImportData(kit.prisma, [fixture.eventId], tag);
    await kit.close();
    await upload.cleanup();
  });

  it('import: uploaded returns 503 QUEUE_UNAVAILABLE within 3 s and the job goes back to AWAITING_UPLOAD', async () => {
    const bytes = await buildXlsx([]);
    const created = await kit.write('post', IMPORTS, admin, { eventId: fixture.eventId, fileName: 'down.xlsx', fileSize: bytes.length }).expect(201);
    const id = created.body.data.id as string;
    await kit.http
      .put(`${IMPORTS}/${id}/file`)
      .set('Origin', kit.origin)
      .set('Cookie', admin)
      .set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .send(bytes)
      .expect(200);

    const restore = swapQueue(kit.app.get(ImportsService), deadImport);
    try {
      const started = Date.now();
      const res = await kit.write('post', `${IMPORTS}/${id}/uploaded`, admin).expect(503);
      expect(Date.now() - started).toBeLessThan(FAIL_FAST_MS);
      expect(res.body.error.code).toBe('QUEUE_UNAVAILABLE');
    } finally {
      restore();
    }
    expect((await kit.prisma.importJob.findUniqueOrThrow({ where: { id } })).status).toBe('AWAITING_UPLOAD');
  });

  it('media: complete returns 503 QUEUE_UNAVAILABLE within 3 s and the asset goes back to AWAITING_UPLOAD', async () => {
    const created = await kit.write('post', `${MEDIA}/intents`, admin, { purpose: 'tier-logo', contentType: 'image/jpeg', size: 20_000 }).expect(201);
    const id = created.body.data.mediaId as string;
    mediaIds.push(id);
    await kit.http.put(`${MEDIA}/${id}/content`).set('Origin', kit.origin).set('Cookie', admin).set('Content-Type', 'image/jpeg').send(await noisyJpeg(64, 64)).expect(200);

    const restore = swapQueue(kit.app.get(MediaService), deadMedia);
    try {
      const started = Date.now();
      const res = await kit.write('post', `${MEDIA}/${id}/complete`, admin).expect(503);
      expect(Date.now() - started).toBeLessThan(FAIL_FAST_MS);
      expect(res.body.error.code).toBe('QUEUE_UNAVAILABLE');
    } finally {
      restore();
    }
    expect((await kit.prisma.mediaAsset.findUniqueOrThrow({ where: { id } })).status).toBe('AWAITING_UPLOAD');
    const actions = (await kit.prisma.auditLog.findMany({ where: { entityId: id }, select: { action: true } })).map((row) => row.action);
    expect(actions).toEqual(expect.arrayContaining(['media.complete', 'media.complete.revert']));
  });
});
