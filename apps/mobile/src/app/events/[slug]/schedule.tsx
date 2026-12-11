import { useLocalSearchParams } from 'expo-router';
import type { PublicSchedule } from '@kamito/shared';
import { Text, View } from 'react-native';
import { MatchCard } from '../../../components/match-card';
import { Empty, LoadState, Screen, Section, colors, s } from '../../../components/ui';
import { useLocale } from '../../../i18n/locale';
import { day, localized, part } from '../../../lib/display';
import { query } from '../../../lib/api';
import { usePublic } from '../../../lib/use-public';

export default function ScheduleScreen() {
  const { locale, t } = useLocale();
  const params = useLocalSearchParams<{ slug: string; session?: string; table?: string }>();
  const slug = Array.isArray(params.slug) ? params.slug[0] : params.slug;
  const state = usePublic<PublicSchedule>(
    slug
      ? `/events/${part(slug)}/schedule${query({ session: params.session, table: params.table })}`
      : null,
  );
  return (
    <Screen title={t.schedule} refresh={state.refresh} refreshing={state.loading && Boolean(state.data)}>
      <LoadState
        loading={state.loading}
        error={state.error}
        hasData={Boolean(state.data)}
        retry={state.refresh}
      />
      {state.data?.sessions.length ? (
        state.data.sessions.map((session) => (
          <Section
            key={`${session.date}-${session.code}`}
            title={`${day(session.date, locale)} · ${locale === 'en' ? session.nameEn || session.name || session.code : session.name || session.code}`}
          >
            <Text style={s.muted}>
              {session.venue ? localized(session.venue, locale) : ''} · {session.tables.length} {t.table}
            </Text>
            {session.tables.map((table) => (
              <View key={table.code} style={{ gap: 10 }}>
                <Text style={[s.small, { color: colors.red, fontWeight: '800' }]}>
                  {table.displayName || table.code}
                </Text>
                {table.matches.map((match) => (
                  <MatchCard
                    key={match.matchNo}
                    match={match}
                    eventSlug={slug!}
                    timezone={state.data!.event.timezone}
                  />
                ))}
              </View>
            ))}
          </Section>
        ))
      ) : state.data ? (
        <Empty />
      ) : null}
    </Screen>
  );
}
