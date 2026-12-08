import { useQuery } from '@tanstack/react-query';
import { Alert, App, Button, Empty, Flex, Skeleton, Tag, Typography } from 'antd';
import { useMemo, useState, type ReactNode } from 'react';
import { apiFetch } from '../../api/http-client';
import { DrawRevealButton, type RevealLink } from '../draw-reveal/draw-reveal-button';
import { revealBallCount, type RevealSwitch } from '../draw-reveal/draw-reveal-plan';
import { AdminBracketView, type CellActionTarget } from './admin-bracket-view';
import { DrawActionBar } from './draw-action-bar';
import { DrawEntryActionModal, type DrawActionTarget } from './draw-entry-action-modal';
import { DRAW_LOCKED_LABEL, DRAW_STATUS_COLORS, DRAW_STATUS_LABELS, drawSectionTitle, drawViewKey } from './draw-labels';
import { draftPinEntries } from './draw-pin-rules';
import { DrawProcessSteps } from './draw-process-steps';
import { DrawStickyActions } from './draw-sticky-actions';
import { drawViewSummaryText } from './draw-summary-text';
import type { BracketData, DrawKind, DrawRef, DrawSummary, GroupsData } from './draw-types';
import { DrawWizard } from './draw-wizard';
import type { DrawPreviewInitial } from './use-draw-preview';
import type { EntrySubEvent } from './entry-labels';
import { GroupTablesView } from './group-tables-view';
import { findSameClubGroups, sameClubSummary } from './same-club-groups';
import { useDrawCall } from './use-draw-call';
import { LoadError } from '../../components/load-error';
import { StatusTag } from '../../components/status-tag';

interface DrawPanelProps {
  eventId: string;
  subEvent: EntrySubEvent;
  kind: DrawKind;
  draws: DrawRef[];
  canUpdate: boolean;
  /** Refetch the overview and every open draw view. */
  refresh: () => Promise<unknown>;
}

/** A draft's pins come back with the seed count they were checked against, so an untouched redraw keeps them valid. */
const draftPins = (draft: DrawSummary) => (draft.pins?.length ? { pins: draft.pins, ...(draft.seedCount != null && { seedCount: draft.seedCount }) } : {});

/** Redrawing a MAIN draft starts from its switches (only those that are on) and its pins; undefined when there is nothing to carry. */
function mainDraftInitial(draft: DrawSummary): DrawPreviewInitial | undefined {
  const initial: DrawPreviewInitial = { ...(draft.separateByUnit && { separateByUnit: true }), ...(draft.balanceByesByHalf && { balanceByesByHalf: true }), ...draftPins(draft) };
  return Object.keys(initial).length > 0 ? initial : undefined;
}

/** One draw kind of a sub-event as a page section: steps, status, group tables / bracket and the action bar. */
export function DrawPanel({ eventId, subEvent, kind, draws, canUpdate, refresh }: DrawPanelProps) {
  const { message } = App.useApp();
  const ref = draws.find((item) => item.kind === kind);
  const title = drawSectionTitle(kind, subEvent.format);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [action, setAction] = useState<DrawActionTarget | null>(null);
  const { call, report } = useDrawCall(refresh);
  const view = useQuery({
    queryKey: drawViewKey(ref?.id),
    enabled: Boolean(ref),
    queryFn: async () => (await apiFetch<{ data: BracketData & GroupsData & RevealSwitch }>(`/admin/draws/${ref!.id}/${kind === 'GROUP' ? 'groups' : 'bracket'}`)).data,
  });
  const conflicts = useMemo(() => (kind === 'GROUP' && view.data ? findSameClubGroups(view.data.groups) : []), [kind, view.data]);

  const reveal = useMemo<RevealLink | null>(
    () => (ref && view.data?.revealScreen ? { href: `/events/${eventId}/draws/${ref.id}/reveal`, ballCount: revealBallCount(kind, view.data) } : null),
    [eventId, kind, ref, view.data],
  );

  const draftData = kind === 'GROUP' && ref?.status === 'DRAFT' ? view.data : undefined;
  const groupInitial = draftData?.advancePerGroup
    ? { advancePerGroup: draftData.advancePerGroup, bestPlacedCount: draftData.bestPlacedCount ?? 0, ...(draftData.groupCount ? { groupCount: draftData.groupCount } : {}), groupSeedingMode: draftData.groupSeedingMode, separateByUnit: draftData.separateByUnit, ...draftPins(draftData) }
    : undefined;
  const initial = groupInitial ?? (kind === 'MAIN' && ref?.status === 'DRAFT' && view.data ? mainDraftInitial(view.data) : undefined);
  const pinEntries = initial && 'pins' in initial && view.data ? draftPinEntries(view.data) : undefined;
  const wizard = <DrawWizard subEvent={subEvent} kind={kind} initial={initial} pinEntries={pinEntries} open={wizardOpen} onClose={() => setWizardOpen(false)} onDrawn={refresh} />;
  const heading = (extra?: string, tags?: ReactNode) => (
    <Flex gap="small" align="center" wrap>
      <Typography.Title level={4} style={{ margin: 0 }}>
        {title}
      </Typography.Title>
      {tags}
      {extra && <Typography.Text type="secondary">{extra}</Typography.Text>}
    </Flex>
  );

  if (!ref) {
    const needsGroups = kind === 'MAIN' && subEvent.format === 'GROUP_KNOCKOUT' && draws.find((item) => item.kind === 'GROUP')?.status !== 'PUBLISHED';
    return (
      <Flex vertical gap="middle" component="section" data-draw-kind={kind}>
        {heading(undefined, <Tag>Chưa bốc</Tag>)}
        <DrawProcessSteps kind={kind} draw={undefined} />
        <Empty description={needsGroups ? 'Công bố vòng bảng trước để bốc thăm vòng loại trực tiếp.' : 'Chưa bốc thăm'}>
          {canUpdate && !needsGroups && (
            <Button type="primary" onClick={() => setWizardOpen(true)}>
              Bốc thăm
            </Button>
          )}
        </Empty>
        {wizard}
      </Flex>
    );
  }
  if (view.isLoading) return <Skeleton active />;
  if (view.isError || !view.data) {
    return <LoadError title={`Không tải được ${title.toLowerCase()}`} onRetry={() => view.refetch()} />;
  }

  const data = view.data;
  const draft = data.status === 'DRAFT';
  const swap = async (positionA: string, positionB: string) => {
    try {
      await call(() => apiFetch(`/admin/draws/${data.id}/swap`, { method: 'POST', body: { positionA, positionB, expectedVersion: data.version } }));
      message.success('Đã đổi chỗ hai VĐV');
      await refresh();
    } catch (error) {
      report(error);
    }
  };

  return (
    <Flex vertical gap="middle" component="section" data-draw-kind={kind}>
      {heading(
        drawViewSummaryText(kind, data),
        <>
          <StatusTag status={data.status} labels={DRAW_STATUS_LABELS} colors={DRAW_STATUS_COLORS} />
          {data.locked && <Tag color="blue">{DRAW_LOCKED_LABEL}</Tag>}
        </>,
      )}
      <DrawProcessSteps kind={kind} draw={ref} />
      {draft && (
        <Alert
          type="warning"
          showIcon
          message={
            <>
              <strong>Bản xem trước chưa công bố.</strong>
              {conflicts.length > 0 ? ` Lưu ý: ${sameClubSummary(conflicts)}.${canUpdate && !data.locked ? ' Bấm "Đổi chỗ" ở VĐV để tách, hoặc bốc thăm lại.' : ''}` : canUpdate && !data.locked ? ' Kiểm tra rồi bấm Công bố để VĐV và khán giả thấy.' : ''}
            </>
          }
          action={
            conflicts.length > 0 &&
            canUpdate &&
            !data.locked && (
              <Button size="small" type="link" onClick={() => setWizardOpen(true)}>
                Bốc thăm lại
              </Button>
            )
          }
        />
      )}
      {kind === 'GROUP' ? (
        <GroupTablesView data={data} kind={subEvent.discipline.competitorKind} canUpdate={canUpdate} call={call} report={report} onChanged={refresh} onWithdraw={(entry) => setAction({ mode: 'group-member', entry })} />
      ) : (
        <AdminBracketView
          data={data}
          canUpdate={canUpdate}
          onSwap={swap}
          onEntryAction={(target: CellActionTarget) => setAction({ mode: 'cell', ...target })}
          call={call}
          report={report}
          onChanged={refresh}
        />
      )}
      {!canUpdate && reveal && <DrawRevealButton {...reveal} />}
      {canUpdate && (
        <DrawStickyActions sticky={draft}>
          <DrawActionBar
            subEvent={subEvent}
            kind={kind}
            draws={draws}
            draw={data}
            reveal={reveal}
            call={call}
            report={report}
            onChanged={refresh}
            onReroll={() => setWizardOpen(true)}
            onUnpublish={() => setAction({ mode: 'unpublish' })}
          />
        </DrawStickyActions>
      )}
      {wizard}
      <DrawEntryActionModal target={action} data={data} call={call} onClose={() => setAction(null)} onDone={refresh} />
    </Flex>
  );
}
