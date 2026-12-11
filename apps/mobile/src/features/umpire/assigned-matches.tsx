import { useState } from 'react';
import { Text, View } from 'react-native';
import { AppLink } from '../../components/app-link';
import { Notice, Pagination, Pills, Screen, Search, s } from '../../components/ui';
import { useLocale } from '../../i18n/locale';
import { query } from '../../lib/api';
import { time } from '../../lib/display';
import type { AssignedPage } from './contracts';
import { errorText, useUmpireCopy } from './copy';
import { useStaffSession } from './session';
import { StaffAccount } from './staff-gate';
import { useStaffData } from './use-staff-data';

export function AssignedMatches() {
  const t = useUmpireCopy();
  const { locale, t: publicCopy } = useLocale();
  const { session } = useStaffSession();
  const [status, setStatus] = useState<'OPEN' | 'OFFICIAL'>('OPEN');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [page, setPage] = useState(1);
  const list = useStaffData<AssignedPage>(`/umpire/matches${query({ status, q: search, page })}`, 15_000);
  return <Screen title={session?.user.role === 'UMPIRE' ? t.list : t.allMatches}
    refresh={list.refresh} refreshing={list.loading}>
    <StaffAccount />
    <Pills items={[{ value: 'OPEN', label: t.open }, { value: 'OFFICIAL', label: t.official }]}
      value={status} onChange={(value) => { setStatus(value); setPage(1); }} />
    <Search value={draft} onChange={setDraft} onSubmit={() => { setSearch(draft); setPage(1); }} placeholder={t.search} />
    {list.error && <Notice text={errorText(list.error, t)!} />}
    {list.loading && !list.data && <Text style={s.muted}>{publicCopy.loading}</Text>}
    {list.data?.data.length === 0 && <Text style={s.body}>{t.noMatches}</Text>}
    {list.data?.data.map((match) => <AppLink key={match.id} href={`/umpire/matches/${match.id}`} variant="card">
      <View style={{ gap: 8 }}>
        <Text style={s.muted}>{match.eventName} · {match.subEventName}</Text>
        <Text style={s.heading}>#{match.matchNo} · {publicCopy[match.status]}</Text>
        <Text style={s.body}>{match.side1?.displayName ?? publicCopy.pending}</Text>
        <Text style={s.body}>{match.side2?.displayName ?? publicCopy.pending}</Text>
        <Text style={s.muted}>{match.tableName ?? '—'} · {time(match.scheduledAt, locale, match.eventTimezone ?? 'UTC')}</Text>
        {!match.ready && <Text style={s.small}>{t.notReady}</Text>}
        <Text style={[s.body, { fontWeight: '700' }]}>{t.openMatch} →</Text>
      </View>
    </AppLink>)}
    {list.data && <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onChange={setPage} />}
  </Screen>;
}
