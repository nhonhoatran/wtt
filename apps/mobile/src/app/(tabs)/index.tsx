import { AppLink } from '../../components/app-link';
import { Text, View } from 'react-native';
import type { PublicHome } from '@kamito/shared';
import { EventCard } from '../../components/event-card';
import { PlayerRow } from '../../components/player-row';
import { LoadState, Notice, Screen, Section, colors, s } from '../../components/ui';
import { useLocale } from '../../i18n/locale';
import { SITE_URL } from '../../lib/api';
import { usePublic } from '../../lib/use-public';
import { part } from '../../lib/display';

export default function HomeScreen() {
  const { locale, t } = useLocale();
  const state = usePublic<PublicHome>('/home');
  const hero = state.data?.featuredEvents.find((event) => event.slug === state.data?.heroEventSlug);
  if (!SITE_URL)
    return (
      <Screen title="VTTF">
        <Notice text={t.configBody} />
      </Screen>
    );
  return (
    <Screen
      title="VTTF"
      subtitle={t.greeting}
      refresh={state.refresh}
      refreshing={state.loading && Boolean(state.data)}
    >
      <View style={{ backgroundColor: colors.navy, borderRadius: 18, padding: 22, gap: 8 }}>
        <Text style={{ color: colors.gold, fontSize: 12, fontWeight: '800', letterSpacing: 1 }}>
          {t.federation}
        </Text>
        <Text style={{ color: colors.white, fontSize: 26, lineHeight: 34, fontWeight: '800' }}>
          {t.greeting}
        </Text>
        <Text style={{ color: '#DCE7F0', fontSize: 16, lineHeight: 24 }}>{t.intro}</Text>
      </View>
      <LoadState
        loading={state.loading}
        error={state.error}
        hasData={Boolean(state.data)}
        retry={state.refresh}
      />
      {state.data?.sections.hero && state.data.heroEventSlug && (
        <Section title={t.featured}>
          {hero ? (
            <EventCard event={hero} />
          ) : (
            <AppLink href={`/events/${part(state.data.heroEventSlug)}`}>
              <Text style={s.buttonText}>{t.overview} →</Text>
            </AppLink>
          )}
        </Section>
      )}
      {state.data?.sections.events && state.data.upcomingEvents.length ? (
        <Section title={t.upcoming}>
          {state.data.upcomingEvents.slice(0, 4).map((event) => (
            <EventCard key={event.slug} event={event} />
          ))}
        </Section>
      ) : null}
      {state.data?.sections.rankings && state.data.topRankings[0] && (
        <Section title={t.rankings}>
          {state.data.topRankings[0].items.slice(0, 3).map((row) => (
            <PlayerRow key={row.player.slug ?? row.rank} player={row.player} row={row} />
          ))}
          <AppLink href="/rankings">
            <Text style={s.buttonText}>{t.viewAll}</Text>
          </AppLink>
        </Section>
      )}
      {state.data?.sections.news && state.data.featuredArticles.length ? (
        <Section title={t.latestNews}>
          {state.data.featuredArticles.slice(0, 3).map((article) => (
            <AppLink key={article.slug} href={`/news/${part(article.slug)}`} variant="card">
              <Text style={s.heading}>
                {locale === 'en' ? article.titleEn || article.title : article.title}
              </Text>
              <Text style={s.muted}>
                {article.summary &&
                  (locale === 'en' ? article.summaryEn || article.summary : article.summary)}
              </Text>
            </AppLink>
          ))}
        </Section>
      ) : null}
    </Screen>
  );
}
