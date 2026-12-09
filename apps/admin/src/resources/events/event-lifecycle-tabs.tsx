import { EVENT_LIFECYCLES, type EventLifecycle } from '@kamito/shared';
import { Tabs } from 'antd';
import { useCopy } from '../../i18n/define-copy';
import type { LifecycleCounts } from './event-labels';
import { EVENT_LIST_COPY } from './event-list-copy';

const ALL = 'ALL';

interface EventLifecycleTabsProps {
  active: EventLifecycle | undefined;
  counts: LifecycleCounts | undefined;
  onChange: (lifecycle: EventLifecycle | undefined) => void;
}

/** Lifecycle tabs are mutually exclusive, so the four counts add up to "Tất cả". */
export function EventLifecycleTabs({ active, counts, onChange }: EventLifecycleTabsProps) {
  const t = useCopy(EVENT_LIST_COPY);
  const label = (text: string, key: keyof LifecycleCounts) => (counts ? `${text} (${counts[key]})` : text);
  return (
    <Tabs
      activeKey={active ?? ALL}
      onChange={(key) => onChange(key === ALL ? undefined : (key as EventLifecycle))}
      items={[
        { key: ALL, label: label(t.all, 'ALL') },
        ...EVENT_LIFECYCLES.map((lifecycle) => ({ key: lifecycle, label: label(t.lifecycle[lifecycle] ?? lifecycle, lifecycle) })),
      ]}
    />
  );
}
