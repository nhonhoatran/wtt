import type { PublicNamed, PublicSide, PublicSideSource } from '@kamito/shared';
import type { Locale } from '../i18n/locale';
import type { Copy } from '../i18n/copy';

export const localized = (value: PublicNamed, locale: Locale) =>
  locale === 'en' ? value.nameEn || value.name : value.name;
export const part = (value: string) => encodeURIComponent(value);
export const sideName = (
  side: PublicSide | null,
  locale: Locale,
  t: Copy,
  source?: PublicSideSource | null,
): string => {
  if (side?.team) return localized(side.team, locale);
  if (side?.players.length) return side.players.map((player) => localized(player, locale)).join(' / ');
  if (source?.type === 'WINNER_OF') return `${t.sourceWinner} ${source.matchNo}`;
  if (source?.type === 'LOSER_OF') return `${t.sourceLoser} ${source.matchNo}`;
  if (source?.type === 'QUALIFIER') return `${t.sourceQualifier} ${source.index}`;
  if (source?.type === 'GROUP_PLACE') return `${t.sourceGroup} ${source.place} · ${t.group} ${source.group}`;
  if (source?.type === 'BEST_PLACED') return `${t.sourceBest} ${source.place} · ${source.index}`;
  return t.pending;
};
export const day = (value: string, locale: Locale) => {
  const date = new Date(`${value.slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(date);
};
export const time = (value: string | null, locale: Locale, timeZone: string) =>
  value
    ? new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-GB', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        timeZone,
      }).format(new Date(value))
    : '—';
export const roundName = (code: string, t: Copy) =>
  ({ F: t.final, SF: t.semifinal, QF: t.quarterfinal, '3P': t.thirdPlace, GR: t.groups, GROUP: t.groups })[
    code
  ] ?? (/^R\d+$/.test(code) ? t.roundOf.replace('{n}', code.slice(1)) : code);
