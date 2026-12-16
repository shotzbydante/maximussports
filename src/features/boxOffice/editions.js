/**
 * Box Office Special: a recurring picks page that rides a big movie release.
 * Each edition is one Instagram carousel's picks, reskinned for the film, at
 * /boxofficespecial (the newest edition) and /boxofficespecial/<slug>.
 *
 *   Vol. 1  Doomsday         Avengers: Doomsday   Dec 15-16, 2026  (also at /doom)
 *   Vol. 2  Li-Sharp al-Gaib Dune parody          Dec 16, 2026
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
export const EDITIONS = [LISHARP, DOOM];
export const CURRENT_EDITION = EDITIONS[0];
export const editionBySlug = (slug) => EDITIONS.find((e) => e.slug === slug) || null;
export const ROLE_LABEL = { top: 'Top Play', rec: 'Recommended', lean: 'Lean' };
