import type { PublicBracketMatch, PublicMatchCard } from '@kamito/shared';
import { Link } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useLocale } from '../i18n/locale';
import { localized, part, roundName, sideName, time } from '../lib/display';
import { colors, s } from './ui';

export function MatchCard({
  match,
  eventSlug,
  timezone,
  detail = false,
}: {
  match: PublicMatchCard | PublicBracketMatch;
  eventSlug: string;
  timezone: string;
  detail?: boolean;
}) {
  const { locale, t } = useLocale();
  const content = (
    <>
      <View style={s.between}>
        <Text style={s.small}>
          {'subEvent' in match
            ? `${localized(match.subEvent, locale)} · ${roundName(match.round.code, t)} · `
            : ''}
          #{match.matchNo}
        </Text>
        <Text
          style={[s.small, { color: match.status === 'LIVE' ? colors.red : colors.muted, fontWeight: '700' }]}
        >
          {t[match.status]}
        </Text>
      </View>
      {([1, 2] as const).map((side) => (
        <View key={side} style={s.between}>
          <Text style={[s.body, s.grow, match.winnerSide === side && { fontWeight: '800' }]}>
            {sideName(
              side === 1 ? match.side1 : match.side2,
              locale,
              t,
              side === 1 ? match.side1Source : match.side2Source,
            )}
          </Text>
          <Text style={[s.heading, { fontVariant: ['tabular-nums'] }]}>
            {(side === 1 ? match.games1 : match.games2) ?? '–'}
          </Text>
        </View>
      ))}
      <View style={s.divider} />
      <Text style={s.small}>
        {time(match.scheduledAt, locale, timezone)}
        {match.table ? ` · ${t.table} ${match.table.displayName || match.table.code}` : ''}
      </Text>
      {'voided' in match && match.voided && <Text style={[s.small, { color: colors.red }]}>{t.voided}</Text>}
    </>
  );
  if (detail || match.resultType === 'BYE') return <View style={s.card}>{content}</View>;
  return (
    <Link href={`/events/${part(eventSlug)}/matches/${match.matchNo}`} asChild>
      <Pressable accessibilityRole="link" style={s.card}>
        {content}
      </Pressable>
    </Link>
  );
}
