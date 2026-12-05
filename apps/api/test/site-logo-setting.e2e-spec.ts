import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { publicSiteDisplaySettings } from '@kamito/shared';
import { AuthTestKit } from './support/auth-test-kit.js';
import { deleteMedia } from './support/media-test-kit.js';
import { publicGet } from './support/public-api-kit.js';

const KEY = publicSiteDisplaySettings.logoMediaId.key;
const SETTING = `/api/v1/admin/settings/${KEY}`;

describe('site.logoMediaId setting and /site logo (real Postgres)', () => {
  let kit: AuthTestKit;
  let cookie: string;
  let adminId: string;
  const mediaIds: string[] = [];

  const asset = async (status: 'READY' | 'PROCESSING', purpose = 'site-logo') => {
    const id = randomUUID();
    const row = await kit.prisma.mediaAsset.create({
      data: {
        id,
        purpose,
        incomingKey: `incoming/${purpose}/${id}`,
        declaredMime: 'image/png',
        declaredSize: 1000,
        status,
        createdById: adminId,
        expiresAt: new Date(Date.now() + 60_000),
        altText: 'Logo VTTF',
        variants: status === 'READY' ? [{ width: 320, height: 80, key: `public/site-logo/2026/${id}-320.webp` }] : undefined,
      },
    });
    mediaIds.push(row.id);
    return row.id;
  };
  const logo = async () => (await publicGet(kit, process.env.SSR_INTERNAL_SECRET!, 'site').expect(200)).body.data.display.logo;

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    const admin = await kit.createUser({ role: 'ADMIN' });
    adminId = admin.id;
    cookie = await kit.signIn(admin);
  }, 120_000);

  afterAll(async () => {
    if (!kit) return;
    try {
      await kit.write('delete', SETTING, cookie);
      await deleteMedia(kit.prisma, mediaIds);
    } finally {
      await kit.close();
    }
  });

  it('accepts a READY media id and serves it as display.logo', async () => {
    const id = await asset('READY');
    await kit.write('put', SETTING, cookie, { value: id }).expect(200);
    const served = await logo();
    expect(served).toMatchObject({ width: 320, height: 80, alt: 'Logo VTTF' });
    expect(served.url).toContain(`${id}-320.webp`);
  });

  it('refuses a media id that is still processing or unknown (422 on value)', async () => {
    for (const value of [await asset('PROCESSING'), randomUUID()]) {
      const res = await kit.write('put', SETTING, cookie, { value }).expect(422);
      expect(res.body.error.fields).toHaveProperty('value');
    }
  });

  it('refuses READY media that was uploaded for another purpose', async () => {
    const res = await kit.write('put', SETTING, cookie, { value: await asset('READY', 'tier-logo') }).expect(422);
    expect(res.body.error.fields).toHaveProperty('value');
  });

  it('clears the logo with null and falls back to null when the media is no longer READY', async () => {
    await kit.write('put', SETTING, cookie, { value: await asset('READY') }).expect(200);
    await kit.write('put', SETTING, cookie, { value: null }).expect(200);
    expect(await logo()).toBeNull();

    const id = await asset('READY');
    await kit.write('put', SETTING, cookie, { value: id }).expect(200);
    await kit.prisma.mediaAsset.update({ where: { id }, data: { status: 'FAILED' } });
    expect(await logo()).toBeNull();
  });

  it('accepts a media intent with the site-logo purpose', async () => {
    const res = await kit.write('post', '/api/v1/admin/media/intents', cookie, { purpose: 'site-logo', contentType: 'image/png', size: 2000 }).expect(201);
    mediaIds.push(res.body.data.mediaId);
  });
});
