import { getDefaultFilter, type CrudFilter, type CrudFilters } from '@refinedev/core';
import { Button, DatePicker, Flex, Grid, Input, Select, theme, type FormInstance } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useEffect, useState } from 'react';
import { useCopy } from '../i18n/define-copy';
import { COMMON_COPY } from './common-copy';
import { ActiveFilterChips, type ActiveFilterChip } from './active-filter-chips';
import { FormInstanceHost } from './form-instance-host';

export type FilterFieldDef =
  | { kind: 'search'; field: string; placeholder: string }
  | { kind: 'select'; field: string; placeholder: string; options: { value: string; label: string }[]; showSearch?: boolean; onSearch?: (text: string) => void }
  | { kind: 'dateRange'; fromField: string; toField: string; placeholder: [string, string] };

interface ListFilterBarProps {
  fields: FilterFieldDef[];
  filters: CrudFilters;
  setFilters: (filters: CrudFilters, behavior?: 'merge' | 'replace') => void;
  /**
   * `setCurrentPage` from Refine's useTable. Refine keeps the page number when a filter changes, so a filter picked
   * on page 2 would query a page that no longer exists; every filter change therefore returns to page 1.
   */
  setCurrentPage: (page: number) => void;
  /** `searchFormProps.form` from Refine's useTable. */
  searchForm?: FormInstance;
  /** Adds a removable chip per applied filter below the row, and names the clear button "Đặt lại". */
  showActiveChips?: boolean;
}

const eq = (field: string, value: unknown): CrudFilter => ({ field, operator: 'eq', value });

const SEARCH_WIDTH = 280;
const SELECT_MIN_WIDTH = 160;

/** Keeps typed text while focused, but follows the applied filter (e.g. after "Xóa lọc"). */
export function SearchInput({
  placeholder,
  applied,
  onSearch,
  compact,
  loading,
  status,
  onTextChange,
}: {
  placeholder: string;
  applied?: string;
  onSearch: (value: string) => void;
  compact: boolean;
  /** Spinner for a search that runs its own request. */
  loading?: boolean;
  status?: 'error';
  onTextChange?: (value: string) => void;
}) {
  const [text, setText] = useState(applied ?? '');
  useEffect(() => setText(applied ?? ''), [applied]);
  return (
    <Input.Search
      allowClear
      loading={loading}
      status={status}
      placeholder={placeholder}
      value={text}
      onChange={(event) => {
        setText(event.target.value);
        onTextChange?.(event.target.value);
      }}
      onSearch={onSearch}
      style={{ width: compact ? '100%' : SEARCH_WIDTH }}
    />
  );
}

function chipsFor(def: FilterFieldDef, keyword: (value: string) => string, current: (field: string) => string | undefined, set: (next: CrudFilter[]) => void): ActiveFilterChip[] {
  if (def.kind === 'dateRange') {
    const from = current(def.fromField);
    const to = current(def.toField);
    if (!from && !to) return [];
    const show = (iso?: string) => (iso ? dayjs(iso).format('DD/MM/YYYY') : '…');
    return [{ key: def.fromField, label: `${show(from)} – ${show(to)}`, onClear: () => set([eq(def.fromField, undefined), eq(def.toField, undefined)]) }];
  }
  const value = current(def.field);
  if (!value) return [];
  const label = def.kind === 'select' ? `${def.placeholder}: ${def.options.find((option) => option.value === value)?.label ?? value}` : keyword(value);
  return [{ key: def.field, label, onClear: () => set([eq(def.field, undefined)]) }];
}

/** The one filter row above every admin table. Each change returns the table to page 1 (see `setCurrentPage`). */
export function ListFilterBar({ fields, filters, setFilters, setCurrentPage, searchForm, showActiveChips = false }: ListFilterBarProps) {
  const { token } = theme.useToken();
  const t = useCopy(COMMON_COPY);
  // Phones: the search takes a full row and the other filters share rows instead of leaving half the width empty.
  const compact = Grid.useBreakpoint().md === false;
  // Bumped by "Xóa lọc" so the search box also drops text typed but not yet submitted.
  const [clearCount, setClearCount] = useState(0);
  const clearAll = () => {
    setCurrentPage(1);
    setFilters([], 'replace');
    setClearCount((count) => count + 1);
  };
  const current = (field: string) => getDefaultFilter(field, filters, 'eq') as string | undefined;
  const set = (next: CrudFilter[]) => {
    setCurrentPage(1);
    setFilters(next, 'merge');
  };
  const hasAny = filters.some((filter) => 'value' in filter && filter.value !== undefined && filter.value !== '');

  const chips: ActiveFilterChip[] = showActiveChips ? fields.flatMap((def) => chipsFor(def, t.keyword, current, (next) => set(next))) : [];

  return (
    <Flex wrap gap="small" style={{ marginBottom: token.margin }}>
      <FormInstanceHost form={searchForm} />
      {fields.map((def) => {
        if (def.kind === 'search') {
          return (
            <SearchInput
              key={`${def.field}:${clearCount}`}
              placeholder={def.placeholder}
              applied={current(def.field)}
              onSearch={(value) => set([eq(def.field, value.trim() || undefined)])}
              compact={compact}
            />
          );
        }
        if (def.kind === 'select') {
          return (
            <Select
              key={def.field}
              allowClear
              showSearch={def.showSearch}
              filterOption={def.onSearch ? false : undefined}
              onSearch={def.onSearch}
              placeholder={def.placeholder}
              value={current(def.field)}
              options={def.options}
              onChange={(value) => set([eq(def.field, value)])}
              style={{ minWidth: SELECT_MIN_WIDTH, flex: compact ? `1 1 ${SELECT_MIN_WIDTH}px` : undefined }}
            />
          );
        }
        const from = current(def.fromField);
        const to = current(def.toField);
        return (
          <DatePicker.RangePicker
            key={def.fromField}
            placeholder={def.placeholder}
            format="DD/MM/YYYY"
            value={from || to ? [from ? dayjs(from) : null, to ? dayjs(to) : null] : null}
            onChange={(range: [Dayjs | null, Dayjs | null] | null) =>
              set([
                eq(def.fromField, range?.[0]?.startOf('day').toISOString()),
                eq(def.toField, range?.[1]?.endOf('day').toISOString()),
              ])
            }
          />
        );
      })}
      {hasAny && <Button onClick={clearAll}>{showActiveChips ? t.resetFilters : t.clearFilters}</Button>}
      <ActiveFilterChips chips={chips} />
    </Flex>
  );
}
