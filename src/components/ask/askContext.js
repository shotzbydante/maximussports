/**
 * What Ask Maximus knows about where it was opened, and what it offers
 * there before anyone types.
 *
 * Pure functions of the path and a few numbers from /api/ask/status, so the
 * launcher's one-line prompt and the starter questions can be tested
 * without rendering anything. Nothing here calls the model.
 */

import { getNflTeamBySlug } from '../../sports/nfl/teams.js';
import { TEAMS as CBB_TEAMS } from '../../data/teams.js';
import { schoolName } from '../../features/ncaam/schoolName.js';
import { NBA_TEAMS, nbaNickname } from '../../sports/nba/teams.js';

const nick = (slug) => getNflTeamBySlug(slug)?.nickname || null;
/** "Duke Blue Devils" is "Duke" in a sentence. Null for a school the app has no page for. */
const CBB_NAME = new Map(CBB_TEAMS.map((t) => [t.slug, schoolName(t.name)]));
export const school = (slug) => CBB_NAME.get(slug) || null;
const NBA_SLUGS = new Set(NBA_TEAMS.map((t) => t.slug));
/** "Celtics" for an NBA slug, or null. */
export const nbaTeam = (slug) => (NBA_SLUGS.has(slug) ? nbaNickname(slug) : null);

/**
 * The page chat was opened from.
 * @returns {{ kind: 'game'|'team'|'picks'|'heat'|'home', teams: string[], key: string }}
 *   key: one per distinct context, so a prompt is offered once for each
 */
export function pageContext(pathname = '/') {
  const path = String(pathname).split('?')[0].replace(/\/+$/, '') || '/';
  if (path === '/ncaam' || path.startsWith('/ncaam/')) return collegeContext(path);
  if (path === '/nba' || path.startsWith('/nba/')) return nbaContext(path);
  const game = path.match(/^\/nfl\/games\/([a-z0-9]+)-at-([a-z0-9]+)$/);
  if (game && nick(game[1]) && nick(game[2])) return { kind: 'game', teams: [game[1], game[2]], key: `game:${game[1]}-${game[2]}` };
  const team = path.match(/^\/nfl\/teams\/([a-z0-9]+)$/);
  if (team && nick(team[1])) return { kind: 'team', teams: [team[1]], key: `team:${team[1]}` };
  if (path === '/nfl/insights') return { kind: 'picks', teams: [], key: 'picks' };
  // `afterScroll`: the line waits until the reader scrolls. On a phone it covered the first pick and the email box.
  if (path === '/max-heat') return { kind: 'heat', teams: [], key: 'heat', afterScroll: true };
  // Box Office Special pages (and /doom, its Vol. 1): college and NBA picks. College by default; a chip can name the NBA.
  // Vol. 3 (Maximus Claus) is NFL and NBA: NFL by default, like /nfl/insights.
  // `quiet`: the launcher stays but offers no line, which covered the page's headline on a phone.
  if (path === '/claus' || path === '/boxofficespecial/maximus-claus') return { kind: 'picks', teams: [], key: 'claus', quiet: true };
  if (path === '/doom') return { kind: 'picks', league: 'ncaam', teams: [], key: 'doom' };
  if (path === '/boxofficespecial' || path.startsWith('/boxofficespecial/')) return { kind: 'picks', league: 'ncaam', teams: [], key: 'boxoffice' };
  return { kind: 'home', teams: [], key: 'home' };
}

/**
 * The angle a visitor arrived with, from the link: an ad about records
 * against the spread (utm_campaign containing "ats") or ?topic=ats. The
 * starter questions then match the ad instead of the generic week.
 * @returns {'ats'|null}
 */
export function angleFor(search = '') {
  const q = new URLSearchParams(String(search || ''));
  const topic = (q.get('topic') || '').toLowerCase();
  const campaign = (q.get('utm_campaign') || '').toLowerCase();
  if (topic === 'ats' || /(^|[_-])ats([_-]|$)/.test(campaign)) return 'ats';
  return null;
}

export const ATS_STARTERS = [
  'Which teams cover the spread most this season?',
  'Which teams win but don’t cover?',
  'Which college basketball teams cover the most?',
  'Do ATS records predict anything?',
];

/** A college basketball page. `league: 'ncaam'` rides along so the answer is about the right sport. */
function collegeContext(path) {
  const base = { league: 'ncaam', teams: [] };
  const game = path.match(/^\/ncaam\/games\/(\d{6,12})$/);
  if (game) return { ...base, kind: 'game', gameId: game[1], key: `cbb-game:${game[1]}` };
  const team = path.match(/^\/ncaam\/teams\/([a-z0-9-]+)$/);
  if (team && school(team[1])) return { ...base, kind: 'team', teams: [team[1]], key: `cbb-team:${team[1]}` };
  if (path === '/ncaam/insights') return { ...base, kind: 'picks', key: 'cbb-picks' };
  return { ...base, kind: 'home', key: 'cbb-home' };
}

/** An NBA page. `league: 'nba'` rides along so the answer is about the right sport. */
function nbaContext(path) {
  const base = { league: 'nba', teams: [] };
  const team = path.match(/^\/nba\/teams\/([a-z]+)$/);
  if (team && nbaTeam(team[1])) return { ...base, kind: 'team', teams: [team[1]], key: `nba-team:${team[1]}` };
  if (path === '/nba/insights') return { ...base, kind: 'picks', key: 'nba-picks' };
  if (path === '/nba/games') return { ...base, kind: 'game', key: 'nba-games' };
  return { ...base, kind: 'home', key: 'nba-home' };
}

/**
 * What a question carries to the server about the page it was asked from.
 * The league and a college game id must ride along: the server reads a page
 * with no league as an NFL page.
 */
export function pagePayload(ctx) {
  return { kind: ctx.kind, teams: ctx.teams, ...(ctx.league ? { league: ctx.league } : {}), ...(ctx.gameId ? { gameId: ctx.gameId } : {}) };
}

/** Where the launcher lives: the home pages and the NFL, NBA and college basketball sections. Never over sign-up, checkout or admin. */
export function launcherAllowed(pathname = '/') {
  const path = String(pathname).split('?')[0].replace(/\/+$/, '') || '/';
  if (path === '/ask' || path === '/nfl/ask') return false; // the full page is already the chat
  return path === '/' || path === '/nfl' || path.startsWith('/nfl/') || path === '/max-heat' || path === '/doom' || path === '/claus'
    || path === '/boxofficespecial' || path.startsWith('/boxofficespecial/')
    || path === '/ncaam' || path.startsWith('/ncaam/')
    || path === '/nba' || path.startsWith('/nba/');
}

/**
 * The launcher's one line: a reason to tap that is true right now, and the
 * question a tap sends. `status` is /api/ask/status: { week, picks, games }.
 * @returns {{ text: string, question: string }}
 */
export function peekLine(ctx, status = {}) {
  if (ctx.league === 'ncaam') return collegePeek(ctx, status.ncaam || {});
  if (ctx.league === 'nba') return nbaPeek(ctx);
  const [a, b] = ctx.teams.map(nick);
  if (ctx.kind === 'game') return { text: `${a} at ${b}. Want my read?`, question: `Break down ${a} at ${b}` };
  if (ctx.kind === 'team') return { text: `Ask me about the ${a}.`, question: `How do the ${a} look this week?` };
  if (ctx.kind === 'heat') return { text: 'The MAX HEAT 5 are in. Ask me why.', question: 'Walk me through the MAX HEAT 5' };
  const n = Number(status.picks) || 0;
  const week = status.week || 'this week';
  if (ctx.kind === 'picks') {
    return n > 0
      ? { text: `${n} ${n === 1 ? 'pick' : 'picks'} made the cut for ${week}. Ask me why.`, question: 'Why these picks this week?' }
      : { text: 'No price clears the bar yet. Ask me what is close.', question: 'Which games are closest to a pick?' };
  }
  return n > 0
    ? { text: `I like ${n} ${n === 1 ? 'bet' : 'bets'} for ${week}. Want ${n === 1 ? 'it' : 'them'}?`, question: 'What are your best bets this week?' }
    : { text: `Lines are up for ${week}. Ask me about any game.`, question: 'What are the lines this week?' };
}

function collegePeek(ctx, board) {
  const name = school(ctx.teams[0]);
  if (ctx.kind === 'game') return { text: 'Want my read on this game?', question: 'Break down this game' };
  if (ctx.kind === 'team' && name) return { text: `Ask me about ${name}.`, question: `How good is ${name} this season?` };
  const picks = Number(board.picks) || 0;
  const leans = Number(board.leans) || 0;
  if (picks > 0) return { text: `${picks} college ${picks === 1 ? 'price beats' : 'prices beat'} the market today. Ask me which.`, question: 'What are your best college basketball bets today?' };
  if (leans > 0) return { text: 'I have a lean on every ranked game today. Want them?', question: 'What are your strongest college basketball leans today?' };
  return { text: 'College lines are going up. Ask me about any game.', question: 'What college basketball games are on today?' };
}

function nbaPeek(ctx) {
  const name = nbaTeam(ctx.teams[0]);
  if (ctx.kind === 'team' && name) return { text: `Ask me about the ${name}.`, question: `How do the ${name} look tonight?` };
  if (ctx.kind === 'picks') return { text: 'Tonight’s NBA calls are in. Ask me why.', question: 'What are your best NBA bets tonight?' };
  return { text: 'NBA lines are up. Ask me about any game.', question: 'What NBA games are on tonight?' };
}

const NBA_STARTERS = {
  picks: ['What are your best NBA bets tonight?', 'Which NBA lean do you like most, and why?', 'How are tonight’s NBA picks doing?', 'What is your NBA record this season?'],
  game: ['What NBA games are on tonight?', 'Which NBA game is the closest call tonight?', 'Who is most likely to win each game tonight?', 'What are your best NBA bets tonight?'],
};

const COLLEGE_STARTERS = {
  game: ['Break down this game', 'Who do you like here?', 'Which book has the best price on this game?', 'How do these two teams rate?'],
  picks: ['What are your best college basketball bets today?', 'Which lean do you like most, and why?', 'How are today’s college picks doing?', 'What is your college basketball record?'],
};

/**
 * Four questions to start from, fitted to the page and the visitor.
 * @param {{ kind: string, teams: string[] }} ctx
 * @param {{ followed?: string, shopPrices?: boolean }} [who] first followed team; whether price shopping is included
 */
export function starters(ctx, { followed = null, shopPrices = false, angle = null } = {}) {
  if (ctx.league === 'nba') {
    const name = nbaTeam(ctx.teams[0]);
    if (ctx.kind === 'team' && name) return [`How do the ${name} look tonight?`, `Do the ${name} play tonight?`, `Where do the ${name} sit in the standings?`, `Latest ${name} news`];
    return NBA_STARTERS[ctx.kind] || [
      'What are your best NBA bets tonight?',
      'What NBA games are on tonight?',
      'Show me the NBA standings',
      'What is your NBA record this season?',
    ];
  }
  if (ctx.league === 'ncaam') {
    const name = school(ctx.teams[0]);
    if (angle === 'ats' && ctx.kind === 'home') return ['Which college basketball teams cover the spread most?', 'Which college teams cover the least?', 'Which NFL teams cover the most this season?', 'What are your best college basketball bets today?'];
    if (ctx.kind === 'team' && name) return [`How good is ${name} this season?`, `Does ${name} play today?`, `What is the line on the ${name} game?`, 'Show me the Top 25'];
    return COLLEGE_STARTERS[ctx.kind] || [
      'What are your best college basketball bets today?',
      'Which college game is the closest call today?',
      'Which ranked team is on upset watch today?',
      'Show me the Top 25',
    ];
  }
  const [a, b] = ctx.teams.map(nick);
  if (ctx.kind === 'game') {
    return [
      `Break down ${a} at ${b}`,
      'Where is the biggest mismatch?',
      'Any injuries that matter here?',
      shopPrices ? 'Which book has the best price?' : 'What is your pick on this game?',
    ];
  }
  if (ctx.kind === 'team') {
    return [`How do the ${a} look this week?`, `Will the ${a} make the playoffs?`, `${a} injury report`, `Latest ${a} news`];
  }
  if (ctx.kind === 'heat') {
    return ['Walk me through the MAX HEAT 5', 'How are the MAX HEAT 5 doing?', 'Which MAX HEAT pick do you like most?', 'What is your record this season?'];
  }
  if (angle === 'ats' && ctx.kind === 'home') return ATS_STARTERS;
  const mine = nick(followed);
  return [
    'What are your best bets this week?',
    mine ? `Break down the ${mine} game` : 'Which game has the biggest mismatch?',
    'How are this week’s picks doing?',
    'What is your record this season?',
  ];
}

/**
 * The ideas page: what Maximus can do, as prompts to tap. Each item sends
 * `question`. When a team is known (the page's, or the first one followed)
 * the game-level prompts name it; otherwise they ask about the whole week.
 */
export function ideas(ctx, { followed = null, shopPrices = false } = {}) {
  if (ctx?.league === 'ncaam') return collegeIdeas(ctx);
  if (ctx?.league === 'nba') return nbaIdeas(ctx);
  const team = nick(ctx?.teams?.[0]) || nick(followed);
  const game = team ? `the ${team} game` : null;
  return [
    {
      title: 'This week’s calls',
      items: [
        { emoji: '🎯', title: 'Best bets this week, with the price and the book.', sub: 'Every call comes with the line, where to get it and why I like it.', question: 'What are your best bets this week?' },
        { emoji: '🧠', title: 'Ask me why. I’ll walk through the reasoning.', sub: 'The projection, the mismatch and the price gap behind a call, and how strong it is.', question: 'Walk me through the reasoning on your strongest call' },
        { emoji: '🗓️', title: 'A call on every game on the slate.', sub: 'Strong picks first, then the leans, each marked for what it is.', question: 'Give me your call on every game this week' },
        { emoji: '📺', title: 'Game on? I’ll tell you how the picks are doing.', sub: 'Live score, and whether each pick is ahead or behind.', question: 'How are this week’s picks doing?' },
      ],
    },
    {
      title: 'Matchups, unit by unit',
      items: [
        { emoji: '🧱', title: 'Position group against position group.', sub: 'Pass rush against the line, receivers against the secondary, run game against the front. I grade each unit and find the gap.', question: game ? `Where is the biggest position-group mismatch in ${game}?` : 'Which game has the biggest position-group mismatch this week?' },
        { emoji: '🏈', title: 'Quarterback check.', sub: 'Who is starting, who is in doubt, and what that does to the price.', question: game ? `How do the quarterbacks compare in ${game}?` : 'Which quarterbacks are in doubt this week?' },
        { emoji: '🌬️', title: 'Wind, rain and cold.', sub: 'I read the forecast for each stadium and say when it should move a total.', question: game ? `Does the weather matter in ${game}?` : 'Does weather matter in any game this week?' },
        { emoji: '🪤', title: 'Trap games and tough spots.', sub: 'Short weeks, long trips and early kickoffs for teams from out west.', question: 'Any trap games or tough schedule spots this week?' },
        { emoji: '🚑', title: 'Injuries that move a line.', sub: 'The report, and which absences matter to the matchup.', question: team ? `${team} injury report` : 'Which injuries matter most this week?' },
      ],
    },
    {
      title: 'Prices',
      items: [
        { emoji: '🛒', title: 'I’ll shop every book for the best number.', sub: 'Spread, total and moneyline side by side, best price marked.', question: game ? `Which book has the best price on ${game}?` : 'Which book has the best price on your strongest call?', pro: !shopPrices },
        { emoji: '⚖️', title: 'Is the line fair?', sub: 'The market’s number against my projection, and which side it favours.', question: game ? `Is the line fair in ${game}?` : 'Which line this week is furthest from your projection?' },
      ],
    },
    {
      title: 'Against the spread',
      items: [
        { emoji: '📈', title: 'Who covers, and who doesn’t.', sub: 'Every team’s record against the spread this season, next to its real record.', question: team ? `What is the ${team} record against the spread?` : 'Which teams cover the spread most this season?' },
        { emoji: '🎭', title: 'Teams that win but don’t cover.', sub: 'And the losing teams that keep covering. The gap is where the market has priced them.', question: 'Which teams win but don’t cover?' },
        { emoji: '🧪', title: 'Do ATS records predict anything?', sub: 'What 15 seasons of closing lines say, plainly.', question: 'Do ATS records predict anything?' },
      ],
    },
    {
      title: 'Teams and the season',
      items: [
        { emoji: '🏆', title: 'Playoff and title odds from thousands of simulated seasons.', sub: 'Projected wins, power rank and the road from here.', question: team ? `Will the ${team} make the playoffs?` : 'Who is most likely to win the Super Bowl?' },
        { emoji: '📊', title: 'Standings, by division or conference.', sub: 'Who is in, who is out, and who is chasing.', question: 'Show me the standings' },
        { emoji: '📰', title: 'The news that matters, with the source.', sub: 'Headlines for the league or one team, each linked to its outlet.', question: team ? `Latest ${team} news` : 'What is the biggest NFL news today?' },
      ],
    },
    {
      title: 'Keeping me honest',
      items: [
        { emoji: '📒', title: 'My record, wins and losses both.', sub: 'Every graded pick at the price it was locked at, in units.', question: 'What is your record this season?' },
        { emoji: '🔍', title: 'Which picks missed, and why.', sub: 'The misses, stated plainly, at the price they were locked at.', question: 'Which picks lost last week?' },
        { emoji: '📏', title: 'Did I beat the closing line?', sub: 'The cleanest test of whether a pick had value when it was made.', question: 'How often do your picks beat the closing line?' },
      ],
    },
  ];
}

/**
 * The ideas page on a college basketball page: what Maximus can do for
 * college hoops, then a way back to the NFL. Only things the college tools
 * can answer are offered: there is no injury report or player data.
 */
function collegeIdeas(ctx) {
  const name = school(ctx?.teams?.[0]);
  const game = ctx?.kind === 'game' ? 'this game' : name ? `the ${name} game` : null;
  return [
    {
      title: 'Today’s college calls',
      items: [
        { emoji: '🎯', title: 'Best bets today, with the price and the book.', sub: 'A recommended pick is a sportsbook price that beats the market. I name the book.', question: 'What are your best college basketball bets today?' },
        { emoji: '🧭', title: 'A lean on every ranked game.', sub: 'The side my ratings prefer against the line, marked as a lean and graded like the rest.', question: 'Give me your lean on every ranked game today' },
        { emoji: '🧠', title: 'Ask me why. I’ll walk through it.', sub: 'The market’s fair price, the book’s number and the gap between them.', question: 'Walk me through the reasoning on your strongest college call' },
        { emoji: '📺', title: 'Games on? I’ll tell you how the calls are doing.', sub: 'Live score, and whether each call is on track.', question: 'How are today’s college basketball picks doing?' },
      ],
    },
    {
      title: 'Matchups and ratings',
      items: [
        { emoji: '🏀', title: 'Break down a game.', sub: 'The line, both teams’ ratings on offense and defense, and the score my ratings project.', question: game ? `Break down ${game}` : 'Break down the best college game today' },
        { emoji: '📐', title: 'Is the line fair?', sub: 'The spread and total against what my ratings project, and which side that favours.', question: game ? `Is the line fair in ${game}?` : 'Which college line today is furthest from your ratings?' },
        { emoji: '🚨', title: 'Upset watch.', sub: 'Ranked teams laying a short number, and where the ratings like the underdog.', question: 'Which ranked team is on upset watch today?' },
        { emoji: '🏅', title: 'How good is a team, really?', sub: 'My rating for any team with its national rank on offense and defense.', question: name ? `How good is ${name} this season?` : 'Who are the top teams in your ratings?' },
        { emoji: '📈', title: 'Who covers, and who doesn’t.', sub: 'The best and worst records against the spread among ranked and featured teams.', question: name ? `What is ${name}’s record against the spread?` : 'Which college basketball teams cover the spread most?' },
      ],
    },
    {
      title: 'Prices',
      items: [
        { emoji: '🛒', title: 'I’ll shop every book for the best number.', sub: 'Spread, total and moneyline side by side. Half a point matters in college.', question: game ? `Which book has the best price on ${game}?` : 'Which book has the best price on your strongest college call?' },
      ],
    },
    {
      title: 'The slate and the poll',
      items: [
        { emoji: '🗓️', title: 'Today’s games, lines and scores.', sub: 'Every game with a ranked team, plus any other you ask for.', question: 'What college basketball games are on today?' },
        { emoji: '📊', title: 'The AP Top 25.', sub: 'The poll with each team’s record, beside my own ratings.', question: 'Show me the Top 25' },
        { emoji: '📰', title: 'The news that matters, with the source.', sub: 'College basketball headlines, each linked to its outlet.', question: 'What is the biggest college basketball news today?' },
      ],
    },
    {
      title: 'Keeping me honest',
      items: [
        { emoji: '📒', title: 'My college record, wins and losses both.', sub: 'Recommended picks and leans, graded separately, in units.', question: 'What is your college basketball record?' },
        { emoji: '🏈', title: 'I do the NFL too.', sub: 'This week’s picks, matchups unit by unit, injuries and the MAX HEAT 5.', question: 'What are your best NFL bets this week?' },
      ],
    },
  ];
}

/**
 * The ideas page on an NBA page. Only what the NBA tools can answer is
 * offered: there is no injury report, player data or price shopping.
 */
function nbaIdeas(ctx) {
  const name = nbaTeam(ctx?.teams?.[0]);
  return [
    {
      title: 'Tonight’s NBA calls',
      items: [
        { emoji: '🎯', title: 'Best bets tonight, with the win chance.', sub: 'Picks are ranked by how often they win, from 19 seasons of games, not by price gaps between books.', question: 'What are your best NBA bets tonight?' },
        { emoji: '🧭', title: 'A lean on every game.', sub: 'Lower-conviction sides and totals, marked as leans and graded like the rest.', question: 'Give me your lean on every NBA game tonight' },
        { emoji: '🏆', title: 'Who wins each game?', sub: 'The most likely winner of every game tonight, with its chance.', question: 'Who is most likely to win each NBA game tonight?' },
        { emoji: '📺', title: 'Games on? I’ll tell you how the picks are doing.', sub: 'Live score, and whether each pick is on track.', question: 'How are tonight’s NBA picks doing?' },
      ],
    },
    {
      title: 'Games and teams',
      items: [
        { emoji: '🏀', title: 'Break down a game.', sub: 'The lines, both teams’ records and standings, and my call.', question: name ? `Break down the ${name} game tonight` : 'Break down the best NBA game tonight' },
        { emoji: '🗓️', title: 'Tonight’s games, lines and scores.', sub: 'Every game with the consensus spread, total and moneyline.', question: 'What NBA games are on tonight?' },
        { emoji: '📊', title: 'The standings.', sub: 'East and West, with games back and streaks.', question: 'Show me the NBA standings' },
        { emoji: '📰', title: 'The news that matters, with the source.', sub: 'NBA headlines, each linked to its outlet.', question: name ? `Latest ${name} news` : 'What is the biggest NBA news today?' },
      ],
    },
    {
      title: 'Keeping me honest',
      items: [
        { emoji: '📒', title: 'My NBA record, wins and losses both.', sub: 'Recommended picks and leans, graded separately.', question: 'What is your NBA record this season?' },
        { emoji: '🏈', title: 'I do the NFL and college hoops too.', sub: 'This week’s NFL picks, the MAX HEAT 5, and today’s college basketball board.', question: 'What are your best NFL bets this week?' },
      ],
    },
  ];
}
