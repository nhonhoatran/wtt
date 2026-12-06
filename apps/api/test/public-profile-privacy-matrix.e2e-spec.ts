import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { publicPlayerSlug } from '@kamito/shared';
import { PLAYER_SELECT } from '../src/modules/public-competition/public-bracket.query.js';
import { toPlayerName } from '../src/modules/public-competition/public-bracket.serializer.js';
import { CLAIM_PLAYER_SELECT } from '../src/modules/public-account/common/public-player-brief.js';
import { toPublicClaimView, type PublicClaimRow } from '../src/modules/public-account/claims/public-claim-view.js';
import { AuthTestKit } from './support/auth-test-kit.js';
import { cleanupPublicWorld, publicGet, setupPublicWorld, type PublicWorld } from './support/public-api-kit.js';

type State = 'public' | 'private' | 'inactive' | 'merged';
const STATES: State[] = ['public', 'private', 'inactive', 'merged'];

/** Every `{ name, slug }` object in a JSON value, keyed by name. */
function slugsByName(value: unknown, out = new Map<string, string | null>()): Map<string, string | null> {
  if (Array.isArray(value)) value.forEach((v) => slugsByName(v, out));
  else if (value && typeof value === 'object') {
    const row = value as Record<string, unknown>;
    if (typeof row.name === 'string' && 'slug' in row && (typeof row.slug === 'string' || row.slug === null) && 'club' in row) out.set(row.name, row.slug as string | null);
    Object.values(row).forEach((v) => slugsByName(v, out));
  }
  return out;
}

describe('public profile privacy matrix (real Postgres)', () => {
  let kit: AuthTestKit;
  let world: PublicWorld;
  let secret: string;
  const ids = {} as Record<State, string>;
  const publicNames = {} as Record<State, string>;
  const legalNames = {} as Record<State, string>;
  const get = (path: string) => publicGet(kit, secret, path);
  const slugOf = (s: State) => publicPlayerSlug(ids[s]);

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    secret = process.env.SSR_INTERNAL_SECRET!;
    world = await setupPublicWorld(kit, await kit.signIn(await kit.createUser({ role: 'ADMIN' })));
    // MS players 0-3 take the four states; a merged player keeps isActive so only the merge decides.
    STATES.forEach((state, i) => { ids[state] = world.playerIds[i]!; });
    await kit.prisma.player.update({ where: { id: ids.private }, data: { isPublicProfile: false } });
    await kit.prisma.player.update({ where: { id: ids.inactive }, data: { isActive: false } });
    await kit.prisma.player.update({ where: { id: ids.merged }, data: { mergedIntoId: ids.public, mergedAt: new Date() } });
    for (const state of STATES) {
      const row = await kit.prisma.player.findUniqueOrThrow({ where: { id: ids[state] } });
      publicNames[state] = `Alias ${state} ${world.tag}`;
      legalNames[state] = row.fullName;
      await kit.prisma.player.update({ where: { id: ids[state] }, data: { publicDisplayName: publicNames[state] } });
    }
  }, 180_000);

  afterAll(async () => {
    if (!kit) return;
    try {
      await kit.prisma.player.updateMany({ where: { id: { in: Object.values(ids) } }, data: { mergedIntoId: null } });
      await cleanupPublicWorld(kit, world);
    } finally { await kit.close(); }
  }, 60_000);

  const expectNames = (body: unknown) => {
    const found = slugsByName(body);
    for (const state of STATES) {
      if (!found.has(publicNames[state])) continue;
      expect(found.get(publicNames[state]), `slug of ${state}`).toBe(state === 'public' ? slugOf('public') : null);
    }
    const text = JSON.stringify(body);
    for (const state of STATES) expect(text, `legal name of ${state}`).not.toContain(legalNames[state]);
    return found;
  };

  it('player list: only the public player', async () => {
    const body = (await get(`players?q=${encodeURIComponent(`Alias public ${world.tag}`)}`).expect(200)).body.data;
    const listed = body.items.map((p: { slug: string }) => p.slug);
    expect(listed).toContain(slugOf('public'));
    for (const state of ['private', 'inactive', 'merged'] as const) expect(listed, state).not.toContain(slugOf(state));
    expect(JSON.stringify(body)).not.toContain(legalNames.public);
  });

  it('profile, results and upcoming: public resolves, private/inactive are null, merged redirects to the target', async () => {
    for (const path of ['', '/results', '/upcoming']) {
      const publicBody = (await get(`players/${slugOf('public')}${path}`).expect(200)).body.data;
      expect(publicBody).not.toBeNull();
      for (const state of ['private', 'inactive'] as const) expect((await get(`players/${slugOf(state)}${path}`).expect(200)).body.data, `${state}${path}`).toBeNull();
    }
    expect((await get(`players/${slugOf('public')}`).expect(200)).body.data).toMatchObject({ slug: slugOf('public'), name: publicNames.public, nameEn: null });
    expect((await get(`players/${slugOf('merged')}`).expect(200)).body.data).toEqual({ redirectTo: slugOf('public') });
    for (const path of ['/results', '/upcoming']) expect((await get(`players/${slugOf('merged')}${path}`).expect(200)).body.data, `merged${path}`).toBeNull();
  });

  it('bracket side names, match cards and entries list: slug only for the public player', async () => {
    const reads = [`events/${world.slug}/draws/MS`, `events/${world.slug}/matches?sub=MS`, `events/${world.slug}/entries/MS`];
    const seen = new Set<State>();
    for (const path of reads) {
      const found = expectNames((await get(path).expect(200)).body.data);
      for (const state of STATES) if (found.has(publicNames[state])) seen.add(state);
    }
    // Withdrawn/BYE placements may hide some names, but the public and the three hidden states must all be exercised.
    expect([...seen].sort()).toEqual([...STATES].sort());
  });

  it('team roster and claim view use the same rule on real rows', async () => {
    for (const state of STATES) {
      const row = await kit.prisma.player.findUniqueOrThrow({ where: { id: ids[state] }, select: PLAYER_SELECT.select });
      expect(toPlayerName(row)).toMatchObject({ name: publicNames[state], nameEn: null, slug: state === 'public' ? slugOf('public') : null });
      const player = await kit.prisma.player.findUniqueOrThrow({ where: { id: ids[state] }, select: CLAIM_PLAYER_SELECT });
      const claim = { id: 'c', kind: 'EXISTING_PLAYER', status: 'APPROVED', playerId: player.id, player, proposedFullName: null, proposedGender: null, proposedBirthDate: null, proposedClub: null, decisionNote: null, reviewedAt: new Date(), createdAt: new Date() } as unknown as PublicClaimRow;
      expect(toPublicClaimView(claim).profileSlug, `claim ${state}`).toBe(state === 'public' ? slugOf('public') : null);
    }
  });
});
