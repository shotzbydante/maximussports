/**
 * buildNflPicksV2 — canonical NFL picks builder, engine version 2.
 *
 * Same output contract as buildMlbPicksV2 / buildNbaPicksV2 so the shared
 * picks UI, persistence, settlement and scorecard code keep working:
 *
 *   { sport, date, modelVersion, configVersion, topPick,
 *     tiers: { tier1, tier2, tier3 }, coverage,
 *     fullSlatePicks, heroPicks, trackingPicks, byGame,
 *     scorecardSummary, meta, categories, legacy }
 *
 * What a recommended pick is
 * --------------------------
 * A pick is recommended on how likely it is to win: every spread and total
 * gets the side the data favours and a calibrated win chance (v2/outcome.js),
 * from how often games like it have gone that way since 2006. Tiers are
 * fixed win-chance bars. One book having a better price than the others
 * plays no part; the price shown is the best one at the market's own line.
 *
 * What the data supports, and so what can be recommended: a projection 5+
 * points off the spread, 5+ points off the total, and unders in 10+ mph
 * wind outdoors. Smaller gaps are leans, recorded and graded, never promoted.
 *
 * Rules
 *   - Tiers are fixed win-chance bars, not percentiles of the slate.
 *   - The moneyline is the most likely straight-up winner, tracked for the
 *     record and never a recommended pick.
 *   - A quarterback in doubt, a missing feed or thin data holds the game to
 *     tracking. An Over outdoors waits for a wind forecast.
 *
 * The spread market keeps the persisted key `runline` so the picks tables
 * and grader need no change. Pure and testable: no HTTP, no DB.
 */

import { priceOffers } from './v2/market.js';
import { impliedProb, probToAmerican, spreadProbs, totalProbs, expectedValue } from './v2/distribution.js';
import { spreadOutcome, totalOutcome, winnerOutcome, recordText, RECOMMEND, CALIBRATION as CAL } from './v2/outcome.js';
import { measureOf, openFor, sharpExtra } from '../../picks/measure.js';
import { UNIT_LABELS } from './v2/units.js';
import { ENGINE_DEFAULTS } from './v2/engine.js';
import { talentNote } from './v2/talent.js';
import { cardPhase } from './v2/lockSchedule.js';

// 2.2.0: the moneyline is judged on value (best price against the fair price), not the spread lean's side.
// 2.3.0: an Over is not recommended outdoors in 10+ mph wind, or before there is a wind forecast.
// 3.0.0: picks are chosen and tiered by calibrated win chance (v2/outcome.js), not by book price.
// 3.1.0: the 5+ point spread gap is a lean, not a pick (v2/outcome.js RECOMMEND); every call, pick or
//        lean, is saved with its projection, gap, opening number and line move (picks/measure.js).
// 3.2.0 (Dec 30, 2026 audit): the 5+ point totals gap is a lean (31-32 since 2020). A wind under is recommended
//        only while the total has not dropped a point from its opener. The projection counts players listed Out
//        or Doubtful by snap share (v2/availability.js). Every call saves the sharp book's number when there is one.
export const NFL_MODEL_VERSION = 'nfl-picks-v3.2.0';

export const NFL_DEFAULT_CONFIG = Object.freeze({
  version: 'nfl-picks-v3-2026-12-27a',
  sport: 'nfl',
  /**
   * Minimum expected value per unit staked for each tier. `thin` is the
   * floor for calling a price "thin value": positive, but under the bar for
   * a recommendation. Below it an edge is rounding, not value.
   */
  evThresholds: Object.freeze({ tier1: 0.04, tier2: 0.025, tier3: 0.015, thin: 0.005 }),
  /**
   * Calibrated win chance each tier needs (v2/outcome.js). Tier 1: wind
   * unders the projection agrees with (56.3%). Tier 2: totals 5+ points off
   * (55.8%). Tier 3: other wind unders (52.9%). Projection gaps no longer reach a tier (v3.2.0).
   */
  probThresholds: Object.freeze({ tier1: 0.555, tier2: 0.535, tier3: 0.525 }),
  maxPerTier: Object.freeze({ tier1: 3, tier2: 5, tier3: 6 }),
  /** One side bet and one total at most. */
  maxPerGame: 2,
  /**
   * Hours before kickoff inside which a pick can be recommended. A full
   * week since Dec 1, 2026: the board opens as a draft on Tuesday and
   * locks on a schedule (v2/lockSchedule.js), not by hours to kickoff.
   */
  lockWindowHours: 192,
  modelWeight: ENGINE_DEFAULTS.modelWeight,
  guards: Object.freeze({
    /** Moneylines outside this band are graded but never promoted. */
    mlMaxFavorite: -450,
    mlMaxUnderdog: 400,
    /**
     * An Over is not recommended outdoors when sustained wind of this many
     * mph or more is forecast, or before there is a forecast at all. Overs
     * in 10+ mph wind are 691-847 against the closing total since 2003
     * (44.9%), 281-395 since 2015 (41.6%): no price edge we take is large
     * enough to pay for that.
     */
    overMaxWindMph: 10,
  }),
});

const HOLD_REASONS = Object.freeze({
  // Kept under its old key, which locks.js shares: a pick demoted because its tier is full.
  no_price_edge: 'The board already carries its limit of recommended picks at this level. Tracked, not recommended.',
  qb_uncertain: 'A starting quarterback is in doubt, so prices are moving and any gap between books is unreliable. Tracked, not recommended.',
  injury_feed_down: 'The injury report could not be loaded, so quarterback status is unconfirmed. Tracked, not recommended.',
  stale_price: 'The best price on the board has not updated with the rest of the market. Tracked, not recommended.',
  price_outlier: 'This price is too far from the market to trust; it is more likely stale than a gift. Tracked, not recommended.',
  outside_window: 'Kickoff is more than a week out. This game joins the board in its own week.',
  after_lock: 'Found after this game\u2019s card locked. The locked card stands; this is tracked as a late find, not added.',
  price_guard: 'Price is outside the range the model promotes. Tracked, not recommended.',
  thin_value: 'The price beats the market’s fair price, but by less than the edge needed to recommend a bet. Tracked, not recommended.',
  thin_market: 'Too few books have posted this market to form a consensus. Tracked, not recommended.',
  data_gap: 'Model data for this game is incomplete. Tracked, not recommended.',
  same_side: 'The spread and moneyline are one opinion; the better-priced of the two is the pick.',
  wind_over: 'Wind of 10 mph or more is forecast, and overs in wind like that have won 44.9% against the closing total since 2003. Tracked, not recommended.',
  no_forecast: 'This game is outdoors and there is no wind forecast for it yet. An Over is not recommended until there is one.',
  no_strong_signal: 'Our projection and the market are too close for the record to favour either side. A lean, tracked, not recommended.',
  winner_only: 'The most likely straight-up winner, tracked for the record. Our picks are spreads and totals.',
});

/** The same reasons, as the opening of a pick's one-line "why". */
const HOLD_WHY = Object.freeze({
  qb_uncertain: 'Held back: a starting quarterback is in doubt, and prices move on that news.',
  injury_feed_down: 'Held back: the injury report did not load, so quarterback status is unconfirmed.',
  stale_price: 'Held back: the best price on the board has not moved with the rest of the market.',
  price_outlier: 'Held back: this price is too far from the market to trust.',
  outside_window: 'Too early: this game joins the board in its own week.',
  after_lock: 'Late find: the price showed up after this game\u2019s card locked, so it is tracked, not added.',
  price_guard: 'Tracked only: a price this long or this short is outside the range we promote.',
  thin_value: 'Thin value, not a recommended bet: the price beats the fair price, but by less than we need to recommend it.',
  thin_market: 'Tracked only: too few books have posted this market to call a fair price.',
  data_gap: 'Tracked only: ratings data for this game is incomplete.',
  same_side: 'Same opinion as the recommended side bet on this game, so it is tracked, not doubled up.',
  wind_over: 'Held back: wind of 10 mph or more is forecast, and overs lose more often than they win in it.',
  no_forecast: 'Too early for an Over: the game is outdoors and there is no wind forecast yet.',
  no_strong_signal: 'Lean only, not a recommended pick:',
  winner_only: 'Tracked for the record:',
});

/** A few words for the same reasons, for the short "why" on small tiles and in emails. */
const HOLD_SHORT = Object.freeze({
  qb_uncertain: 'Held, quarterback in doubt',
  injury_feed_down: 'Held, no injury report',
  stale_price: 'Held, stale price',
  price_outlier: 'Held, price out of line',
  outside_window: 'Opens in its own week',
  after_lock: 'Late find, card locked',
  price_guard: 'Tracked, extreme price',
  thin_value: 'Thin value',
  thin_market: 'Tracked, few books',
  data_gap: 'Tracked, thin data',
  same_side: 'Tracked, same side as the pick',
  wind_over: 'Held, wind against the Over',
  no_forecast: 'Held, no wind forecast yet',
  no_strong_signal: 'Lean',
  winner_only: 'Winner call',
});


function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
function clamp01(v) { return Math.max(0, Math.min(1, v)); }
function round3(v) { return isNum(v) ? Math.round(v * 1000) / 1000 : null; }
function fmtLine(v) { return !isNum(v) ? '' : v > 0 ? `+${v}` : v === 0 ? 'PK' : `${v}`; }
function fmtOdds(v) { return !isNum(v) ? '' : v > 0 ? `+${v}` : `${v}`; }
function fmtSigned(v, digits = 1) { return !isNum(v) ? '' : `${v >= 0 ? '+' : ''}${v.toFixed(digits)}`; }
function pct(v, digits = 1) { return !isNum(v) ? null : `${(v * 100).toFixed(digits)}%`; }

function todayET(now = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(now);
  } catch { return now.toISOString().slice(0, 10); }
}

function teamShape(t) {
  if (!t) return null;
  return {
    slug: t.slug,
    name: t.name,
    shortName: t.abbrev || t.shortName || (t.slug || '').toUpperCase(),
    logo: t.logo || null,
    record: t.record || null,
  };
}

/**
 * Conviction shown in the UI: a function of expected value and nothing
 * else. Recommended picks start at 62; leans stay under 50. It tops out at
 * 89 ("Strong"). The top band is left for a record that has earned it.
 */
const MAX_CONVICTION = 0.89;
/** A pick that only clears the bar because of a situational adjustment cannot be a top-tier play. */
const SITUATIONAL_MAX = Object.freeze({ tier: 'tier2', score: 0.79 });
export function convictionFromEv(ev) {
  return Math.min(MAX_CONVICTION, clamp01(0.5 + 8 * ev));
}
/** Conviction for a recommended pick, from its calibrated win chance: 52.5% is 65, 56% is 86, capped at 89. */
export function convictionFromProb(p) {
  return Math.min(MAX_CONVICTION, clamp01(0.5 + 6 * ((isNum(p) ? p : 0.5) - 0.5)));
}
/** Conviction for a lean: 25 rising with the size of the gap and any win chance above 50%, always under 50. */
function leanScore(gap, prob = 0.5) {
  return Math.min(0.49, 0.25 + 0.04 * Math.abs(isNum(gap) ? gap : 0) + 2 * Math.max(0, (isNum(prob) ? prob : 0.5) - 0.5));
}
function tierForProb(p, t) {
  if (!isNum(p)) return null;
  if (p >= t.tier1) return 'tier1';
  if (p >= t.tier2) return 'tier2';
  if (p >= t.tier3) return 'tier3';
  return null;
}
function cap(t) { return t ? `${t.charAt(0).toUpperCase()}${t.slice(1)}` : t; }
function convictionLabel(total, recommended = false) {
  if (total >= 0.9) return 'Elite';
  if (total >= 0.8) return 'Strong';
  // A recommended pick has cleared the win-chance bar, so it never reads as a lean.
  if (recommended) return 'Solid';
  if (total >= 0.7) return 'Solid';
  return 'Lean';
}


function contextBullets(game, e) {
  const out = [];
  const homeAbbr = game.teams.home.abbrev, awayAbbr = game.teams.away.abbrev;
  if (e.projection && e.ratings) {
    out.push(
      `Maximus ratings: ${awayAbbr} ${fmtSigned(e.ratings.away.rating)}, ${homeAbbr} ${fmtSigned(e.ratings.home.rating)}; ` +
      `projection ${homeAbbr} ${fmtLine(e.projection.fairSpreadHome)}, total ${e.projection.total.toFixed(1)}.`
    );
  }
  for (const s of ['away', 'home']) {
    const q = e.quarterbacks?.[s];
    if (!q) continue;
    if (q.uncertain && q.reason) out.push(`Quarterback: ${q.reason}.`);
    else if (q.changed && q.starter && Math.abs(q.points) >= 0.5) {
      out.push(
        `Quarterback: ${q.starter} starts for ${q.team}; ${q.primary?.name || 'another quarterback'} took ${Math.round((q.primary?.share || 0) * 100)}% ` +
        `of the snaps behind the rating. Worth ${fmtSigned(q.points)} points${q.lowSample ? ' on a small sample' : ''}.`
      );
    }
  }
  const mm = e.units?.mismatches?.[0];
  if (mm) {
    const A = (c) => (c === e.teams.home ? homeAbbr : awayAbbr);
    out.push(
      `Biggest unit mismatch: ${A(mm.offenseTeam)} ${UNIT_LABELS[mm.offense].toLowerCase()} (${mm.offenseGrade}) ` +
      `against ${A(mm.defenseTeam)} ${UNIT_LABELS[mm.defense].toLowerCase()} (${mm.defenseGrade}).`
    );
  }
  const tn = talentNote(e.talent);
  if (tn) out.push(tn);
  if (e.env?.label) out.push(`Conditions: ${e.env.label}.`);
  for (const tag of (e.situations || []).slice(0, 2)) out.push(tag.note);
  return out;
}

function makePick({ game, e, kind, side, line, price, book, probs, ev, tier, role, reason, score, headline, bullets, components, modelSource, why, whyShort }) {
  const away = teamShape(game.teams.away);
  const home = teamShape(game.teams.home);
  const team = side === 'away' ? away : side === 'home' ? home : null;
  const label = kind === 'total'
    ? `${side === 'over' ? 'Over' : 'Under'} ${line}`
    : kind === 'runline'
      ? `${team.shortName} ${fmtLine(line)}`
      : `${team.shortName} ${fmtOdds(price)}`.trim();
  const priceLabel = isNum(price) ? `${fmtOdds(price)}${book?.title ? ` at ${book.title}` : ''}` : null;
  const winShare = probs && probs.win + probs.lose > 0 ? probs.win / (probs.win + probs.lose) : null;
  const legacyCategory = kind === 'moneyline' ? 'pickEms' : kind === 'runline' ? 'ats' : 'totals';
  const isHero = role === 'hero';

  const displayMetrics = {
    edgeLabel: 'Expected value at this price',
    edgeValue: isNum(ev) ? `${fmtSigned(ev * 100)}%` : null,
    hitProbabilityLabel: 'Win chance',
    hitProbabilityValue: pct(winShare),
    hitProbabilityDescription: kind === 'moneyline'
      ? 'Chance this team wins the game, from the market with the vig removed.'
      : 'How often picks like this have won since 2006 (5,671 games), shrunk toward 50% so a small sample cannot claim a big number. Pushes set aside.',
    signalQualityLabel: 'Price',
    signalQualityValue: priceLabel || '—',
    signalQualityDescription: isHero
      ? 'The best price at the market’s line, and the one this pick is graded at.'
      : (HOLD_REASONS[reason] || HOLD_REASONS.no_strong_signal),
    betScoreLabel: 'Conviction',
    betScoreValue: String(Math.round(score * 100)),
  };

  return {
    id: `${game.gameId}-${kind}-${side}`,
    sport: 'nfl',
    gameId: game.gameId,
    week: game.week ?? null,
    tier: isHero ? tier : 'tracking',
    pickRole: role,
    conviction: { label: convictionLabel(score, isHero), score: Math.round(score * 100) },

    market: { type: kind, line: isNum(line) ? line : null, priceAmerican: isNum(price) ? price : null },
    selection: { side, team: team?.shortName || null, label, priceLabel },
    book: book ? { key: book.key, title: book.title } : null,

    matchup: {
      awayTeam: away,
      homeTeam: home,
      startTime: game.startTime,
      venue: game.venue?.name || null,
      network: game.broadcast?.network || null,
    },

    betScore: { total: round3(score), components, weights: null },
    // `why` is the one sentence shown wherever this pick is stated: app
    // tiles, the briefing, emails. It is stored with the pick.
    why: why || headline,
    whyShort: whyShort || why || headline,
    environment: e.env ? { indoor: e.env.indoor, venue: e.env.venue, label: e.env.label, wind: e.env.wind, temp: e.env.temp } : null,
    rationale: { headline, bullets, why: why || headline, whyShort: whyShort || why || headline, pickRole: role },
    displayMetrics,
    flags: {
      informationGap: false,
      priceGuard: reason === 'price_guard',
      qbInjury: reason === 'qb_uncertain' || reason === 'injury_feed_down',
      tracking: !isHero,
    },

    ev: round3(ev),
    fair: probs ? {
      win: round3(probs.win), push: round3(probs.push), lose: round3(probs.lose),
      priceAmerican: probToAmerican(winShare),
    } : null,
    modelProb: round3(winShare),
    impliedProb: round3(impliedProb(price)),
    rawEdge: round3(ev),
    edgePoints: kind === 'total' ? e.modelGap?.total ?? null : e.modelGap?.side ?? null,
    expectedTotal: kind === 'total' ? (e.projection?.total ?? null) : null,
    isLowConviction: !isHero,
    lowSignalReason: isHero ? null : (reason || 'no_strong_signal'),
    modelSource,

    result: null,

    // Back-compat mirror for legacy consumers of the v1 shape.
    category: legacyCategory,
    confidence: tier === 'tier1' ? 'high' : tier === 'tier2' ? 'medium' : 'low',
    confidenceScore: Math.round(score * 100) / 100,
    pick: {
      label,
      side,
      value: kind === 'moneyline' ? (price ?? null) : line,
      marketType: kind,
      explanation: why || headline,
      topSignals: bullets.slice(0, 3),
    },
    model: {
      awayWinProb: isNum(e.fair?.homeWin) ? round3(1 - e.fair.homeWin) : null,
      homeWinProb: isNum(e.fair?.homeWin) ? e.fair.homeWin : null,
      impliedAwayWinProb: isNum(e.consensus?.fairHomeWin) ? round3(1 - e.consensus.fairHomeWin) : null,
      impliedHomeWinProb: e.consensus?.fairHomeWin ?? null,
      edge: round3(Math.abs(ev ?? 0)),
      dataQuality: components.modelConfidence,
      signalAgreement: null,
      projectedMargin: e.projection?.margin ?? null,
      projectedTotal: e.projection?.total ?? null,
    },
  };
}

/** Best price on the board for a side at exactly the consensus line (or any moneyline). */
function priceAtConsensus(offers, line) {
  const pool = isNum(line) ? offers.filter((o) => o.line === line) : offers;
  return pool.filter((o) => !o.flags.stale).sort((a, b) => b.ev - a.ev)[0] || null;
}

/**
 * @param {object} args
 * @param {Array}  args.games   normalized NFL games with an `engine` block (api/_lib/nflSlate.js)
 * @param {object} [args.config]
 * @param {object} [args.scorecardSummary]
 * @param {Date}   [args.now]
 */
export function buildNflPicksV2({
  games = [],
  config = NFL_DEFAULT_CONFIG,
  modelVersion = NFL_MODEL_VERSION,
  scorecardSummary = null,
  now = new Date(),
  // Accepted and ignored: v1 callers passed the ratings here.
  ratings = null, // eslint-disable-line no-unused-vars
  /** First spread and total seen for each game: { [gameId]: { spreadHome, total } } (api/_lib/openingLines.js). */
  opens = null,
} = {}) {
  const cfg = { ...NFL_DEFAULT_CONFIG, ...(config || {}) };
  const probBars = { ...NFL_DEFAULT_CONFIG.probThresholds, ...(cfg.probThresholds || {}) };
  // Which tested records are recommended (v2/outcome.js RECOMMEND). `config.recommend` overrides one for a test or a rollback.
  // `config.calibration` swaps the tested records themselves (tests use it to exercise a bucket that clears the bar).
  const allow = { ...RECOMMEND, ...(cfg.recommend || {}) };
  const nowMs = now.getTime();
  const meta = {
    totalCandidates: 0, qualifiedGames: 0, skippedGames: 0, picksPublished: 0, flags: [],
    heldByReason: {}, booksSeen: [],
  };

  const upcoming = (games || []).filter((g) => {
    const s = (g?.status || '').toLowerCase();
    return g && !g.gameState?.isLive && !g.gameState?.isFinal && s !== 'final' && s !== 'live' && s !== 'postponed';
  }).sort((a, b) => Date.parse(a.startTime || 0) - Date.parse(b.startTime || 0));

  meta.totalCandidates = upcoming.length;
  const week = upcoming.find((g) => g.week != null)?.week ?? games.find((g) => g?.week != null)?.week ?? null;
  const seasonType = upcoming[0]?.seasonType ?? games[0]?.seasonType ?? null;
  const bookSet = new Set();

  const heroCandidates = [];
  const all = [];
  const byGame = [];

  for (const game of upcoming) {
    const e = game.engine;
    if (!e || !game.teams?.home?.abbrev || !game.teams?.away?.abbrev) { meta.skippedGames += 1; continue; }
    meta.qualifiedGames += 1;
    const books = game.market?.books || [];
    for (const b of books) bookSet.add(b.key);
    const homeAbbr = game.teams.home.abbrev;
    const hoursOut = (Date.parse(game.startTime || '') - nowMs) / 3_600_000;

    // A reason that holds every pick on this game to tracking.
    let gameHold = null;
    if (e.flags?.qbUncertain) gameHold = e.flags.injuryFeedDown && !Object.values(e.quarterbacks || {}).some((q) => q.status) ? 'injury_feed_down' : 'qb_uncertain';
    else if (!(hoursOut <= cfg.lockWindowHours)) gameHold = 'outside_window';

    const fair = e.fair || {};
    const priced = (market, side) => priceOffers({ market, side, books, fair: { margin: fair.margin, total: fair.total, homeWin: fair.homeWin }, consensus: e.consensus, params: cfg.market });
    const offers = {
      runline: { home: priced('spread', 'home'), away: priced('spread', 'away') },
      moneyline: { home: priced('moneyline', 'home'), away: priced('moneyline', 'away') },
      total: { over: priced('total', 'over'), under: priced('total', 'under') },
    };

    const picks = { moneyline: null, runline: null, total: null };
    const context = () => contextBullets(game, e);

    // ── Outcome picks: the side the data says is likelier, on every market ──
    // A pick is recommended on how likely it is to win, never on one book's
    // price. The price shown is the best one at the market's own line, for
    // grading and so readers know what to look for.
    const holdFor = (kind, side) => {
      if (gameHold) return gameHold;
      if (e.flags?.dataGap) return 'data_gap';
      if (e.flags?.thinMarket) return 'thin_market';
      if (kind === 'total' && side === 'over' && e.env?.indoor === false && !isNum(e.env?.wind)) return 'no_forecast';
      return null;
    };
    const splitPush = (prob, push) => ({ win: prob * (1 - push), push, lose: (1 - prob) * (1 - push) });
    const projText = (m) => (!isNum(m) ? '' : Math.abs(m) < 0.5 ? 'a pick’em'
      : `${m > 0 ? homeAbbr : game.teams.away.abbrev} by ${Math.abs(m).toFixed(1)}`);

    const outcomePick = ({ kind, side, line, prob, gap, record, strong, driver, wind = null, tier: fixedTier, leanNote = null, bullets: lead, why, whyShort, headline, modelSource, components }) => {
      const at = priceAtConsensus(offers[kind][side], kind === 'moneyline' ? null : line);
      const price = at?.price ?? (kind === 'moneyline' ? null : -110);
      const push = kind === 'runline' && isNum(fair.margin) ? spreadProbs(fair.margin, e.consensus.spreadHome, side).push
        : kind === 'total' && isNum(fair.total) ? totalProbs(fair.total, line, side).push : 0;
      const probs = splitPush(prob, push);
      const tier = fixedTier === undefined ? tierForProb(prob, probBars) : fixedTier;
      const hold = holdFor(kind, side);
      const role = tier && !hold ? 'hero' : 'tracking';
      const reason = hold || (role === 'hero' ? null : kind === 'moneyline' ? 'winner_only' : 'no_strong_signal');
      let whyText = why;
      let shortText = whyShort;
      if (hold) {
        whyText = `${HOLD_WHY[hold] || 'Tracked, not recommended.'} ${cap(why)}`;
        shortText = `${HOLD_SHORT[hold] || 'Tracked'}. ${cap(whyShort)}`;
      } else if (role !== 'hero' && kind !== 'moneyline') {
        whyText = `Lean only, not a recommended pick: ${why.charAt(0).toLowerCase()}${why.slice(1)}`;
        shortText = `Lean: ${whyShort.charAt(0).toLowerCase()}${whyShort.slice(1)}`;
      }
      const bullets = [hold || (role !== 'hero' && reason) ? ((!hold && leanNote) || HOLD_REASONS[reason]) : null, ...lead, ...context()].filter(Boolean);
      const score = role === 'hero' ? convictionFromProb(prob) : leanScore(gap, prob);
      return Object.assign(makePick({
        game, e, kind, side, line: kind === 'moneyline' ? null : line, price,
        book: at ? { key: at.book, title: at.title } : null,
        probs, ev: isNum(price) ? expectedValue(probs, price) : null,
        tier: role === 'hero' ? tier : null, role, reason, score,
        headline, bullets, components, modelSource, why: whyText, whyShort: shortText,
      }), {
        outcome: { prob, gap: isNum(gap) ? gap : null, record: record || null, driver: driver || null, strong: !!strong, ...(isNum(wind) ? { wind } : {}) },
        // Points between our projection (flatness undone on sides) and the market.
        edgePoints: kind === 'moneyline' ? null : (isNum(gap) ? gap : null),
      });
    };
    const open = (kind) => openFor(opens, game.gameId, kind);
    const componentsFor = ({ prob, gap, record, wind, signal = null, measure = null }) => ({
      // What made this a pick (or would have), so the calibration job can grade it as a lean too.
      ...(signal ? { signal } : {}),
      // Saved on every call, pick or lean (picks/measure.js).
      ...(measure ? { measure } : {}),
      // How far the projection is from the market, in points (10+ = 1).
      edgeStrength: round3(clamp01(Math.abs(gap ?? 0) / 10)),
      // The calibrated chance to win, scaled: 50% = 0, 60% = 1.
      modelConfidence: round3(clamp01((prob - 0.5) / 0.1)),
      // Wind is the one situational signal with a long record behind it.
      situationalEdge: wind ? 1 : 0,
      // How many past games stand behind the number (1,000+ = 1).
      marketQuality: round3(clamp01(record ? (record.won + record.lost) / 1000 : 0)),
    });

    const so = spreadOutcome(e, cfg.calibration || undefined);
    if (so && isNum(e.consensus?.spreadHome)) {
      const side = so.side;
      const line = side === 'home' ? e.consensus.spreadHome : -e.consensus.spreadHome;
      const team = side === 'home' ? game.teams.home : game.teams.away;
      const marketText = `${homeAbbr} ${fmtLine(e.consensus.spreadHome)}`;
      const rec = recordText(so.record);
      picks.runline = outcomePick({
        kind: 'runline', side, line, prob: so.prob, gap: so.gap, record: so.record, strong: so.strong,
        // v3.1.0: a big spread gap is tagged and graded, not recommended (outcome.js RECOMMEND).
        ...(so.strong && !allow.spreadGap ? { tier: null } : {}),
        headline: `${team.name} ${fmtLine(line)}: our projection makes it ${projText(so.margin)}, the line is ${marketText}`,
        bullets: [
          `Projection ${projText(so.margin)} (ratings, quarterbacks, rest and home field) against a market of ${marketText}: ${Math.abs(so.gap).toFixed(1)} points apart.`,
          so.strong && allow.spreadGap
            ? `Since 2006, when our projection and the line are 5+ points apart, our side has covered ${rec}. Win chance ${pct(so.prob)} after shrinking that toward 50%.`
            : so.strong
              ? `Since 2006, gaps of 5+ points have covered ${rec}. That is too close to a coin flip to bet on, and a gap this wide usually means the market knows something our ratings do not, so this is a lean we grade every week.`
              : `Since 2006, gaps under 5 points have been a coin flip (${rec}), so this is a lean.`,
        ],
        why: so.strong && allow.spreadGap
          ? `Our projection makes it ${projText(so.margin)} against a line of ${marketText}. Gaps of 5+ points have covered ${rec} since 2006.`
          : `our projection makes it ${projText(so.margin)} against a line of ${marketText}.`,
        whyShort: `Projection ${projText(so.margin)}, line ${marketText}`,
        modelSource: 'nfl_v2_outcome',
        components: componentsFor({
          prob: so.prob, gap: so.gap, record: so.record,
          signal: so.strong ? 'nfl_spread_gap' : null,
          measure: measureOf({
            kind: 'runline', side, proj: so.margin, line: e.consensus.spreadHome, open: open('runline'),
            extra: {
              // Starters out by snap share, as the projection counted them (v2/availability.js).
              avail: e.availability?.points || null,
              ...sharpExtra({ kind: 'runline', side, line: e.consensus.spreadHome, sharp: game.market?.sharp?.spreadHome, book: game.market?.sharp?.book }),
            },
          }),
        }),
      });
    }

    const to = totalOutcome(e, cfg.calibration || undefined, { open: open('total') });
    if (to && isNum(e.consensus?.total)) {
      const line = e.consensus.total;
      const what = `${to.side === 'over' ? 'Over' : 'Under'} ${line}`;
      const rec = recordText(to.record);
      const proj = isNum(e.projection?.total) ? e.projection.total.toFixed(1) : null;
      const wind = to.driver === 'wind';
      const where = e.env?.venue ? ` at ${e.env.venue}` : '';
      picks.total = outcomePick({
        kind: 'total', side: to.side, line, prob: to.prob, gap: to.gap, record: to.record, strong: to.strong, driver: to.driver,
        wind: wind ? to.wind : null,
        // v3.2.0: a wind under is a pick only while the total has not already dropped (outcome.js).
        ...(to.strong && !(to.driver === 'wind' ? (allow.windUnder && (to.moved === 'steady' || allow.windAnyMove === true)) : allow.totalGap) ? { tier: null } : {}),
        // Why a wind under is not a pick, in place of the generic "too close" line.
        ...(wind && to.moved !== 'steady' ? {
          leanNote: to.moved === 'dropped'
            ? 'The total has already dropped for this wind, so the under is a lean: tracked and graded, not recommended.'
            : 'There is no opening total on file for this game, so this wind under is a lean: tracked and graded, not recommended.',
        } : {}),
        headline: wind
          ? `${what}: ${Math.round(to.wind)} mph wind forecast${where}`
          : `${what}: our projection is ${proj} points`,
        bullets: wind
          ? [
            `${Math.round(to.wind)} mph wind is forecast${where}. Since 2006, unders in 10+ mph wind have won ${rec} when our projection ${to.modelAgrees ? 'also says under' : 'leans over'}. Win chance ${pct(to.prob)}.`,
            proj ? `Our projection is ${proj} points against a market of ${line}.` : null,
            to.moved === 'dropped'
              ? `The total opened at ${to.open} and has already come down ${to.drop} to ${line}, so the market has priced the wind. Unders in that spot went ${recordText(to.moveRecord)}, a coin flip, against ${recordText(CAL.windUnder.steady)} when the total had not moved. A lean, not a pick.`
              : to.moved === 'steady'
                ? `The total opened at ${to.open} and has not dropped a point, so the wind is not yet in the number. Unders in that spot went ${recordText(to.moveRecord)}.`
                : 'We have no opening total for this game, so we cannot tell whether the market has already priced the wind. A lean until we can.',
          ].filter(Boolean)
          : [
            `Our projection is ${proj} points (ratings, quarterbacks, roof and weather) against a market of ${line}: ${Math.abs(to.gap).toFixed(1)} points apart.`,
            to.strong
              ? `Since 2006, totals where we are ${Math.abs(to.gap) >= 5 ? '5+' : '4 to 5'} points off the market have gone our way ${rec}, but only 31-32 since 2020 at 5+. That is a lean we grade every week, not a pick.`
              : `Since 2006, gaps under 4 points have been a coin flip (${rec}), so this is a lean.`,
          ],
        why: wind
          ? `${Math.round(to.wind)} mph wind is forecast${where}. Unders in wind like that have won ${rec} since 2006${to.modelAgrees ? ', and our projection also says under' : ''}.`
          : to.strong
            ? `Our projection is ${proj} points against a total of ${line}. Totals that far off have gone our way ${rec} since 2006.`
            : `our projection is ${proj} points against a total of ${line}.`,
        whyShort: wind
          ? `${Math.round(to.wind)} mph wind; unders win ${rec.match(/\((.*)\)/)?.[1] || ''} in wind like this`
          : `Projection ${proj}, total ${line}`,
        modelSource: wind ? 'nfl_v2_wind' : 'nfl_v2_outcome',
        components: componentsFor({
          prob: to.prob, gap: to.gap, record: to.record, wind,
          signal: wind ? 'nfl_wind_under' : to.strong ? 'nfl_total_gap' : null,
          measure: measureOf({
            kind: 'total', side: to.side, proj: e.projection?.total, line, open: open('total'),
            // The forecast the call was made on, and how far out it was: Sunday's card locks two days ahead.
            extra: {
              wind: e.env?.indoor === false ? e.env?.wind : null, windHours: e.env?.indoor === false ? e.env?.hoursOut : null,
              ...sharpExtra({ kind: 'total', side: to.side, line, sharp: game.market?.sharp?.total, book: game.market?.sharp?.book }),
            },
          }),
        }),
      });
    }

    // The moneyline is the straight-up winner: tracked so the record shows how
    // often we call the winner, never a recommended bet on its own.
    const wo = winnerOutcome(e);
    if (wo) {
      const team = wo.side === 'home' ? game.teams.home : game.teams.away;
      picks.moneyline = outcomePick({
        kind: 'moneyline', side: wo.side, line: null, prob: wo.prob, gap: null, record: null, tier: null,
        headline: `Most likely winner: ${team.name}, ${pct(wo.prob)} to win`,
        bullets: [`${e.consensus?.counts?.moneyline || e.consensus?.books || 'The'} books, with the vig removed, give ${team.abbrev} a ${pct(wo.prob)} chance to win.`],
        why: `Most likely winner: ${team.name}, ${pct(wo.prob, 0)} to win. We call the winner for the record; our picks are spreads and totals.`,
        whyShort: `${team.abbrev} to win, ${pct(wo.prob, 0)}`,
        modelSource: 'nfl_v2_winner',
        components: componentsFor({ prob: wo.prob, gap: null, record: null }),
      });
    }
    for (const p of Object.values(picks)) {
      if (!p) continue;
      all.push(p);
      if (p.pickRole === 'hero') heroCandidates.push(p);
      else meta.heldByReason[p.lowSignalReason] = (meta.heldByReason[p.lowSignalReason] || 0) + 1;
    }

    // Draft until the game's scheduled lock (Wed or Fri 9 AM PT), locked after.
    const card = cardPhase(game.startTime, nowMs);
    for (const p of Object.values(picks)) if (p) p.card = card;
    byGame.push({
      gameId: game.gameId,
      week: game.week ?? null,
      startTime: game.startTime,
      card,
      awayTeam: teamShape(game.teams.away),
      homeTeam: teamShape(game.teams.home),
      network: game.broadcast?.network || null,
      projection: e.projection ? {
        margin: e.projection.margin,
        fairSpreadHome: e.projection.fairSpreadHome,
        total: e.projection.total,
        homePoints: e.projection.homePoints,
        awayPoints: e.projection.awayPoints,
        homeWinProb: e.fair?.homeWin ?? null,
        parts: e.projection.parts,
      } : null,
      market: {
        spreadHome: e.consensus?.spreadHome ?? null,
        total: e.consensus?.total ?? null,
        moneyline: game.market?.moneyline || null,
        fairMargin: e.consensus?.fairMargin ?? null,
        fairTotal: e.consensus?.fairTotal ?? null,
        fairHomeWin: e.consensus?.fairHomeWin ?? null,
        books: e.consensus?.books ?? 0,
      },
      fair: e.fair || null,
      quarterbacks: e.quarterbacks || null,
      units: e.units || null,
      talent: e.talent || null,
      ats: e.ats || null,
      situations: e.situations || [],
      environment: e.env || null,
      coaches: e.coaches || null,
      injuries: game.injuries || null,
      flags: e.flags || {},
      picks,
    });
  }

  // ── Tiers: fixed thresholds, capped per tier and per game ──
  const caps = { ...NFL_DEFAULT_CONFIG.maxPerTier, ...(cfg.maxPerTier || {}) };
  const tiers = { tier1: [], tier2: [], tier3: [] };
  const perGame = new Map();
  for (const p of [...heroCandidates].sort((a, b) => (b.modelProb ?? 0) - (a.modelProb ?? 0) || Math.abs(b.edgePoints ?? 0) - Math.abs(a.edgePoints ?? 0))) {
    const n = perGame.get(p.gameId) || 0;
    const room = tiers[p.tier].length < caps[p.tier] && n < cfg.maxPerGame;
    if (!room) {
      p.pickRole = 'tracking'; p.rationale.pickRole = 'tracking'; p.tier = 'tracking';
      p.isLowConviction = true; p.lowSignalReason = 'no_price_edge'; p.flags.tracking = true;
      continue;
    }
    tiers[p.tier].push(p);
    perGame.set(p.gameId, n + 1);
  }
  const published = [...tiers.tier1, ...tiers.tier2, ...tiers.tier3];
  meta.picksPublished = published.length;
  meta.booksSeen = [...bookSet].sort();
  if (upcoming.length > 0 && published.length === 0) meta.flags.push('no_qualified_edges');
  if (upcoming.some((g) => g.engine?.flags?.dataGap)) meta.flags.push('model_data_gap');
  if (upcoming.some((g) => g.engine?.flags?.injuryFeedDown)) meta.flags.push('injury_feed_down');

  const trackingPicks = all.filter((p) => p.pickRole !== 'hero');
  const categories = { pickEms: [], ats: [], leans: [], totals: [] };
  for (const p of published) {
    if (p.market.type === 'total') categories.totals.push(p);
    else if (p.market.type === 'runline') categories.ats.push(p);
    else if (p.tier === 'tier3') categories.leans.push(p);
    else categories.pickEms.push(p);
  }

  return {
    sport: 'nfl',
    date: todayET(now),
    week,
    seasonType,
    slateLabel: week != null ? `Week ${week}` : null,
    modelVersion,
    configVersion: cfg.version || 'nfl-picks-unknown',
    generatedAt: now.toISOString(),
    topPick: tiers.tier1[0] || tiers.tier2[0] || tiers.tier3[0] || null,
    tiers,
    coverage: [],
    fullSlatePicks: all,
    heroPicks: published,
    trackingPicks,
    byGame,
    scorecardSummary: scorecardSummary || null,
    meta: {
      ...meta,
      model: {
        probThresholds: probBars,
        modelWeight: cfg.modelWeight,
        lockWindowHours: cfg.lockWindowHours,
      },
    },
    legacy: { categories },
    categories,
  };
}
