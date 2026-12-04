import '@ant-design/v5-patch-for-react-19';
import { DndContext, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { Refine } from '@refinedev/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from 'antd';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { StepUpProvider } from '../../src/components/step-up-modal';
import { accessControlProvider } from '../../src/providers/access-control-provider';
import { dataProvider } from '../../src/providers/data-provider';
import { SessionGrid } from '../../src/pages/event-hub/session-grid';
import { todayInZone } from '../../src/pages/event-hub/schedule-types';
import { useScheduleBoard } from '../../src/pages/event-hub/use-schedule-board';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const TIME_ZONE = 'Asia/Ho_Chi_Minh';
const session = {
  id: 'session-am', eventId: 'fixture-event', venueId: null, date: todayInZone(TIME_ZONE), code: 'AM', name: 'Buổi sáng', nameEn: null,
  startTime: '08:00', endTime: '18:00', matchCount: 2,
  tables: [{ tableId: 'table-1', code: 'B1', displayName: null, order: 1, umpire: null }, { tableId: 'table-2', code: 'B2', displayName: null, order: 2, umpire: null }],
};

// The same wiring as the schedule tab: one board (selection), the grid that polls and reconciles it.
function Fixture() {
  const board = useScheduleBoard('fixture-event');
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  return <DndContext sensors={sensors}><SessionGrid eventId="fixture-event" timeZone={TIME_ZONE} session={session} canUpdate board={board} /></DndContext>;
}

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <BrowserRouter>
      <App>
        <Refine dataProvider={dataProvider} accessControlProvider={accessControlProvider} options={{ disableTelemetry: true }}>
          <StepUpProvider><Fixture /></StepUpProvider>
        </Refine>
      </App>
    </BrowserRouter>
  </QueryClientProvider>,
);
