import { useCan } from '@refinedev/core';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { Alert, Button, Empty, Flex, Skeleton, Tag, Typography } from 'antd';
import { apiFetch } from '../../api/http-client';
import { whenText } from '../results/match-when-text';
import { entryCountsKey, type EntryCount, type EntrySubEvent } from './entry-labels';
import type { HubTabContext } from './hub-tab-context';
import { OnlineRegistrationTable } from './online-registration-table';
import { capacityText, pendingOf } from './online-registration-labels';
import { RegistrationCodeSearch } from './registration-code-search';
import { subEventsKey } from './sub-event-labels';
import { SubEventPills, useSubEventParam } from './sub-event-pills';
import { useRegistrationCounts } from './use-online-registrations';
import { LoadError } from '../../components/load-error';

/** "Đăng ký trực tuyến" tab: requests from visitor accounts waiting for the organiser, per content. */
export function OnlineRegistrationsTab({ event }: HubTabContext) {
  const canOverride = useCan({ resource: 'tournaments', action: 'manage' }).data?.can ?? false;
  const subEvents = useQuery({
    queryKey: subEventsKey(event.id),
    queryFn: async () => (await apiFetch<{ data: EntrySubEvent[] }>(`/admin/events/${event.id}/sub-events`)).data,
  });
  const entryCounts = useQuery({
    queryKey: entryCountsKey(event.id),
    queryFn: async () => (await apiFetch<{ data: EntryCount[] }>(`/admin/events/${event.id}/entry-counts`)).data,
  });
  const pending = useRegistrationCounts(event.id);
  const [selected, select] = useSubEventParam(subEvents.data ?? []);
  // A transfer code found by the event-wide search, with the content it was found in; picking a pill by hand drops it.
  const [hit, setHit] = useState<{ code: string; subEventId: string }>();
  // Bumped by a pill pick: the search box starts clean.
  const [searchEpoch, setSearchEpoch] = useState(0);
  const found = useCallback((subEventId: string, code: string) => {
    select(subEventId);
    setHit({ code, subEventId });
  }, [select]);
  const cleared = useCallback(() => setHit(undefined), []);

  if (subEvents.isLoading) return <Skeleton active />;
  if (subEvents.isError || !subEvents.data) {
    return <LoadError title="Không tải được nội dung thi đấu" onRetry={() => subEvents.refetch()} />;
  }
  if (!selected) return <Empty description="Chưa có nội dung" />;

  // Back after a hit, or a stale content list, shows another pill: the code then does not apply.
  const code = hit && hit.subEventId === selected.id ? hit.code : undefined;
  const hasFees = subEvents.data.some((subEvent) => subEvent.entryFeeVnd > 0);
  const registrationWindow = event.registrationWindow;
  const windowText = registrationWindow
    ? `Mở ${whenText(registrationWindow.opensAt, event.timezone)} – Đóng ${whenText(registrationWindow.closesAt, event.timezone)}`
    : 'Chưa đặt thời gian đăng ký trực tuyến';
  const confirmed = entryCounts.data?.find((row) => row.subEventId === selected.id)?.confirmed ?? 0;
  const refreshCounts = () => Promise.all([pending.refetch(), entryCounts.refetch()]);

  return (
    <Flex vertical gap="middle">
      {hasFees && <RegistrationCodeSearch key={searchEpoch} eventId={event.id} applied={code} onFound={found} onClear={cleared} />}
      <Flex vertical>
        <Typography.Text type="secondary">{windowText}</Typography.Text>
        <Typography.Text type="secondary">{`Đã nhận ${selected.code}: ${capacityText(confirmed, selected.maxEntries)}`}</Typography.Text>
      </Flex>
      <SubEventPills
        subEvents={subEvents.data}
        selectedId={selected.id}
        onSelect={(id) => {
          setHit(undefined);
          setSearchEpoch((epoch) => epoch + 1);
          select(id);
        }}
        renderMeta={(id) => <Tag bordered={false}>{pendingOf(pending.data, id)}</Tag>}
      />
      {(pending.isError || entryCounts.isError) && (
        <Alert
          type="warning"
          showIcon
          message="Không tải được số đăng ký của từng nội dung."
          action={
            <Button size="small" onClick={() => void refreshCounts()}>
              Thử lại
            </Button>
          }
        />
      )}
      <OnlineRegistrationTable key={`${selected.id}:${code ?? ''}`} eventId={event.id} subEventId={selected.id} canOverride={canOverride} code={code} hasFees={hasFees} onCountsChanged={refreshCounts} />
    </Flex>
  );
}
