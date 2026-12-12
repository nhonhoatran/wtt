import { AppLink } from '../../components/app-link';
import { Text } from 'react-native';
import type { PublicRankingOverview } from '@kamito/shared';
import { PlayerRow } from '../../components/player-row';
import { Empty, LoadState, Screen, Section } from '../../components/ui';
import { useLocale } from '../../i18n/locale';
import { localized, part } from '../../lib/display';
import { usePublic } from '../../lib/use-public';

export default function RankingsScreen() {
  const { locale, t } = useLocale();
  const state = usePublic<PublicRankingOverview>('/rankings');
  return (
    <Screen title={t.rankings} refresh={state.refresh} refreshing={state.loading && Boolean(state.data)}>
      <LoadState
        loading={state.loading}
        error={state.error}
        hasData={Boolean(state.data)}
        retry={state.refresh}
      />
      {state.data?.items.length ? (
        state.data.items.map((list) => (
          <Section key={list.list.code} title={localized(list.list, locale)}>
            <TextMeta
              text={`${t.asOf}: ${list.asOfDate ?? '—'} · ${list.list.method === 'ELO' ? t.rating : t.points}`}
            />
            <>
              {list.items.map((row) => (
                <PlayerRow key={`${list.list.code}-${row.rank}`} player={row.player} row={row} />
              ))}
            </>
            <AppLink href={`/rankings/${part(list.list.code)}`}>
              <TextButton text={t.viewAll} />
            </AppLink>
          </Section>
        ))
      ) : state.data ? (
        <Empty />
      ) : null}
    </Screen>
  );
}
function TextMeta({ text }: { text: string }) {
  return <Text style={{ color: '#53677A', fontSize: 14 }}>{text}</Text>;
}
function TextButton({ text }: { text: string }) {
  return (
    <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '700', textAlign: 'center' }}>{text}</Text>
  );
}
