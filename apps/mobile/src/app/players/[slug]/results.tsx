import { useLocalSearchParams } from 'expo-router';
import type { PublicPlayerResults } from '@kamito/shared';
import { MatchCard } from '../../../components/match-card';
import { Empty, LoadState, Pagination, Screen } from '../../../components/ui';
import { useLocale } from '../../../i18n/locale';
import { part } from '../../../lib/display';
import { query } from '../../../lib/api';
import { usePublic } from '../../../lib/use-public';
import { useState } from 'react';

export default function PlayerResultsScreen() {
  const { t } = useLocale();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const [page, setPage] = useState(1);
  const state = usePublic<PublicPlayerResults>(
    slug ? `/players/${part(slug)}/results${query({ page })}` : null,
  );
  return (
    <Screen title={t.matchHistory} refresh={state.refresh} refreshing={state.loading && Boolean(state.data)}>
      <LoadState
        loading={state.loading}
        error={state.error}
        hasData={Boolean(state.data)}
        retry={state.refresh}
      />
      {state.data && (
        <>
          {state.data.items.length ? (
            state.data.items.map((match) => (
              <MatchCard
                key={`${match.event.slug}-${match.matchNo}`}
                match={match}
                eventSlug={match.event.slug}
                timezone={match.event.timezone}
              />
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
      )}
    </Screen>
  );
}
