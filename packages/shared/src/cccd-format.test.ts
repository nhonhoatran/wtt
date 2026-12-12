import { describe, expect, it } from 'vitest';
import { CCCD_LEAK_PATTERN, CCCD_MASK_BULLETS, maskCccd, normalizeCccd } from './cccd-format.js';

describe('normalizeCccd', () => {
  it('strips spaces, dots and dashes', () => {
    expect(normalizeCccd('001 099.123-456')).toBe('001099123456');
    expect(normalizeCccd(' 079203001234 ')).toBe('079203001234');
  });
  it('rejects non-12-digit input', () => {
    for (const bad of ['123456789', '0010991234567', '00109912345a', '', '   ', null, undefined]) {
      expect(normalizeCccd(bad as string | null | undefined)).toBeNull();
    }
  });
});

describe('maskCccd', () => {
  it('prefixes eight bullets', () => {
    expect(CCCD_MASK_BULLETS).toHaveLength(8);
    expect(maskCccd('1234')).toBe('\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u20221234');
  });
});

describe('CCCD_LEAK_PATTERN', () => {
  // This random fixture UUID caused the real identity-list privacy assertion to fail.
  const uuid = 'fe7a6229-93d9-466b-b443-224565067976';
  const syntheticCccd = '079203001234';

  it.each([
    ['fixture UUID', uuid],
    ['uppercase UUID', uuid.toUpperCase()],
    ['UUID in JSON', JSON.stringify({ id: uuid, identity: null })],
    ['uppercase UUID in JSON', JSON.stringify({ id: uuid.toUpperCase() })],
    ['UUID in a URL', `https://example.test/players/${uuid}`],
    ['UUID in a public slug', `https://example.test/players/p-${uuid}`],
    ['UUID before a URL query', `https://example.test/players/${uuid}?locale=vi`],
    ['UUID among nested JSON data', JSON.stringify({ players: [{ id: uuid }], total: 1 })],
  ])('does not mistake %s for a national ID', (_name, input) => {
    expect(input).not.toMatch(CCCD_LEAK_PATTERN);
  });

  it.each([
    ['standalone value', syntheticCccd, syntheticCccd],
    ['JSON string', JSON.stringify({ cccd: syntheticCccd }), syntheticCccd],
    ['JSON number', JSON.stringify({ cccd: 179203001234 }), '179203001234'],
    ['CCCD label', `CCCD-${syntheticCccd}`, syntheticCccd],
    ['identity label', `identity-${syntheticCccd}`, syntheticCccd],
    ['query value', `id=${syntheticCccd}`, syntheticCccd],
    ['after a UUID and space', `${uuid} ${syntheticCccd}`, syntheticCccd],
    ['after a UUID and hyphen', `${uuid}-${syntheticCccd}`, syntheticCccd],
    ['beside a UUID in JSON', JSON.stringify({ id: uuid, cccd: syntheticCccd }), syntheticCccd],
    ['uppercase hex before digits', `A${syntheticCccd}`, syntheticCccd],
    ['uppercase hex after digits', `${syntheticCccd}F`, syntheticCccd],
    ['uppercase hex around digits', `ABC${syntheticCccd}DEF`, syntheticCccd],
  ])('detects the original digits in %s', (_name, input, digits) => {
    expect(input.match(CCCD_LEAK_PATTERN)?.[0]).toBe(digits);
  });

  it.each([
    ['first group too short', 'fe7a622-93d9-466b-b443-224565067976'],
    ['first group too long', 'afe7a6229-93d9-466b-b443-224565067976'],
    ['second group too short', 'fe7a6229-93d-466b-b443-224565067976'],
    ['third group too long', 'fe7a6229-93d9-466b0-b443-224565067976'],
    ['fourth group too short', 'fe7a6229-93d9-466b-b44-224565067976'],
    ['nonhex group', 'fe7a6229-93g9-466b-b443-224565067976'],
    ['letter attached on the left', `x${uuid}`],
    ['digit attached on the left', `9${uuid}`],
    ['uppercase suffix X', `${uuid}X`],
    ['uppercase suffix A', `${uuid}A`],
    ['nonhex lowercase suffix', `${uuid}z`],
    ['word suffix', `${uuid}Extra`],
  ])('retains baseline detection for malformed UUID: %s', (_name, input) => {
    expect(input.match(CCCD_LEAK_PATTERN)?.[0]).toBe('224565067976');
  });

  it.each([
    ['lowercase hex prefix', `a${syntheticCccd}`],
    ['lowercase hex suffix', `${syntheticCccd}f`],
    ['long lowercase HMAC', `abcde${syntheticCccd}1234567890fedcba`],
    ['masked national ID', '\u2022'.repeat(8) + '1234'],
    ['eleven digits', '07920300123'],
    ['thirteen digits', '0792030012345'],
    ['long decimal run', '07920300123451234567890'],
  ])('retains baseline exclusion for %s', (_name, input) => {
    expect(input).not.toMatch(CCCD_LEAK_PATTERN);
  });

  it('does not retain match state between repeated checks', () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      expect(CCCD_LEAK_PATTERN.test(syntheticCccd)).toBe(true);
      expect(syntheticCccd.match(CCCD_LEAK_PATTERN)?.[0]).toBe(syntheticCccd);
      expect(CCCD_LEAK_PATTERN.test('not-an-id')).toBe(false);
    }
  });
});
