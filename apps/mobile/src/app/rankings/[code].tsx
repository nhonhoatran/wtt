import { useLocalSearchParams } from 'expo-router';
import { Text } from 'react-native';
import type { PublicRankingList } from '@kamito/shared';
import { PlayerRow } from '../../components/player-row';
import { Empty, LoadState, Pagination, Screen, s } from '../../components/ui';
import { useLocale } from '../../i18n/locale';
import { query } from '../../lib/api';
import { localized, part } from '../../lib/display';
import { usePublic } from '../../lib/use-public';
import { useState } from 'react';

export default function RankingListScreen() {
  const { locale, t } = useLocale();
  const params = useLocalSearchParams<{ code: string }>();
  const code = Array.isArray(params.code) ? params.code[0] : params.code;
  const [page, setPage] = useState(1);
  const state = usePublic<PublicRankingList>(code ? `/rankings/${part(code)}${query({ page })}` : null);
  return (
    <Screen
      title={state.data ? localized(state.data.list, locale) : t.rankings}
      refresh={state.refresh}
      refreshing={state.loading && Boolean(state.data)}
    >
      <LoadState
        loading={state.loading}
        error={state.error}
        hasData={Boolean(state.data)}
        retry={state.refresh}
      />
      {state.data ? (
        <>
          {
            <Text style={s.muted}>
              {state.data.list.method === 'ELO' ? t.rating : t.points} · {t.asOf}:{' '}
              {state.data.asOfDate ?? '—'}
            </Text>
          }
          {state.data.items.length ? (
            state.data.items.map((row) => (
              <PlayerRow key={row.player.slug ?? row.rank} player={row.player} row={row} />
            ))
          ) : (
            <Empty />
          )}
          <Pagination
            page={state.data.page}
            pageSize={state.data.pageSize}
            total={state.data.total}
            onChange={setPage}
          />
        </>
      ) : null}
    </Screen>
  );
}
