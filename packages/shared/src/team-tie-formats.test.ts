import { describe, expect, it } from 'vitest';
import {
  rubberPlayerIds,
  rubberSlots,
  slotsUsedBy,
  TEAM_TIE_FORMAT_CODES,
  TEAM_TIE_FORMATS,
  teamTieFormatSchema,
  type TeamTieFormatCode,
} from './team-tie-formats.js';

/** Line-up rows where every slot of both sides holds "<side>:<slot>". */
function fullLineup(code: TeamTieFormatCode) {
  const format = TEAM_TIE_FORMATS[code];
  return [
    ...format.side1Slots.map((slot) => ({ side: 1 as const, slot, playerId: `1:${slot}` })),
    ...format.side2Slots.map((slot) => ({ side: 2 as const, slot, playerId: `2:${slot}` })),
  ];
}

describe('TEAM_TIE_FORMATS presets', () => {
  it('has one preset per code with a matching code field', () => {
    expect(Object.keys(TEAM_TIE_FORMATS).sort()).toEqual([...TEAM_TIE_FORMAT_CODES].sort());
    for (const code of TEAM_TIE_FORMAT_CODES) expect(TEAM_TIE_FORMATS[code].code).toBe(code);
  });

  it.each(TEAM_TIE_FORMAT_CODES)('%s: rubbers use only its own slots and roster limits are sane', (code) => {
    const format = TEAM_TIE_FORMATS[code];
    expect(format.minPlayers).toBeGreaterThanOrEqual(2);
    expect(format.maxPlayers).toBeGreaterThanOrEqual(format.minPlayers);
    expect(format.rubbers.length % 2).toBe(1);
    for (const rubber of format.rubbers) {
      expect(rubber.side1.length).toBe(rubber.kind === 'SINGLES' ? 1 : 2);
      expect(rubber.side2.length).toBe(rubber.side1.length);
      for (const slot of rubber.side1) expect(format.side1Slots).toContain(slot);
      for (const slot of rubber.side2) expect(format.side2Slots).toContain(slot);
    }
  });

  it.each(TEAM_TIE_FORMAT_CODES)('%s: singles slots are distinct per side and doubles slots are not singles slots', (code) => {
    const format = TEAM_TIE_FORMATS[code];
    for (const slots of [format.side1Slots, format.side2Slots]) expect(new Set(slots).size).toBe(slots.length);
    const singles1 = format.rubbers.filter((r) => r.kind === 'SINGLES').flatMap((r) => r.side1);
    const singles2 = format.rubbers.filter((r) => r.kind === 'SINGLES').flatMap((r) => r.side2);
    for (const slot of [...singles1, ...singles2]) expect(slot.startsWith('D')).toBe(false);
  });

  it('parses known codes and refuses others', () => {
    expect(teamTieFormatSchema.parse('FIVE_SINGLES')).toBe('FIVE_SINGLES');
    expect(teamTieFormatSchema.safeParse('NINE_SINGLES').success).toBe(false);
  });
});

describe('rubberSlots / rubberPlayerIds', () => {
  it('FIVE_SINGLES rubber 4 is A vs Y', () => {
    const format = TEAM_TIE_FORMATS.FIVE_SINGLES;
    expect(rubberSlots(format, 4)).toEqual({ side1: ['A'], side2: ['Y'] });
    expect(rubberPlayerIds(format, fullLineup('FIVE_SINGLES'), 4)).toEqual({ side1: ['1:A'], side2: ['2:Y'] });
  });

  it('DOUBLES_FIRST_FOUR_SINGLES rubber 1 is B+C vs Y+Z', () => {
    const format = TEAM_TIE_FORMATS.DOUBLES_FIRST_FOUR_SINGLES;
    expect(rubberPlayerIds(format, fullLineup('DOUBLES_FIRST_FOUR_SINGLES'), 1)).toEqual({ side1: ['1:B', '1:C'], side2: ['2:Y', '2:Z'] });
  });

  it('free doubles take the D1+D2 slots', () => {
    const format = TEAM_TIE_FORMATS.FOUR_SINGLES_ONE_DOUBLES;
    expect(rubberSlots(format, 3)).toEqual({ side1: ['D1', 'D2'], side2: ['D1', 'D2'] });
    expect(rubberPlayerIds(format, fullLineup('FOUR_SINGLES_ONE_DOUBLES'), 3)).toEqual({ side1: ['1:D1', '1:D2'], side2: ['2:D1', '2:D2'] });
    expect(rubberSlots(TEAM_TIE_FORMATS.SINGLES_DOUBLES_SINGLES, 2)).toEqual({ side1: ['D1', 'D2'], side2: ['D1', 'D2'] });
  });

  it('a side with a missing slot is null; the other side still resolves', () => {
    const format = TEAM_TIE_FORMATS.FOUR_SINGLES_ONE_DOUBLES;
    const lineup = fullLineup('FOUR_SINGLES_ONE_DOUBLES').filter((row) => !(row.side === 1 && row.slot === 'D2'));
    expect(rubberPlayerIds(format, lineup, 3)).toEqual({ side1: null, side2: ['2:D1', '2:D2'] });
    expect(rubberPlayerIds(format, [], 1)).toEqual({ side1: null, side2: null });
  });

  it('throws on a rubber number outside the preset', () => {
    expect(() => rubberSlots(TEAM_TIE_FORMATS.SINGLES_DOUBLES_SINGLES, 4)).toThrow();
    expect(() => rubberSlots(TEAM_TIE_FORMATS.FIVE_SINGLES, 0)).toThrow();
  });
});

describe('slotsUsedBy', () => {
  it('lists the rubber numbers that use a slot', () => {
    expect(slotsUsedBy(TEAM_TIE_FORMATS.FIVE_SINGLES, 1, 'A')).toEqual([1, 4]);
    expect(slotsUsedBy(TEAM_TIE_FORMATS.FIVE_SINGLES, 2, 'Z')).toEqual([3]);
    expect(slotsUsedBy(TEAM_TIE_FORMATS.DOUBLES_FIRST_FOUR_SINGLES, 1, 'C')).toEqual([1, 3]);
    expect(slotsUsedBy(TEAM_TIE_FORMATS.FOUR_SINGLES_ONE_DOUBLES, 2, 'D1')).toEqual([3]);
    expect(slotsUsedBy(TEAM_TIE_FORMATS.FIVE_SINGLES, 1, 'X')).toEqual([]);
  });
});
