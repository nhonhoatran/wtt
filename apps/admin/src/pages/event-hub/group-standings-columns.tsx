import { Tag, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';

/** What a group row and a best-placed row have in common. `rank` is null while a group tie is open. */
export interface StandingsRow {
  rank: number | null;
  played: number;
  won: number;
  lost: number;
  gamesFor: number;
  gamesAgainst: number;
  matchPoints: number;
  qualified: boolean;
  /** Ordered by an automatic lot. */
  byLot?: boolean;
  /** Rubbers won and lost (team group rows). */
  rubbersFor?: number;
  rubbersAgainst?: number;
}

interface StandingsColumnsOptions<T> {
  /** Title of the name column, from the entry kind (VĐV / Cặp / Đội). */
  nameTitle: string;
  /** Columns only one of the two tables has (the best-placed card adds "Bảng"). */
  afterName?: ColumnsType<T>;
  /** Team events: "Trận con" (rubbers won-lost) after "Thắng-Thua". */
  rubbers?: boolean;
}

/**
 * The standings table of a group card and of the best-placed card: Hạng · {name} (+ tags) · [extra] · Trận · Thắng-Thua · [Trận con] · Ván · Điểm.
 * `afterName` slots in columns that only one of the two tables has.
 */
export function standingsColumns<T extends StandingsRow>(nameOf: (row: T) => string, { nameTitle, afterName = [], rubbers = false }: StandingsColumnsOptions<T>): ColumnsType<T> {
  const rubberColumns: ColumnsType<T> = rubbers ? [{ title: 'Trận con', align: 'right', render: (_, row) => `${row.rubbersFor ?? 0}-${row.rubbersAgainst ?? 0}` }] : [];
  return [
    { title: 'Hạng', width: 56, render: (_, row) => row.rank ?? '—' },
    {
      title: nameTitle,
      render: (_, row) => (
        <>
          {nameOf(row)} {row.qualified && <Tag color="green">Đi tiếp</Tag>}
          {row.byLot && (
            <Tooltip trigger={['hover', 'focus']} title="Xếp bằng bốc thăm tự động">
              <Tag tabIndex={0} role="note" aria-label="Bốc thăm: xếp bằng bốc thăm tự động">Bốc thăm</Tag>
            </Tooltip>
          )}
        </>
      ),
    },
    ...afterName,
    { title: 'Trận', align: 'right', dataIndex: 'played' },
    { title: 'Thắng-Thua', align: 'right', render: (_, row) => `${row.won}-${row.lost}` },
    ...rubberColumns,
    { title: 'Ván', align: 'right', render: (_, row) => `${row.gamesFor}-${row.gamesAgainst}` },
    { title: 'Điểm', align: 'right', dataIndex: 'matchPoints' },
  ];
}
