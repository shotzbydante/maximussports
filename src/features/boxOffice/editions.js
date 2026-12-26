/**
 * Box Office Special: a recurring picks page that rides a big movie release.
 * Each edition is one Instagram carousel's picks, reskinned for the film, at
 * /boxofficespecial (the newest edition) and /boxofficespecial/<slug>.
 *
 *   Vol. 1  Doomsday         Avengers: Doomsday   Dec 15-16, 2026  (also at /doom)
 *   Vol. 2  Li-Sharp al-Gaib Dune parody          Dec 16, 2026
 *   Vol. 3  Maximus Claus    Christmas Day        Dec 25, 2026  (also at /claus)
 *
 * To add an edition: put its picks and copy in a new object below, add it to
 * the top of EDITIONS (newest first), give it a theme in
 * src/pages/BoxOfficeSpecial.module.css, and add an /ig/<slug> redirect in
 * vercel.json. The page only renders what is here.
 *
 * Picks are as published: prices are as locked and lines move afterwards.
 * `gameId` is the ESPN event id used by the picks tables.
 */

import { DOOMSDAY, DOOMSDAY_PICKS } from '../doomsday/doomsdayPicks';

const espnNcaa = (id) => `https://a.espncdn.com/i/teamlogos/ncaa/500/${id}.png`;
const espnNba = (abbr) => `https://a.espncdn.com/i/teamlogos/nba/500/${abbr}.png`;

const NCAAM = { sport: 'ncaam', short: 'NCAAM', logo: '/ncaa-logo.png', board: '/ncaam/insights' };
const NBA = { sport: 'nba', short: 'NBA', logo: '/nba-logo.png', board: '/nba/insights' };
const NFL = { sport: 'nfl', short: 'NFL', logo: '/nfl-logo.svg', board: '/nfl/insights' };
const espnNfl = (abbr) => `https://a.espncdn.com/i/teamlogos/nfl/500/${abbr}.png`;

/**
 * Vol. 3: the Christmas Day reel. The first NFL + NBA edition, so it names
 * its own boards (`boards`, `email.board`, `asks`); the page falls back to
 * the college + NBA wording when an edition leaves them out.
 * Picks and leans are the live boards as of Dec 25, 10 AM PT.
 */
const CLAUS = {
  slug: 'maximus-claus',
  vol: 3,
  theme: 'claus',
  // The short page (src/pages/HolidaySpecial.jsx): every pick open, results
  // on the cards, one account ask. It is called the Holiday Special on the page.
  layout: 'holiday',
  tag: { icon: '🎄', name: 'Holiday Special' },
  lede: 'Christmas Day picks for the NFL and NBA. Every one is free, and every one gets graded.',
  join: {
    kicker: 'Free · No password, no card',
    title: 'Get the next picks before the game',
    props: [
      'A call on every NFL and NBA game, with the price and the reasons',
      'NFL picks by email on Thursday and Sunday',
      'Every pick locked before the game and graded in public, misses too',
    ],
    button: 'Create free account',
  },
  film: 'Christmas Day',
  campaign: 'maximus_claus_dec25',
  events: 'box_office',
  placement: 'box_office',
  window: 'Fri Dec 25',
  seoTitle: 'Maximus Claus Is Coming to Town: Christmas Day NFL and NBA Picks | Maximus Sports',
  seoDescription: 'Maximus Sports’ Christmas Day special: the NFL Top Play, the NBA pick and a stocking full of leans, each with its price and reasons, locked before the game and graded in public.',
  mascot: { src: '/brand/box-office/maximus-claus.webp', width: 593, height: 760 },
  strip: { src: '/brand/box-office/claus-reindeer.webp', width: 832, height: 300 },
  kicker: 'He’s checking the lines twice',
  h1: 'Maximus Claus',
  h1Sub: 'is coming to town',
  sub: 'Two gifts under the tree and a stocking full of leans for the NFL and NBA on Christmas Day. The books get coal.',
  boards: 'NFL and NBA',
  sports: [
    { ...NFL, title: 'NFL: under the tree', boardLabel: 'Every NFL game this week',
      note: 'One Top Play. The other two are stocking stuffers: leans we track and grade, not recommended bets.' },
    { ...NBA, title: 'NBA: under the tree', boardLabel: 'Every NBA game today',
      note: 'One recommended pick. The rest are stocking stuffers: leans we track and grade, not recommended bets.' },
  ],
  email: {
    title: 'Get on the nice list.',
    text: 'Enter your email and every board opens now: a call on every NFL and NBA game, with the reasons, the prices and the graded record.',
    button: 'Unwrap every pick',
    sport: 'nfl',
    board: { to: '/nfl/insights', label: 'See every NFL game', sport: 'nfl' },
  },
  asks: ['What are your best NFL bets this week?', 'Which NBA total do you like most today?', 'What is your record this season?'],
  rulesKicker: 'The list, checked twice',
  rulesTitle: 'How Maximus picks them',
  rules: [
    { title: 'Only a tested signal makes the list', body: 'A pick is recommended when a signal with a winning record points at it, like wind and unders. Everything else is a lean.' },
    { title: 'Leans are labeled leans', body: 'Stocking stuffers are sides our projection favors by a little. We track and grade them, and we don’t recommend betting them.' },
    { title: 'Locked before the game, graded in public', body: 'Win or lose. Not even Santa can edit the record.' },
  ],
  record: [
    { sport: 'NFL', value: '341-253', label: 'Unders in 10+ mph wind', sub: 'since 2011, when our projection agrees' },
    { sport: 'NBA', value: '38-25', label: 'Recommended NBA totals', sub: 'this season, graded live' },
  ],
  sign: 'Merry Christmas. Please bet responsibly.',
  picks: [
    {
      id: '401873141-total-under', sport: 'nfl', gameId: '401873141', role: 'top',
      bet: { market: 'total', side: 'under', line: 47.5 }, final: { away: 19, home: 21 },
      label: 'Under 47.5', price: -105, book: 'DraftKings', winChance: '56.3%',
      startTime: '2026-12-25T18:00:00Z', network: 'Netflix',
      title: 'Gift no. 1',
      away: { name: 'Packers', abbr: 'GB', logo: espnNfl('gb') },
      home: { name: 'Bears', abbr: 'CHI', logo: espnNfl('chi') },
      why: [
        '17 mph wind is forecast at Soldier Field.',
        'Since 2011, unders in 10+ mph wind are 341-253 (57.4%) when our projection also says under.',
        'We project 46.4 points against a total of 47.5.',
      ],
      gag: 'Even Rudolph is flying standby.',
      asks: ['Why Under 47.5 in Packers at Bears?'],
    },
    {
      id: '401873142-runline-home', sport: 'nfl', gameId: '401873142', role: 'lean',
      bet: { market: 'spread', side: 'home', line: 3 }, final: { away: 24, home: 20 },
      label: 'Broncos +3', price: 100, book: 'FanDuel', winChance: null,
      startTime: '2026-12-25T21:30:00Z', network: 'Netflix',
      title: 'Stocking stuffer',
      away: { name: 'Bills', abbr: 'BUF', logo: espnNfl('buf') },
      home: { name: 'Broncos', abbr: 'DEN', logo: espnNfl('den') },
      why: [
        'We make it Bills by 2.6, inside the 3 the Broncos are getting.',
        'A lean: gaps this small have been a coin flip since 2011, so we track it and don’t recommend it.',
      ],
      gag: 'A field goal of cushion and a mile of altitude.',
      asks: ['Who wins Bills at Broncos?'],
    },
    {
      id: '401873143-runline-home', sport: 'nfl', gameId: '401873143', role: 'lean',
      bet: { market: 'spread', side: 'home', line: -3.5 }, final: { away: 13, home: 20 },
      label: 'Seahawks -3.5', price: -107, book: 'BetRivers', winChance: null,
      startTime: '2026-12-26T01:15:00Z', network: 'Fox',
      title: 'Stocking stuffer',
      away: { name: 'Rams', abbr: 'LAR', logo: espnNfl('lar') },
      home: { name: 'Seahawks', abbr: 'SEA', logo: espnNfl('sea') },
      why: [
        'We make it Seahawks by 5.0 against a line of 3.5.',
        'Biggest mismatch: the Rams’ pass offense (53) against the Seahawks’ pass defense (71).',
        'A lean: tracked and graded, not recommended.',
      ],
      gag: 'Seattle in December: the weather outside is frightful.',
      asks: ['Who wins Rams at Seahawks?'],
    },
    {
      id: '401909098-total-over', sport: 'nba', gameId: '401909098', role: 'rec',
      bet: { market: 'total', side: 'over', line: 226.5 }, final: { away: 85, home: 131 },
      label: 'Over 226.5', price: -112, book: null, winChance: '54%',
      startTime: '2026-12-25T19:30:00Z',
      title: 'Gift no. 2',
      away: { name: 'Heat', abbr: 'MIA', logo: espnNba('mia') },
      home: { name: 'Celtics', abbr: 'BOS', logo: espnNba('bos') },
      why: [
        'We project 238.5 points: 12 over the total.',
        'The Heat’s last 4 games averaged 238 combined points. The Celtics’ last 3 averaged 239.',
        'Recommended NBA totals are 38-25 this season, graded live.',
      ],
      gag: 'Defense made the naughty list.',
      asks: ['Why Over 226.5 in Heat at Celtics?'],
    },
    {
      // On the NBA board as a lean before the tip (Celtics -6.5, -110 consensus); not one of the reel's picks.
      id: '401909098-spread-home', sport: 'nba', gameId: '401909098', role: 'lean',
      bet: { market: 'spread', side: 'home', line: -6.5 }, final: { away: 85, home: 131 },
      label: 'Celtics -6.5', price: -110, book: null, winChance: null,
      startTime: '2026-12-25T19:30:00Z',
      title: 'Stocking stuffer',
      away: { name: 'Heat', abbr: 'MIA', logo: espnNba('mia') },
      home: { name: 'Celtics', abbr: 'BOS', logo: espnNba('bos') },
      why: ['A lean from the NBA board: the Celtics laying 6.5 at home.'],
      gag: 'Boston unwrapped this one early.',
      asks: ['Who wins Heat at Celtics?'],
    },
    {
      id: '401909099-spread-home', sport: 'nba', gameId: '401909099', role: 'lean',
      bet: { market: 'spread', side: 'home', line: -1 }, final: { away: 126, home: 104 },
      label: 'Lakers -1', price: -110, book: null, winChance: null,
      startTime: '2026-12-25T22:00:00Z',
      title: 'Stocking stuffer',
      away: { name: '76ers', abbr: 'PHI', logo: espnNba('phi') },
      home: { name: 'Lakers', abbr: 'LAL', logo: espnNba('lal') },
      why: [
        'Season margins and home court make the Lakers 8.1 better. They are laying 1.',
        'The 76ers lost their last 2 by 19 a game.',
        'A lean: the model does not adjust for injuries, so check the report before tip.',
      ],
      gag: 'Laying one point at home. Santa has left less under a tree.',
      asks: ['Who wins 76ers at Lakers?'],
    },
    {
      id: '401909101-total-under', sport: 'nba', gameId: '401909101', role: 'lean',
      bet: { market: 'total', side: 'under', line: 235.5 }, final: { away: 116, home: 108 },
      label: 'Under 235.5', price: -107, book: null, winChance: null,
      startTime: '2026-12-26T03:30:00Z',
      title: 'Stocking stuffer',
      away: { name: 'Nuggets', abbr: 'DEN', logo: espnNba('den') },
      home: { name: 'Warriors', abbr: 'GSW', logo: espnNba('gs') },
      why: [
        'We project 226.8 points: 8.7 under the total.',
        'The Nuggets’ last 3 games averaged 225 combined points. The Warriors’ last 4 averaged 228.',
        'A lean: tracked and graded, not recommended.',
      ],
      gag: 'The late game. Even the scoreboard wants to go to bed.',
      asks: ['Why Under 235.5 in Nuggets at Warriors?'],
    },
  ],
};

const LISHARP = {
  slug: 'li-sharp-al-gaib',
  vol: 2,
  theme: 'dune',
  film: 'Dune',
  campaign: 'lisharp_dec16',
  // Event names: box_office_viewed, box_office_dwell, box_office_pick_click,
  // box_office_email_shown, box_office_board_opened, all with { edition }.
  events: 'box_office',
  placement: 'box_office',
  window: 'Wed Dec 16',
  seoTitle: 'Li-Sharp al-Gaib: Tonight’s NBA and College Basketball Top Plays | Maximus Sports',
  seoDescription: 'Maximus Sports’ Box Office Special: four Top Plays for Wednesday, Dec 16, with the price, the sportsbook and the reasons, locked before tip-off and graded in public.',
  mascot: { src: '/brand/box-office/maximus-lisharp.webp', width: 760, height: 589 },
  kicker: 'As it was written',
  h1: 'Li\u2011Sharp al\u2011Gaib', // non-breaking hyphens: it wraps only at the space
  h1Sub: 'The voice from the outer book',
  sub: 'Four Top Plays tonight, every one tipping at 7 PM ET. The prophecy said the books would fall.',
  sports: [
    { ...NBA, title: 'NBA Top Plays', boardLabel: 'Every NBA game today' },
    { ...NCAAM, title: 'College Top Plays', boardLabel: 'Every college game today' },
  ],
  email: {
    title: 'Join the Fremen.',
    text: 'Enter your email and every board opens now: a call on every college and NBA game, with the reasons, the prices and the graded record.',
    button: 'Unlock every game',
    sport: 'ncaam',
  },
  rulesKicker: 'The prophecy',
  rulesTitle: 'How Maximus picks them',
  rules: [
    { title: 'The number must be wrong', body: 'College: a price at least 2 points better than the market, confirmed by a second book. NBA: only a signal with a winning live record earns Top Play.' },
    { title: 'The signal must be hot', body: 'Every signal is re-graded daily on its recent picks. A cold one is exiled to the desert (benched to a lean) automatically.' },
    { title: 'Locked before tip, graded in public', body: 'Win or lose. Even the Bene Gesserit can’t edit our record.' },
  ],
  record: [
    { sport: 'NBA', value: '17-6', label: 'NBA Top Play totals', sub: '+5.2 units since Nov 22' },
    { sport: 'NCAAM', value: '295-240', label: 'College basketball picks', sub: '+32.0 units since Nov 22' },
  ],
  sign: 'The spice must flow.',
  picks: [
    {
      id: '401910117-total-under', sport: 'nba', gameId: '401910117', role: 'top',
      label: 'Under 218', price: -110, book: null, winChance: '54.5%',
      startTime: '2026-12-17T00:00:00Z',
      title: 'The shield wall holds',
      away: { name: 'Wizards', abbr: 'WAS', logo: espnNba('wsh') },
      home: { name: 'Celtics', abbr: 'BOS', logo: espnNba('bos') },
      why: [
        'We project 211.5 points: 6.5 under the total.',
        'Wizards’ last 3: 100 points a night. Celtics’ last 3: 97 allowed a night.',
        'Both teams’ last 3 games averaged 211-212 combined.',
      ],
      gag: 'Walk without rhythm and the worm won’t find you. Neither will the over.',
      asks: ['Why Under 218 in Wizards at Celtics?'],
    },
    {
      id: '401910119-total-over', sport: 'nba', gameId: '401910119', role: 'top',
      label: 'Over 215', price: -110, book: null, winChance: '54.5%',
      startTime: '2026-12-17T00:00:00Z',
      title: 'Shai-Hulud rises',
      away: { name: 'Suns', abbr: 'PHX', logo: espnNba('phx') },
      home: { name: 'Pistons', abbr: 'DET', logo: espnNba('det') },
      why: [
        'We project 225.7: 10.7 over, the biggest gap of any Top Play tonight.',
        'Suns’ last 3 games averaged 236 combined.',
        'Pistons’ last 3 averaged 216: over this number on their own.',
      ],
      gag: 'Something enormous is moving under the sand. It’s the point total.',
      asks: ['Why Over 215 in Suns at Pistons?'],
    },
    {
      id: 'ncaam-401921145-runline-away', sport: 'ncaam', gameId: '401921145', role: 'top',
      label: 'Longwood +4.5', price: -102, book: 'FanDuel', winChance: '57.2%',
      startTime: '2026-12-17T00:00:00Z',
      title: 'Small house, sharp knife',
      away: { name: 'Longwood', abbr: 'LONG', logo: espnNcaa(2344) },
      home: { name: 'Elon', abbr: 'ELON', logo: espnNcaa(2210) },
      why: [
        'FanDuel hung +4.5 while eight books sat at +2.5, and a second book confirmed it.',
        'Our ratings make it Elon by 3.8, inside the 4.5 we hold.',
        'Line watch: most books have since moved to +5.5. Shop for the best number.',
      ],
      gag: 'May thy knife chip and shatter, Elon.',
      asks: ['Why Longwood +4.5?'],
    },
    {
      id: 'ncaam-401906766-runline-home', sport: 'ncaam', gameId: '401906766', role: 'top',
      label: 'South Florida +8.5', price: -117, book: 'BetRivers', winChance: '56.1%',
      startTime: '2026-12-17T00:00:00Z', network: 'ESPN2',
      title: 'Roll Tide? Not on Arrakis',
      away: { name: 'Alabama', abbr: 'ALA', logo: espnNcaa(333) },
      home: { name: 'South Florida', abbr: 'USF', logo: espnNcaa(58) },
      why: [
        'BetRivers hung +8.5 while eight books sat at +6.5.',
        'Near-twins in our ratings: Alabama 62nd, South Florida 67th of 389. USF is 8-3 at home.',
        'Adjusted, our ratings make USF 9.5 points better than this line (139-110 in that spot).',
      ],
      gag: 'Water is scarce in the desert. So are 9-point road wins.',
      asks: ['Why South Florida +8.5 against Alabama?'],
    },
  ],
};

const DOOM = {
  slug: 'doomsday',
  vol: 1,
  theme: 'doom',
  film: 'Avengers: Doomsday',
  campaign: DOOMSDAY.campaign,
  // Vol. 1 keeps the event names and sign-up placement it launched with, so
  // the running ad's numbers stay comparable.
  events: 'doomsday',
  placement: 'doomsday',
  window: DOOMSDAY.window,
  seoTitle: 'It’s Doomsday for the Sportsbooks: This Week’s Basketball Locks | Maximus Sports',
  seoDescription: 'Maximus Sports’ college basketball and NBA picks for Dec 15-16, each with its price, sportsbook and reasons, locked before tip-off and graded in public.',
  mascot: { src: '/brand/doomsday/maximus-doom.webp', width: 614, height: 720 },
  kicker: `Basketball locks · ${DOOMSDAY.window}`,
  h1: 'It’s Doomsday',
  h1Sub: 'for the sportsbooks',
  sub: `…${DOOMSDAY.sub}`,
  sports: [
    { ...NCAAM, title: 'College basketball locks', boardLabel: 'Every college game today' },
    { ...NBA, title: 'NBA leans', boardLabel: 'Every NBA game today',
      note: 'No NBA pick cleared the Top Play bar these nights, so these are leans: our side, tracked and graded, not a recommended bet.' },
  ],
  email: {
    title: 'Join the takeover.',
    text: 'Enter your email and every board opens now: a call on every college and NBA game, with the reasons, the prices and the graded record.',
    button: 'Unlock every game',
    sport: 'ncaam',
  },
  rulesKicker: 'The Doom protocol',
  rulesTitle: 'How Maximus picks them',
  rules: DOOMSDAY.rules,
  record: DOOMSDAY.record,
  picks: DOOMSDAY_PICKS,
};

/** Newest first. The first one is what /boxofficespecial shows. */
export const EDITIONS = [CLAUS, LISHARP, DOOM];
export const CURRENT_EDITION = EDITIONS[0];
export const editionBySlug = (slug) => EDITIONS.find((e) => e.slug === slug) || null;
export const ROLE_LABEL = { top: 'Top Play', rec: 'Recommended', lean: 'Lean' };
