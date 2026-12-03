import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { EmptyState } from '../../../../../../components/common/empty-state';
import { EventShell } from '../../../../../../components/events/event-shell';
import { MatchCard } from '../../../../../../components/matches/match-card';
import { MatchTable } from '../../../../../../components/matches/match-table';
import cardStyles from '../../../../../../components/matches/match-card.module.css';
import { TeamHeader } from '../../../../../../components/teams/team-header';
import { TeamRosterTable } from '../../../../../../components/teams/team-roster-table';
import { pickLocalized } from '../../../../../../i18n/pick-localized';
import { loadEventPage } from '../../../../../../lib/event-page';
import { getTeam, isUrlPart } from '../../../../../../lib/public-data';
import { eventPageMetadata } from '../../../../../../lib/page-metadata';

interface TeamPageProps {
  params: Promise<{ locale: string; slug: string; teamSlug: string }>;
}

async function loadTeam(params: TeamPageProps['params']) {
  const [page, { teamSlug }] = await Promise.all([loadEventPage(params), params]);
  if (!isUrlPart(teamSlug)) notFound();
  const team = await getTeam(page.event.slug, teamSlug);
  if (!team) notFound();
  return { ...page, team, teamName: pickLocalized(page.locale, team.team.name, team.team.nameEn) };
}

export async function generateMetadata({ params }: TeamPageProps): Promise<Metadata> {
  const { locale, event, team, teamName } = await loadTeam(params);
  return eventPageMetadata(locale, event, `/teams/${team.team.slug}`, `${teamName} · ${pickLocalized(locale, team.subEvent.name, team.subEvent.nameEn)}`);
}

/** A team of a team event: its members (captain marked) and its ties, under the event's players tab. */
export default async function TeamPage({ params }: TeamPageProps) {
  const { locale, event, team, teamName, t } = await loadTeam(params);
  return (
    <EventShell event={event} locale={locale} t={t} active="players">
      <TeamHeader page={team} locale={locale} />
      <TeamRosterTable members={team.members} caption={`${t.teams.members} · ${teamName}`} locale={locale} t={t} />
      <h2 className="section-title">{t.teams.ties}</h2>
      {team.ties.length === 0 ? (
        <EmptyState text={t.teams.noTies} />
      ) : (
        <>
          <ul className={`${cardStyles.list} ${cardStyles.cardsOnly}`}>
            {team.ties.map((m) => (
              <li key={m.matchNo}>
                <MatchCard match={m} eventSlug={event.slug} locale={locale} timeZone={event.timezone} t={t} />
              </li>
            ))}
          </ul>
          <MatchTable matches={team.ties} eventSlug={event.slug} locale={locale} timeZone={event.timezone} t={t} />
        </>
      )}
    </EventShell>
  );
}
