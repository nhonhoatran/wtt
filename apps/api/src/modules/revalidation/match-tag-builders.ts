import { publicCacheTags as t } from '@kamito/shared';
import type { MatchTagContext, ScheduleTagContext } from './cache-tag-contexts.js';

// Builders of the schedule and match-lifecycle tag sets; split out of cache-tags.ts to keep that map under the file-size limit.

export const scheduleTags = (c: ScheduleTagContext) => [
  t.event(c.eventSlug),
  t.schedule(c.eventSlug),
  ...(c.subEventCodes ?? []).flatMap((code) => [t.draw(c.eventSlug, code), t.groups(c.eventSlug, code)]),
  ...(c.matchNos ?? []).map((no) => t.match(c.eventSlug, no)),
  ...(c.playerSlugs ?? []).map(t.player),
];


export const matchTags = (c: MatchTagContext) => [
  t.event(c.eventSlug),
  t.schedule(c.eventSlug),
  t.draw(c.eventSlug, c.subEventCode),
  ...(c.isGroupMatch ? [t.groups(c.eventSlug, c.subEventCode)] : []),
  ...c.matchNos.map((no) => t.match(c.eventSlug, no)),
];

/**
 * Start, un-start and save-progress change the live card, bracket, schedule and strip but never the OFFICIAL-only event header,
 * so `event-<slug>` stays warm during play. One builder keeps saveProgress a superset of start.
 */
export const matchLifecycleTags = (c: MatchTagContext) => [...matchTags(c).filter((tag) => tag !== t.event(c.eventSlug)), t.resultsStrip(), ...c.playerSlugs.map(t.player)];

export const matchResultTags = (c: MatchTagContext) => [...matchTags(c), t.resultsStrip(), ...c.playerSlugs.map(t.player)];

