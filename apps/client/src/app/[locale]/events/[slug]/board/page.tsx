import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { todayInTimezone } from '@kamito/shared';
import { VenueBoard } from '../../../../../components/schedule/venue-board';
import { pickBoardSession } from '../../../../../components/schedule/venue-board-model';
import { pickLocalized } from '../../../../../i18n/pick-localized';
import { loadEventPage } from '../../../../../lib/event-page';
import { noindexPageMetadata } from '../../../../../lib/page-metadata';
import { getSchedule } from '../../../../../lib/public-data';
import { serverEnv } from '../../../../../lib/server-env';

interface BoardPageProps {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: BoardPageProps): Promise<Metadata> {
  const { locale, event, t } = await loadEventPage(params);
  return noindexPageMetadata(`${pickLocalized(locale, event.name, event.nameEn)} · ${t.board.title}`);
}

/** Public, read-only venue screen: every table of one session on a single grid. Site chrome is hidden by CSS (`data-kiosk`). */
export default async function VenueBoardPage({ params, searchParams }: BoardPageProps) {
  const { locale, event, t } = await loadEventPage(params);
  const [schedule, query] = await Promise.all([getSchedule(event.slug), searchParams]);
  if (!schedule) notFound();
  // pickBoardSession only accepts a code the schedule lists, so a made-up value falls back.
  const requested = typeof query.session === 'string' ? query.session : null;
  const sessionCode = pickBoardSession(schedule, requested, todayInTimezone(schedule.event.timezone));
  // The board refreshes whatever the lifecycle: a TV set up the evening before must pick up the day by itself.
  const refresh = { periodSeconds: serverEnv.matchdayRevalidateSeconds(), renderedAt: new Date().toISOString() };
  return <VenueBoard schedule={schedule} sessionCode={sessionCode} locale={locale} t={t} refresh={refresh} ongoing={event.lifecycle === 'ONGOING'} />;
}
