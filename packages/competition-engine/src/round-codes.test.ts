import { describe, expect, it } from 'vitest';
import { describeRoundCode, groupRoundCode, knockoutRoundCode, qualifyingRoundCode, roundCode } from './round-codes.js';

describe('round codes', () => {
  it('names knockout rounds from the number of participants', () => {
    expect([2, 4, 8, 16, 32, 64, 128].map(knockoutRoundCode)).toEqual(['F', 'SF', 'QF', 'R16', 'R32', 'R64', 'R128']);
  });

  it('counts qualifying rounds back from the section final', () => {
    expect(qualifyingRoundCode(1)).toBe('QF-1');
    expect(qualifyingRoundCode(3)).toBe('QF-3');
  });

  it('numbers group rounds', () => {
    expect(groupRoundCode(1)).toBe('GR1');
  });

  it('parses every generated code back', () => {
    for (let exp = 1; exp <= 10; exp++) {
      const n = 2 ** exp;
      const info = describeRoundCode(knockoutRoundCode(n));
      expect(info && (info.kind === 'F' || info.kind === 'SF' || info.kind === 'QF' || info.kind === 'R') ? info.n : null).toBe(n);
    }
    expect(describeRoundCode('F')?.kind).toBe('F');
    expect(describeRoundCode('R16')).toEqual({ kind: 'R', n: 16 });
    for (let k = 1; k <= 10; k++) expect(describeRoundCode(qualifyingRoundCode(k))).toEqual({ kind: 'QUAL', fromFinal: k });
    for (let n = 1; n <= 20; n++) expect(describeRoundCode(groupRoundCode(n))).toEqual({ kind: 'GR', n });
  });

  it.each(['', 'R', 'R0', 'R01', 'R24', 'R8', 'QF-0', 'QF-01', 'GR0', 'gr1', 'QF1', 'constructor'])('rejects %j', (code) => {
    expect(describeRoundCode(code)).toBeNull();
  });

  it('reads the third-place code and keeps it distinct from other codes', () => {
    expect(describeRoundCode('3P')).toEqual({ kind: 'THIRD_PLACE' });
    for (const other of ['3', 'P3', '3p', 'QF-3', 'R3', 'GR3']) expect(describeRoundCode(other)?.kind).not.toBe('THIRD_PLACE');
    expect(describeRoundCode('QF-1')).toEqual({ kind: 'QUAL', fromFinal: 1 });
  });

  it('picks the code by style', () => {
    expect(roundCode('MAIN', 4, 2)).toBe('SF');
    expect(roundCode('QUALIFYING', 4, 2)).toBe('QF-2');
  });
});
