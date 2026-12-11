import { useState } from 'react';
import type { PublicPlayerList } from '@kamito/shared';
import { PlayerRow } from '../../components/player-row';
import { Empty, LoadState, Pagination, Screen, Search } from '../../components/ui';
import { useLocale } from '../../i18n/locale';
import { query } from '../../lib/api';
import { usePublic } from '../../lib/use-public';

export default function PlayersScreen() {
  const { t } = useLocale();
  const [text, setText] = useState('');
  const [searchText, setSearchText] = useState('');
  const [page, setPage] = useState(1);
  const state = usePublic<PublicPlayerList>(`/players${query({ q: searchText || undefined, page })}`);
  return (
    <Screen title={t.players} refresh={state.refresh} refreshing={state.loading && Boolean(state.data)}>
      <Search
        value={text}
        onChange={setText}
        onSubmit={() => {
          setSearchText(text.trim());
          setPage(1);
        }}
        placeholder={t.searchPlayers}
      />
      <LoadState
        loading={state.loading}
        error={state.error}
        hasData={Boolean(state.data)}
        retry={state.refresh}
      />
      {state.data?.items.length ? (
        <>
          {state.data.items.map((player) => (
            <PlayerRow key={player.slug} player={player} />
          ))}
          <Pagination
            page={state.data.page}
            pageSize={state.data.pageSize}
            total={state.data.total}
            onChange={setPage}
          />
        </>
      ) : state.data ? (
        <Empty search={Boolean(searchText)} />
      ) : null}
    </Screen>
  );
}
