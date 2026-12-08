// Builds the admin draw view payloads (GroupsData / BracketData) the reveal plan reads; shared by the reveal unit tests.
export const entryBrief = (id, name, { seed = null, club = null, unit = null } = {}) => ({
  id, seed, status: 'CONFIRMED', stage: 'MAIN', type: 'SINGLES', displayName: name,
  players: [{ id: `${id}-p`, fullName: name, club }], ...(unit && { unit }),
});

const base = (kind, extra) => ({
  id: 'draw-1', kind, status: 'DRAFT', locked: false, version: 1, subEventId: 's1', size: null, seedCount: 0, qualifierCount: null,
  groupCount: null, advancePerGroup: null, publishedAt: null, ...extra,
});

/** groups: [{ code, members: [[entry, slot], ...] }] */
export const groupsData = (groups, extra = {}) => ({
  ...base('GROUP', extra),
  groups: groups.map((group, order) => ({
    id: `g${group.code}`, code: group.code, order, version: 1, standings: [], matches: [],
    members: group.members.map(([entry, slot]) => ({ entryId: entry.id, slot, entry })),
  })),
});

/** positions: [{ section, position, source, entry?, sourceRef? }] */
export const bracketData = (positions, { rounds = [], matches = [], ...extra } = {}) => ({
  ...base('MAIN', extra),
  positions: positions.map((p) => ({ id: `p-${p.section}-${p.position}`, sourceRef: null, entry: null, ...p })),
  rounds, matches,
});

/** Engine allocation (GroupAllocation[]) -> view payload; `entries` are the DrawEntry inputs with a name each. */
export function groupsFromAllocation(allocation, entries, extra = {}) {
  const byId = new Map(entries.map((e) => [e.id, e]));
  return groupsData(
    allocation.map((g) => ({
      code: g.code,
      members: g.members.map((m) => {
        const e = byId.get(m.entryId);
        return [entryBrief(e.id, `VĐV ${e.id}`, { seed: e.seed ?? null, ...(e.unitId && { unit: { id: e.unitId, code: e.unitId, name: `Đơn vị ${e.unitId}` } }) }), m.slot];
      }),
    })),
    extra,
  );
}

/** Engine KnockoutDraw -> view payload (no matches: waiting slots fall back to "Chờ xác định"). */
export function bracketFromKnockout(draw, entries, extra = {}) {
  const byId = new Map(entries.map((e) => [e.id, e]));
  return bracketData(
    draw.positions.map((p) => ({
      section: String(p.section), position: p.position, source: p.source,
      entry: p.entryId ? entryBrief(p.entryId, `VĐV ${p.entryId}`, { seed: byId.get(p.entryId)?.seed ?? null }) : null,
    })),
    extra,
  );
}
