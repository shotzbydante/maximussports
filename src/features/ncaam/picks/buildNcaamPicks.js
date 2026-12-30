/**
 * NCAAM picks engine. Pure: games in, board out.
 *
 * Picks are chosen and ranked by how likely they are to win (outcome.js),
 * as the NFL engine has been since nfl-picks-v3.0.0.
 *
 *   Recommended pick   a spread or total whose chance of winning at the
 *                      number on offer clears a fixed bar. The chance comes
 *                      from the consensus of every book (de-vigged), so a
 *                      book that hangs a better number than the market is
 *                      a likelier winner. Named with its line, price and
 *                      book. Ranked by that chance, best first.
 *   Lean               the side Maximus ratings favour (flatness undone,
 *                      outcome.js) or the total they favour. Tracked and
 *                      graded, scored 25 to 49 so it never outranks a
 *                      recommended pick.
 *   Most likely winner a moneyline call on featured games: the team the
 *                      market makes likelier to win. Tracked, never
 *                      recommended: a better moneyline price does not make
 *                      a team likelier to win. When no book has the game,
 *                      the call comes from Maximus ratings (winModel.js).
 *                      When the ratings make the other team likelier, the
 *                      call says so and is graded apart ("Maximus disagrees").
 *
 * College basketball has up to 150 games on a Saturday. Recommended picks
 * are looked for on every game with enough books. Leans are written for
 * the featured games only (a ranked team, or a team the app covers), so
 * the "Every game" lists stay readable and the record stays a size that
 * can be graded.
 */

import { buildConsensus, priceOffers, bestOffer, priceAtLine, MARKET_PARAMS } from './market.js';
import { impliedProb, probToAmerican } from './distribution.js';
import { projectGame } from './ratings.js';
import { winModelFor, winModelForSide, winProjection, DISAGREE_RECORD } from './winModel.js';
import { ratingsSideOutcome, winChance, shrunkProbability, recordText, CALIBRATION, SIDE_SCALE, SIDE_SCALE_PLAIN } from './outcome.js';
import { measureOf, openFor, anchorLine, SHARP_BOOKS } from '../../picks/measure.js';
import { boxEdge, BOX_RECORD } from './boxSignals.js';
import { dayOf } from '../../nba/picks/v2/model.js';

// 2.0.0: recommended and ranked by win chance at the number on offer; no moneyline recommendations.
// 2.1.0: tiered by how many points better than the market the number is; spreads need 1.5,
//        prices no more than 10 minutes behind the freshest book, signals can be put on probation.
// 2.2.0: totals need 1.5 points like spreads (1-point totals went 32-30); at most `nightCap` recommended
//        picks a night; every call is saved with its projection, gap and line move (picks/measure.js),
//        and two shadow tests are logged: market moved against the pick, and a sharp-book anchor.
// 2.3.0: the ratings behind every lean and projection start each team from last season's (winModel.js),
//        recalibrated on seven seasons of spreads: no ratings gap counts as strong any more (8+ went 63-55).
//        A featured game no book has posted gets a winner call from the ratings, and a winner call the
//        ratings disagree with is flagged and graded apart.
// 2.4.0: a game with a locked pick stays on the board until it tips (picks off the featured slate used
//        to vanish when the edge faded); win chances on totals use the measured spread of results (16.8
//        points, was 13.5); a pick has to be worth its own price; the ratings total loses its 1.4-point
//        lean toward overs; box score signals run as a graded shadow lean (boxSignals.js).
export const NCAAM_MODEL_VERSION = 'ncaam-picks-v2.4.0';

/** The two signals this engine recommends on, as the calibration job names them. */
export const NCAAM_SIGNALS = Object.freeze({ runline: 'ncaam_spread', total: 'ncaam_total' });
/** The shadow signal (boxSignals.js): graded beside them, never recommended. */
export const NCAAM_BOX_SIGNAL = 'ncaam_box';

export const NCAAM_DEFAULT_CONFIG = Object.freeze({
  version: 'ncaam-picks-v2-2026-12-30a',
  sport: 'ncaam',
  /**
   * Minimum expected value per unit staked for each tier. Higher than the
   * NFL bars (4 / 2.5 / 1.5%): college prices are noisier and a gap between
   * books is more often a slow book than a mistake.
   */
  evThresholds: Object.freeze({ tier1: 0.05, tier2: 0.035, tier3: 0.025, thin: 0.005 }),
  /**
   * Win chance (pushes aside) a spread or total needs at the number on offer.
   * At -110 these sit where the old expected-value bars did (55.0, 54.2,
   * 53.7%). Calibration so far: picks the market put at 53.7% on average
   * won 57.1% (Nov 30 to Dec 7, 2026, 224 graded).
   */
  probThresholds: Object.freeze({ tier1: 0.555, tier2: 0.545, tier3: 0.535 }),
  /**
   * v2.4.0. The same floor for a total. It sits lower because the chance is now measured honestly:
   * a total that used to read 53.5% reads 52.8% with the spread of results at 16.8 points.
   */
  totalFloor: 0.528,
  /**
   * v2.4.0. Expected value a recommended ticket needs at its own price. A point and a half on a total
   * wins 53.6%, which beats -110 (52.4%) and not -120 (54.5%).
   */
  minEv: 0,
  /**
   * v2.1.0. Points better than the consensus line a number has to be. Graded
   * Dec 9 to 14, 2026: numbers 1.5 to 2 points better went 42-28 (60%), one
   * point better 65-54, and spreads as a whole 54-50. So a spread needs 1.5
   * and a total needed 1. v2.2.0: on v2.1.0 (Dec 15 to 23) totals exactly one point
   * better went 32-30 and lost 1.7 units, while 1.5+ went 36-27. A point on a college
   * total is worth about two points of win rate, which does not clear the vig. So a
   * total needs 1.5 as well. The win chance above stays as a floor (its tier 3 bar).
   */
  minEdge: Object.freeze({ runline: 1.5, total: 1.5 }),
  /**
   * Tiers by the size of that edge. The win-chance tiers did not separate
   * winners from losers (tier 1 went 3-5); the size of the edge did.
   */
  edgeTiers: Object.freeze({ tier1: 2, tier2: 1.5, tier3: 1 }),
  /** A recommended ticket's price can be no worse than this, so a better number is not bought with a worse price. */
  maxJuice: -125,
  maxPerTier: Object.freeze({ tier1: 3, tier2: 4, tier3: 5 }),
  /**
   * v2.2.0. Recommended picks for one night's games, counting the ones already locked.
   * The per-tier caps above are per build, and a board rebuilds all day, so a Saturday
   * reached 93 picks and single nights swung the week by 7 units either way. The best
   * edges come first within a build; a pick already locked is never taken back.
   */
  nightCap: 15,
  /** One side bet and one total at most. */
  maxPerGame: 2,
  /** Hours before tip-off inside which a pick can be recommended (and is locked). */
  lockWindowHours: 24,
  /** Games that get leans. */
  maxLeanGames: 40,
  guards: Object.freeze({
    mlMaxFavorite: -450,
    mlMaxUnderdog: 400,
    /** A spread beyond this is a mismatch the books barely take money on. Tracked only. */
    maxSpread: 22.5,
    /** Ratings this far from the market line are missing something (an injury, a suspension). */
    ratingsDataGap: 8,
  }),
  market: MARKET_PARAMS,
});

export const HOLD_REASONS = Object.freeze({
  no_price_edge: 'No book is offering a price that beats the market’s fair number. Tracked, not recommended.',
  stale_price: 'The best price on the board has not moved with the rest of the market. Tracked, not recommended.',
  price_outlier: 'This price is too far from the market to trust; it is more likely stale than a gift. Tracked, not recommended.',
  outside_window: 'Tip-off is more than a day out. Picks are recommended and locked inside that window.',
  price_guard: 'Price is outside the range the model promotes. Tracked, not recommended.',
  big_spread: 'A spread this large is a mismatch books take little money on. Tracked, not recommended.',
  thin_value: 'The price beats the market’s fair price, but by less than the edge needed to recommend a bet. Tracked, not recommended.',
  thin_market: 'Too few books have posted this game to form a consensus. Tracked, not recommended.',
  data_gap: 'Maximus ratings disagree with the market by more than they should. Something is missing from the ratings, usually a player. Tracked, not recommended.',
  juice: 'The number is better than the market, but the price is steeper than the engine takes. Tracked, not recommended.',
  thin_edge: 'The number is better than the market, but by less than the engine takes: a point and a half on a spread or a total. Tracked, not recommended.',
  card_full: 'Tonight’s card already has its limit of recommended picks, and this one ranked below them. Tracked, not recommended.',
  unconfirmed_line: 'This number is two points or more off the market and no second book is near it, so it is more likely an old line than a gift. Tracked, not recommended.',
  signal_probation: 'Over their last 100, picks like this have either won less than 52.4%, which is break-even, or been beaten by the closing line. They are tracked, not recommended, until that recovers.',
  winner_only: 'The team the market makes likelier to win. Called for the record; a better moneyline price does not make a team likelier to win, so moneylines are not recommended.',
  box_shadow: 'This side comes from recent box scores: shooting luck, and who sat out the last game. It is on trial: tracked and graded, not recommended.',
  early_ratings: 'Too few games this season to rate one of these teams. Tracked, not recommended.',
  model_winner: 'No sportsbook has a price on the winner yet, so this is the team Maximus ratings make likelier to win. Called for the record, not recommended.',
});

const HOLD_SHORT = Object.freeze({
  stale_price: 'Held, stale price',
  price_outlier: 'Held, price out of line',
  outside_window: 'Opens a day out',
  price_guard: 'Tracked, extreme price',
  big_spread: 'Tracked, mismatch',
  thin_value: 'Thin value',
  thin_market: 'Tracked, few books',
  data_gap: 'Tracked, ratings out of line',
  early_ratings: 'Tracked, too few games',
  model_winner: 'Tracked, no moneyline yet',
  juice: 'Tracked, steep price',
  thin_edge: 'Tracked, thin edge',
  card_full: 'Tracked, card full',
  box_shadow: 'On trial, recent form',
  unconfirmed_line: 'Held, one book alone',
  signal_probation: 'Tracked, on probation',
});

function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const round3 = (v) => (isNum(v) ? Math.round(v * 1000) / 1000 : null);
const r1 = (v) => (isNum(v) ? Math.round(v * 10) / 10 : null);
export const fmtLine = (v) => (!isNum(v) ? '' : v > 0 ? `+${v}` : v === 0 ? 'PK' : `${v}`);
export const fmtOdds = (v) => (!isNum(v) ? '' : v > 0 ? `+${v}` : `${v}`);
const pct1 = (v) => (isNum(v) ? `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}%` : null);
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const count = (n) => (n >= 0 && n <= 12 ? WORDS[n] : String(n));

/** The ET calendar day of a start time: the night a game belongs to. */
function etDay(iso) {
  const t = Date.parse(iso || '');
  return Number.isFinite(t) ? todayET(new Date(t)) : null;
}
function todayET(now = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  } catch { return now.toISOString().slice(0, 10); }
}

function teamShape(t) {
  if (!t) return null;
  return {
    slug: t.slug,
    name: t.name,
    fullName: t.fullName || t.name,
    shortName: t.name,
    abbrev: t.abbrev || '',
    logo: t.logo || null,
    record: t.record || null,
    rank: t.rank ?? null,
    hasPage: !!t.hasPage,
  };
}

/** Conviction from expected value and nothing else. Recommended picks start at 62 and top out at 89. */
const MAX_CONVICTION = 0.89;
export function convictionFromEv(ev) {
  return Math.min(MAX_CONVICTION, clamp01(0.42 + 8 * ev));
}
/** Conviction for a recommended pick from its win chance: 53.5% is 63, 55.5% is 75, capped at 89. */
export function convictionFromProb(p) {
  return Math.min(MAX_CONVICTION, clamp01(0.42 + 6 * ((isNum(p) ? p : 0.5) - 0.5)));
}
/** A lean scores 25 to 49 by how far the ratings sit from the market line and any win chance above 50%. */
export function leanScore(gap, prob = 0.5) {
  return Math.min(0.49, 0.25 + 0.02 * Math.abs(isNum(gap) ? gap : 0) + 2 * Math.max(0, (isNum(prob) ? prob : 0.5) - 0.5));
}
function convictionLabel(total) {
  if (total >= 0.8) return 'Strong';
  if (total >= 0.7) return 'Solid';
  if (total >= 0.5) return 'Pick';
  return 'Lean';
}
function tierForProb(p, t) {
  if (!isNum(p)) return null;
  if (p >= t.tier1) return 'tier1';
  if (p >= t.tier2) return 'tier2';
  if (p >= t.tier3) return 'tier3';
  return null;
}
/** v2.1.0: tier from points better than the market. Null when the edge is under the bar for its market. */
export function tierForEdge(edge, kind, cfg = NCAAM_DEFAULT_CONFIG) {
  const min = { ...NCAAM_DEFAULT_CONFIG.minEdge, ...(cfg.minEdge || {}) }[kind];
  const t = { ...NCAAM_DEFAULT_CONFIG.edgeTiers, ...(cfg.edgeTiers || {}) };
  if (!isNum(edge) || !isNum(min) || edge < min) return null;
  if (edge >= t.tier1) return 'tier1';
  if (edge >= t.tier2) return 'tier2';
  if (edge >= t.tier3) return 'tier3';
  return null;
}
const pct = (p, d = 1) => (isNum(p) ? `${(p * 100).toFixed(d)}%` : '');
/** "1,057-860" */
const bigRecord = ({ won, lost }) => `${won.toLocaleString('en-US')}-${lost.toLocaleString('en-US')}`;
/** A whole-number chance for a sentence, never "100%". */
const pctCapped = (p) => pct(Math.min(0.99, Math.max(0.01, p)), 0);

function makePick({ game, kind, side, line, price, book, probs, ev, tier, role, reason, score, why, whyShort, bullets, modelSource, projection, consensus, gap, prob = null, outcome = null, signal = null, edge = null, confirmed = null, open = null, extra = null, winModel = null }) {
  const away = teamShape(game.teams.away);
  const home = teamShape(game.teams.home);
  const team = side === 'away' ? away : side === 'home' ? home : null;
  const label = kind === 'total'
    ? `${side === 'over' ? 'Over' : 'Under'} ${line}`
    : kind === 'runline'
      ? `${team.name} ${fmtLine(line)}`
      : `${team.name} ${fmtOdds(price)}`.trim();
  const isHero = role === 'hero';
  const winShare = isNum(prob) ? prob : probs && probs.win + probs.lose > 0 ? probs.win / (probs.win + probs.lose) : null;
  const priceLabel = isNum(price) ? `${fmtOdds(price)}${book?.title ? ` at ${book.title}` : ''}` : null;
  return {
    id: `ncaam-${game.gameId}-${kind}-${side}`,
    sport: 'ncaam',
    gameId: String(game.gameId),
    tier: isHero ? tier : 'tracking',
    pickRole: role,
    conviction: { label: convictionLabel(score), score: Math.round(score * 100) },
    market: { type: kind, line: isNum(line) ? line : null, priceAmerican: isNum(price) ? price : null },
    selection: { side, team: team?.name || null, label, priceLabel },
    book: book ? { key: book.key, title: book.title, updated: book.updated || null } : null,
    matchup: {
      awayTeam: away,
      homeTeam: home,
      startTime: game.startTime,
      venue: game.venue?.name || null,
      neutralSite: !!game.venue?.neutralSite,
      network: game.broadcast?.network || null,
    },
    betScore: {
      total: round3(score),
      // `signal` names what made this a pick, so the calibration job can grade it (and keep grading it on probation).
      components: {
        winChance: round3(winShare), ev: round3(ev), gap: r1(gap), books: consensus?.books ?? 0,
        ...(signal ? { signal, edgePoints: r1(edge), confirmed: confirmed === true } : {}),
        // Saved on every call, pick or lean (picks/measure.js): the ratings projection against the
        // consensus number, and how far that number has moved since we first saw the game.
        measure: measureOf({
          kind, side, open, extra,
          proj: kind === 'total' ? projection?.total : kind === 'runline' ? projection?.margin : null,
          line: kind === 'total' ? consensus?.total : kind === 'runline' ? consensus?.spreadHome : null,
        }),
        // Shadow (winModel.js): our own ratings' chance that this side wins, beside the market's `winChance`.
        ...(winModel ? { winModel } : {}),
      },
      weights: null,
    },
    signal: signal || null,
    marketEdge: signal ? r1(edge) : null,
    why,
    whyShort: whyShort || why,
    // Stored with the pick, so a graded row can be shown by name without the team's page.
    rationale: {
      headline: why, bullets: bullets || [], why, whyShort: whyShort || why, pickRole: role, label,
      teams: {
        away: { name: away.name, abbrev: away.abbrev, logo: away.logo, rank: away.rank },
        home: { name: home.name, abbrev: home.abbrev, logo: home.logo, rank: home.rank },
      },
    },
    displayMetrics: {
      edgeLabel: 'Expected value at this price',
      edgeValue: pct1(ev),
      hitProbabilityLabel: 'Win chance',
      hitProbabilityValue: isNum(winShare) ? pct(winShare) : null,
      hitProbabilityDescription: kind === 'moneyline'
        ? (modelSource === 'ratings'
          ? 'Chance this team wins the game, from Maximus ratings. No book has a price on the winner yet.'
          : 'Chance this team wins the game, from every book with the vig removed.')
        : modelSource === 'box'
          ? `How often sides like this have covered since 2023-24 (${recordText(BOX_RECORD.recent)}), shrunk toward 50%.`
        : modelSource === 'ratings'
          ? `How often the ratings' side has covered in games like this (${CALIBRATION.games.toLocaleString('en-US')} games, ${CALIBRATION.seasons}), shrunk toward 50%.`
          : 'Chance this ticket wins at this number, from the consensus of every book with the vig removed. Pushes set aside.',
      signalQualityDescription: isHero
        ? 'The book, line and price this pick is graded at. The win chance holds at this number or better.'
        : (HOLD_REASONS[reason] || HOLD_REASONS.no_price_edge),
    },
    ev: round3(ev),
    fair: probs ? {
      win: round3(probs.win), push: round3(probs.push), lose: round3(probs.lose),
      priceAmerican: probToAmerican(winShare),
    } : null,
    modelProb: round3(winShare),
    impliedProb: round3(impliedProb(price)),
    rawEdge: round3(ev),
    edgePoints: r1(gap),
    outcome: outcome || (isNum(winShare) ? { prob: round3(winShare), gap: r1(gap), driver: modelSource } : null),
    isLowConviction: !isHero,
    lowSignalReason: isHero ? null : (reason || 'no_price_edge'),
    modelSource,
    featured: !!game.featured,
    result: null,
    pick: { label, side, value: kind === 'moneyline' ? (price ?? null) : line, marketType: kind, explanation: why, topSignals: (bullets || []).slice(0, 3) },
    model: {
      homeWinProb: consensus?.fairHomeWin ?? null,
      awayWinProb: isNum(consensus?.fairHomeWin) ? round3(1 - consensus.fairHomeWin) : null,
      dataQuality: Math.min(1, (consensus?.books ?? 0) / 10),
      signalAgreement: null,
      projectedMargin: projection?.margin ?? null,
      projectedTotal: projection?.total ?? null,
    },
  };
}

/** "DraftKings has Duke -6.5; the market across nine books is at -7.5. At this number it wins 55.8% of the time." */
function heroWhy({ kind, offer, label, consensus, sideLine, prob }) {
  const books = consensus.counts?.[kind === 'runline' ? 'spread' : 'total'] ?? consensus.books;
  const market = kind === 'total' ? consensus.total : sideLine;
  if (isNum(market) && offer.line !== market) {
    const marketText = kind === 'total' ? `${market}` : fmtLine(market);
    return {
      why: `${offer.title} has ${label} at ${fmtOdds(offer.price)}; the market across ${count(books)} books is at ${marketText}. At this number it wins ${pct(prob)} of the time, by the consensus of every book.`,
      whyShort: `${pct(prob, 0)} to win at ${offer.title}’s number`,
    };
  }
  return {
    why: `${label} at ${fmtOdds(offer.price)} (${offer.title}) wins ${pct(prob)} of the time by the consensus of ${count(books)} books.`,
    whyShort: `${pct(prob, 0)} to win`,
  };
}

export function buildNcaamPicks({
  games = [],
  ratings = null,
  config = NCAAM_DEFAULT_CONFIG,
  modelVersion = NCAAM_MODEL_VERSION,
  now = new Date(),
  /** Live records by signal from the calibration job: { ncaam_spread: { probation }, ncaam_total: { probation } }. */
  signals = null,
  /** First spread and total seen for each game: { [gameId]: { spreadHome, total } } (api/_lib/openingLines.js). */
  opens = null,
  /**
   * Recommended picks already locked, counted against nightCap:
   * { counts: { '2026-12-27': 9 } by the ET date of the game, keys: ['<gameId>|<market>', ...] }.
   * A candidate on a market that is already locked is that same pick again, so it is not counted twice.
   */
  lockedHeroes = null,
  /** Ratings that start from last season's, and the prior they were built with (winModel.js). Shadow. */
  winRatings = null,
  winPrior = null,
  /** Box score notes by ESPN team id (api/_lib/ncaamBox.js): { asOf, notes }. Shadow. */
  box = null,
} = {}) {
  const cfg = { ...NCAAM_DEFAULT_CONFIG, ...(config || {}) };
  const probBars = { ...NCAAM_DEFAULT_CONFIG.probThresholds, ...(cfg.probThresholds || {}) };
  const guards = { ...NCAAM_DEFAULT_CONFIG.guards, ...(cfg.guards || {}) };
  const nowMs = now.getTime();
  const meta = { totalCandidates: 0, qualifiedGames: 0, skippedGames: 0, picksPublished: 0, flags: [], heldByReason: {}, booksSeen: [] };
  const hold = (reason) => { meta.heldByReason[reason] = (meta.heldByReason[reason] || 0) + 1; };

  const upcoming = (games || []).filter((g) => g && g.status === 'upcoming' && g.teams?.home?.slug && g.teams?.away?.slug)
    .sort((a, b) => Date.parse(a.startTime || 0) - Date.parse(b.startTime || 0));
  meta.totalCandidates = upcoming.length;

  // Leans are written for the featured games, soonest first.
  const leanGames = new Set(upcoming.filter((g) => g.featured).slice(0, cfg.maxLeanGames).map((g) => String(g.gameId)));
  // v2.4.0: a game with a locked recommended pick stays on the board until it tips, whatever its lines do.
  const lockedGames = new Set((lockedHeroes?.keys || []).map((k) => String(k).split('|')[0]));
  // The box score notes are as of one morning, so they describe that day's games only.
  const boxDay = box?.notes ? dayOf(etDay(box.asOf)) : null;
  const bookSet = new Set();
  const heroCandidates = [];
  const all = [];
  const byGame = [];

  for (const game of upcoming) {
    const books = game.market?.books || [];
    for (const b of books) bookSet.add(b.key);
    const consensus = buildConsensus(books, cfg.market);
    const wantLeans = leanGames.has(String(game.gameId));
    const hasLock = lockedGames.has(String(game.gameId));
    if (consensus.books === 0 && !wantLeans && !hasLock) { meta.skippedGames += 1; continue; }
    meta.qualifiedGames += 1;

    const home = game.teams.home;
    const away = game.teams.away;
    const neutral = !!game.venue?.neutralSite;
    const matchup = { home: home.slug, away: away.slug, neutral };
    // v2.3.0: projections come from the ratings that start from last season's. The ratings that
    // start from zero stand in only when those are missing (no results feed for them yet).
    const carried = winRatings ? winProjection(matchup, winRatings, winPrior) : null;
    const projection = carried || projectGame(matchup, ratings);
    const sideScale = carried ? SIDE_SCALE : SIDE_SCALE_PLAIN;
    const shown = carried ? winRatings : ratings;
    const ours = winRatings ? winModelFor(matchup, winRatings, winPrior) : null;
    const gameDay = dayOf(etDay(game.startTime));
    const boxNotes = boxDay != null && boxDay === gameDay ? { home: box.notes[home.espnId] || null, away: box.notes[away.espnId] || null } : null;
    const boxCall = boxNotes && carried && isNum(consensus.fairMargin)
      ? boxEdge({ ...boxNotes, day: gameDay, projMargin: carried.margin, spreadHome: consensus.spreadHome }) : null;
    /** Saved on every spread call: the side the box score signals take and by how much. */
    const boxTag = (kind) => (kind === 'runline' && boxCall ? { box: { side: boxCall.side, pts: boxCall.pts } } : null);
    const hoursOut = (Date.parse(game.startTime || '') - nowMs) / 3_600_000;
    const fair = { margin: consensus.fairMargin, total: consensus.fairTotal, homeWin: consensus.fairHomeWin };
    const priced = (market, side) => priceOffers({ market, side, books, fair, consensus, params: cfg.market });
    const offers = {
      runline: { home: priced('spread', 'home'), away: priced('spread', 'away') },
      moneyline: { home: priced('moneyline', 'home'), away: priced('moneyline', 'away') },
      total: { over: priced('total', 'over'), under: priced('total', 'under') },
    };
    const picks = { moneyline: null, runline: null, total: null };
    const open = (kind) => openFor(opens, game.gameId, kind);
    // Shadow test (picks/measure.js): the same edge measured against a consensus that counts the
    // market-leading books three times, and whether the number itself came from one of them.
    const anchors = {
      runline: anchorLine(books.map((b) => ({ key: b?.key, line: b?.spread?.homeLine }))),
      total: anchorLine(books.map((b) => ({ key: b?.key, line: b?.total?.line }))),
    };
    const bookTest = (kind, side, offer) => {
      const a = anchors[kind];
      const raw = kind === 'runline' ? (side === 'home' ? offer.line : -offer.line) : offer.line;
      const anchorEdge = !isNum(a) || !isNum(raw) ? null
        : kind === 'runline' ? (side === 'home' ? raw - a : a - raw) : (side === 'over' ? a - raw : raw - a);
      return { sharpBook: SHARP_BOOKS.includes(offer.book), anchorEdge };
    };
    const teamOf = (side) => (side === 'home' ? home : away);
    const sideLine = (side) => (isNum(consensus.spreadHome) ? (side === 'home' ? consensus.spreadHome : -consensus.spreadHome) : null);

    // ── Recommended: the likeliest winning spread and total at a number on offer ──
    // Ranked by win chance at the book's number, from the consensus of every
    // book. A moneyline is never recommended: a better price on the same team
    // does not make it likelier to win (12-13 as recommended picks, v1).
    const okPrice = (o) => isNum(o?.price) && o.price >= cfg.maxJuice && !(o.ev < cfg.minEv);
    const gameHeroes = [];
    for (const kind of ['runline', 'total']) {
      for (const side of Object.keys(offers[kind])) {
        const list = offers[kind][side];
        const byChance = (x, y) => (winChance(y.probs) - winChance(x.probs)) || (y.ev - x.ev);
        const usable = (o) => !o.flags.stale && !o.flags.implausible && !o.flags.unconfirmed && okPrice(o);
        const clears = (o) => !!o && (kind === 'total' ? winChance(o.probs) >= cfg.totalFloor : !!tierForProb(winChance(o.probs), probBars));
        const clean = list.filter(usable).sort(byChance)[0] || null;
        let offer = clears(clean) ? clean : null;
        let reason = null;
        if (!offer) {
          // The likeliest number overall, when it clears the bar but cannot be taken: held back, with the reason.
          const top = [...list].sort(byChance)[0];
          if (!clears(top)) continue;
          offer = top;
          reason = top.flags.stale ? 'stale_price' : top.flags.unconfirmed ? 'unconfirmed_line' : top.flags.implausible ? 'price_outlier' : 'juice';
        }
        const prob = winChance(offer.probs);
        // v2.1.0: the tier is the size of the edge in points, not the win chance.
        const tier = tierForEdge(offer.edge, kind, cfg);
        const signal = NCAAM_SIGNALS[kind];
        if (reason) { /* held below */ }
        else if (!tier) reason = 'thin_edge';
        else if (!(hoursOut <= cfg.lockWindowHours)) reason = 'outside_window';
        else if (kind === 'runline' && Math.abs(offer.line) > guards.maxSpread) reason = 'big_spread';
        else if (signals?.[signal]?.probation === true) reason = 'signal_probation';
        const shadow = reason === 'signal_probation';
        const team = kind === 'total' ? null : teamOf(side);
        const label = kind === 'total' ? `${side === 'over' ? 'Over' : 'Under'} ${offer.line}` : `${team.name} ${fmtLine(offer.line)}`;
        const words = heroWhy({ kind, offer, label, consensus, sideLine: sideLine(side), prob });
        const book = { key: offer.book, title: offer.title, updated: offer.updated };
        if (reason) {
          hold(reason);
          // A pick held on probation is still written and graded on every game: that record is how it comes back.
          if (!wantLeans && !shadow) continue;
          // Shown on a featured game so the reader sees why a likely-looking number is not a pick.
          const held = makePick({
            game, kind, side, line: offer.line, price: offer.price, book, probs: offer.probs, ev: offer.ev, prob,
            role: 'tracking', reason, score: leanScore(0, prob),
            why: `${words.why} ${HOLD_REASONS[reason].replace(' Tracked, not recommended.', '')}`,
            whyShort: HOLD_SHORT[reason], modelSource: 'market', projection, consensus,
            ...(shadow ? { signal, edge: offer.edge, confirmed: offer.confirmed } : {}),
            open: open(kind), extra: { ...bookTest(kind, side, offer), ...boxTag(kind) },
          });
          if (!picks[kind] || (picks[kind].modelProb ?? 0) < held.modelProb) picks[kind] = held;
          continue;
        }
        const ro = kind === 'runline' && projection ? ratingsSideOutcome(projection.margin, consensus.spreadHome, CALIBRATION, sideScale) : null;
        gameHeroes.push(makePick({
          game, kind, side, line: offer.line, price: offer.price, book, probs: offer.probs, ev: offer.ev, prob,
          tier, role: 'hero', score: convictionFromProb(prob), ...words,
          signal, edge: offer.edge, confirmed: offer.confirmed,
          open: open(kind), extra: { ...bookTest(kind, side, offer), ...boxTag(kind) },
          bullets: [
            `${offer.edge} ${offer.edge === 1 ? 'point' : 'points'} better than the market’s number${offer.confirmed ? ', and a second book is within half a point of it' : ''}. A spread or a total needs a point and a half.`,
            `Win chance ${pct(prob)} at ${fmtLine(kind === 'total' ? null : offer.line) || offer.line}, from the consensus of ${consensus.books} books with the vig removed.`,
            ro && ro.side === side && ro.strong
              ? `Maximus ratings agree: they make this side ${Math.abs(ro.gap)} points better than the line once their flatness is undone (${recordText(ro.record)} in games like this).`
              : projection && kind === 'runline' ? `Maximus ratings: ${projection.margin >= 0 ? home.name : away.name} by ${Math.abs(projection.margin)}. Context only.` : null,
            projection && kind === 'total' ? `Maximus ratings project ${projection.total} points. Context only.` : null,
          ].filter(Boolean),
          modelSource: 'market', projection, consensus,
        }));
      }
    }
    // One side bet per game: both spread sides cannot be likelier than the market at once, but keep the likelier one.
    const byProb = (a, b) => (b.modelProb ?? 0) - (a.modelProb ?? 0);
    const sides = gameHeroes.filter((p) => p.market.type === 'runline').sort(byProb);
    const totals = gameHeroes.filter((p) => p.market.type === 'total').sort(byProb);
    const sideHero = sides[0] || null;
    for (const p of [sideHero, totals[0]].filter(Boolean)) { heroCandidates.push(p); picks[p.market.type] = p; }

    // ── On trial: the box score signals (boxSignals.js), on every game they are clear about ──
    // Written as a lean so it is graded; it takes the place of the ratings' lean, which is a coin flip.
    if (boxCall?.call && !sideHero && !picks.runline && Math.abs(consensus.spreadHome) <= guards.maxSpread) {
      const { side } = boxCall;
      const offer = bestOffer(offers.runline[side]);
      if (offer) {
        const us = teamOf(side).name;
        const other = side === 'home' ? 'away' : 'home';
        const them = teamOf(other).name;
        const out = boxNotes[other]?.out?.[0];
        const says = {
          luck: `three-point shooting over the last ten games has run against ${us} and for ${them}, and that evens out`,
          ft: `free throws have run against ${us} lately`,
          star: out ? `${them} played its last game without ${out.name} (${r1(out.ppg)} points a game), which the line tends to underrate` : null,
          outPts: out ? `${them} played its last game without ${out.name} (${r1(out.ppg)} points a game), which the line tends to underrate` : null,
          lastMar: `${us} had the better last result`,
          b2b: `${them} played yesterday`,
          gap: `our ratings like ${us} more than the line does`,
        };
        const reasons = [...new Set(boxCall.reasons.map((k) => says[k]).filter(Boolean))];
        const prob = shrunkProbability(BOX_RECORD.recent);
        const first = reasons[0] ? `${reasons[0][0].toUpperCase()}${reasons[0].slice(1)}.` : 'Recent box scores favour this side.';
        const pick = makePick({
          game, kind: 'runline', side, line: offer.line, price: offer.price,
          book: { key: offer.book, title: offer.title, updated: offer.updated }, probs: offer.probs, ev: null, prob,
          role: 'tracking', reason: 'box_shadow', score: leanScore(boxCall.pts, prob),
          why: `${first} Sides like this have covered ${recordText(BOX_RECORD.recent)} against the closing spread since 2023-24. On trial, so it is tracked and not recommended.`,
          whyShort: HOLD_SHORT.box_shadow,
          bullets: reasons.map((t) => `${t[0].toUpperCase()}${t.slice(1)}.`),
          modelSource: 'box', projection, consensus, signal: NCAAM_BOX_SIGNAL, edge: boxCall.pts,
          open: open('runline'), extra: boxTag('runline'),
        });
        // `marketEdge` means points better than the market; this is not that.
        pick.marketEdge = null;
        hold('box_shadow');
        picks.runline = pick;
      }
    }

    // ── Leans, on featured games: the ratings against the market line ──
    if (wantLeans) {
      const thin = consensus.books < (cfg.market?.minBooks ?? 5);
      const noRatings = !projection;
      // A recommended side bet is the only side call on its game: no second opinion beside it.
      if (!sideHero && !picks.runline && isNum(consensus.spreadHome)) {
        const marketMargin = -consensus.spreadHome;
        const gap = projection ? r1(projection.margin - marketMargin) : null;
        // The side comes from the ratings with their flatness undone (outcome.js):
        // the raw ratings take the underdog in most games, and those leans went 37-44.
        const ro = projection ? ratingsSideOutcome(projection.margin, consensus.spreadHome, CALIBRATION, sideScale) : null;
        // No ratings yet: no opinion, so no lean on the side.
        if (gap != null && ro) {
          const side = ro.side;
          const line = sideLine(side);
          const offer = priceAtLine(offers.runline[side], line);
          let reason = thin ? 'thin_market' : Math.abs(gap) >= guards.ratingsDataGap ? 'data_gap' : null;
          if (!reason && Math.abs(line) > guards.maxSpread) reason = 'big_spread';
          const fav = projection.margin >= 0 ? home.name : away.name;
          const by = Math.abs(projection.margin);
          const why = `Maximus ratings make ${fav} ${by} ${by === 1 ? 'point' : 'points'} better${neutral ? ' on a neutral floor' : ' here'}; ${teamOf(side).name} ${line > 0 ? `gets ${line}` : line < 0 ? `lays ${Math.abs(line)}` : 'is at pick’em'}.`;
          picks.runline = makePick({
            game, kind: 'runline', side, line, price: offer?.price ?? null,
            book: offer ? { key: offer.book, title: offer.title, updated: offer.updated } : null,
            probs: offer?.probs ?? null, ev: offer?.ev ?? null, role: 'tracking', reason: reason || 'no_price_edge',
            prob: ro.prob, outcome: { prob: ro.prob, gap: ro.gap, record: ro.record, driver: 'ratings', strong: ro.strong },
            score: reason ? 0.25 : leanScore(ro.gap, ro.prob),
            why: reason === 'data_gap' ? `${why} A gap that wide usually means the ratings are missing a player.`
              : ro.strong ? `${why} With the ratings' flatness undone that is ${Math.abs(ro.gap)} points off the line; sides like this have covered ${recordText(ro.record)}.`
                : `${why} Against the spread, the side the ratings like has covered about half the time (${bigRecord(ro.record)}).`,
            whyShort: reason ? HOLD_SHORT[reason] : `Ratings: ${fav} by ${by}`,
            modelSource: 'ratings', projection, consensus, gap: ro.gap, open: open('runline'), extra: boxTag('runline'),
          });
        }
      }
      if (!picks.total && isNum(consensus.total)) {
        const gap = projection ? r1(projection.total - consensus.total) : null;
        if (gap != null && gap !== 0) {
          const side = gap > 0 ? 'over' : 'under';
          const offer = priceAtLine(offers.total[side], consensus.total);
          const reason = thin ? 'thin_market' : Math.abs(gap) >= guards.ratingsDataGap + 4 ? 'data_gap' : null;
          picks.total = makePick({
            game, kind: 'total', side, line: consensus.total, price: offer?.price ?? null,
            book: offer ? { key: offer.book, title: offer.title, updated: offer.updated } : null,
            probs: offer?.probs ?? null, ev: offer?.ev ?? null, role: 'tracking', reason: reason || 'no_price_edge',
            // Against closing totals the ratings' side is a coin flip at any gap under 12 points (winModel.js, TOTAL_BIAS).
            prob: 0.5, score: reason ? 0.25 : leanScore(gap * 0.5, 0.5),
            why: `Maximus ratings project ${projection.total} points (${away.name} ${projection.awayPoints}, ${home.name} ${projection.homePoints}); the total is ${consensus.total}.`,
            whyShort: reason ? HOLD_SHORT[reason] : `Ratings project ${projection.total}`,
            modelSource: 'ratings', projection, consensus, gap, open: open('total'),
          });
        }
      }
      // The moneyline is the most likely winner, for the record. Never recommended.
      if (!picks.moneyline && isNum(consensus.fairHomeWin)) {
        const side = consensus.fairHomeWin >= 0.5 ? 'home' : 'away';
        const prob = round3(side === 'home' ? consensus.fairHomeWin : 1 - consensus.fairHomeWin);
        const offer = bestOffer(offers.moneyline[side]);
        const extreme = offer && (offer.price < guards.mlMaxFavorite || offer.price > guards.mlMaxUnderdog);
        const name = teamOf(side).name;
        const model = winModelForSide(ours, side);
        const other = teamOf(side === 'home' ? 'away' : 'home').name;
        // "Maximus disagrees": our ratings make the other team likelier. The call stays the market's.
        const split = model?.disagrees
          ? ` Maximus disagrees: our ratings make ${other} ${pct(1 - model.p, 0)} to win. In games like this the market's team has still won 55% of the time (${bigRecord(DISAGREE_RECORD)}).`
          : '';
        picks.moneyline = makePick({
          game, kind: 'moneyline', side, line: null, price: offer?.price ?? null,
          book: offer ? { key: offer.book, title: offer.title, updated: offer.updated } : null,
          probs: { win: prob, push: 0, lose: 1 - prob }, ev: offer?.ev ?? null, prob,
          role: 'tracking', reason: extreme ? 'price_guard' : 'winner_only', score: leanScore(0, Math.min(0.6, prob)),
          why: `Most likely winner: ${name}, ${pct(prob, 0)} to win by the consensus of ${count(consensus.counts?.moneyline ?? consensus.books)} books.${split} Called for the record; our picks are spreads and totals.`,
          whyShort: model?.disagrees ? `${name} to win, ${pct(prob, 0)}. Maximus disagrees` : `${name} to win, ${pct(prob, 0)}`,
          bullets: model?.disagrees ? [`Maximus disagrees: our ratings make ${other} ${pct(1 - model.p, 0)} to win.`] : [],
          modelSource: 'market', projection, consensus,
          winModel: model,
        });
      } else if (!picks.moneyline && ours) {
        // No book has a price on the winner: the winner call comes from our own ratings, so it still gets graded.
        const side = ours.homeWin >= 0.5 ? 'home' : 'away';
        const model = winModelForSide(ours, side);
        const name = teamOf(side).name;
        picks.moneyline = makePick({
          game, kind: 'moneyline', side, line: null, price: null, book: null,
          probs: { win: model.p, push: 0, lose: 1 - model.p }, ev: null, prob: model.p,
          role: 'tracking', reason: 'model_winner', score: leanScore(0, Math.min(0.6, model.p)),
          why: `Most likely winner: ${name}, ${pctCapped(model.p)} to win by Maximus ratings (${name} by ${Math.abs(model.margin)}${neutral ? ' on a neutral floor' : ''}). No sportsbook has a price on the winner yet. Called for the record; our picks are spreads and totals.`,
          whyShort: `${name} to win, ${pctCapped(model.p)} (our ratings)`, modelSource: 'ratings', projection, consensus,
          winModel: { ...model, called: true },
        });
      }
      if (noRatings) hold('early_ratings');
      for (const p of Object.values(picks)) if (p && p.pickRole !== 'hero') all.push(p);
    }

    // Off the featured slate, the only calls kept are the ones being graded for a decision: picks held on
    // probation and the box score trial.
    const shadows = wantLeans ? [] : Object.values(picks).filter((p) => p && p.pickRole !== 'hero' && ['signal_probation', 'box_shadow'].includes(p.lowSignalReason));
    all.push(...shadows);

    const rate = (t) => {
      const r = shown?.teams?.[t.slug];
      return r ? { rating: r.rating, rank: r.rank, off: r.off, offRank: r.offRank, def: r.def, defRank: r.defRank, games: r.games } : null;
    };
    if (wantLeans || hasLock || gameHeroes.length > 0 || shadows.length > 0) {
      byGame.push({
        gameId: String(game.gameId),
        startTime: game.startTime,
        featured: !!game.featured,
        neutralSite: neutral,
        awayTeam: teamShape(away),
        homeTeam: teamShape(home),
        venue: game.venue || null,
        network: game.broadcast?.network || null,
        projection,
        winModel: ours,
        ratings: { away: rate(away), home: rate(home), teams: shown?.teamCount ?? null },
        market: {
          spreadHome: consensus.spreadHome,
          total: consensus.total,
          moneyline: game.market?.moneyline || null,
          fairMargin: consensus.fairMargin,
          fairTotal: consensus.fairTotal,
          fairHomeWin: consensus.fairHomeWin,
          books: consensus.books,
        },
        picks,
      });
    }
  }

  // ── Tiers: fixed thresholds, capped per tier ──
  const caps = { ...NCAAM_DEFAULT_CONFIG.maxPerTier, ...(cfg.maxPerTier || {}) };
  const tiers = { tier1: [], tier2: [], tier3: [] };
  const demoted = [];
  // v2.2.0: one night's card holds at most `nightCap` recommended picks, counting those already locked.
  const nightCap = isNum(cfg.nightCap) ? cfg.nightCap : Infinity;
  const night = new Map(Object.entries(lockedHeroes?.counts || {}).map(([d, n]) => [d, Number(n) || 0]));
  const lockedKeys = new Set(lockedHeroes?.keys || []);
  // Biggest edge first (the tiers are edge sizes), then win chance.
  const byEdge = (a, b) => (b.marketEdge ?? 0) - (a.marketEdge ?? 0) || (b.modelProb ?? 0) - (a.modelProb ?? 0) || (b.ev ?? 0) - (a.ev ?? 0);
  for (const p of [...heroCandidates].sort(byEdge)) {
    const day = etDay(p.matchup?.startTime);
    const used = night.get(day) || 0;
    const tierRoom = tiers[p.tier].length < caps[p.tier];
    if (lockedKeys.has(`${p.gameId}|${p.market?.type}`)) { tiers[p.tier].push(p); continue; }
    if (tierRoom && used < nightCap) { tiers[p.tier].push(p); night.set(day, used + 1); continue; }
    const reason = tierRoom ? 'card_full' : 'no_price_edge';
    if (reason === 'card_full') hold('card_full');
    p.pickRole = 'tracking'; p.rationale.pickRole = 'tracking'; p.tier = 'tracking';
    p.isLowConviction = true; p.lowSignalReason = reason;
    p.conviction = { label: 'Lean', score: 49 }; p.betScore.total = 0.49;
    demoted.push(p);
  }
  const published = [...tiers.tier1, ...tiers.tier2, ...tiers.tier3];
  // A pick the card had no room for is still written, so it is graded like the ones that made it.
  all.push(...published, ...demoted.filter((p) => p.featured || p.lowSignalReason === 'card_full'));
  meta.picksPublished = published.length;
  meta.booksSeen = [...bookSet].sort();
  if (upcoming.length > 0 && published.length === 0) meta.flags.push('no_qualified_edges');
  if (!ratings?.teamCount) meta.flags.push('no_ratings');

  return {
    sport: 'ncaam',
    date: todayET(now),
    slateLabel: null,
    modelVersion,
    configVersion: cfg.version,
    generatedAt: now.toISOString(),
    topPick: published[0] || null,
    tiers,
    coverage: [],
    fullSlatePicks: all,
    heroPicks: published,
    trackingPicks: all.filter((p) => p.pickRole !== 'hero'),
    byGame,
    meta: {
      ...meta,
      games: upcoming.length,
      featuredGames: leanGames.size,
      ratings: ratings ? { teams: ratings.teamCount, games: ratings.games, average: ratings.average, homeCourt: ratings.homeCourt } : null,
      model: { probThresholds: probBars, minEdge: { ...NCAAM_DEFAULT_CONFIG.minEdge, ...(cfg.minEdge || {}) }, edgeTiers: { ...NCAAM_DEFAULT_CONFIG.edgeTiers, ...(cfg.edgeTiers || {}) }, maxJuice: cfg.maxJuice, lockWindowHours: cfg.lockWindowHours, nightCap: cfg.nightCap ?? null },
      signals: signals ? Object.fromEntries(Object.values(NCAAM_SIGNALS).map((k) => [k, signals[k] ? { probation: signals[k].probation === true, last: signals[k].last || null } : null])) : null,
    },
  };
}
