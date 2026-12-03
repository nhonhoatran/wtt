import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { RequestMethod } from '@nestjs/common';
import { ModulesContainer } from '@nestjs/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CACHE_TAGS, PUBLIC_TEAM_PAGE_TAGS } from '../src/modules/revalidation/cache-tags.js';
import { loadTeamTagContext } from '../src/modules/revalidation/public-tag-context.js';
import { ROUTE_TAG_RULES } from '../src/modules/revalidation/route-tag-coverage.js';
import { AuthTestKit } from './support/auth-test-kit.js';
import { cleanupTeamWorlds, teamSubEvent, teamTie, type TeamWorld } from './support/team-fixtures.js';

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const SRC = join(import.meta.dirname, '../src');
const SKIP_SOURCE = new Set(['cache-tags.ts', 'route-tag-coverage.ts']);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return name.endsWith('.ts') && !name.endsWith('.test.ts') && !SKIP_SOURCE.has(name) ? [path] : [];
  });
}

describe('every admin write route is accounted for in the public cache tag map', () => {
  let kit: AuthTestKit;
  let routes: string[];

  beforeAll(async () => {
    kit = await AuthTestKit.start();
    routes = [];
    for (const moduleRef of kit.app.get(ModulesContainer).values()) {
      for (const wrapper of moduleRef.controllers.values()) {
        const controller = wrapper.metatype as (new () => object) | null;
        if (!controller) continue;
        const base = Reflect.getMetadata('path', controller) as string;
        for (const name of Object.getOwnPropertyNames(controller.prototype)) {
          const handler = (controller.prototype as Record<string, unknown>)[name];
          if (name === 'constructor' || typeof handler !== 'function') continue;
          const method = Reflect.getMetadata('method', handler) as number | undefined;
          if (method === undefined || !WRITE_METHODS.has(RequestMethod[method]!)) continue;
          const path = `/${[base, Reflect.getMetadata('path', handler) as string].join('/').replace(/\/+/g, '/').replace(/^\/|\/$/g, '')}`;
          if (path.startsWith('/admin/')) routes.push(`${RequestMethod[method]} ${path}`);
        }
      }
    }
  });

  afterAll(async () => {
    await kit.close();
  });

  it('finds the admin write routes', () => {
    expect(routes.length).toBeGreaterThan(50);
  });

  it('has a rule for every route and no rule for a route that is gone', () => {
    expect(routes.filter((route) => !(route in ROUTE_TAG_RULES))).toEqual([]);
    expect(Object.keys(ROUTE_TAG_RULES).filter((route) => !routes.includes(route))).toEqual([]);
  });

  it('only names mutations that exist and that some source file really enqueues', () => {
    const sources = sourceFiles(SRC).map((file) => readFileSync(file, 'utf8')).join('\n');
    const mutations = new Set(Object.values(ROUTE_TAG_RULES).flatMap((rule) => ('tags' in rule ? rule.tags : [])));
    for (const mutation of mutations) {
      expect(mutation in CACHE_TAGS, `${mutation} missing from CACHE_TAGS`).toBe(true);
      expect(sources.includes(`'${mutation}'`), `no source enqueues ${mutation}`).toBe(true);
    }
  });

  it('gives every exemption a reason', () => {
    for (const [route, rule] of Object.entries(ROUTE_TAG_RULES)) {
      if ('none' in rule) expect(rule.none.length, route).toBeGreaterThan(5);
    }
  });
});

describe('public team page (GET /public/events/:slug/teams/:teamSlug) tags', () => {
  const eventSlug = 'ev';
  const page = PUBLIC_TEAM_PAGE_TAGS(eventSlug);
  const match = { eventSlug, subEventCode: 'MT', matchNos: [1], isGroupMatch: false, playerSlugs: [] };
  const entry = { eventSlug, subEventCodes: ['MT'], playerSlugs: [] };
  const draw = { eventSlug, subEventCode: 'MT', hasGroups: false };
  const event = { eventSlugs: [eventSlug], subEventCodes: ['MT'] };
  const player = { playerSlugs: ['p'], events: [{ eventSlug, subEventCodes: ['MT'], matchNos: [1] }] };
  /** Every mutation that can change a team page: tie progress and results, team entries and names, members' names, draws, schedule, visibility. */
  const writers: [string, string[]][] = [
    ...(['match.start', 'match.unStart', 'match.saveProgress', 'match.confirm', 'match.amend', 'match.reopen'] as const).map((m): [string, string[]] => [m, CACHE_TAGS[m](match)]),
    ...(['entry.create', 'entry.update', 'entry.bulk'] as const).map((m): [string, string[]] => [m, CACHE_TAGS[m](entry)]),
    ...(['draw.publish', 'draw.unpublish', 'draw.postPublishEdit', 'draw.placeQualifiers'] as const).map((m): [string, string[]] => [m, CACHE_TAGS[m](draw)]),
    ...(['event.update', 'event.publish', 'event.unpublish', 'event.cancel', 'event.refresh'] as const).map((m): [string, string[]] => [m, CACHE_TAGS[m](event)]),
    ['schedule.update', CACHE_TAGS['schedule.update']({ eventSlug })],
    ['subEvent.update', CACHE_TAGS['subEvent.update']({ eventSlug, subEventCodes: ['MT'] })],
    ['player.update', CACHE_TAGS['player.update'](player)],
    ['player.merge', CACHE_TAGS['player.merge'](player)],
    ['team.update', CACHE_TAGS['team.update']({ eventSlug, subEventCode: 'MT', matchNos: [1] })],
  ];

  it('uses the event and schedule tags only (no team tag)', () => {
    expect(page).toEqual(['event-ev', 'schedule-ev']);
  });

  it('is invalidated by every mutation that changes it', () => {
    for (const [mutation, tags] of writers) expect(tags.some((tag) => page.includes(tag)), mutation).toBe(true);
  });
});

describe('team.update (team rename) tags and context (real Postgres)', () => {
  let kit: AuthTestKit;
  let world: TeamWorld | undefined;

  beforeAll(async () => {
    kit = await AuthTestKit.start();
  });

  afterAll(async () => {
    if (world) await cleanupTeamWorlds(kit, [world]);
    await kit.close();
  }, 120_000);

  it('refreshes every page that prints the team name: event, draw, groups, schedule, its ties and the results strip', () => {
    expect(CACHE_TAGS['team.update']({ eventSlug: 'ev', subEventCode: 'MT', matchNos: [3, 7] }).sort()).toEqual(
      ['event-ev', 'draw-ev-MT', 'groups-ev-MT', 'schedule-ev', 'match-ev-3', 'match-ev-7', 'results-strip'].sort(),
    );
  });

  it('loads the event, sub-event and public ties of a team entry', async () => {
    const cookie = await kit.signIn(await kit.createUser({ role: 'ADMIN' }));
    world = await teamSubEvent(kit, 'FIVE_SINGLES');
    const { match, teams } = await teamTie(kit, cookie, world, 3);
    const subEvent = await kit.prisma.subEvent.findUniqueOrThrow({ where: { id: world.subEventId }, include: { event: true } });
    expect(await loadTeamTagContext(kit.prisma, teams[0]!.entryId)).toEqual({ eventSlug: subEvent.event.slug, subEventCode: subEvent.code, matchNos: [match.matchNo] });
  }, 120_000);
});