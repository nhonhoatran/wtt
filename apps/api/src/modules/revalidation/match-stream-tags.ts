import { publicCacheTags as t } from '@kamito/shared';
import type { MatchTagContext } from './cache-tag-contexts.js';

/** Stream link: the match card shows the icon on event, schedule, draw, group, match and player pages; no results strip. */
export const matchStreamTags = (c: MatchTagContext) => [
  t.event(c.eventSlug),
  t.schedule(c.eventSlug),
  t.draw(c.eventSlug, c.subEventCode),
  ...(c.isGroupMatch ? [t.groups(c.eventSlug, c.subEventCode)] : []),
  ...c.matchNos.map((no) => t.match(c.eventSlug, no)),
  ...c.playerSlugs.map(t.player),
];
