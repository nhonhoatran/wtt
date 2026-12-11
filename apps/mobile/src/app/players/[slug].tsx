import { useLocalSearchParams } from 'expo-router';
import { AppLink } from '../../components/app-link';
import { Text, View } from 'react-native';
import type { PublicPlayerProfile } from '@kamito/shared';
import { LoadState, Screen, Section, s } from '../../components/ui';
import { useLocale } from '../../i18n/locale';
import { localized, part, day } from '../../lib/display';
import { usePublic } from '../../lib/use-public';

export default function PlayerProfileScreen() {
  const { locale, t } = useLocale();
  const params = useLocalSearchParams<{ slug: string }>();
  const slug = Array.isArray(params.slug) ? params.slug[0] : params.slug;
  const state = usePublic<PublicPlayerProfile>(slug ? `/players/${part(slug)}` : null);
  return (
    <Screen
      title={state.data ? localized(state.data, locale) : t.profile}
      refresh={state.refresh}
      refreshing={state.loading && Boolean(state.data)}
    >
      <LoadState
        loading={state.loading}
        error={state.error}
        hasData={Boolean(state.data)}
        retry={state.refresh}
      />
      {state.data && (
        <>
          <View style={s.card}>
            <Text style={s.heading}>{localized(state.data, locale)}</Text>
            {state.data.club && <Text style={s.body}>{state.data.club}</Text>}
            {state.data.unit && <Text style={s.muted}>{localized(state.data.unit, locale)}</Text>}
            <Text style={s.muted}>
              {state.data.record.wins} {t.wins} · {state.data.record.losses} {t.losses}
            </Text>
          </View>
          {state.data.bio && (
            <Section title={t.bio}>
              <Text style={s.body}>
                {locale === 'en' ? state.data.bioEn || state.data.bio : state.data.bio}
              </Text>
            </Section>
          )}
          {state.data.ranks.length > 0 && (
            <Section title={t.rankings}>
              {state.data.ranks.map((rank) => (
                <View key={rank.list.code} style={s.between}>
                  <Text style={s.body}>{localized(rank.list, locale)}</Text>
                  <Text style={s.body}>
                    #{rank.rank} · {rank.points}
                  </Text>
                </View>
              ))}
            </Section>
          )}
          {state.data.unitHistory.length > 0 && (
            <Section title={t.unitHistory}>
              {state.data.unitHistory.map((stint) => (
                <View key={`${stint.unit.code}-${stint.fromDate}`} style={s.card}>
                  <Text style={s.body}>{localized(stint.unit, locale)}</Text>
                  <Text style={s.small}>
                    {day(stint.fromDate, locale)} – {stint.toDate ? day(stint.toDate, locale) : t.current}
                  </Text>
                </View>
              ))}
            </Section>
          )}
          <AppLink href={`/players/${part(state.data.slug)}/results`}>
            <Text style={s.buttonText}>{t.matchHistory}</Text>
          </AppLink>
        </>
      )}
    </Screen>
  );
}
