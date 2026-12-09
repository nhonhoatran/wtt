import { getDefaultSortOrder } from '@refinedev/antd';
import type { CrudSorting } from '@refinedev/core';
import { Space, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Link } from 'react-router';
import type { EVENT_LIST_COPY } from './event-list-copy';
import { eventTypeColor, formatDateRange, LIFECYCLE_COLORS, type EventRecord } from './event-labels';

type EventListText = (typeof EVENT_LIST_COPY)['vi'];

/** Columns of the events list; "Sửa" is shown only to users who may update events. */
export function eventListColumns(sorters: CrudSorting, canUpdate: boolean, t: EventListText): ColumnsType<EventRecord> {
  return [
    {
      key: 'name',
      dataIndex: 'name',
      title: t.colName,
      sorter: true,
      defaultSortOrder: getDefaultSortOrder('name', sorters),
      render: (name: string, event) => (
        <div>
          <Link to={`/events/${event.id}`}>{name}</Link>
          {event.entryCount !== undefined && (
            <div>
              <Typography.Text type="secondary">{t.registrations(event.entryCount)}</Typography.Text>
            </div>
          )}
        </div>
      ),
    },
    { key: 'eventType', title: t.eventType, render: (_, event) => <Tag color={eventTypeColor(event)}>{event.eventType.name}</Tag> },
    {
      key: 'startDate',
      dataIndex: 'startDate',
      title: t.colTime,
      sorter: true,
      defaultSortOrder: getDefaultSortOrder('startDate', sorters),
      render: (_, event) => formatDateRange(event),
    },
    {
      key: 'venue',
      title: t.colVenue,
      render: (_, event) =>
        event.venue ? (
          <div>
            <div>{event.venue.name}</div>
            {event.venue.city && <Typography.Text type="secondary">{event.venue.city}</Typography.Text>}
          </div>
        ) : (
          '—'
        ),
    },
    { key: 'subEvents', title: t.colEvents, align: 'right', render: (_, event) => event._count.subEvents },
    {
      key: 'lifecycle',
      title: t.colStatus,
      render: (_, event) => (
        <Space size={4} wrap>
          <Tag color={LIFECYCLE_COLORS[event.lifecycle]}>{t.lifecycle[event.lifecycle]}</Tag>
          {event.publishStatus === 'DRAFT' && <Tag>{t.draft}</Tag>}
        </Space>
      ),
    },
    {
      key: 'actions',
      title: t.colActions,
      render: (_, event) => (
        <Space size="middle">
          <Link to={`/events/${event.id}`}>{t.view}</Link>
          {canUpdate && <Link to={`/events/${event.id}/info`}>{t.edit}</Link>}
        </Space>
      ),
    },
  ];
}
