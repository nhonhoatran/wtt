import { useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';
import type { PublicGroups } from '@kamito/shared';
import { MatchCard } from '../../../components/match-card';
import { Empty, LoadState, Screen, Section, s } from '../../../components/ui';
import { useLocale } from '../../../i18n/locale';
import { sideName, part } from '../../../lib/display';
import { usePublic } from '../../../lib/use-public';

export default function GroupsScreen() {
  const { locale, t } = useLocale();
  const params = useLocalSearchParams<{ slug: string; code?: string }>();
  const slug = Array.isArray(params.slug) ? params.slug[0] : params.slug;
  const code = Array.isArray(params.code) ? params.code[0] : params.code;
  const state = usePublic<PublicGroups>(slug && code ? `/events/${part(slug)}/groups/${part(code)}` : null);
  return (
    <Screen title={t.groups} refresh={state.refresh} refreshing={state.loading && Boolean(state.data)}>
      <LoadState
        loading={state.loading}
        error={state.error}
        hasData={Boolean(state.data)}
        retry={state.refresh}
      />
      {state.data?.groups.length ? (
        state.data.groups.map((group) => (
          <Section key={group.code} title={`${t.group} ${group.code}`}>
            <View style={s.card}>
              {group.standings.map((row, index) => (
                <View key={index} style={s.between}>
                  <View style={s.grow}>
                    <Text style={s.body}>
                      {row.rank ?? '—'}. {sideName(row.side, locale, t)}
                    </Text>
                    <Text style={s.small}>
                      {row.played} {t.playedShort} · {row.won} {t.won} · {row.lost} {t.lost}
                      {row.qualified ? ` · ${t.qualified}` : ''}
                    </Text>
                  </View>
                  <Text style={s.body}>
                    {row.matchPoints} {t.points}
                  </Text>
                </View>
              ))}
            </View>
            {group.matches.map((match) => (
              <MatchCard
                key={match.matchNo}
                match={match}
                eventSlug={slug!}
                timezone={state.data!.event.timezone}
              />
            ))}
          </Section>
        ))
      ) : state.data ? (
        <Empty />
      ) : null}
      {state.data?.bestPlaced && (
        <Section title={t.sourceBest}>
          {state.data.bestPlaced.rows.map((row, index) => (
            <View key={index} style={s.card}>
              <Text style={s.body}>
                {row.rank}. {sideName(row.side, locale, t)}
              </Text>
              <Text style={s.muted}>
                {t.group} {row.group} · {row.matchPoints} {t.points}
                {row.qualified ? ` · ${t.qualified}` : ''}
              </Text>
            </View>
          ))}
        </Section>
      )}
    </Screen>
  );
}
