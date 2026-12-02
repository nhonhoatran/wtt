import { Tag } from 'antd';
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
  /** Ordered by an automatic lot (best-placed rows only). */
  byLot?: boolean;
}

/**
 * The standings table of a group card and of the best-placed card: Hạng · VĐV (+ tags) · [extra] · Trận · Thắng-Thua · Ván · Điểm.
 * `afterName` slots in columns that only one of the two tables has (the best-placed card adds "Bảng").
 */
export function standingsColumns<T extends StandingsRow>(nameOf: (row: T) => string, afterName: ColumnsType<T> = []): ColumnsType<T> {
  return [
    { title: 'Hạng', width: 56, render: (_, row) => row.rank ?? '—' },
    {
      title: 'VĐV',
      render: (_, row) => (
        <>
          {nameOf(row)} {row.qualified && <Tag color="green">Đi tiếp</Tag>}
          {row.byLot && <Tag>Bốc thăm</Tag>}
        </>
      ),
    },
    ...afterName,
    { title: 'Trận', align: 'right', dataIndex: 'played' },
    { title: 'Thắng-Thua', align: 'right', render: (_, row) => `${row.won}-${row.lost}` },
    { title: 'Ván', align: 'right', render: (_, row) => `${row.gamesFor}-${row.gamesAgainst}` },
    { title: 'Điểm', align: 'right', dataIndex: 'matchPoints' },
  ];
}
