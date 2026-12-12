import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text, View } from 'react-native';
import type { PublicBracket } from '@kamito/shared';
import { MatchCard } from '../../../components/match-card';
import { Empty, LoadState, Pills, Screen, Section, s } from '../../../components/ui';
import { useLocale } from '../../../i18n/locale';
import { localized, part, roundName } from '../../../lib/display';
import { usePublic } from '../../../lib/use-public';

export default function DrawsScreen() {
  const { locale, t } = useLocale();
  const router = useRouter();
  const {
    slug,
    code,
    kind: requested,
  } = useLocalSearchParams<{ slug: string; code?: string; kind?: string }>();
  const kind = requested === 'qualifying' ? 'qualifying' : 'main';
  const state = usePublic<PublicBracket>(
    slug && code ? '/events/' + part(slug) + '/draws/' + part(code) + '?kind=' + kind : null,
  );
  return (
    <Screen title={t.draws} refresh={state.refresh} refreshing={state.loading && Boolean(state.data)}>
      <LoadState
        loading={state.loading}
        error={state.error}
        hasData={Boolean(state.data)}
        retry={state.refresh}
      />
      {state.data && (
        <>
          <Text style={s.muted}>{localized(state.data.subEvent, locale)}</Text>
          {state.data.availableKinds.length > 1 && (
            <Pills
              value={kind}
              onChange={(value) => router.setParams({ kind: value })}
              items={state.data.availableKinds.map((available) => ({
                value: available === 'MAIN' ? ('main' as const) : ('qualifying' as const),
                label: available === 'MAIN' ? t.mainDraw : t.qualifyingDraw,
              }))}
            />
          )}
          {state.data.sections.length === 0 && <Empty />}
          {state.data.sections.map((section) => (
            <Section key={section.section} title={t.draws + ' ' + section.section}>
              {section.rounds.map((round) => (
                <ViewRound
                  key={round.code}
                  code={round.code}
                  matches={round.matches}
                  eventSlug={slug}
                  timezone={state.data!.event.timezone}
                />
              ))}
              {section.thirdPlace && (
                <ViewRound
                  code={section.thirdPlace.code}
                  matches={section.thirdPlace.matches}
                  eventSlug={slug}
                  timezone={state.data!.event.timezone}
                />
              )}
            </Section>
          ))}
        </>
      )}
    </Screen>
  );
}
function ViewRound({
  code,
  matches,
  eventSlug,
  timezone,
}: {
  code: string;
  matches: PublicBracket['sections'][number]['rounds'][number]['matches'];
  eventSlug: string;
  timezone: string;
}) {
  const { t } = useLocale();
  return (
    <View style={{ gap: 10 }}>
      <Text style={s.heading}>{roundName(code, t)}</Text>
      {matches.map((match) => (
        <MatchCard key={match.matchNo} match={match} eventSlug={eventSlug} timezone={timezone} />
      ))}
    </View>
  );
}
