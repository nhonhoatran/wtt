/** Sports an event can be played in; one entry per Prisma `Sport` enum value. */
export const SPORTS = ['TABLE_TENNIS'] as const;
export type SportCode = (typeof SPORTS)[number];
export const DEFAULT_SPORT: SportCode = 'TABLE_TENNIS';

export type SportLocale = 'vi' | 'en';

/** Words that differ per sport; `{@Key}` tokens in copy are filled from this. */
export interface SportTerms {
  sportName: string;
  Game: string;
  game: string;
  Games: string;
  games: string;
  Court: string;
  court: string;
}

/** Record over SportCode: adding a sport without its words is a compile error. */
const TERMS: Record<SportCode, Record<SportLocale, SportTerms>> = {
  TABLE_TENNIS: {
    vi: { sportName: 'Bóng bàn', Game: 'Ván', game: 'ván', Games: 'Ván', games: 'ván', Court: 'Bàn', court: 'bàn' },
    en: { sportName: 'Table tennis', Game: 'Game', game: 'game', Games: 'Games', games: 'games', Court: 'Table', court: 'table' },
  },
};

const isSport = (value: unknown): value is SportCode => typeof value === 'string' && (SPORTS as readonly string[]).includes(value);

/** Unknown or missing sport falls back to the default (table tennis). */
export function sportTerms(sport: string | null | undefined, locale: SportLocale): SportTerms {
  return TERMS[resolveSport(sport)][locale];
}

/** Replaces `{@Key}` tokens; unknown tokens and `{name}` placeholders stay as written. */
export function fillSportTerms(template: string, terms: SportTerms): string {
  return template.replace(/\{@(\w+)\}/g, (whole, key: string) =>
    Object.prototype.hasOwnProperty.call(terms, key) ? terms[key as keyof SportTerms] : whole,
  );
}

/** Deep copy of strings/arrays/plain objects with every string filled; the input is not changed. */
export function fillSportTermsDeep<T>(value: T, terms: SportTerms): T {
  if (typeof value === 'string') return fillSportTerms(value, terms) as T;
  if (Array.isArray(value)) return value.map((item) => fillSportTermsDeep(item, terms)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fillSportTermsDeep(item, terms)])) as T;
  }
  return value;
}

/** The sport a value stands for: itself when known, otherwise the default. */
export function resolveSport(sport: string | null | undefined): SportCode {
  return isSport(sport) ? sport : DEFAULT_SPORT;
}
