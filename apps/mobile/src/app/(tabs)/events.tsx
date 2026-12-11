import { useState } from 'react';
import type { PublicEventList } from '@kamito/shared';
import { EventCard } from '../../components/event-card';
import { Empty, LoadState, Pagination, Pills, Screen, Search } from '../../components/ui';
import { useLocale } from '../../i18n/locale';
import { query } from '../../lib/api';
import { usePublic } from '../../lib/use-public';

type Status = 'all' | 'upcoming' | 'ongoing' | 'completed';
export default function EventsScreen() {
  const { t } = useLocale();
  const [text, setText] = useState('');
  const [searchText, setSearchText] = useState('');
  const [status, setStatus] = useState<Status>('all');
  const [page, setPage] = useState(1);
  const path = `/events${query({ q: searchText || undefined, status: status === 'all' ? undefined : status, page })}`;
  const state = usePublic<PublicEventList>(path);
  return (
    <Screen title={t.events} refresh={state.refresh} refreshing={state.loading && Boolean(state.data)}>
      <Search
        value={text}
        onChange={setText}
        onSubmit={() => {
          setSearchText(text.trim());
          setPage(1);
        }}
        placeholder={t.searchEvents}
      />
      <Pills
        value={status}
        onChange={(value) => {
          setStatus(value);
          setPage(1);
        }}
        items={[
          { value: 'all', label: t.all },
          { value: 'upcoming', label: t.UPCOMING },
          { value: 'ongoing', label: t.ONGOING },
          { value: 'completed', label: t.COMPLETED },
        ]}
      />
      <LoadState
        loading={state.loading}
        error={state.error}
        hasData={Boolean(state.data)}
        retry={state.refresh}
      />
      {state.data?.items.length ? (
        <>
          {state.data.items.map((event) => (
            <EventCard key={event.slug} event={event} />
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
