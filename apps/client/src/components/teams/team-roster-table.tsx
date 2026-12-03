import type { PublicTeamPage } from '@kamito/shared';
import type { Dictionary } from '../../i18n/get-dictionary';
import type { Locale } from '../../i18n/locales';
import { ScrollRegion } from '../common/scroll-region';
import tableStyles from '../matches/match-score-table.module.css';
import { SidePlayers } from '../players/side-players';
import playerStyles from '../players/players.module.css';

/** Members of a team: number, public name (profile link when public) with the captain mark, club. */
export function TeamRosterTable({ members, caption, locale, t }: { members: PublicTeamPage['members']; caption: string; locale: Locale; t: Dictionary }) {
  return (
    <ScrollRegion label={caption}>
      <table className={tableStyles.table}>
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{t.groups.rank}</th>
            <th scope="col" className={tableStyles.nameCol}>{t.players.name}</th>
            <th scope="col" className={tableStyles.nameCol}>{t.players.club}</th>
          </tr>
        </thead>
        <tbody>
          {members.map((member, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              <th scope="row" className={tableStyles.nameCol}>
                <SidePlayers side={{ seed: null, quota: null, players: [member], team: null }} locale={locale} />
                {member.isCaptain && <span className={playerStyles.club}>{t.teams.captain}</span>}
              </th>
              <td className={tableStyles.nameCol}>{member.club ?? ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}
