import { useLocalSearchParams } from 'expo-router';
import { AppLink } from '../../../components/app-link';
import { Text, View } from 'react-native';
import type { PublicEventDetail } from '@kamito/shared';
import { LoadState, Notice, Screen, Section, s } from '../../../components/ui';
import { useLocale } from '../../../i18n/locale';
import { day, localized, part } from '../../../lib/display';
import { usePublic } from '../../../lib/use-public';

export default function EventScreen() {
  const { locale, t } = useLocale();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const value = Array.isArray(slug) ? slug[0] : slug;
  const state = usePublic<PublicEventDetail>(value ? `/events/${part(value)}` : null);
  return (
    <Screen
      title={state.data ? localized(state.data, locale) : t.events}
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
          <ViewMeta
            label={t.overview}
            value={`${day(state.data.startDate, locale)} – ${day(state.data.endDate, locale)}`}
          />
          <ViewMeta
            label={t.venue}
            value={
              [state.data.venue ? localized(state.data.venue, locale) : null, state.data.city]
                .filter(Boolean)
                .join(' · ') || t.pending
            }
          />
          {state.data.summary && (
            <Notice
              text={locale === 'en' ? state.data.summaryEn || state.data.summary : state.data.summary}
            />
          )}
          <Section title={t.subEvents}>
            {state.data.subEvents.map((sub) => (
              <View key={sub.code} style={s.card}>
                <Text style={s.heading}>{localized(sub, locale)}</Text>
                <Text style={s.muted}>
                  {sub.entryCount} {t.competitors}
                </Text>
                <View style={s.row}>
                  {sub.drawKinds.length > 0 && (
                    <AppLink
                      href={`/events/${part(state.data!.slug)}/draws?code=${part(sub.code)}&kind=${sub.drawKinds.includes('MAIN') ? 'main' : 'qualifying'}`}
                      variant="pill"
                    >
                      <Text style={s.pillText}>{t.draws}</Text>
                    </AppLink>
                  )}
                  {sub.hasGroups && (
                    <AppLink
                      href={`/events/${part(state.data!.slug)}/groups?code=${part(sub.code)}`}
                      variant="pill"
                    >
                      <Text style={s.pillText}>{t.groups}</Text>
                    </AppLink>
                  )}
                </View>
              </View>
            ))}
          </Section>
          <View style={s.row}>
            {state.data.tabs.matches && (
              <AppLink href={`/events/${part(state.data.slug)}/matches`} grow>
                <Text style={s.buttonText}>{t.matches}</Text>
              </AppLink>
            )}
            {state.data.tabs.matches && (
              <AppLink href={`/events/${part(state.data.slug)}/schedule`} grow>
                <Text style={s.buttonText}>{t.schedule}</Text>
              </AppLink>
            )}
          </View>
        </>
      )}
    </Screen>
  );
}
function ViewMeta({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.card}>
      <Text style={s.small}>{label}</Text>
      <Text style={s.body}>{value}</Text>
    </View>
  );
}
