import type { PublicRankingPlayer, PublicRankingRow } from '@kamito/shared';
import { Link } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useLocale } from '../i18n/locale';
import { localized, part } from '../lib/display';
import { colors, s } from './ui';

export function PlayerRow({ player, row }: { player: PublicRankingPlayer; row?: PublicRankingRow }) {
  const { locale } = useLocale();
  const content = (
    <View style={s.row}>
      {row && (
        <Text style={[s.heading, { minWidth: 32, color: row.rank <= 3 ? colors.red : colors.ink }]}>
          {row.rank}
        </Text>
      )}
      <View style={s.grow}>
        <Text style={[s.body, { fontWeight: '700' }]}>{localized(player, locale)}</Text>
        {player.club && <Text style={s.muted}>{player.club}</Text>}
      </View>
      {row && (
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={[s.body, { fontWeight: '800' }]}>{row.points.toLocaleString(locale)}</Text>
          <Text style={s.small}>
            {row.movement === null
              ? '—'
              : row.movement > 0
                ? `↑ ${row.movement}`
                : row.movement < 0
                  ? `↓ ${Math.abs(row.movement)}`
                  : '–'}
          </Text>
        </View>
      )}
    </View>
  );
  if (!player.slug) return <View style={s.card}>{content}</View>;
  return (
    <Link href={`/players/${part(player.slug)}`} asChild>
      <Pressable accessibilityRole="link" style={s.card}>
        {content}
      </Pressable>
    </Link>
  );
}
