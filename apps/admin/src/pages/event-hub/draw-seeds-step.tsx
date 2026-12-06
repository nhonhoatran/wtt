import { useTable } from '@refinedev/antd';
import { Button, Flex, Table, Tooltip, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { useListPageSize } from '../../providers/use-list-page-size';
import { DrawSeedPinCell, type PinMode } from './draw-seed-pin-cell';
import { DrawSeedSuggestionModal } from './draw-seed-suggestion-modal';
import type { DrawKind, SeedPin } from './draw-types';
import type { EntryRecord, EntrySubEvent } from './entry-labels';
import { EntrySeedCell } from './entry-seed-cell';
import { entriesResource } from './entry-table';
import type { PinTarget } from './use-draw-pins';
import { useTableScroll } from '../../components/use-table-scroll';
import { FormInstanceHost } from '../../components/form-instance-host';

/** The "Ghim" column: shown for plain MAIN (positions) and GROUP with snake seeding (groups); null hides it. */
export interface SeedPinColumn {
  mode: PinMode;
  /** MAIN: seeds 1..seedCount can be pinned; GROUP: every seed. */
  seedCount: number;
  size?: number | null;
  groupCodes: string[];
  pinOf: (entryId: string) => SeedPin | undefined;
  onPin: (entryId: string, target: PinTarget | null) => void;
}

interface DrawSeedsStepProps {
  subEvent: EntrySubEvent;
  kind: DrawKind;
  pins?: SeedPinColumn | null;
}

/** Seeds are saved cell by cell (blur / Enter), the same cell as the Đăng ký tab. */
export function DrawSeedsStep({ subEvent, kind, pins }: DrawSeedsStepProps) {
  const tableScroll = useTableScroll();
  const pageSize = useListPageSize();
  const [suggesting, setSuggesting] = useState(false);
  const seedInputs = useRef(new Map<string, HTMLInputElement>());
  const stage = subEvent.hasQualifying ? [{ field: 'stage', operator: 'eq' as const, value: kind === 'QUALIFYING' ? 'QUALIFYING' : 'MAIN' }] : [];
  const { tableProps, searchFormProps } = useTable<EntryRecord>({
    resource: entriesResource(subEvent.id),
    syncWithLocation: false,
    pagination: { pageSize },
    filters: { permanent: [{ field: 'status', operator: 'eq', value: 'CONFIRMED' }, ...stage] },
    sorters: { initial: [{ field: 'seed', order: 'asc' }] },
  });
  const suggestBlockedReason =
    kind === 'QUALIFYING' ? 'Gợi ý theo BXH áp cho nhánh chính' : subEvent.rankingList ? undefined : 'Nội dung chưa gắn bảng xếp hạng';
  const rows = tableProps.dataSource ?? [];
  const pinnable = (entry: EntryRecord) => pins != null && entry.seed != null && (pins.mode === 'group' || entry.seed <= pins.seedCount);

  // A row that stopped being a pinnable seed (seed cleared or above the seed count) drops its pin.
  useEffect(() => {
    for (const row of rows) if (pins && !pinnable(row) && pins.pinOf(row.id)) pins.onPin(row.id, null);
  });

  const moveFocus = (entry: EntryRecord, backwards: boolean) => {
    const editable = rows.filter((row) => seedInputs.current.has(row.id));
    const next = editable[editable.findIndex((row) => row.id === entry.id) + (backwards ? -1 : 1)];
    if (!next) return false;
    seedInputs.current.get(next.id)?.focus();
    return true;
  };

  return (
    <Flex vertical gap="small">
      <Flex justify="space-between" align="center" wrap gap="small">
        <Flex vertical>
          <Typography.Text type="secondary">Nhập số hạt giống cho từng VĐV (để trống nếu không là hạt giống).</Typography.Text>
          {pins && <Typography.Text type="secondary">Để trống = bốc thăm theo luật. Chỉ ghim được hạt giống.</Typography.Text>}
        </Flex>
        <Tooltip title={suggestBlockedReason}>
          <span>
            <Button disabled={suggestBlockedReason !== undefined} onClick={() => setSuggesting(true)}>
              Gợi ý theo BXH
            </Button>
          </span>
        </Tooltip>
      </Flex>
      <FormInstanceHost form={searchFormProps.form} />
      <Table<EntryRecord> {...tableProps} size="small" rowKey="id" scroll={tableScroll}>
        <Table.Column<EntryRecord>
          title="Hạt giống"
          width={120}
          render={(_, entry) => (
            <EntrySeedCell
              entry={entry}
              register={(element) => (element ? seedInputs.current.set(entry.id, element) : seedInputs.current.delete(entry.id))}
              onTab={(backwards) => moveFocus(entry, backwards)}
            />
          )}
        />
        {pins && (
          <Table.Column<EntryRecord>
            title="Ghim"
            width={120}
            render={(_, entry) =>
              pinnable(entry) ? (
                <DrawSeedPinCell entry={entry} mode={pins.mode} size={pins.size} groupCodes={pins.groupCodes} pin={pins.pinOf(entry.id)} onChange={(target) => pins.onPin(entry.id, target)} />
              ) : null
            }
          />
        )}
        <Table.Column<EntryRecord> title="VĐV" render={(_, entry) => entry.competitor.displayName} />
        <Table.Column<EntryRecord>
          title="CLB"
          render={(_, entry) => [...new Set(entry.competitor.players.map((player) => player.club).filter(Boolean))].join(', ') || '—'}
        />
      </Table>
      <DrawSeedSuggestionModal subEventId={subEvent.id} open={suggesting} onClose={() => setSuggesting(false)} />
    </Flex>
  );
}
