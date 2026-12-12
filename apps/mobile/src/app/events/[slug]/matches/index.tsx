import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import type { PublicEventDetail, PublicMatchList } from '@kamito/shared';
import { MatchCard } from '../../../../components/match-card';
import { Empty, LoadState, Pagination, Pills, Screen, Search } from '../../../../components/ui';
import { useLocale } from '../../../../i18n/locale';
import { query } from '../../../../lib/api';
import { part } from '../../../../lib/display';
import { usePublic } from '../../../../lib/use-public';

type State = 'live' | 'completed' | 'upcoming';
export default function MatchesScreen() {
  const { t } = useLocale();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const [filter, setFilter] = useState<State>('live');
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const event = usePublic<PublicEventDetail>(slug ? '/events/' + part(slug) : null);
  const state = usePublic<PublicMatchList>(
    slug ? '/events/' + part(slug) + '/matches' + query({ state: filter, q: search, page }) : null,
  );
  return (
    <Screen title={t.matches} refresh={state.refresh} refreshing={state.loading && Boolean(state.data)}>
      <Search
        value={text}
        onChange={setText}
        onSubmit={() => {
          setSearch(text.trim());
          setPage(1);
        }}
        placeholder={t.searchPlayers}
      />
      <Pills
        value={filter}
        onChange={(value) => {
          setFilter(value);
          setPage(1);
        }}
        items={[
          { value: 'live', label: t.LIVE },
          { value: 'upcoming', label: t.SCHEDULED },
          { value: 'completed', label: t.OFFICIAL },
        ]}
      />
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
                key={match.matchNo}
                match={match}
                eventSlug={slug}
                timezone={event.data?.timezone ?? 'Asia/Ho_Chi_Minh'}
              />
            ))
          ) : (
            <Empty search={Boolean(search)} />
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
