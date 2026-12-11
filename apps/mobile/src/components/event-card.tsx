import type { PublicEventCard } from '@kamito/shared';
import { Link } from 'expo-router';
import { Image, Pressable, Text, View } from 'react-native';
import { useLocale } from '../i18n/locale';
import { day, localized, part } from '../lib/display';
import { SITE_URL } from '../lib/api';
import { colors, s } from './ui';

export function EventCard({ event }: { event: PublicEventCard }) {
  const { locale, t } = useLocale();
  return (
    <Link href={`/events/${part(event.slug)}`} asChild>
      <Pressable accessibilityRole="link" style={s.card}>
        {event.banner && (
          <Image
            source={{ uri: new URL(event.banner.url, SITE_URL!).href }}
            style={{ width: '100%', height: 140, borderRadius: 10 }}
            accessibilityLabel={
              locale === 'en' ? (event.banner.altEn ?? event.banner.alt ?? '') : (event.banner.alt ?? '')
            }
          />
        )}
        <View style={s.between}>
          <Text style={[s.small, { fontWeight: '800', color: colors.red }]}>
            {localized(event.tier, locale).toUpperCase()}
          </Text>
          <Text style={[s.small, { color: event.lifecycle === 'ONGOING' ? colors.green : colors.muted }]}>
            {t[event.lifecycle]}
          </Text>
        </View>
        <Text style={s.heading}>{localized(event, locale)}</Text>
        <Text style={s.muted}>
          {day(event.startDate, locale)} – {day(event.endDate, locale)}
        </Text>
        {(event.city || event.venue) && (
          <Text style={s.muted}>
            {[event.venue ? localized(event.venue, locale) : null, event.city].filter(Boolean).join(' · ')}
          </Text>
        )}
        <Text style={s.small}>{event.subEvents.map((sub) => localized(sub, locale)).join(' · ')}</Text>
      </Pressable>
    </Link>
  );
}
