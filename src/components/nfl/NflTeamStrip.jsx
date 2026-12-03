/**
 * NflTeamStrip — every NFL team's logo in one sideways-scrolling row, each a
 * link to that team's page. It is how the team pages are found from the
 * NFL home, the signed-in home and the landing page.
 *
 * @param {object} props
 * @param {string} props.surface         where it sits, for the click event
 * @param {'light'|'dark'} [props.tone]  dark on the landing page's navy field
 */

import { Link } from 'react-router-dom';
import { NFL_TEAMS } from '../../sports/nfl/teams';
import { track } from '../../analytics/index';
import NflLogo from './NflLogo';
import st from './NflTeamStrip.module.css';

export default function NflTeamStrip({ surface, tone = 'light' }) {
  return (
    <ul className={`${st.strip} ${tone === 'dark' ? st.dark : ''}`} aria-label="NFL team pages">
      {NFL_TEAMS.map((team) => (
        <li key={team.slug}>
          <Link
            to={`/nfl/teams/${team.slug}`}
            className={st.team}
            aria-label={`${team.name} team page`}
            title={team.name}
            onClick={() => track('team_strip_click', { sport: 'nfl', surface, team: team.slug })}
          >
            <span className={st.logo}><NflLogo slug={team.slug} size={30} /></span>
            <span className={st.abbrev}>{team.abbrev}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
