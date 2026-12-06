import { stripDiacritics } from '@kamito/shared';
import type { GroupRecord } from './draw-types';

export interface SameClubConflict {
  groupId: string;
  groupCode: string;
  /** What the entries share: the unit name when they carry a unit, else the club as written on the first entry. */
  club: string;
  /** `unit` when the entries share a registered unit (Entry.unit), `club` when they share a club name. */
  by: 'unit' | 'club';
  entries: { id: string; name: string }[];
}

const clubKey = (club: string) => stripDiacritics(club).trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Groups holding two or more different entries from the same unit or club; blank clubs are ignored.
 * An entry with a registered unit is compared by that unit; an entry without one by the clubs of its players.
 */
export function findSameClubGroups(groups: GroupRecord[]): SameClubConflict[] {
  const conflicts: SameClubConflict[] = [];
  for (const group of groups) {
    const byKey = new Map<string, SameClubConflict>();
    for (const { entry } of group.members) {
      const shared: { key: string; label: string; by: 'unit' | 'club' }[] = [];
      if (entry.unit) {
        shared.push({ key: `unit:${entry.unit.id}`, label: entry.unit.name, by: 'unit' });
      } else {
        for (const player of entry.players) {
          const key = player.club ? clubKey(player.club) : '';
          if (key) shared.push({ key: `club:${key}`, label: player.club!.trim(), by: 'club' });
        }
      }
      const seenInEntry = new Set<string>();
      for (const { key, label, by } of shared) {
        if (seenInEntry.has(key)) continue;
        seenInEntry.add(key);
        const found = byKey.get(key) ?? { groupId: group.id, groupCode: group.code, club: label, by, entries: [] };
        found.entries.push({ id: entry.id, name: entry.displayName });
        byKey.set(key, found);
      }
    }
    conflicts.push(...[...byKey.values()].filter((item) => item.entries.length > 1));
  }
  return conflicts;
}

export function sameClubSummary(conflicts: SameClubConflict[]): string {
  return conflicts.map((item) => `Bảng ${item.groupCode} có ${item.entries.length} VĐV cùng ${item.by === 'unit' ? 'đơn vị' : 'CLB'} (${item.club})`).join('; ');
}

/** Tag text for flagged entries; `hasUnit` per entry says whether it was compared by unit (true) or by club (false). */
export function conflictTagLabel(hasUnit: boolean[]): string {
  if (hasUnit.length > 0 && hasUnit.every(Boolean)) return 'Trùng đơn vị';
  if (hasUnit.some(Boolean)) return 'Trùng đơn vị / CLB';
  return 'Trùng CLB';
}
