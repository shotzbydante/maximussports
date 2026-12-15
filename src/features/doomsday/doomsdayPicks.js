/**
 * The Doomsday basketball locks (Dec 15-16, 2026): the seven picks from the
 * "It's Doomsday for the sportsbooks" Instagram carousel, as published.
 *
 * The four college picks come from the ncaam-picks-v2.1.0 board and the three
 * NBA reads are nba-picks-v3.2.0 leans (no NBA pick reached Top Play that
 * night). Prices are as locked; lines have moved since. `gameId` is the ESPN
 * event id used by the picks tables, so results can be joined later.
 *
 * Copy changes go here; the page (src/pages/Doomsday.jsx) only renders it.
 */

const espnNcaa = (id) => `https://a.espncdn.com/i/teamlogos/ncaa/500/${id}.png`;
const espnNba = (abbr) => `https://a.espncdn.com/i/teamlogos/nba/500/${abbr}.png`;

export const DOOMSDAY = {
  campaign: 'doomsday_locks_dec15',
  title: 'It’s Doomsday for the sportsbooks',
  sub: 'because Maximus has the basketball locks for this week.',
  window: 'Tue Dec 15 – Wed Dec 16',
  record: [
    { sport: 'NBA', value: '17-6', label: 'NBA Top Play totals', sub: '+5.2 units since Nov 22' },
    { sport: 'NCAAM', value: '279-219', label: 'College basketball picks', sub: '+38.9 units since Nov 22' },
  ],
  rules: [
    { title: 'The number has to be wrong', body: 'College: a price at least 1.5 points better than the 12-book market (1 point on totals). NBA: only a signal with a winning live record earns Top Play.' },
    { title: 'The model has to be hot', body: 'Every signal is re-graded daily on its last 50 picks. A cold one is benched to a lean automatically.' },
    { title: 'Every call is graded', body: 'Locked before tip-off at a real price and graded in public, win or lose.' },
  ],
};

/** role: 'top' (Top Play), 'rec' (Recommended), 'lean'. */
export const DOOMSDAY_PICKS = [
  {
    id: 'ncaam-401912713-runline-home', sport: 'ncaam', gameId: '401912713', role: 'top',
    label: 'NC State +1.5', price: -121, book: 'BetRivers', winChance: '55.6%',
    startTime: '2026-12-16T00:00:00Z', network: 'ESPN2',
    away: { name: 'North Carolina', abbr: 'UNC', logo: espnNcaa(153) },
    home: { name: 'NC State', abbr: 'NCST', logo: espnNcaa(152) },
    why: ['We locked +1.5. All 12 books now have NC State favored (-1.5 to -2).', 'Ratings: NC State 31st, UNC 78th. We make it NC State by 2.7.'],
    asks: ['Why NC State +1.5?', 'Break down North Carolina vs NC State'],
  },
  {
    id: 'ncaam-401906798-total-over', sport: 'ncaam', gameId: '401906798', role: 'rec',
    label: 'Over 146.5', price: -110, book: 'Circa Sports', winChance: '54.6%',
    startTime: '2026-12-16T00:30:00Z', network: 'SECN+',
    away: { name: 'Mississippi Valley St.', abbr: 'MVSU', logo: espnNcaa(2400) },
    home: { name: 'Mississippi State', abbr: 'MSST', logo: espnNcaa(344) },
    why: ['10 books sit at 148. We grabbed 146.5 at Circa.', 'Mississippi State projects for 82 at home vs. the 310th-ranked defense.'],
    asks: ['Why Over 146.5 in the Mississippi State game?'],
  },
  {
    id: 'ncaam-401920802-total-under', sport: 'ncaam', gameId: '401920802', role: 'rec',
    label: 'Under 147', price: -110, book: 'Caesars', winChance: '54.9%',
    startTime: '2026-12-16T01:00:00Z', network: 'SECN+',
    away: { name: 'Middle Tennessee', abbr: 'MTSU', logo: espnNcaa(2393) },
    home: { name: 'Auburn', abbr: 'AUB', logo: espnNcaa(2) },
    why: ['The market is 145.5. Caesars hangs 147: a point and a half of cushion.', 'Auburn’s defense ranks 16th of 389. We project 145.9.'],
    asks: ['Why Under 147 in Middle Tennessee vs Auburn?'],
  },
  {
    id: 'ncaam-401917575-runline-home', sport: 'ncaam', gameId: '401917575', role: 'top',
    label: 'New Mexico State +1.5', price: -121, book: 'BetRivers', winChance: '56.4%',
    startTime: '2026-12-16T02:00:00Z', network: 'ESPN+',
    away: { name: 'Pacific', abbr: 'PAC', logo: espnNcaa(279) },
    home: { name: 'New Mexico State', abbr: 'NMSU', logo: espnNcaa(166) },
    why: ['Locked at +1.5. The market has flipped to NMSU -2: a 3.5-point swing our way.', 'Pacific’s offense ranks 301st of 389 teams.'],
    asks: ['Why New Mexico State +1.5?', 'Break down Pacific at New Mexico State'],
  },
  {
    id: '401910115-total-under', sport: 'nba', gameId: '401910115', role: 'lean',
    label: 'Under 223.5', price: -110, book: 'Consensus', winChance: null,
    startTime: '2026-12-16T01:00:00Z',
    away: { name: 'Spurs', abbr: 'SAS', logo: espnNba('sa') },
    home: { name: 'Cavaliers', abbr: 'CLE', logo: espnNba('cle') },
    why: ['We project 211.7 points: 11.8 under the number.', 'The Spurs’ last 3 games averaged 198 combined. They allow 97 a night.'],
    asks: ['Break down Spurs at Cavaliers'],
  },
  {
    id: '401910116-total-over', sport: 'nba', gameId: '401910116', role: 'lean',
    label: 'Over 234.5', price: -114, book: 'Consensus', winChance: null,
    startTime: '2026-12-16T04:00:00Z',
    away: { name: 'Nuggets', abbr: 'DEN', logo: espnNba('den') },
    home: { name: 'Trail Blazers', abbr: 'POR', logo: espnNba('por') },
    why: ['We project 244.5 points: 10 over the number.', 'Denver’s last 2 games averaged 260 combined (127 scored, 133 allowed).'],
    asks: ['Break down Nuggets at Trail Blazers'],
  },
  {
    id: '401910117-total-under', sport: 'nba', gameId: '401910117', role: 'lean',
    label: 'Under 215.5', price: -106, book: 'Consensus', winChance: null,
    startTime: '2026-12-17T00:00:00Z',
    away: { name: 'Wizards', abbr: 'WAS', logo: espnNba('wsh') },
    home: { name: 'Celtics', abbr: 'BOS', logo: espnNba('bos') },
    why: ['Both teams’ recent games average 211 combined: under this number.', 'Boston allows 97 a game over its last 4.'],
    asks: ['Break down Wizards at Celtics'],
  },
];

export const ROLE_LABEL = { top: 'Top Play', rec: 'Recommended', lean: 'Lean' };
