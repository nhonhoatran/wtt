import { describe, expect, it } from 'vitest';
import { boundaryCopy, boundaryCopyFor } from '../../src/i18n/boundary-copy';
import { getDictionary } from '../../src/i18n/get-dictionary';
import { LOCALES } from '../../src/i18n/locales';

describe('error and not-found boundary copy', () => {
  for (const locale of LOCALES) {
    it(`equals the ${locale} dictionary sections exactly`, () => {
      const t = getDictionary(locale);
      expect(boundaryCopy[locale].error).toEqual(t.error);
      expect(boundaryCopy[locale].notFound).toEqual(t.notFound);
    });
  }

  it('falls back to the default locale for a missing or unsupported route param', () => {
    expect(boundaryCopyFor(undefined)).toBe(boundaryCopy.vi);
    expect(boundaryCopyFor('fr')).toBe(boundaryCopy.vi);
    expect(boundaryCopyFor('en')).toBe(boundaryCopy.en);
  });
});
