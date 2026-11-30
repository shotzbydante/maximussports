/**
 * wallCopy — what the sign-up wall says on a given page.
 *
 * The wall is the same component everywhere, but a visitor who tapped into
 * Raiders at Browns should be told what is behind this wall, not a line
 * about the whole section. Returns the heading, the supporting line, the
 * button label and, for the NFL, a question that opens Ask Maximus as a
 * second way forward. A page that marks its own wall (GateStart) keeps its
 * heading and supporting line; the button and the question still come from here.
 */
import { getNflTeamBySlug } from '../../sports/nfl/teams';

const GENERIC = {
  mlb: { title: 'See the full MLB board', sub: 'Every matchup, pick, odds insight and team brief.' },
  nba: { title: 'See the full NBA board', sub: 'Every game tonight, the picks, team intel and the daily brief.' },
  nfl: { title: 'See the full NFL board', sub: 'Every game this week, the picks with their reasons, team intel and season projections.' },
  ncaam: { title: 'See the full college basketball board', sub: 'Every game today, the picks with their reasons, rankings and team intel.' },
};

const nick = (slug) => { const t = getNflTeamBySlug(slug); return t?.nickname || t?.name || null; };

export function wallCopy({ sport = 'mlb', pathname = '' } = {}) {
  const base = { ...(GENERIC[sport] || GENERIC.mlb), button: 'Open the full page', ask: null, askLabel: null };
  if (sport === 'ncaam') {
    const ask = { ask: 'What are your best college basketball bets today?', askLabel: 'Not ready? Ask for the best bets' };
    if (/^\/ncaam\/insights\/?$/.test(pathname)) {
      return { ...base, title: 'See the call on every game', sub: 'Every spread, total and moneyline today, with the reasons, the prices at each sportsbook and the graded record.', button: 'Show me the full board', ...ask };
    }
    if (/^\/ncaam\/games\/[^/]+\/?$/.test(pathname)) {
      return { ...base, title: 'See the full breakdown', sub: 'Our call on the spread and the total, how the two teams rate, and the line at each sportsbook.', button: 'Show me the full breakdown', ask: 'Break down this game', askLabel: 'Not ready? Ask about this game' };
    }
    if (/^\/ncaam\/games\/?$/.test(pathname)) {
      return { ...base, title: 'See every game today', sub: 'Live scores, lines and our call on every featured game, plus the rest of Division I.', button: 'Show me every game', ...ask };
    }
    return base;
  }
  if (sport !== 'nfl') return base;

  const game = /^\/nfl\/games\/([a-z0-9]+)-at-([a-z0-9]+)\/?$/i.exec(pathname);
  const away = game && nick(game[1]);
  const home = game && nick(game[2]);
  if (away && home) {
    const g = `${away} at ${home}`;
    return {
      title: `See the full ${g} breakdown`,
      sub: 'The matchup position by position, injuries, the line at each sportsbook and our call on the spread, total and moneyline.',
      button: 'Show me the full breakdown',
      ask: `Who do you like in ${g}?`,
      askLabel: 'Not ready? Ask about this game',
    };
  }

  const team = /^\/nfl\/teams\/([a-z0-9-]+)\/?$/i.exec(pathname);
  const name = team && nick(team[1]);
  if (name) {
    return {
      title: `See everything on the ${name}`,
      sub: 'Ratings for every starter, the schedule with our call on each game, injuries and the latest news.',
      button: 'Show me the full team page',
      ask: `How do the ${name} look this week?`,
      askLabel: `Not ready? Ask about the ${name}`,
    };
  }

  return {
    ...base,
    button: /^\/nfl\/insights\/?$/.test(pathname) ? 'Show me the full board' : 'Open the full page',
    ask: 'What are your best bets this week?',
    askLabel: 'Not ready? Ask for the best bets',
  };
}
