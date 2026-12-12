import { useEffect } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { AppLink } from '../../../../components/app-link';
import { Text, View } from 'react-native';
import type { PublicLiveScore, PublicMatchDetail } from '@kamito/shared';
import { MatchCard } from '../../../../components/match-card';
import { LoadState, Screen, Section, Button, s } from '../../../../components/ui';
import { useLocale } from '../../../../i18n/locale';
import { localized, part, roundName } from '../../../../lib/display';
import { openPublicLink } from '../../../../lib/open-link';
import { usePublic } from '../../../../lib/use-public';

const stillLive = (score: PublicLiveScore) => score.status === 'LIVE';
const matchOpen = (match: PublicMatchDetail) => match.status !== 'OFFICIAL';
export default function MatchScreen() {
  const { locale, t } = useLocale();
  const { slug, matchNo } = useLocalSearchParams<{ slug: string; matchNo: string }>();
  const path =
    slug && /^[1-9]\d{0,8}$/.test(matchNo ?? '') ? '/events/' + part(slug) + '/matches/' + matchNo : null;
  const state = usePublic<PublicMatchDetail>(path, 30_000, matchOpen);
  const live = usePublic<PublicLiveScore>(
    state.data?.status === 'LIVE' && path ? path + '/live' : null,
    3_000,
    stillLive,
  );
  const match = state.data;
  const refresh = state.refresh;
  useEffect(() => {
    if (match?.status === 'LIVE' && live.data && live.data.status !== match.status) refresh();
  }, [live.data?.status, match?.status, refresh]);
  const shown =
    match && live.data
      ? {
          ...match,
          games: live.data.games,
          games1: live.data.games1,
          games2: live.data.games2,
          status: live.data.status === 'OFFICIAL' ? ('OFFICIAL' as const) : match.status,
        }
      : match;
  return (
    <Screen
      title={t.match + ' #' + (matchNo ?? '')}
      refresh={state.refresh}
      refreshing={state.loading && Boolean(match)}
    >
      <LoadState loading={state.loading} error={state.error} hasData={Boolean(match)} retry={state.refresh} />
      {shown && (
        <>
          <Text style={s.muted}>
            {localized(shown.subEvent, locale)} · {roundName(shown.round.code, t)}
          </Text>
          <MatchCard match={shown} eventSlug={slug} timezone={shown.event.timezone} detail />
          {live.data?.current && (
            <Section title={t.live + ' · ' + t.game + ' ' + live.data.current.gameNo}>
              <Text accessibilityLiveRegion="polite" style={[s.title, { textAlign: 'center', fontSize: 44 }]}>
                {live.data.current.score1} – {live.data.current.score2}
              </Text>
            </Section>
          )}
          <LoadState loading={false} error={live.error} hasData={Boolean(live.data)} retry={live.refresh} />
          {shown.games.length > 0 && (
            <Section title={t.gameScores}>
              {shown.games.map((game) => (
                <View key={game.number} style={s.between}>
                  <Text style={s.body}>
                    {t.game} {game.number}
                  </Text>
                  <Text style={s.heading}>
                    {game.score1} – {game.score2}
                  </Text>
                </View>
              ))}
            </Section>
          )}
          {shown.resultType && shown.resultType !== 'NORMAL' && (
            <Text style={s.muted}>{t[shown.resultType]}</Text>
          )}
          {shown.stream && (
            <Button label={t.stream} onPress={() => void openPublicLink(shown.stream!.url, t.openFailed)} />
          )}
          {shown.tie && (
            <Section title={t.matches}>
              {shown.tie.rubbers.map((rubber) => (
                <View key={rubber.number} style={s.card}>
                  <Text style={s.body}>
                    {t.match} {rubber.number} · {rubber.games1 ?? '–'} – {rubber.games2 ?? '–'}
                  </Text>
                  <Text style={s.muted}>
                    {rubber.side1Players.map((player) => localized(player, locale)).join(' / ') || t.pending}{' '}
                    —{' '}
                    {rubber.side2Players.map((player) => localized(player, locale)).join(' / ') || t.pending}
                  </Text>
                </View>
              ))}
            </Section>
          )}
          <AppLink href={'/events/' + part(slug)}>
            <Text style={s.buttonText}>{t.back}</Text>
          </AppLink>
        </>
      )}
    </Screen>
  );
}
