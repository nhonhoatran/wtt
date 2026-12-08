import type { AdminRegistrationRow } from '@kamito/shared';
import { useQuery } from '@tanstack/react-query';
import { Flex, Grid, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../../api/http-client';
import { adminListUrl } from '../../api/admin-list-url';
import { requestRelogin } from '../../api/relogin-request';
import { SearchInput } from '../../components/list-filter-bar';
import { lostSessionCode } from '../results/lost-session-code';
import { paymentCodeFromText } from './online-registration-labels';

interface RegistrationCodeSearchProps {
  eventId: string;
  /** The code the table is narrowed to, if any; it also fills the box. */
  applied?: string;
  /** A hit: select that content and narrow its table to the code. */
  onFound: (subEventId: string, code: string) => void;
  onClear: () => void;
}

/** Finds a registration by the transfer code on a bank-statement line, across every content of the event. */
export function RegistrationCodeSearch({ eventId, applied, onFound, onClear }: RegistrationCodeSearchProps) {
  const compact = Grid.useBreakpoint().md === false;
  const prefix = useRef<string | undefined>(undefined);
  const [submitted, setSubmitted] = useState<string | null>(null);
  // The result line belongs to the text that was searched; typing hides it.
  const [dismissed, setDismissed] = useState(false);
  // Keyed by the code: an older answer can never replace a newer one.
  const lookup = useQuery({
    queryKey: ['admin-registration-code', eventId, submitted],
    enabled: submitted !== null,
    gcTime: 0,
    // Refine defaults every query to keepPreviousData; a lookup must never act on another code's answer.
    placeholderData: undefined,
    retry: (count, error) => !lostSessionCode(error) && count < 1,
    queryFn: async () => {
      const url = adminListUrl('/admin/registrations', { page: 1, pageSize: 1, filters: { eventId, code: submitted ?? '' } });
      const body = await apiFetch<{ data: AdminRegistrationRow[]; paymentCodePrefix?: string }>(url);
      // The prefix setting may differ from the default: the next pasted line is read with it.
      if (body.paymentCodePrefix) prefix.current = body.paymentCodePrefix;
      return body.data[0] ?? null;
    },
  });
  const { data: hit, dataUpdatedAt, errorUpdatedAt, refetch } = lookup;
  const missed = submitted !== null && lookup.isSuccess && hit === null;
  const lostCode = lostSessionCode(lookup.error);

  const handled = useRef(0);
  useEffect(() => {
    if (submitted === null || !hit || handled.current === dataUpdatedAt) return;
    handled.current = dataUpdatedAt;
    onFound(hit.subEvent.id, hit.payment?.code ?? submitted);
  }, [submitted, hit, dataUpdatedAt, onFound]);

  // A miss restores the table but keeps the searched text; any other drop of the code (a pill, Back) empties the box.
  const clearingForMiss = useRef(false);
  const wasApplied = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (missed && applied) {
      clearingForMiss.current = true;
      onClear();
    }
  }, [missed, applied, onClear]);
  useEffect(() => {
    if (wasApplied.current && !applied) {
      if (clearingForMiss.current) clearingForMiss.current = false;
      else setSubmitted(null);
    }
    wasApplied.current = applied;
  }, [applied]);

  const asked = useRef(0);
  useEffect(() => {
    if (!lostCode || asked.current === errorUpdatedAt) return;
    asked.current = errorUpdatedAt;
    void requestRelogin(lostCode).then((signedIn) => {
      if (signedIn) void refetch();
    });
  }, [lostCode, errorUpdatedAt, refetch]);

  const search = (text: string) => {
    setDismissed(false);
    if (!text.trim()) {
      setSubmitted(null);
      return onClear();
    }
    const code = paymentCodeFromText(text, prefix.current);
    if (code === submitted) void refetch();
    else setSubmitted(code);
  };

  const failed = submitted !== null && lookup.isError && !lostCode;
  return (
    <Flex vertical gap="small">
      <SearchInput
        placeholder="Tìm theo mã chuyển khoản"
        applied={applied ?? submitted ?? undefined}
        onSearch={search}
        onTextChange={() => setDismissed(true)}
        loading={submitted !== null && lookup.isFetching}
        status={failed && !dismissed ? 'error' : undefined}
        compact={compact}
      />
      {missed && !dismissed && (
        <Typography.Text type="secondary" role="status">
          {`Không có đăng ký nào có mã ${submitted}.`}
        </Typography.Text>
      )}
      {failed && !dismissed && (
        <Typography.Text type="danger" role="alert">
          Không tìm được, thử lại
        </Typography.Text>
      )}
    </Flex>
  );
}
