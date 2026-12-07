import type { DrawEntry, SeedPin } from '@kamito/competition-engine';
import { UnprocessableEntityException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { resolvePins, type PinContext } from './draw-pins.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const entries = (count: number, seeds: number): DrawEntry[] => Array.from({ length: count }, (_, i) => ({ id: id(i + 1), seed: i < seeds ? i + 1 : null }));
const main = (over: Partial<PinContext> = {}): PinContext => ({
  kind: 'MAIN',
  groupFed: false,
  entries: entries(12, 4),
  seedCount: 4,
  size: 16,
  groupCount: null,
  groupSeedingMode: null,
  ...over,
});
const group = (over: Partial<PinContext> = {}): PinContext => ({
  kind: 'GROUP',
  groupFed: false,
  entries: entries(16, 4),
  seedCount: 4,
  size: null,
  groupCount: 4,
  groupSeedingMode: 'SNAKE',
  ...over,
});

function refusal(pins: SeedPin[], ctx: PinContext): { code: string; fields?: Record<string, string>; message: string } {
  try {
    resolvePins(pins, ctx);
  } catch (error) {
    expect(error).toBeInstanceOf(UnprocessableEntityException);
    return (error as UnprocessableEntityException).getResponse() as { code: string; fields?: Record<string, string>; message: string };
  }
  throw new Error('expected a 422');
}

describe('resolvePins', () => {
  it('no pins: null and no warnings, for every kind', () => {
    expect(resolvePins(undefined, main())).toEqual({ pins: null, warnings: [] });
    expect(resolvePins([], main({ kind: 'QUALIFYING' }))).toEqual({ pins: null, warnings: [] });
    expect(resolvePins([], main({ groupFed: true }))).toEqual({ pins: null, warnings: [] });
  });

  it('QUALIFYING and group-fed MAIN refuse pins', () => {
    const pins = [{ entryId: id(3), position: 9 }];
    expect(refusal(pins, main({ kind: 'QUALIFYING' }))).toMatchObject({ code: 'PINS_NOT_SUPPORTED', message: 'Nhánh này không ghim hạt giống được.' });
    expect(refusal(pins, main({ groupFed: true }))).toMatchObject({ code: 'PINS_NOT_SUPPORTED' });
  });

  it('GROUP pins need the snake', () => {
    const pins = [{ entryId: id(3), group: 'D' }];
    expect(refusal(pins, group({ groupSeedingMode: 'POT_ORDER' }))).toMatchObject({ code: 'PINS_REQUIRE_SNAKE', message: 'Ghim vào bảng chỉ dùng với cách xếp Rắn (ITTF).' });
  });

  it('MAIN: every field message, one per bad pin', () => {
    const pins: SeedPin[] = [
      { entryId: id(99), position: 2 },
      { entryId: id(6), position: 3 },
      { entryId: id(3), position: 17 },
      { entryId: id(4), position: 9 },
      { entryId: id(4), position: 8 },
      { entryId: id(2), position: 9 },
      { entryId: id(1), group: 'A' },
    ];
    expect(refusal(pins, main())).toEqual({
      code: 'INVALID_PIN',
      message: 'Có hạt giống được ghim không hợp lệ.',
      fields: {
        'pins.0': 'VĐV không có trong danh sách bốc thăm',
        'pins.1': 'Chỉ ghim được hạt giống',
        'pins.2': 'Vị trí ngoài nhánh (1–16)',
        'pins.4': 'VĐV được ghim hai lần',
        'pins.5': 'Hai hạt giống cùng một vị trí',
        'pins.6': 'Vị trí ngoài nhánh (1–16)',
      },
    });
  });

  it('MAIN: a seed above the seed count is not pinnable', () => {
    expect(refusal([{ entryId: id(4), position: 9 }], main({ seedCount: 2 })).fields).toEqual({ 'pins.0': 'Chỉ ghim được hạt giống' });
  });

  it('MAIN: pins on pattern slots carry no warning; off-pattern ones warn', () => {
    expect(resolvePins([{ entryId: id(3), position: 9 }, { entryId: id(2), position: 16 }], main())).toEqual({
      pins: [{ entryId: id(3), position: 9 }, { entryId: id(2), position: 16 }],
      warnings: [],
    });
    expect(resolvePins([{ entryId: id(3), position: 5 }], main()).warnings).toEqual(['PIN_OFF_PATTERN']);
  });

  it('GROUP: unknown group, position pins, outside tier warning, overflow', () => {
    expect(refusal([{ entryId: id(3), group: 'Z' }, { entryId: id(4), position: 2 }], group()).fields).toEqual({
      'pins.0': 'Không có bảng Z',
      'pins.1': 'Không có bảng 2',
    });
    expect(resolvePins([{ entryId: id(3), group: 'D' }], group())).toEqual({ pins: [{ entryId: id(3), group: 'D' }], warnings: [] });
    expect(resolvePins([{ entryId: id(3), group: 'A' }], group()).warnings).toEqual(['PIN_OUTSIDE_TIER']);
    const full = group({ entries: entries(12, 12), seedCount: 12 });
    expect(refusal([{ entryId: id(1), group: 'A' }, { entryId: id(3), group: 'A' }], full).fields).toEqual({
      'pins.0': 'Bảng A vượt số VĐV vì ghim quá nhiều hạt giống',
      'pins.1': 'Bảng A vượt số VĐV vì ghim quá nhiều hạt giống',
    });
  });
});
