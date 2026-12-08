import { createRng } from '@kamito/competition-engine';
import { sideSourceLabel } from '../event-hub/draw-labels.ts';
import type { BracketData, DrawSummary, EntryBrief, GroupsData } from '../event-hub/draw-types';

/** Draw view as the two admin draw endpoints return it; `revealScreen` is the global switch (missing in older cached payloads = off). */
/** `revealOptions` (theme, logo) comes from the same payload; older payloads without it get the light stage and no uploaded logo. */
export interface RevealOptions { theme: 'light' | 'dark'; showLogo: boolean; logo: { url: string; width: number; height: number } | null; logoStyle: 'WORDMARK' | 'TEXT' }
export type RevealSwitch = { revealScreen?: boolean; revealOptions?: RevealOptions };

export type RevealTarget = { kind: 'group'; group: string; row: number } | { kind: 'slot'; section: string; position: number };

export interface RevealBall {
  entryId: string;
  name: string;
  /** Unit name, else the clubs of the players; "Chưa có CLB" when neither exists. */
  subLine: string;
  seed: number | null;
  pinned: boolean;
  /** Index into `RevealPlan.pots`. */
  pot: number;
  target: RevealTarget;
}

export interface RevealPot {
  key: string;
  title: string;
  balls: RevealBall[];
}

export interface FixedSlot {
  section: string;
  position: number;
  /** Where the seat comes from ("BYE", "Nhất bảng A") or, when the seat is already filled, the origin shown under the name. */
  label: string;
  /** A seat filled from groups / qualifying / best-placed: fixed by the main draw, shown with its name from the start. */
  seated?: { name: string; subLine: string; seed: number | null };
}

export type RevealBoard =
  | { kind: 'groups'; groups: { code: string; rows: number }[] }
  | { kind: 'bracket'; sections: { section: string; positions: number[] }[] };

export interface RevealPlan {
  pots: RevealPot[];
  /** Every ball in reveal order. */
  steps: RevealBall[];
  /** Slots that are not lottery outcomes (BYE, qualifier, group place), shown from the start. */
  fixed: FixedSlot[];
  board: RevealBoard;
}

/** The stored result cannot be shown as a board (two balls on one slot or one entry twice): show nothing rather than a wrong board. */
export class RevealPlanError extends Error {}

export const revealOrderKey = (draw: Pick<DrawSummary, 'id' | 'version'>) => `${draw.id}:${draw.version}:reveal`;

export const targetKey = (target: RevealTarget) => (target.kind === 'group' ? `g:${target.group}:${target.row}` : `s:${target.section}:${target.position}`);

/** Where a ball lands, as spoken and shown: "vào bảng A" / "vào vị trí 5". */
export const targetText = (target: RevealTarget) => (target.kind === 'group' ? `vào bảng ${target.group}` : `vào vị trí ${target.position}`);

const clubsOf = (players: { club: string | null }[]) => [...new Set(players.map((player) => player.club?.trim()).filter(Boolean))].join(' · ');
const subLineOf = (entry: EntryBrief) => entry.unit?.name ?? (clubsOf(entry.players) || 'Chưa có CLB');

/** Upper end of the seed tier holding `seed`: 1 | 2 | 3–4 | 5–8 | 9–16 | 17–32 ... (the tiers of seed-positions.ts). */
export function knockoutSeedTier(seed: number): { lo: number; hi: number } {
  if (seed <= 2) return { lo: seed, hi: seed };
  let hi = 4;
  while (hi < seed) hi *= 2;
  return { lo: hi / 2 + 1, hi };
}

type Draft = { entry: EntryBrief; target: RevealTarget; pot: string; potTitle: string; potOrder: number };

const bySeedThenId = (a: Draft, b: Draft) => a.entry.id.localeCompare(b.entry.id);

/** Seeds first (seed 1 first), then the unseeded balls in a shuffle that depends only on the draw id and version. */
function orderInPot(items: Draft[], rngKey: string): Draft[] {
  const seeded = items.filter((item) => item.entry.seed != null).sort((a, b) => (a.entry.seed as number) - (b.entry.seed as number) || bySeedThenId(a, b));
  const rest = items.filter((item) => item.entry.seed == null).sort(bySeedThenId);
  return [...seeded, ...createRng(rngKey).shuffle(rest)];
}

function assemble(drafts: Draft[], draw: DrawSummary, fixed: FixedSlot[], board: RevealBoard): RevealPlan {
  const seenTargets = new Set<string>();
  const seenEntries = new Set<string>();
  for (const { entry, target } of drafts) {
    const key = targetKey(target);
    if (seenTargets.has(key) || seenEntries.has(entry.id)) throw new RevealPlanError(`Duplicate reveal target or entry: ${key} / ${entry.id}`);
    seenTargets.add(key);
    seenEntries.add(entry.id);
  }
  const pinned = new Set((draw.pins ?? []).map((pin) => pin.entryId));
  const potKeys = [...new Map(drafts.map((d) => [d.pot, d])).values()].sort((a, b) => a.potOrder - b.potOrder);
  const key = revealOrderKey(draw);
  const pots: RevealPot[] = potKeys.map((first, index) => {
    const items = orderInPot(drafts.filter((d) => d.pot === first.pot), `${key}:${first.pot}`);
    return {
      key: first.pot,
      title: first.potTitle,
      balls: items.map(({ entry, target }) => ({ entryId: entry.id, name: entry.displayName, subLine: subLineOf(entry), seed: entry.seed, pinned: pinned.has(entry.id), pot: index, target })),
    };
  });
  return { pots, steps: pots.flatMap((pot) => pot.balls), fixed, board };
}

/** GROUP draw: pot k = row k of every group (`GroupMember.slot`), so the board is exactly the stored members. */
export function buildGroupReveal(data: GroupsData): RevealPlan {
  const groups = [...data.groups].sort((a, b) => a.order - b.order);
  const drafts: Draft[] = groups.flatMap((group) =>
    group.members.map((member) => ({
      entry: member.entry,
      target: { kind: 'group', group: group.code, row: member.slot } as const,
      pot: `slot-${member.slot}`,
      potTitle: `Nhóm bốc ${member.slot}`,
      potOrder: member.slot,
    })),
  );
  const board: RevealBoard = { kind: 'groups', groups: groups.map((group) => ({ code: group.code, rows: Math.max(0, ...group.members.map((member) => member.slot)) })) };
  return assemble(drafts, data, [], board);
}

function seedPotOf(seed: number | null, seedCount: number): Pick<Draft, 'pot' | 'potTitle' | 'potOrder'> {
  if (seed == null || seed > seedCount) return { pot: 'unseeded', potTitle: 'Không hạt giống', potOrder: Number.MAX_SAFE_INTEGER };
  const { lo, hi } = knockoutSeedTier(seed);
  const top = Math.min(hi, seedCount);
  return { pot: `seed-${lo}`, potTitle: lo === top ? `Hạt giống số ${lo}` : `Hạt giống ${lo}–${top}`, potOrder: lo };
}

/** Waiting-slot wording the admin bracket uses: the source of the first-round match side that holds the position (bracket-layout.ts makeCell). */
function firstRoundLabels(data: BracketData): Map<string, string> {
  const labels = new Map<string, string>();
  const sections = [...new Set(data.rounds.map((round) => round.section))];
  for (const section of sections) {
    const rounds = data.rounds.filter((round) => round.section === section).sort((a, b) => a.number - b.number);
    const first = rounds[0];
    if (!first) continue;
    const matches = data.matches.filter((match) => match.roundId === first.id).sort((a, b) => a.orderInRound - b.orderInRound);
    const positions = data.positions.filter((position) => position.section === section).sort((a, b) => a.position - b.position);
    positions.forEach((position, index) => {
      const match = matches[Math.floor(index / 2)];
      if (match) labels.set(`${section}:${position.position}`, sideSourceLabel(index % 2 === 0 ? match.side1Source : match.side2Source));
    });
  }
  return labels;
}

/** Origin text of a position that is not a lottery outcome: its own placeholder when the seat is filled, else the bracket wording. */
function labelOf(position: BracketData['positions'][number], labels: Map<string, string>): string {
  if (position.source === 'BYE') return 'BYE';
  if (position.sourceRef) return sideSourceLabel(position.sourceRef);
  return labels.get(`${position.section}:${position.position}`) ?? 'Chờ xác định';
}

/** KO draw: entry slots are the balls, tiered by seed; BYE / qualifier / group-place slots stay fixed labels from the start. */
export function buildBracketReveal(data: BracketData): RevealPlan {
  const seedCount = data.seedCount ?? 0;
  const labels = firstRoundLabels(data);
  const drafts: Draft[] = [];
  const fixed: FixedSlot[] = [];
  for (const position of data.positions) {
    const origin = labelOf(position, labels);
    if (position.source === 'ENTRY' && position.entry && !position.sourceRef) {
      drafts.push({ entry: position.entry, target: { kind: 'slot', section: position.section, position: position.position }, ...seedPotOf(position.entry.seed, seedCount) });
    } else {
      const seated = position.entry ? { name: position.entry.displayName, subLine: subLineOf(position.entry), seed: position.entry.seed } : undefined;
      fixed.push({ section: position.section, position: position.position, label: origin, ...(seated && { seated }) });
    }
  }
  const bySection = new Map<string, number[]>();
  for (const position of data.positions) bySection.set(position.section, [...(bySection.get(position.section) ?? []), position.position]);
  const sections = [...bySection.entries()]
    .sort(([a], [b]) => Number(a) - Number(b) || a.localeCompare(b))
    .map(([section, positions]) => ({ section, positions: positions.sort((a, b) => a - b) }));
  return assemble(drafts, data, fixed, { kind: 'bracket', sections });
}

/** Balls the reveal of this draw view would show; 0 when there is nobody to draw or the view cannot be shown. */
export function revealBallCount(kind: string, data: GroupsData & BracketData): number {
  try {
    return (kind === 'GROUP' ? buildGroupReveal(data) : buildBracketReveal(data)).steps.length;
  } catch {
    return 0;
  }
}
