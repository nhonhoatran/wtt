import { useGetIdentity } from '@refinedev/core';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, ConfigProvider, Result, Skeleton, theme } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { apiFetch } from '../../api/http-client';
import { BackLink } from '../../components/back-link';
import { LoadError } from '../../components/load-error';
import type { CurrentUser } from '../../providers/current-user';
import { drawSectionTitle, drawsOverviewKey, drawViewKey } from '../event-hub/draw-labels';
import type { BracketData, DrawOverviewRow, GroupsData } from '../event-hub/draw-types';
import type { EntrySubEvent } from '../event-hub/entry-labels';
import { subEventsKey, subEventTitle } from '../event-hub/sub-event-labels';
import { useScreenWakeLock } from '../umpire/use-screen-wake-lock';
import { DrawRevealBracketBoard } from './draw-reveal-bracket-board';
import { DrawRevealControls } from './draw-reveal-controls';
import { DrawRevealGroupBoard } from './draw-reveal-group-board';
import { DrawRevealHeader } from './draw-reveal-header';
import { buildBracketReveal, buildGroupReveal, targetText, type RevealPlan, type RevealSwitch } from './draw-reveal-plan';
import { updateRevealParams } from './draw-reveal-url-params';
import { endOfPot, parseStep, revealedUpTo } from './draw-reveal-progress';
import { DrawRevealStage } from './draw-reveal-stage';
import { DARK_PALETTE, paletteVars } from './draw-reveal-theme';
import { useDrawRevealTheme } from './use-draw-reveal-theme';
import { useDrawRevealAutoplay, type AutoplaySpeed } from './use-draw-reveal-autoplay';
import { useDrawRevealFullscreen } from './use-draw-reveal-fullscreen';
import { useDrawRevealKeys } from './use-draw-reveal-keys';
import styles from './draw-reveal.module.css';

type ViewData = BracketData & GroupsData & RevealSwitch;

/** Full-screen, read-only page that announces a stored draw ball by ball (V5a). Never writes; the result was fixed when the draw ran. */
export function DrawRevealPage() {
  const { eventId = '', drawId = '' } = useParams();
  const { token } = theme.useToken();
  const { data: user } = useGetIdentity<CurrentUser>();
  const [params, setParams] = useSearchParams();
  const overview = useQuery({ queryKey: drawsOverviewKey(eventId), queryFn: async () => (await apiFetch<{ data: DrawOverviewRow[] }>(`/admin/events/${eventId}/draws`)).data });
  const event = useQuery({ queryKey: ['admin-event', eventId], queryFn: async () => (await apiFetch<{ data: { name: string } }>(`/admin/events/${encodeURIComponent(eventId)}`)).data });
  const subEvent = overview.data?.find((row) => row.draws.some((draw) => draw.id === drawId));
  // The overview has no discipline, so a sub-event without its own name is titled from the sub-event list.
  const subEvents = useQuery({ queryKey: subEventsKey(eventId), enabled: Boolean(subEvent && !subEvent.name), queryFn: async () => (await apiFetch<{ data: EntrySubEvent[] }>(`/admin/events/${eventId}/sub-events`)).data });
  const fullSub = subEvents.data?.find((row) => row.id === subEvent?.subEventId);
  const kind = subEvent?.draws.find((draw) => draw.id === drawId)?.kind;
  const view = useQuery({
    queryKey: drawViewKey(drawId),
    enabled: Boolean(kind),
    refetchOnWindowFocus: true,
    staleTime: 0,
    queryFn: async () => (await apiFetch<{ data: ViewData }>(`/admin/draws/${drawId}/${kind === 'GROUP' ? 'groups' : 'bracket'}`)).data,
  });
  // The result the reveal started with; a newer one only replaces it through "Tải lại".
  const [pinned, setPinned] = useState<ViewData | null>(null);
  useEffect(() => {
    if (!pinned && view.data) setPinned(view.data);
  }, [pinned, view.data]);
  const data = pinned ?? view.data ?? null;
  const stale = Boolean(data && view.data && (view.data.version !== data.version || view.data.status !== data.status));

  const built = useMemo<{ plan: RevealPlan } | { error: true } | null>(() => {
    if (!data || !kind) return null;
    try {
      return { plan: kind === 'GROUP' ? buildGroupReveal(data) : buildBracketReveal(data) };
    } catch {
      return { error: true };
    }
  }, [data, kind]);
  const plan = built && 'plan' in built ? built.plan : null;

  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<AutoplaySpeed>(4);
  const fullscreen = useDrawRevealFullscreen();
  useScreenWakeLock();
  // The step lives in state (read from ?step= once) and is mirrored to the URL; reading it back from the URL on every render would drop fast key presses.
  const [chosen, setChosen] = useState<number | null>(null);
  const step = chosen !== null && plan ? Math.min(chosen, plan.steps.length) : (plan ? parseStep(plan, params.get('step')) : 0);
  const stepRef = useRef(step);
  if (chosen === null || !plan) stepRef.current = step;
  const total = plan?.steps.length ?? 0;
  const goTo = useCallback(
    (next: number) => {
      // Before the plan exists a key press must not wipe the ?step= position waiting to be restored.
      if (total === 0) return;
      const bounded = Math.min(Math.max(next, 0), total);
      stepRef.current = bounded;
      setChosen(bounded);
      updateRevealParams(setParams, (copy) => (bounded === 0 ? copy.delete('step') : copy.set('step', String(bounded))));
    },
    [setParams, total],
  );
  const manual = useCallback((next: number) => { setPlaying(false); goTo(next); }, [goTo]);
  const next = useCallback(() => manual(stepRef.current + 1), [manual]);
  const back = useCallback(() => manual(stepRef.current - 1), [manual]);
  const revealTheme = useDrawRevealTheme(params, setParams, (pinned ?? view.data)?.revealOptions?.theme);
  useDrawRevealKeys(next, back, revealTheme.toggle);
  useDrawRevealAutoplay(playing, speed, () => { goTo(stepRef.current + 1); return stepRef.current < total; }, () => setPlaying(false));
  const reload = () => { setPlaying(false); setChosen(0); stepRef.current = 0; setPinned(view.data ?? null); updateRevealParams(setParams, (copy) => copy.delete('step')); };

  const dark = revealTheme.theme === 'dark';
  const vars = dark ? paletteVars(DARK_PALETTE) : { '--r-page': token.colorBgLayout, '--r-card': token.colorBgContainer, '--r-text': token.colorText, '--r-muted': token.colorTextSecondary, '--r-border': token.colorBorderSecondary, '--r-accent': token.colorPrimary, '--r-accent-bg': token.colorPrimaryBg, '--r-flash': token.colorPrimary, '--r-empty': token.colorBorderSecondary } as CSSProperties;
  const hub = <BackLink to={`/events/${eventId}/draws`}>Về tab Bốc thăm</BackLink>;
  const shell = (body: ReactNode) => (
    <ConfigProvider theme={dark ? { algorithm: theme.darkAlgorithm, token: { colorPrimaryBorder: DARK_PALETTE.accent } } : undefined}>
      <div className={styles.page} style={vars} data-theme={revealTheme.theme} data-idle={fullscreen.idle || undefined}>{body}</div>
    </ConfigProvider>
  );

  if (!overview.data && overview.isLoading) return shell(<Skeleton active />);
  if (!overview.data && overview.isError) return shell(<LoadError title="Không tải được trạng thái bốc thăm" onRetry={() => overview.refetch()} />);
  if (!kind) return shell(<Result status="404" title="Không tìm thấy nhánh bốc thăm" extra={hub} />);
  if (!data) return shell(view.isError ? <LoadError title="Không tải được kết quả bốc thăm" onRetry={() => view.refetch()} /> : <Skeleton active />);
  if ((view.data?.revealScreen ?? data.revealScreen) !== true) {
    return shell(<Result status="info" title="Màn hình bốc thăm trực quan đang tắt" subTitle="Bật ở Cài đặt, nhóm Bốc thăm: Bật màn hình bốc thăm trực quan." extra={hub} />);
  }
  if (built && 'error' in built) return shell(<Result status="error" title="Không dựng được màn hình bốc thăm cho nhánh này" extra={hub} />);
  if (!plan || plan.steps.length === 0) return shell(<Result status="info" title="Nhánh này chưa có VĐV để bốc" extra={hub} />);

  const placed = revealedUpTo(plan, step);
  const latest = step > 0 ? plan.steps[step - 1] : undefined;
  const title = subEvent ? `${subEvent.name ?? (fullSub ? subEventTitle(fullSub) : subEvent.code)} · ${drawSectionTitle(kind, subEvent.format)}` : '';
  return shell(
    <>
      <DrawRevealHeader siteName={user?.siteName?.vi ?? ''} eventName={event.data?.name} title={title} status={data.status} step={step} total={total} options={data.revealOptions} theme={revealTheme.theme} onToggleTheme={revealTheme.toggle} />
      {(view.isError || overview.isError) && <Alert type="warning" showIcon message="Mất kết nối. Bảng vẫn giữ kết quả đang chiếu." />}
      {stale && (
        <Alert type="warning" showIcon message="Kết quả bốc thăm đã thay đổi (bốc lại hoặc đổi chỗ). Tải lại để công bố từ đầu." action={<Button size="small" type="primary" onClick={reload}>Tải lại</Button>} />
      )}
      <div className={styles.layout}>
        <DrawRevealStage plan={plan} step={step} />
        {plan.board.kind === 'groups' ? (
          <DrawRevealGroupBoard board={plan.board} placed={placed} latest={latest} />
        ) : (
          <DrawRevealBracketBoard board={plan.board} fixed={plan.fixed} kind={kind} placed={placed} latest={latest} />
        )}
      </div>
      <div role="status" aria-live="polite" className={styles.srOnly}>{latest ? `${latest.name} ${targetText(latest.target)}` : ''}</div>
      <DrawRevealControls
        step={step}
        total={total}
        playing={playing}
        speed={speed}
        fullscreen={fullscreen}
        onNext={next}
        onBack={back}
        onPotEnd={() => manual(endOfPot(plan, stepRef.current))}
        onTogglePlay={() => setPlaying((value) => !value)}
        onSpeed={setSpeed}
        onRestart={() => manual(0)}
      />
    </>,
  );
}
