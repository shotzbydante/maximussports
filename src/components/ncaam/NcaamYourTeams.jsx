/**
 * NcaamYourTeams — the teams the reader follows, each with today's game and
 * line when it has one. The light version of the old pinned-teams panel.
 */

import { Link } from 'react-router-dom';
import { getPinnedTeams } from '../../utils/pinnedTeams';
import { getTeamBySlug } from '../../data/teams';
import TeamLogo from '../shared/TeamLogo';
import { SectionHead, Chevron } from '../nfl/home/HomeParts';
import { fmtLine, statusText, tipShort } from './ncaamFormat';
import h from '../nfl/home/home.module.css';

const COLS = { gridTemplateColumns: '26px minmax(0, 1fr) auto' };

function todayLine(game, slug) {
  if (!game) return 'No game today';
  const isHome = game.teams.home.slug === slug;
  const opp = isHome ? game.teams.away : game.teams.home;
  const versus = `${game.venue?.neutralSite ? 'vs' : isHome ? 'vs' : 'at'} ${opp.rank ? `No. ${opp.rank} ` : ''}${opp.name}`;
  if (game.status !== 'upcoming') {
    const us = isHome ? game.teams.home : game.teams.away;
    return `${us.score ?? 0}-${opp.score ?? 0} ${versus}, ${statusText(game)}`;
  }
  const s = game.market?.pregameSpread;
  const line = s == null ? null : fmtLine(isHome ? s : -s);
  return [versus, tipShort(game.startTime), line].filter(Boolean).join(', ');
}

export default function NcaamYourTeams({ games = [] }) {
  const teams = getPinnedTeams().map(getTeamBySlug).filter(Boolean).slice(0, 6);
  const byTeam = new Map();
  for (const g of games) { byTeam.set(g.teams.home.slug, g); byTeam.set(g.teams.away.slug, g); }
  return (
    <section className={h.section} aria-label="Your teams">
      <SectionHead title="Your teams" />
      <div className={`${h.card} ${h.cardFlush}`}>
        {teams.length === 0 && (
          <div className={h.empty} style={{ border: 0 }}>
            <b>Follow a team</b>
            Its games, lines and our call on them show up here.
          </div>
        )}
        {teams.map((t) => (
          <Link key={t.slug} to={`/ncaam/teams/${t.slug}`} className={h.raceRow} style={COLS}>
            <TeamLogo team={t} size={26} />
            <span className={h.raceName}>{t.name}</span>
            <span className={h.raceShare}>{todayLine(byTeam.get(t.slug), t.slug)}</span>
          </Link>
        ))}
        <Link to="/ncaam/teams" className={h.cardFoot}>
          <span>{teams.length === 0 ? 'Pick your teams' : 'All teams'}</span>
          <Chevron size={12} />
        </Link>
      </div>
    </section>
  );
}
