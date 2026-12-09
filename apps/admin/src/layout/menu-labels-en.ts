import type { UserRoleName } from '@kamito/shared';
import type { AdminLocale } from '../i18n/admin-locale-store.ts';
import type { MenuGroupDef } from './menu-groups.ts';

/** English menu labels by `key` of a group or an item in `MENU_GROUPS`. A key without an entry keeps its Vietnamese label. */
export const MENU_LABELS_EN = {
  groups: {
    tournaments: 'Tournaments',
    players: 'Players',
    rankings: 'Rankings',
    content: 'Content',
    sponsors: 'Sponsors',
    config: 'Configuration',
    users: 'Users',
  } as Readonly<Record<string, string>>,
  items: {
    events: 'Tournaments',
    'event-types': 'Tournament types',
    venues: 'Venues & tables',
    results: 'Score entry',
    players: 'Players',
    'player-claims': 'Player link requests',
    memberships: 'Membership',
    pairs: 'Pairs',
    imports: 'Import history',
    rankings: 'Rankings',
    'ranking-rules': 'Points rules',
    'ranking-points': 'Points ledger',
    'ranking-snapshots': 'Snapshots',
    articles: 'News',
    videos: 'Videos',
    'static-pages': 'Static pages',
    'contact-messages': 'Contact inbox',
    sponsors: 'Sponsors',
    'ranking-lists': 'Ranking lists',
    tiers: 'Tournament tiers',
    units: 'Units (delegations/clubs)',
    disciplines: 'Standard events',
    categories: 'Age / skill categories',
    'match-formats': 'Match formats',
    'group-scoring-rules': 'Group stage rules',
    settings: 'System settings',
    queues: 'Job queues',
    users: 'Staff accounts',
    'audit-logs': 'Audit log',
  } as Readonly<Record<string, string>>,
};

export const ROLE_LABELS_EN: Record<UserRoleName, string> = {
  ADMIN: 'Administrator',
  RESULTS_OPERATOR: 'Results operator',
  UMPIRE: 'Umpire',
  CHIEF_REFEREE: 'Referee',
};

export const SHELL_LABELS_EN = {
  root: 'Home',
  overview: 'Overview',
  actions: { create: 'Create', edit: 'Edit' } as Record<string, string>,
};

/** Vietnamese is the menu as defined (same object back); English swaps only the `label`s. */
export function localizeMenuGroups(groups: MenuGroupDef[], locale: AdminLocale): MenuGroupDef[] {
  if (locale === 'vi') return groups;
  return groups.map((group) => ({
    ...group,
    label: MENU_LABELS_EN.groups[group.key] ?? group.label,
    items: group.items.map((item) => ({ ...item, label: MENU_LABELS_EN.items[item.key] ?? item.label })),
  }));
}
