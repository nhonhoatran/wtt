import { fillSportTermsDeep, resolveSport, sportTerms } from '@kamito/shared';
import en from './en.json';
import vi from './vi.json';
import type { Locale } from './locales';

export type Dictionary = typeof vi;

const dictionaries: Record<Locale, Dictionary> = { vi, en };
const filled = new Map<string, Dictionary>();

/**
 * Copy with `{@Game}`-style sport words filled in. Unknown or missing sport = table tennis,
 * so callers that do not know the event (home, account, player pages) get today's wording.
 */
export const getDictionary = (locale: Locale, sport?: string | null): Dictionary => {
  const terms = sportTerms(sport, locale);
  const memoKey = `${locale}:${resolveSport(sport)}`;
  let dictionary = filled.get(memoKey);
  if (!dictionary) {
    dictionary = fillSportTermsDeep(dictionaries[locale], terms);
    filled.set(memoKey, dictionary);
  }
  return dictionary;
};

/** Replaces `{name}` placeholders; unknown names are left as written. */
export function format(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));
}
