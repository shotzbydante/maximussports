/**
 * buildNbaPicksV2 — canonical NBA picks builder.
 *
 * Shares the SAME v2 architecture as MLB:
 *   - Per-market candidate generation (moneyline / spread / total)
 *   - Bet-score composite with bounded components
 *   - Tier assignment (Elite/Strong/Solid/Lean) with per-game caps
 *   - Coverage pool for slate-wide minimum coverage
 *
 * Probability/edge derivation from NBA-appropriate priors:
 *   - model win probability uses `game.model.pregameEdge` (spread magnitude
 *     relative to the model's expected margin) + sigmoid around 0. When the
 *     enricher hasn't provided a model edge, we fall back to implied
 *     probability alone — that guarantees rawEdge = 0 and picks never
 *     qualify, which is the correct non-biased behavior.
 *   - No systematic favorite/underdog bias: both sides are evaluated
 *     equivalently and only positive-edge sides enter the candidate pool.
 *   - Total picks use a simple model total vs market total delta when
 *     `game.model.fairTotal` differs from `market.pregameTotal`.
 */

import {
  spreadOutcome, agreeOutcome, winnerOutcome, tierForProb, shrunkProbability, convictionFromProb, leanScore as outcomeLeanScore, recordText as outcomeRecord, CALIBRATION as NBA_OUTCOME_CAL,
} from './outcome.js';
import { computeBetScore } from '../../../mlb/picks/v2/betScore.js';
import { assignTiers } from '../../../mlb/picks/v2/tier.js';
import { applyDiscipline, NBA_DISCIPLINE_DEFAULTS } from './discipline.js';
import {
  pickMoneylineSide,
  pickSpreadSide,
  noVigImplied,
} from './nbaModelEdge.js';
import { selectBriefingPicks } from './selectBriefingPicks.js';
import {
  isLongShotDogSupportedByForm,
  isLargeFavoriteSupportedByMargin,
  isShortAtsDogSupportedByForm,
  isLongShotDogHardCapped,
  isTotalsTooVolatileForHero,
  atsDogMarginCushion,
  totalsTrendAgreement,
  mlDogPriceBucket,
  atsDogSpreadBucket,
  countIndependentDogSupport,
  totalsSupportScore,
} from './teamForm.js';
import { projectHomeMarginFromRatings } from './seasonRatings.js';
import { seriesContextPrior, isSeriesContextSupportingHero } from './seriesContextPrior.js';
import { buildDisplayMetrics } from './displayMetrics.js';
import { nbaReasoning } from './reasoning.js';
import { measureOf, sharpExtra } from '../../../picks/measure.js';
import { injuryText } from './injuryGuard.js';

const COVERAGE_MIN_SCORE = 0.30;
const COVERAGE_MAX_PICKS = 15;

// v15 bump (2026-05-12 UI clarity): adds `displayMetrics` per pick so
// the UI has canonical Edge / Signal Quality / Hit Probability / Role
// labels + descriptions. Fixes the "Confidence: 33%" miscommunication
// where users read modelConfidence (data/model quality) as hit
// probability. No selection-logic change.
// 3.0.0: picks are chosen and ranked by calibrated win chance (v2/outcome.js), not by price gaps or recent scoring.
// 3.1.0: recommended totals come back from the v2.7 conviction layer (34-17 live), beside the rest spot.
// 3.2.0: win chances come from the calibration job's live records; a signal under break-even over its recent picks is held as a lean.
// 3.3.0 (Dec 26, 2026 audit): a total 10+ points off the market is held as a lean (4-11 live, 413-492 replayed
//        since 2023); a pick is held when a leading player is out or in doubt; every call saves its projection,
//        gap, opening line and a second season-scoring total (betScore.components.measure).
// 3.4.0 (Dec 30, 2026 audit): the history file behind the calibration held OPENING lines. Against true closing
//        lines the rest spot is 805-764 (51.3%), under break-even, so it is a lean again. Projections come from
//        the model (v2/model.js): ratings from every game of the last 14 months, rest, who sat out each team's
//        last game; totals blend those ratings with last week's scores. Five shadow signals are saved with
//        every spread (measure.sig) and graded by the calibration job.
export const NBA_MODEL_VERSION = 'nba-picks-v3.5.0';

/**
 * A recommended total whose projection sits this many points or more from
 * the market is held as a lean. Live since Dec 1, 2026 those went 4-11, and
 * in the 2023-26 replay the same gap went 413-492: when our week-of-scores
 * number is that far from the line, the line is usually right.
 */
export const TOTAL_GAP_MAX = 10;

/**
 * Playoff-aware conservative tuning (2026-04-24).
 *
 * Rationale for each change relative to MLB defaults:
 *
 *   tier1.floor 0.80           (+0.05 vs 0.75 MLB)
 *     Playoffs have higher variance and smaller-sample volatility; demand
 *     more absolute confidence before badging a pick as "Top Play".
 *
 *   tier1.slatePercentile 0.92 (+0.02 vs 0.90 MLB)
 *     Only the top 8% of a slate clears tier 1 — forces selectivity when a
 *     slate has several decent edges that aren't separately actionable.
 *
 *   tier2.floor 0.65           (+0.05 vs 0.60 MLB)
 *     Match the tighter tier-1 gate proportionally.
 *
 *   maxPerTier.tier1 = 2       (-1 vs 3 MLB)
 *     Two top plays max per slate for NBA playoffs. Fewer, stronger.
 *
 *   marketGates.ml.minUnderdogEdge 0.04 (NEW)
 *     Underdog moneylines must have ≥ 4% raw edge to publish. Chasing +200
 *     dogs on a 0.5% edge was one of the theoretical failure modes.
 *
 *   marketGates.spread.minEdge 0.03 (NEW)
 *     Run-line / spread picks now require real model-vs-market separation,
 *     not just a positive derived edge.
 *
 *   marketGates.total.minConfidence 0.55 (+0.05 vs 0.50 MLB)
 *     NBA totals rarely publish because `fairTotal` is rarely supplied;
 *     when they do, require tighter model confidence.
 *
 *   largeSpread.penaltyAbove 10 (NEW)
 *     Penalize bet scores on lines where |spread| > 10 unless model
 *     modelProb delta is ≥ 0.06 from implied. Discourages aggressive
 *     blowout picks that dominate the score composition unfairly.
 *
 *   coverage.minScore 0.40 (+0.10 vs 0.30 MLB)
 *     Narrow the coverage pool so NBA Home doesn't surface weak leans.
 *
 * Every adjustment is conservative. Changes are bounded to what a tuning
 * validator would accept (|Δ| ≤ 0.05 per dimension). When real NBA data
 * accumulates, the audit cron can propose further adjustments in shadow
 * mode.
 */
export const NBA_DEFAULT_CONFIG = Object.freeze({
  version: 'nba-picks-tuning-2026-04-24a',
  sport: 'nba',
  weights: { edge: 0.40, conf: 0.25, sit: 0.20, mkt: 0.15 },
  tierCutoffs: {
    tier1: { floor: 0.80, slatePercentile: 0.92 },
    tier2: { floor: 0.65, slatePercentile: 0.70 },
    tier3: { floor: 0.45, slatePercentile: 0.50 },
  },
  maxPerTier: { tier1: 2, tier2: 5, tier3: 5 },
  maxPerGame: 2,
  maxTier1PerGame: 1,
  marketGates: {
    moneyline: {
      minUnderdogEdge: 0.04,       // +4% raw edge required for underdog ML
    },
    spread: {
      minProbSpread: 0.05,
      minEdge: 0.03,                // raw-edge floor for spread qualification
    },
    total: {
      minConfidence: 0.55,
      minExpectedDelta: 2.0,
    },
  },
  components: {
    edge: { mlCap: 0.10, spreadCap: 0.08, totDeltaCap: 6.0 },
    mkt: { minConsensusBooks: 3 },
    largeSpread: {
      penaltyAbove: 10,             // |line| > 10 triggers scrutiny
      requiredModelEdge: 0.06,      // model-prob edge needed to bypass penalty
      penaltyFactor: 0.75,          // bet-score multiplier when triggered
    },
  },
  coverage: {
    minScore: 0.45,                 // tightened from 0.40 after the 2026-05-02 audit
    maxPicks: 10,                   // quality over quantity — don't pad weak leans
  },
  /**
   * Discipline knobs applied AFTER betScore is computed and BEFORE tier
   * assignment. Each rule sets a `flags.*` marker on the pick so the UI can
   * label honestly. See src/features/nba/picks/v2/discipline.js + the audit
   * doc (docs/nba-playoff-picks-model-audit-v1.md) for the rationale.
   */
  discipline: NBA_DISCIPLINE_DEFAULTS,
});

/** The v2.7 conviction layer without the v3.0.0 outcome stage. Kept for the tests that pin that layer. */
export const NBA_LEGACY_CONFIG = Object.freeze({ ...NBA_DEFAULT_CONFIG, outcome: Object.freeze({ enabled: false }) });

function isNum(v) { return v != null && Number.isFinite(v); }
function round3(v) { return isNum(v) ? Math.round(v * 1000) / 1000 : null; }
function clamp01(v) { return Math.max(0, Math.min(1, v)); }

function moneylineToImplied(ml) {
  if (!isNum(ml)) return null;
  if (ml > 0) return 100 / (ml + 100);
  if (ml < 0) return -ml / (-ml + 100);
  return 0.5;
}

function todayET() {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
    return fmt.format(new Date());
  } catch { return new Date().toISOString().slice(0, 10); }
}

function gameDateET(iso) {
  if (!iso) return '';
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
    return fmt.format(new Date(iso));
  } catch { return ''; }
}

/**
 * Derive a baseline pair of win probabilities for the matchup using the
 * INDEPENDENT signals available to us:
 *
 *   1. Spread line (preferred) — `winProbFromSpread`
 *   2. De-vigged moneyline (fallback) — collapses to zero edge but lets
 *      every game produce a tracking pick.
 *
 * v9 stopped reading `game.model.pregameEdge` because it is computed from
 * the moneyline by `_odds.js` with a wrong NBA points-per-prob constant
 * (16.67 vs the calibrated ~28). The closed-loop synthesis it created
 * was the underdog-bias root cause; see
 * docs/nba-model-underdog-bias-and-auto-tuning-audit-v9.md.
 */
function deriveWinProbs(game) {
  const homeLine = isNum(game?.market?.pregameSpread) ? game.market.pregameSpread : null;
  const awayMl = game?.market?.moneyline?.away;
  const homeMl = game?.market?.moneyline?.home;

  if (homeLine == null && awayMl == null && homeMl == null) {
    return { away: null, home: null, source: null };
  }

  // Prefer the spread (calibrated linear conversion); fall back to the
  // de-vigged moneyline so games without a posted spread still register.
  const ml = pickMoneylineSide({ awayMl, homeMl, homeLine });
  if (ml.side != null && ml.homeModelProb != null) {
    return { away: ml.awayModelProb, home: ml.homeModelProb, source: ml.modelSource || 'no_vig' };
  }
  return { away: null, home: null, source: null };
}

function toMatchup(game) {
  const away = game?.teams?.away || {};
  const home = game?.teams?.home || {};
  return {
    gameId: game.gameId || `${away.slug}-${home.slug}-${game.startTime || 'unknown'}`,
    startTime: game.startTime || null,
    awayTeam: {
      slug: away.slug, name: away.name, shortName: away.abbrev || away.shortName, logo: away.logo,
      record: away.record || null,
    },
    homeTeam: {
      slug: home.slug, name: home.name, shortName: home.abbrev || home.shortName, logo: home.logo,
      record: home.record || null,
    },
    market: {
      moneyline: {
        away: isNum(game?.market?.moneyline?.away) ? game.market.moneyline.away : null,
        home: isNum(game?.market?.moneyline?.home) ? game.market.moneyline.home : null,
      },
      runLine: { awayLine: null, homeLine: null }, // unused in NBA
      spread: {
        awayLine: isNum(game?.market?.pregameSpread) ? -game.market.pregameSpread : null,
        homeLine: isNum(game?.market?.pregameSpread) ? game.market.pregameSpread : null,
      },
      total: { points: isNum(game?.market?.pregameTotal) ? game.market.pregameTotal : null },
      // Consensus price on each side at the posted number (v2.7.0). Stored
      // with the pick so units and closing-line value can be measured;
      // no pick is chosen on it.
      prices: {
        spread: game?.market?.spreadPrices || null,
        total: game?.market?.totalPrices || null,
        books: isNum(game?.market?.booksCount) ? game.market.booksCount : null,
      },
    },
    venue: null,
    modelEdge: game?.model?.pregameEdge ?? null,
    modelConfidence: game?.model?.confidence ?? null,
  };
}

/**
 * Build a "score" object the shared components helpers expect. We map NBA
 * inputs onto the same shape MLB uses so we can reuse betScore.js directly.
 */
function synthesizeScore(game, winProbs) {
  const signals = [];
  const modelConf = game?.model?.confidence;
  const pregameEdge = game?.model?.pregameEdge;
  const importance = game?.signals?.importanceScore;
  const watchability = game?.signals?.watchabilityScore;
  const marketDislocation = game?.signals?.marketDislocationScore;

  if (isNum(pregameEdge)) signals.push(`Market edge (${pregameEdge > 0 ? 'home' : 'away'})`);
  if (isNum(importance)) signals.push(`Importance (${importance.toFixed(0)})`);
  if (isNum(marketDislocation)) signals.push(`Market dislocation (${marketDislocation.toFixed(0)})`);

  // Normalized data quality from whatever signals the enricher provided.
  let dq = 0;
  if (isNum(modelConf)) dq += Math.max(0, Math.min(0.4, modelConf * 0.4));
  if (isNum(pregameEdge)) dq += 0.15;
  if (isNum(importance)) dq += 0.1;
  if (isNum(watchability)) dq += 0.05;
  dq = clamp01(dq);

  // Signal agreement: if both importance and market dislocation are high, they
  // agree. If only edge is present, default mid-high.
  let sa = 0.6;
  if (isNum(importance) && isNum(marketDislocation)) {
    const diff = Math.abs(importance - marketDislocation) / 100;
    sa = clamp01(1 - diff);
  }

  return {
    awayWinProb: winProbs.away,
    homeWinProb: winProbs.home,
    dataQuality: dq,
    signalAgreement: sa,
    topSignals: signals.slice(0, 3),
    // Fair total (when odds enricher supplies one) — used by totals logic
    expectedTotal: isNum(game?.model?.fairTotal) ? game.model.fairTotal : null,
  };
}

function convictionLabel(total) {
  if (total >= 0.85) return 'Top Play';
  if (total >= 0.70) return 'Strong';
  if (total >= 0.55) return 'Solid';
  return 'Lean';
}

/**
 * The consensus price for a pick's side at its number. Moneylines carry
 * their own; a spread or total reads the price the feed kept at the
 * consensus line. Null when the feed had none.
 */
export function ticketPrice(matchup, info) {
  if (isNum(info.priceAmerican)) return info.priceAmerican;
  const px = matchup?.market?.prices;
  if (info.marketType === 'spread') {
    const v = px?.spread?.[info.side];
    return isNum(v) ? v : null;
  }
  if (info.marketType === 'total') {
    const v = px?.total?.[info.side];
    return isNum(v) ? v : null;
  }
  return null;
}

function makePick(matchup, score, info, bs) {
  const team = info.side === 'away' ? matchup.awayTeam
             : info.side === 'home' ? matchup.homeTeam
             : null;
  const storedPrice = ticketPrice(matchup, info);
  const priceBooks = info.marketType === 'spread' ? matchup?.market?.prices?.spread?.books
    : info.marketType === 'total' ? matchup?.market?.prices?.total?.books
    : matchup?.market?.prices?.books;

  const label = info.marketType === 'total'
    ? `${info.side === 'over' ? 'Over' : 'Under'} ${info.lineValue}`
    : info.marketType === 'spread'
      ? `${team?.shortName || info.side.toUpperCase()} ${info.lineValue > 0 ? '+' : ''}${info.lineValue}`
      : `${team?.shortName || info.side.toUpperCase()} ${info.priceAmerican != null ? (info.priceAmerican > 0 ? '+' + info.priceAmerican : info.priceAmerican) : ''}`.trim();

  const legacyCategory =
    info.marketType === 'moneyline' ? 'pickEms'
    : info.marketType === 'spread'  ? 'ats'
    : info.marketType === 'total'   ? 'totals' : 'leans';

  const confidence = bs.total >= 0.75 ? 'high' : bs.total >= 0.60 ? 'medium' : 'low';
  const pickKey = `${matchup.gameId}-${info.marketType}-${info.side}`;

  const headline =
    info.marketType === 'moneyline' ? `Model edge on ${team?.name || info.side}.`
    : info.marketType === 'spread'  ? `${team?.name || info.side} to cover ${info.lineValue > 0 ? '+' : ''}${info.lineValue}.`
    : info.totalDelta > 0 ? `Model leans Over ${info.lineValue}.` : `Model leans Under ${info.lineValue}.`;

  const rationale = { headline, bullets: (score?.topSignals || []).slice(0, 2) };

  return {
    id: pickKey,
    sport: 'nba',
    gameId: matchup.gameId,
    tier: null,
    conviction: { label: convictionLabel(bs.total), score: Math.round(bs.total * 100) },
    market: {
      type: info.marketType === 'spread' ? 'runline' : info.marketType,   // UI uses 'runline' for spread styling
      line: info.lineValue ?? null,
      priceAmerican: storedPrice,
    },
    // Where the stored price comes from: the middle price across books.
    // Kept apart from `book` (a named sportsbook) so no page prints it as one.
    priceSource: storedPrice != null ? (isNum(priceBooks) ? `Consensus (${priceBooks} books)` : 'Consensus') : null,
    selection: { side: info.side, team: team?.shortName || null, label },
    matchup: {
      awayTeam: matchup.awayTeam,
      homeTeam: matchup.homeTeam,
      startTime: matchup.startTime,
      venue: null,
      dayNight: null,
    },
    betScore: bs,
    rationale,
    modelProb: round3(info.modelProb),
    impliedProb: round3(info.impliedProb),
    impliedSource: info.impliedSource ?? null,    // 'odds' | 'spread' | null
    rawEdge: round3(info.rawEdge),
    expectedTotal: round3(info.expectedTotal),
    // v9 transparency: source tags for the UI + debug endpoint
    modelSource: info.modelSource ?? null,
    lowSignalReason: info.lowSignalReason ?? null,
    isLowConviction: info.isLowConviction === true,
    // ML-specific debug fields (null for non-ML picks)
    mlDebug: info.marketType === 'moneyline' ? {
      awayModelProb: round3(info.awayModelProb),
      homeModelProb: round3(info.homeModelProb),
      awayImplied:   round3(info.awayImplied),
      homeImplied:   round3(info.homeImplied),
      vigPct:        round3(info.vigPct),
      awayEdge:      round3(info.awayEdge),
      homeEdge:      round3(info.homeEdge),
    } : null,
    // Spread-specific debug fields (null for non-spread picks)
    spreadDebug: info.marketType === 'spread' ? {
      projectedHomeMargin: round3(info.projectedHomeMargin),
      awayCoverEdge:       round3(info.awayCoverEdge),
      homeCoverEdge:       round3(info.homeCoverEdge),
      // Season ratings (v2.6.0); null when the side came from the moneyline
      ratingsHomeMargin:   round3(info.ratingsHomeMargin),
      ratingsGap:          round3(info.ratingsGap),
      awayRating:          info.awayRating ?? null,
      homeRating:          info.homeRating ?? null,
      // v3.4.0: what the model's margin is made of, and who sat out (v2/modelContext.js)
      ...(info.modelParts ? { modelParts: info.modelParts, modelNotes: info.modelNotes ?? null } : {}),
    } : null,
    // Total-specific debug fields (null for non-total picks)
    totalDebug: info.marketType === 'total' ? {
      marketTotal: matchup.market?.total?.points ?? null,
      fairTotal:   round3(info.expectedTotal),
      delta:       round3(info.totalDelta),
    } : null,
    // v12 team-form + risk flags
    awayTeamForm:            info.awayTeamForm ?? null,
    homeTeamForm:            info.homeTeamForm ?? null,
    longShotDogRisk:         info.longShotDogRisk ?? null,
    largeFavoriteSpreadRisk: info.largeFavoriteSpreadRisk ?? null,
    atsShortDogRisk:         info.atsShortDogRisk ?? null,    // v12b
    atsDogCushionRisk:       info.atsDogCushionRisk ?? null,  // v13
    totalsVolatilityRisk:    info.totalsVolatilityRisk ?? null, // v13
    totalsTrendAgreement:    info.totalsTrendAgreement ?? null,
    // v13b series-context prior
    seriesContextPrior:      info.seriesContextPrior ?? null,
    seriesContextGate:       info.seriesContextGate ?? null,
    // v14 buckets + telemetry
    mlDogPriceBucket:              info.mlDogPriceBucket ?? null,
    mlDogIndependentSupportCount:  info.mlDogIndependentSupportCount ?? null,
    atsDogSpreadBucket:            info.atsDogSpreadBucket ?? null,
    atsDogIndependentSupportCount: info.atsDogIndependentSupportCount ?? null,
    totalsSupportScore:            info.totalsSupportScore ?? null,
    result: null,
    // Back-compat
    category: legacyCategory,
    confidence,
    confidenceScore: Math.round(bs.total * 100) / 100,
    pick: {
      label,
      side: info.side,
      value: info.marketType === 'total' ? info.lineValue : (info.priceAmerican ?? info.lineValue ?? null),
      marketType: info.marketType === 'spread' ? 'runline' : info.marketType,
      explanation: rationale.headline,
      topSignals: score?.topSignals || [],
    },
    model: {
      awayWinProb: round3(score?.awayWinProb),
      homeWinProb: round3(score?.homeWinProb),
      impliedAwayWinProb: round3(moneylineToImplied(matchup.market?.moneyline?.away)),
      impliedHomeWinProb: round3(moneylineToImplied(matchup.market?.moneyline?.home)),
      edge: round3(Math.abs(info.rawEdge ?? 0)),
      dataQuality: round3(score?.dataQuality),
      signalAgreement: round3(score?.signalAgreement),
    },
  };
}

/**
 * v3.0.0 outcome stage (v2/outcome.js). Every game keeps one call per market,
 * now chosen and scored by how likely it is to win:
 *
 *   spread     the engine's side as a lean at a coin flip, because nothing it
 *              reads has beaten the close. The rested road team (home played
 *              yesterday, road did not) was a recommended pick until v3.4.0;
 *              against true closing lines it is 805-764, so it is a lean too.
 *   total      the engine's side as a lean at a coin flip.
 *   moneyline  the most likely winner, vig removed. Tracked, never recommended.
 *
 * Tiers are fixed win-chance bars (PROB_BARS), ranked by win chance.
 */
const MAX_OUTCOME = Object.freeze({ tier1: 2, tier2: 4, tier3: 6 });
const WIDE_GAP_NOTE = `A lean, not a pick: our number is ${TOTAL_GAP_MAX} or more points from the market. Totals that far off have lost more than they have won, live this season and in three seasons of replays, so the gap is more likely something we are missing than an edge. Tracked and graded.`;
const injuryNote = (text, kind) => `A lean for now, not a pick: ${text} ${/ and |, /.test(text) ? 'are' : 'is'} on the injury report. ${kind === 'total' ? 'Our total comes from the last week of scores and does not know who is playing tonight' : 'The record behind this spot does not know who is playing tonight'}; the market does. Tracked and graded.`;
const REST_LEAN_NOTE = 'A lean, not a pick. Measured against true closing spreads since 2012, the rested road team has covered 805-764 (51.3%). A bet needs 52.4% to break even, so this spot is tracked and graded, not recommended.';
const PROBATION_NOTE = 'A lean for now, not a pick: picks like this have lately either won less than 52.4%, which is break-even, or been beaten by the closing line, so they are tracked and graded until that recovers.';
const pickText = (r) => ({ bullets: r.bullets, sections: r.sections });
const pctText = (p, d = 1) => `${(p * 100).toFixed(d)}%`;

function finalizeOutcome(p, { prob, tier = null, reason = null, why, whyShort, record = null, driver = null, note = null, bullets: detail = null, sections = null }) {
  const hero = !!tier;
  const total = hero ? convictionFromProb(prob) : outcomeLeanScore(prob, p.market?.type === 'moneyline' ? 0.3 : 0.35);
  // The long-form reasoning (v2/reasoning.js); older callers fall back to the sentence itself.
  const bullets = Array.isArray(detail) && detail.length > 0 ? detail : [why, note].filter(Boolean);
  return {
    ...p,
    tier,
    modelProb: round3(prob),
    betScore: { ...(p.betScore || {}), total: round3(total), components: { ...(p.betScore?.components || {}), winChance: round3(prob) } },
    conviction: { label: hero ? (total >= 0.8 ? 'Strong' : total >= 0.7 ? 'Solid' : 'Pick') : 'Lean', score: Math.round(total * 100) },
    confidence: hero ? (tier === 'tier1' ? 'high' : tier === 'tier2' ? 'medium' : 'low') : 'low',
    confidenceScore: Math.round(total * 100) / 100,
    isLowConviction: !hero,
    lowSignalReason: hero ? null : reason,
    outcome: { prob: round3(prob), record, driver, why: hero || driver === 'market' ? why : null, note: hero || driver === 'market' ? null : note },
    rationale: { ...(p.rationale || {}), headline: why, bullets, why, whyShort, ...(Array.isArray(sections) && sections.length ? { sections } : {}) },
    pick: { ...(p.pick || {}), explanation: why, topSignals: bullets },
  };
}

/**
 * v3.1.0: the totals the v2.7 conviction layer would have recommended (tier 1
 * or 2, above the hero floor, not capped for volatility). Those went 34-17
 * live this season, so they are picks again; every other total stays a lean.
 * @returns {Map<string, 'tier1'|'tier2'>}  pick id to tier
 */
function legacyRecommendedTotals(candidates, config) {
  const out = new Map();
  if (config?.outcome?.liveTotals === false) return out;
  const floor = config?.hero?.scoreFloor ?? 0.50;
  // Copies: assignTiers writes `tier` onto what it is given.
  const assigned = assignTiers(candidates.map(p => ({ ...p })), config);
  for (const tier of ['tier1', 'tier2']) {
    for (const p of assigned[tier] || []) {
      if (p.market?.type !== 'total') continue;
      if ((p.betScore?.total ?? 0) < floor) continue;
      if (p.totalsVolatilityRisk?.capped === true) continue;
      out.set(p.id, tier);
    }
  }
  return out;
}

/**
 * The record behind a signal's win chance: the calibration job's season
 * record once it has at least as many games as the one written into
 * outcome.js, otherwise that constant.
 */
function liveRecord(signal, fallback) {
  const r = signal?.record;
  const n = (r?.won ?? 0) + (r?.lost ?? 0);
  return n >= fallback.won + fallback.lost ? { won: r.won, lost: r.lost } : { ...fallback };
}
const withSignal = (p, signal) => ({ ...p, signal, betScore: { ...(p.betScore || {}), components: { ...(p.betScore?.components || {}), signal } } });
/** Only the signals that fired, or null: { star:'away', agree:'away' }. */
function compactSignals(sig) {
  if (!sig) return null;
  const out = {};
  for (const [k, v] of Object.entries(sig)) if (v === 'home' || v === 'away') out[k] = v;
  return Object.keys(out).length ? out : null;
}
/** The numbers saved with every call (picks/measure.js). */
const withMeasure = (p, measure) => (p && measure && Object.keys(measure).length
  ? { ...p, betScore: { ...(p.betScore || {}), components: { ...(p.betScore?.components || {}), measure } } }
  : p);

function outcomeStage(candidates, gameInfo, gameContext = {}, recommendedTotals = new Map(), signals = null, config = null) {
  const byGame = new Map();
  for (const p of candidates) {
    const k = String(p.gameId);
    if (!byGame.has(k)) byGame.set(k, []);
    byGame.get(k).push(p);
  }
  const picks = [];
  const meta = { restSpots: 0, agreePicks: 0, flippedSides: 0, liveTotals: 0, onProbation: 0, wideGapHolds: 0, injuryHolds: 0, model: 'outcome-v1.4', bars: null };
  for (const [gameId, list] of byGame) {
    const info = gameInfo.get(gameId);
    const m = info?.matchup?.market || {};
    const away = info?.matchup?.awayTeam;
    const home = info?.matchup?.homeTeam;
    const name = (t) => t?.name || t?.shortName || 'Team';
    const ctx = gameContext?.[gameId] || {};
    const rest = ctx.rest || null;
    const keyOut = [...(ctx.keyOut?.away || []), ...(ctx.keyOut?.home || [])];
    const before = picks.length;

    // Spread
    let sp = list.find(p => p.market?.type === 'runline') || null;
    const restSignal = signals?.nba_rest_spot || null;
    // The rest spot's live record never replaces its 1,860-game backtest; it can only put the spot on probation.
    const so = spreadOutcome(rest);
    // v3.5.0: two or more spread signals on one side, none against, is a recommended pick.
    const ao = config?.outcome?.agreePicks === false ? null : agreeOutcome(ctx.model?.signals?.agree);
    const agreeLine = ao ? (ao.side === 'home' ? m.spread?.homeLine : m.spread?.awayLine) : null;
    if (ao && info && isNum(agreeLine)) {
      if (!sp || sp.selection?.side !== ao.side) {
        sp = makePick(info.matchup, info.score, {
          marketType: 'spread', side: ao.side, lineValue: agreeLine, priceAmerican: null,
          modelSource: 'signal_agree_v1',
        }, { total: 0.5, components: {} });
        meta.flippedSides += 1;
      }
      meta.agreePicks += 1;
      const team = ao.side === 'home' ? home : away;
      const agreeSignal = signals?.nba_signal_agree || null;
      const hurt = (ctx.keyOut?.[ao.side] || []).length > 0;
      const held = hurt || agreeSignal?.probation === true;
      if (hurt) meta.injuryHolds += 1; else if (held) meta.onProbation += 1;
      const tier = held ? null : tierForProb(ao.prob);
      const lineText = agreeLine > 0 ? `+${agreeLine}` : agreeLine < 0 ? `${agreeLine}` : 'at pick’em';
      const fired = ['short', 'luck', 'rest'].filter((k) => ctx.model.signals[k] === ao.side);
      const r = nbaReasoning({ ...sp, modelSource: 'signal_agree_v1' }, { kind: 'spread', tier, prob: ao.prob, record: ao.record, rest, driver: 'agree', fired });
      const note = hurt ? injuryNote(injuryText(ctx.keyOut[ao.side]), 'spread') : held ? PROBATION_NOTE : null;
      picks.push(finalizeOutcome(withSignal({ ...sp, modelSource: 'signal_agree_v1' }, hurt ? 'nba_injury_hold' : 'nba_signal_agree'), {
        prob: ao.prob, tier, record: ao.record, driver: 'agree',
        ...(held ? { reason: hurt ? 'injury_watch' : 'signal_probation', note } : {}),
        why: `${r.why || `${fired.length} of our three spread signals point to the ${name(team)} ${lineText} and none point the other way.`}`,
        whyShort: hurt ? 'Lean, injury watch' : held ? 'Lean, on probation' : `Signals agree, ${pctText(ao.prob, 0)} to cover`,
        bullets: held ? [...(r.bullets || []), note] : r.bullets, sections: r.sections,
      }));
    } else if (so && info && isNum(m.spread?.awayLine)) {
      if (!sp || sp.selection?.side !== 'away') {
        sp = makePick(info.matchup, info.score, {
          marketType: 'spread', side: 'away', lineValue: m.spread.awayLine, priceAmerican: null,
          modelSource: 'rest_spot_v1',
        }, { total: 0.5, components: {} });
        meta.flippedSides += 1;
      }
      meta.restSpots += 1;
      const line = m.spread.awayLine;
      const lineText = line > 0 ? `+${line}` : line < 0 ? `${line}` : 'at pick’em';
      // v3.3.0: the rested road team is the side we take; hold it when one of its leaders is in doubt.
      const restHurt = (ctx.keyOut?.away || []).length > 0;
      const restHeld = restHurt || restSignal?.probation === true;
      if (restHurt) meta.injuryHolds += 1; else if (restHeld) meta.onProbation += 1;
      const restTier = restHeld ? null : tierForProb(so.prob);
      // v3.4.0: against true closing lines the spot is under break-even, so its win chance no longer reaches a tier.
      const restLean = !restHeld && !restTier;
      const restWhy = nbaReasoning(sp, { kind: 'spread', tier: restTier, prob: so.prob, record: so.record, rest, driver: 'rest' });
      const restNote = restHurt ? injuryNote(injuryText(ctx.keyOut.away), 'spread') : restLean ? `The ${name(home)} played last night and the ${name(away)} did not. ${REST_LEAN_NOTE}` : PROBATION_NOTE;
      picks.push(finalizeOutcome(withSignal({ ...sp, modelSource: 'rest_spot_v1' }, restHurt ? 'nba_injury_hold' : 'nba_rest_spot'), {
        prob: so.prob, tier: restTier, record: so.record, driver: 'rest',
        ...(restHeld ? { reason: restHurt ? 'injury_watch' : 'signal_probation', note: restNote } : restLean ? { reason: 'no_strong_signal', note: restNote } : {}),
        why: `The ${name(home)} played last night and the ${name(away)} did not. Since 2012, road teams in that spot have covered ${outcomeRecord(so.record)} against the closing spread. Win chance ${pctText(so.prob)} on ${name(away)} ${lineText}, after shrinking that toward 50%.`,
        whyShort: restHurt ? 'Lean, injury watch' : restLean ? 'Lean, rested road team' : `Rested road team, ${pctText(so.prob, 0)} to cover`,
        bullets: restHurt || restLean ? [...(restWhy.bullets || []), restNote] : restWhy.bullets, sections: restWhy.sections,
      }));
    } else if (sp) {
      picks.push(finalizeOutcome(sp, {
        prob: 0.5, reason: 'no_strong_signal', driver: 'ratings',
        why: sp.rationale?.headline || `${sp.selection?.label}.`,
        whyShort: 'Lean, coin flip',
        note: `A lean, not a pick. We tested this on ${NBA_OUTCOME_CAL.games.toLocaleString('en-US')} games since 2012, and the side our ratings favored won about half the time against the closing spread. That is a coin flip, so we track and grade it but do not recommend it.`,
        ...pickText(nbaReasoning(sp, { kind: 'spread', rest, driver: 'ratings', games: NBA_OUTCOME_CAL.games })),
      }));
    }

    // Total
    const tot = list.find(p => p.market?.type === 'total');
    const totTier = tot ? recommendedTotals.get(tot.id) : null;
    if (tot && totTier) {
      const tierKey = `nba_total_${totTier}`;
      const signal = signals?.[tierKey] || null;
      const rec = liveRecord(signal, NBA_OUTCOME_CAL.liveTotals[totTier]);
      // v3.3.0: two holds come before the tier's own record. Each is saved under its own signal,
      // so what we held is graded apart from what we recommended.
      const gap = isNum(tot.totalDebug?.delta) ? Math.abs(tot.totalDebug.delta) : null;
      const wide = gap != null && gap >= TOTAL_GAP_MAX;
      const hurt = !wide && keyOut.length > 0;
      const signalKey = wide ? 'nba_total_wide_gap' : hurt ? 'nba_injury_hold' : tierKey;
      const prob = wide ? 0.5 : shrunkProbability(rec);
      // v3.2.0: a tier whose recent picks are under break-even is written and graded as a lean until it recovers.
      const held = wide || hurt || signal?.probation === true;
      if (wide) meta.wideGapHolds += 1; else if (hurt) meta.injuryHolds += 1;
      else if (held) meta.onProbation += 1; else meta.liveTotals += 1;
      // The read behind the pick, not just its direction.
      const totWhy = nbaReasoning(tot, { kind: 'total', tier: held ? null : totTier, prob, record: rec, rest });
      const lastText = signal?.last ? `${signal.last.won}-${signal.last.lost} over their last ${signal.last.n}` : 'under break-even lately';
      const heldNote = wide ? WIDE_GAP_NOTE
        : hurt ? injuryNote(injuryText(keyOut), 'total')
        : `${PROBATION_NOTE} Totals at this level have gone ${lastText}.`;
      const heldReason = wide ? 'gap_too_wide' : hurt ? 'injury_watch' : 'signal_probation';
      picks.push({
        ...finalizeOutcome(withSignal(tot, signalKey), {
          prob, tier: held ? null : totTier, record: { ...rec }, driver: 'live_totals',
          ...(held ? { reason: heldReason, note: heldNote } : {}),
          why: totWhy.why,
          whyShort: wide ? 'Lean, gap too wide' : hurt ? 'Lean, injury watch' : held ? 'Lean, on probation' : totWhy.whyShort,
          bullets: held && heldReason !== 'signal_probation' ? [...(totWhy.bullets || []), heldNote] : totWhy.bullets, sections: totWhy.sections,
        }),
        ...(held ? {} : { _keepTier: true, _gap: gap }),
        outcome: {
          prob, record: { ...rec }, driver: 'live_totals', why: totWhy.why,
          note: held
            ? heldNote
            : `${totTier === 'tier1' ? 'Top Play' : 'Recommended'} NBA totals have gone ${outcomeRecord(rec)} this season, graded live.`,
        },
      });
    } else if (tot) {
      picks.push(finalizeOutcome(tot, {
        prob: 0.5, reason: 'no_strong_signal', driver: 'recent_scoring',
        why: tot.rationale?.headline || `${tot.selection?.label}.`,
        whyShort: 'Lean, coin flip',
        note: 'A lean, not a pick. We tested this projection on every NBA game since 2012, and the side it pointed to won about half the time against the closing total. That is a coin flip, so we track and grade it but do not recommend it.',
        ...pickText(nbaReasoning(tot, { kind: 'total', rest })),
      }));
    }

    // Moneyline: the most likely winner
    let ml = list.find(p => p.market?.type === 'moneyline') || null;
    const nv = noVigImplied({ awayMl: m.moneyline?.away, homeMl: m.moneyline?.home });
    const wo = nv?.source === 'two_sided' ? winnerOutcome(nv.home) : null;
    if (wo && info) {
      if (!ml || ml.selection?.side !== wo.side) {
        ml = makePick(info.matchup, info.score, {
          marketType: 'moneyline', side: wo.side,
          priceAmerican: wo.side === 'home' ? m.moneyline.home : m.moneyline.away,
          modelProb: wo.prob, impliedProb: moneylineToImplied(wo.side === 'home' ? m.moneyline.home : m.moneyline.away),
          modelSource: 'no_vig_market',
        }, { total: 0.3, components: {} });
      }
      const team = wo.side === 'home' ? home : away;
      picks.push(finalizeOutcome({ ...ml, modelSource: 'no_vig_market' }, {
        prob: wo.prob, reason: 'winner_only', driver: 'market',
        why: `Most likely winner: ${name(team)}, ${pctText(wo.prob, 0)} to win with the vig removed. Called for the record; our picks are spreads and totals.`,
        whyShort: `${name(team)} to win, ${pctText(wo.prob, 0)}`,
        ...pickText(nbaReasoning({ ...ml, selection: { ...(ml.selection || {}), side: wo.side } }, { kind: 'winner', prob: wo.prob, rest })),
      }));
    } else if (ml) {
      picks.push(finalizeOutcome(ml, { prob: isNum(ml.modelProb) ? ml.modelProb : 0.5, reason: 'winner_only', driver: 'market', why: ml.rationale?.headline || '', whyShort: 'Tracked' }));
    }

    // v3.3.0: every spread and total, pick or lean, is saved with its numbers.
    for (let i = before; i < picks.length; i += 1) {
      const p = picks[i];
      const kind = p.market?.type;
      const side = p.selection?.side;
      if (kind === 'total') {
        picks[i] = withMeasure(p, measureOf({
          kind, side, proj: p.totalDebug?.fairTotal, line: p.totalDebug?.marketTotal ?? m.total?.points, open: ctx.open?.total,
          extra: {
            alt: ctx.seasonTotal, inj: keyOut.length || null,
            // v3.4.0: the old week-of-scores total, so the two can be compared, and the sharp book's number.
            old: ctx.recentTotal ?? null,
            ...sharpExtra({ kind, side, line: p.totalDebug?.marketTotal ?? m.total?.points, sharp: ctx.sharp?.total, book: ctx.sharp?.book }),
          },
        }));
      } else if (kind === 'runline') {
        picks[i] = withMeasure(p, measureOf({
          kind, side, proj: ctx.model?.margin ?? p.spreadDebug?.ratingsHomeMargin ?? p.spreadDebug?.projectedHomeMargin, line: m.spread?.homeLine, open: ctx.open?.runline,
          extra: {
            inj: (ctx.keyOut?.[side] || []).length || null,
            // v3.4.0: which side each shadow signal points to (v2/model.js shadowSignals).
            sig: compactSignals(ctx.model?.signals),
            ...sharpExtra({ kind, side, line: m.spread?.homeLine, sharp: ctx.sharp?.spreadHome, book: ctx.sharp?.book }),
          },
        }));
      }
    }
  }

  // Tiers: fixed bars, capped, best win chance first.
  const tiers = { tier1: [], tier2: [], tier3: [] };
  // v3.3.0: among equals, the total closer to the market leads. The conviction layer under these
  // ranks a bigger gap higher, and the bigger gaps are the ones that have lost.
  const ranked = picks.filter(p => p.tier).sort((a, b) => (b.modelProb ?? 0) - (a.modelProb ?? 0)
    || (b.betScore?.total ?? 0) - (a.betScore?.total ?? 0)
    || (a._gap ?? 0) - (b._gap ?? 0));
  for (const p of ranked) {
    // Recommended totals keep the tier (and cap) the conviction layer gave them.
    if (p._keepTier) { delete p._keepTier; delete p._gap; tiers[p.tier].push(p); continue; }
    if (tiers[p.tier].length < MAX_OUTCOME[p.tier]) tiers[p.tier].push(p);
    else { p.tier = null; p.isLowConviction = true; p.lowSignalReason = 'tier_full'; }
  }
  return {
    picks,
    assigned: { ...tiers, published: [...tiers.tier1, ...tiers.tier2, ...tiers.tier3] },
    meta,
  };
}

export function buildNbaPicksV2({
  games = [],
  config = NBA_DEFAULT_CONFIG,
  modelVersion = NBA_MODEL_VERSION,
  scorecardSummary = null,
  /**
   * Optional per-game playoff context keyed by gameId:
   *   { [gameId]: { isElimination, isGameSeven, eliminationFor, ... } }
   * When omitted, picks build with no playoff awareness (current behavior
   * pre-audit). When supplied, the discipline layer will suppress / cap
   * picks in elimination + Game 7 spots.
   */
  gameContext = {},
  /**
   * False (default) means the engine has NO injury feed and must not surface
   * picks as Top Play that could be invalidated by a star sit. Once an
   * injury feed is wired in, callers should pass `true` and per-game injury
   * intel should land in `gameContext`.
   */
  injuryDataAvailable = false,
  /**
   * Optional season ratings keyed by team slug: { [slug]: { pointDiff, games } }
   * (scoring margin per game). When both teams in a game have one, the
   * spread side is called from the ratings instead of from the market's
   * own moneyline. Omitted or partial: sides build as they did before v2.6.0.
   */
  teamRatings = {},
  /**
   * Live records by signal from the calibration job (api/_lib/pickSignals.js):
   * { nba_total_tier1: { record, last, probation }, ... }. Null: the records
   * written into outcome.js are used and nothing is on probation.
   */
  signals = null,
} = {}) {
  const today = todayET();
  const meta = { totalCandidates: 0, qualifiedGames: 0, skippedGames: 0, picksPublished: 0, flags: [] };

  const upcoming = games.filter(g => {
    const s = (g.status || '').toLowerCase();
    const isLive = g.gameState?.isLive;
    const isFinal = g.gameState?.isFinal;
    return !isLive && !isFinal && s !== 'final' && s !== 'in_progress';
  });

  const todayGames = upcoming.filter(g => gameDateET(g.startTime) === today);
  const tomorrowGames = upcoming.filter(g => gameDateET(g.startTime) !== today);
  const candidates = [...todayGames, ...tomorrowGames].slice(0, 30);
  meta.totalCandidates = candidates.length;
  if (candidates.length < 3) meta.flags.push('low_slate');

  const allPickCandidates = [];
  const gameInfo = new Map();

  // Per-pick discipline context resolved per game from gameContext + the
  // engine-level `injuryDataAvailable` flag. The audit (2026-05-02) showed
  // that the picks engine had zero playoff/availability awareness; this is
  // the channel that surfaces it without growing the matchup payload.
  function disciplineCtx(gameId) {
    const ctx = gameContext?.[gameId] || {};
    return {
      injuryDataAvailable,
      isElimination: !!ctx.isElimination,
      isGameSeven:   !!ctx.isGameSeven,
      eliminationFor: ctx.eliminationFor || null,
    };
  }

  function pushDisciplined(pick, gameId) {
    // v7 contract: every playoff game produces ML+ATS+Total.
    // Discipline must NEVER drop a full-slate pick — it caps + flags
    // tracking instead. Hero status is computed later.
    const d = applyDiscipline(pick, disciplineCtx(gameId), config, { mode: 'fullSlate' });
    if (!d) {
      // Defensive guard: fullSlate mode shouldn't return null.
      meta.flags.push(`suppressed:${pick?.id || gameId}`);
      return;
    }
    allPickCandidates.push(d);
  }

  for (const g of candidates) {
    const matchup = toMatchup(g);
    if (!matchup.awayTeam.slug || !matchup.homeTeam.slug) { meta.skippedGames += 1; continue; }

    const winProbs = deriveWinProbs(g);
    const score = synthesizeScore(g, winProbs);
    // Skip games with no model signal whatsoever — prevents zero-input picks
    if (!isNum(score.awayWinProb) || !isNum(score.homeWinProb)) { meta.skippedGames += 1; continue; }
    meta.qualifiedGames += 1;

    const m = matchup.market;
    gameInfo.set(String(matchup.gameId), { matchup, score });
    const implAway = moneylineToImplied(m.moneyline?.away);
    const implHome = moneylineToImplied(m.moneyline?.home);
    const _nv = noVigImplied({ awayMl: m.moneyline?.away, homeMl: m.moneyline?.home });
    const noVigAway = _nv.away;
    const noVigHome = _nv.home;

    // ── Large-spread penalty helper ──
    // Pre-v7 the per-market gate config (`spreadGates`, `mlGates`)
    // gated candidate generation. v7 always generates 3 picks per game
    // and lets discipline + tier assignment label them honestly, so the
    // gate vars are no longer referenced here.
    const lsConf = config?.components?.largeSpread || {};
    const penaltyAbove = lsConf.penaltyAbove ?? 10;
    const requiredModelEdge = lsConf.requiredModelEdge ?? 0.06;
    const penaltyFactor = lsConf.penaltyFactor ?? 0.75;
    const homeLineAbs = isNum(m.spread?.homeLine) ? Math.abs(m.spread.homeLine) : 0;
    const isLargeSpread = homeLineAbs > penaltyAbove;

    function maybePenalize(bs, modelEdge) {
      if (!isLargeSpread) return bs;
      if (isNum(modelEdge) && Math.abs(modelEdge) >= requiredModelEdge) return bs;
      // Shallow clone + scale the total down. Components unchanged so the UI
      // still shows the raw composition.
      return { ...bs, total: Math.max(0, (bs.total ?? 0) * penaltyFactor) };
    }

    // ── v7 contract: every playoff game gets exactly one ML, one ATS,
    //    one Total pick. We pick the side with the BEST metric per
    //    market (no edge-sign gate). Discipline + tier assignment label
    //    conviction honestly. Picks below the hero threshold are
    //    persisted as "tracking" picks and graded daily. ──

    // v12: per-team recent-form context attached upstream by
    // `nbaPicksBuilder` from the same windowGames the totals chain uses.
    // Hoisted out of the ML block so spread + total candidates can use
    // it too. Falls back to nulls when the builder didn't attach.
    const awayForm = g?.model?.awayTeamForm || null;
    const homeForm = g?.model?.homeTeamForm || null;

    // v13b: per-side series-context prior. When the builder attaches
    // `gameContext[gameId].series` (full series object), we derive a
    // small support/cap signal: trailing-team collapse risk caps the
    // dog's ML/ATS hero promotion; dominant-favorite support permits
    // small extra confidence for the lead team.
    const series = gameContext?.[g.gameId]?.series || null;
    const awaySeriesPrior = seriesContextPrior({ series, teamSlug: g?.teams?.away?.slug });
    const homeSeriesPrior = seriesContextPrior({ series, teamSlug: g?.teams?.home?.slug });

    // ── Moneyline (always one per game) ──
    // v9: pickMoneylineSide() de-vigs the bookmaker odds and compares
    // them against an INDEPENDENT spread-derived model probability. The
    // v8 closed-loop synthesis (model derived from the same moneyline
    // it was being compared against) is gone. When odds or spread are
    // missing we still produce a tracking pick — `isLowConviction`
    // flips on and conviction labels collapse to "Lean".
    {
      const homeLine = isNum(m.spread?.homeLine) ? m.spread.homeLine : null;
      const ml = pickMoneylineSide({
        awayMl: m.moneyline?.away,
        homeMl: m.moneyline?.home,
        homeLine,
      });
      if (ml.side) {
        let bs = computeBetScore({
          matchup, score, marketType: 'moneyline', side: ml.side,
          rawEdge: ml.rawEdge ?? 0, totalDelta: null, config,
        });
        bs = maybePenalize(bs, ml.rawEdge);
        if (Number.isFinite(bs.total) && bs.total > 0) {
          // v12: long-shot ML dog gate. If the dog price is +200 or
          // longer AND the source is cross-market arbitrage, demote to
          // tracking unless recent form supports the dog.
          // v12b: ≥+500 cross-market is HARD-CAPPED — no form-data
          // override possible. Independent-model picks (modelSource
          // outside the cross-market enum) bypass the hard cap.
          const isUnderdogSide = ml.priceAmerican != null && ml.priceAmerican > 0;
          const isCrossMarket = ['spread', 'devigged_ml', 'no_vig_blend'].includes(ml.modelSource);
          let longShotDogRisk = null;
          if (isUnderdogSide && isCrossMarket && (ml.priceAmerican >= 200)) {
            const fav = ml.side === 'away' ? homeForm : awayForm;
            const dog = ml.side === 'away' ? awayForm : homeForm;
            const hardCap = isLongShotDogHardCapped({
              priceAmerican: ml.priceAmerican, modelSource: ml.modelSource,
            });
            const support = hardCap.capped
              ? { supported: false, reason: hardCap.reason }
              : isLongShotDogSupportedByForm({
                  favoriteForm: fav, underdogForm: dog,
                  priceAmerican: ml.priceAmerican,
                });
            longShotDogRisk = {
              priceAmerican: ml.priceAmerican,
              supported: support.supported,
              reason: support.reason,
              hardCapped: hardCap.capped === true,
            };
          }

          // v13b: per-pick series-context support/cap
          const sidePrior = ml.side === 'away' ? awaySeriesPrior : homeSeriesPrior;
          const seriesGate = isSeriesContextSupportingHero({ prior: sidePrior });
          // v14: ML dog price bucket + independent-support telemetry.
          // For underdog ML cross-market picks with <2 independent
          // support signals AND price ≥ +200, cap betScore at 0.40 so
          // hero floor 0.50 is never reached even if other signals
          // (situational/market) are elevated.
          const mlBucket = mlDogPriceBucket(ml.priceAmerican);
          const mlDogForm = isUnderdogSide ? (ml.side === 'away' ? awayForm : homeForm) : null;
          const mlFavForm = isUnderdogSide ? (ml.side === 'away' ? homeForm : awayForm) : null;
          const mlDogPrior = isUnderdogSide ? sidePrior : null;
          const mlIndependentSupport = isUnderdogSide
            ? countIndependentDogSupport({ dogForm: mlDogForm, favoriteForm: mlFavForm, dogSeriesPrior: mlDogPrior })
            : null;
          if (isUnderdogSide && isCrossMarket && ml.priceAmerican >= 200 && (mlIndependentSupport ?? 0) < 2) {
            // Hard betScore cap below hero floor.
            if (Number.isFinite(bs.total) && bs.total > 0.40) {
              bs = { ...bs, total: 0.40, _v14CappedReason: 'ml_dog_cross_market_no_independent_support' };
            }
          }
          pushDisciplined(makePick(matchup, score, {
            marketType: 'moneyline', side: ml.side, lineValue: null,
            priceAmerican: ml.priceAmerican ?? null,
            rawEdge: ml.rawEdge,
            modelProb: ml.modelProb,
            impliedProb: ml.impliedProb,
            impliedSource: ml.impliedSource,
            modelSource: ml.modelSource,
            isLowConviction: ml.isLowConviction,
            lowSignalReason: ml.lowSignalReason,
            awayModelProb: ml.awayModelProb,
            homeModelProb: ml.homeModelProb,
            awayImplied: ml.awayImplied,
            homeImplied: ml.homeImplied,
            vigPct: ml.vigPct,
            awayEdge: ml.awayEdge,
            homeEdge: ml.homeEdge,
            // v12 team-form context
            awayTeamForm: awayForm,
            homeTeamForm: homeForm,
            longShotDogRisk,
            // v13b series-context context
            seriesContextPrior: sidePrior,
            seriesContextGate: seriesGate,
            // v14 telemetry
            mlDogPriceBucket: mlBucket,
            mlDogIndependentSupportCount: mlIndependentSupport,
          }, bs), matchup.gameId);
        }
      }
    }

    // ── Spread (always one per game when a line exists) ──
    // v9: pickSpreadSide() projects a margin from the de-vigged moneyline
    // (independent of the spread line itself) and computes a per-side
    // cover-edge in points. Picks the side projected to cover. When the
    // moneyline is missing the projected margin collapses to the spread
    // itself → zero cover edge → tracking pick on the favorite.
    if (isNum(m.spread?.homeLine)) {
      const homeRating = teamRatings?.[g?.teams?.home?.slug] || null;
      const awayRating = teamRatings?.[g?.teams?.away?.slug] || null;
      // v3.4.0: the model's margin when it is on hand; season margins and home court otherwise.
      const modelCtx = gameContext?.[g.gameId]?.model || null;
      const ratingsHomeMargin = isNum(modelCtx?.margin) ? modelCtx.margin : projectHomeMarginFromRatings({
        home: homeRating, away: awayRating, neutralSite: g?.venue?.neutralSite === true,
      });
      const sp = pickSpreadSide({
        awayMl: m.moneyline?.away,
        homeMl: m.moneyline?.home,
        homeLine: m.spread.homeLine,
        ratingsHomeMargin,
      });
      if (sp.side) {
        let bs = computeBetScore({
          matchup, score, marketType: 'runline', side: sp.side,
          rawEdge: sp.rawEdge ?? 0, totalDelta: null, config,
        });
        bs = maybePenalize(bs, sp.rawEdge);
        if (Number.isFinite(bs.total) && bs.total > 0) {
          // v12: large-favorite spread risk. When |line| ≥ 10 and the
          // pick is on the favorite, require recent-margin support
          // (favorite's recent margin advantage exceeds the spread).
          const lineAbs = Math.abs(sp.lineValue ?? 0);
          const isFavoriteSide = (sp.lineValue ?? 0) < 0;
          const isAtsDogSide = (sp.lineValue ?? 0) > 0;
          const spreadIsCrossMarket = sp.modelSource === 'devigged_ml' || sp.modelSource === 'spread_self';
          let largeFavoriteSpreadRisk = null;
          if (isFavoriteSide && lineAbs >= 10) {
            const fav = sp.side === 'away' ? awayForm : homeForm;
            const dog = sp.side === 'away' ? homeForm : awayForm;
            const support = isLargeFavoriteSupportedByMargin({
              favoriteForm: fav, underdogForm: dog, spreadAbs: lineAbs,
            });
            largeFavoriteSpreadRisk = {
              spreadAbs: lineAbs,
              supported: support.supported,
              reason: support.reason,
              supportPoints: support.supportPoints ?? null,
              requiredPoints: support.requiredPoints ?? null,
            };
          }

          // v12b: ATS short-dog gate. CLE +3 (May 5 slate, lost cover
          // by 7) was a +3 cross-market dog with no recent-form reason
          // to like CLE. Symmetric to long-shot ML dog gate but for
          // the spread market.
          let atsShortDogRisk = null;
          if (isAtsDogSide && spreadIsCrossMarket && (sp.lineValue >= 0.5 && sp.lineValue <= 6.5)) {
            const fav = sp.side === 'away' ? homeForm : awayForm;
            const dog = sp.side === 'away' ? awayForm : homeForm;
            const support = isShortAtsDogSupportedByForm({
              favoriteForm: fav, underdogForm: dog, line: sp.lineValue,
            });
            atsShortDogRisk = {
              line: sp.lineValue,
              supported: support.supported,
              reason: support.reason,
            };
          }

          // v13: ATS dog margin cushion gate. Even when form supports
          // the dog, a thin cushion (model projects loss by close to
          // the spread) makes hero promotion fragile. DET +5 had a
          // ~1.2-point cushion (CLE projected by ~3.8) and lost cover
          // by 2 — exactly the case this gate should catch.
          let atsDogCushionRisk = null;
          // Cross-market only: a ratings projection is blended most of the
          // way to the line, so its cushion is never 3.5 points by design.
          if (isAtsDogSide && spreadIsCrossMarket && isNum(sp.projectedHomeMargin)) {
            const cushion = atsDogMarginCushion({
              projectedHomeMargin: sp.projectedHomeMargin,
              line: sp.lineValue,
              selectedSide: sp.side,
            });
            atsDogCushionRisk = {
              cushion: cushion.cushion,
              bucket: cushion.bucket,
              supported: cushion.supported,
              reason: cushion.reason,
            };
          }

          pushDisciplined(makePick(matchup, score, {
            marketType: 'spread', side: sp.side, lineValue: sp.lineValue,
            priceAmerican: null, rawEdge: sp.rawEdge,
            modelProb: sp.side === 'away' ? score.awayWinProb : score.homeWinProb,
            impliedProb: sp.side === 'away' ? (noVigAway ?? implAway) : (noVigHome ?? implHome),
            modelSource: sp.modelSource,
            isLowConviction: sp.isLowConviction,
            lowSignalReason: sp.lowSignalReason,
            projectedHomeMargin: sp.projectedHomeMargin,
            awayCoverEdge: sp.awayCoverEdge,
            homeCoverEdge: sp.homeCoverEdge,
            // v2.6.0 season ratings behind the side (null on the cross-market path)
            ratingsHomeMargin: sp.ratingsHomeMargin ?? null,
            ...(modelCtx ? { modelParts: modelCtx.parts, modelNotes: modelCtx.notes } : {}),
            ratingsGap: sp.ratingsGap ?? null,
            awayRating: sp.modelSource === 'season_ratings_v1' ? awayRating : null,
            homeRating: sp.modelSource === 'season_ratings_v1' ? homeRating : null,
            // v12 team-form context
            awayTeamForm: awayForm,
            homeTeamForm: homeForm,
            largeFavoriteSpreadRisk,
            // v12b ATS short-dog risk
            atsShortDogRisk,
            // v13 ATS dog cushion risk
            atsDogCushionRisk,
            // v13b series-context context (per selected side)
            seriesContextPrior: sp.side === 'away' ? awaySeriesPrior : homeSeriesPrior,
            seriesContextGate: isSeriesContextSupportingHero({
              prior: sp.side === 'away' ? awaySeriesPrior : homeSeriesPrior,
            }),
            // v14 ATS dog spread bucket + independent support count
            atsDogSpreadBucket: atsDogSpreadBucket(sp.lineValue),
            atsDogIndependentSupportCount: isAtsDogSide
              ? countIndependentDogSupport({
                  dogForm: sp.side === 'away' ? awayForm : homeForm,
                  favoriteForm: sp.side === 'away' ? homeForm : awayForm,
                  dogSeriesPrior: sp.side === 'away' ? awaySeriesPrior : homeSeriesPrior,
                })
              : null,
          }, bs), matchup.gameId);
        }
      }
    }

    // ── Total (always one per game when a market line + fair total
    //    are available; fair total comes from the fallback chain) ──
    if (isNum(m.total?.points) && isNum(score.expectedTotal)) {
      const delta = score.expectedTotal - m.total.points;
      // Direction is best-effort: positive delta → Over, negative → Under,
      // zero → Under (stable tiebreak; never just mirror the line). The
      // pick may be a tracking-only "Low Conviction" label when the
      // fair-total source is `slate_baseline_v1` or below the data-quality
      // floor — discipline + UI handle that.
      const side = delta >= 0 ? 'over' : 'under';
      let bs = computeBetScore({
        matchup, score, marketType: 'total', side,
        rawEdge: null, totalDelta: delta, config,
      });
      if (Number.isFinite(bs.total) && bs.total > 0) {
        // Surface the fair-total source attached by `nbaPicksBuilder`
        // (`series_pace_v1` / `team_recent_v1` / `slate_baseline_v1`)
        // plus an `isLowConviction` flag so the UI can label honestly.
        const totalsSource = g?.model?.fairTotalSource ?? null;
        const isLow = !!g?.model?.fairTotalLowSignal || totalsSource === 'slate_baseline_v1';
        // v12: totals trend agreement — bounded conviction nudge when both
        // teams' recent total averages point the same direction as the pick.
        const trendAgreement = totalsTrendAgreement({
          awayForm, homeForm,
          marketTotal: m.total.points,
          fairTotal: score.expectedTotal,
        });
        // v13: totals volatility risk. Caps hero promotion when team
        // recent scoring has wide variance AND the fair-total delta is
        // thin. DET @ CLE Under 213 (lost by 12) had a small delta and
        // noisy recent scores — exactly this case.
        const volatilityRisk = isTotalsTooVolatileForHero({
          awayForm, homeForm,
          marketTotal: m.total.points,
          fairTotal: score.expectedTotal,
        });
        // v14: small bounded support bump for totals where ALL signals
        // align (real source + trend agreement + sample ≥ 2 + low
        // volatility). Capped at +0.05 so it can't push weak-source
        // totals into hero on its own.
        const support = totalsSupportScore({
          modelSource: totalsSource,
          totalsTrendAgreement: trendAgreement,
          awayForm, homeForm,
        });
        if (support > 0 && Number.isFinite(bs.total) && volatilityRisk?.capped !== true) {
          bs = { ...bs, total: Math.min(1, bs.total + support), _v14SupportApplied: support };
        }
        pushDisciplined(makePick(matchup, score, {
          marketType: 'total', side, lineValue: m.total.points,
          priceAmerican: null, rawEdge: null, modelProb: null, impliedProb: null,
          expectedTotal: score.expectedTotal, totalDelta: delta,
          modelSource: totalsSource,
          isLowConviction: isLow,
          lowSignalReason: isLow ? (totalsSource || 'low_signal_total') : null,
          // v12 team-form context for totals
          awayTeamForm: awayForm,
          homeTeamForm: homeForm,
          totalsTrendAgreement: trendAgreement,
          // v13 totals volatility risk
          totalsVolatilityRisk: volatilityRisk,
          // v14 totals support score telemetry
          totalsSupportScore: support,
        }, bs), matchup.gameId);
      }
    }
  }

  // Guard: drop any invalid bet-scores that slipped through
  const invalid = allPickCandidates.filter(p => !Number.isFinite(p?.betScore?.total) || p.betScore.total <= 0);
  if (invalid.length > 0) {
    console.warn(`[buildNbaPicksV2] dropped ${invalid.length} invalid-score candidate(s)`);
  }
  const legacyClean = allPickCandidates.filter(p => Number.isFinite(p?.betScore?.total) && p.betScore.total > 0);

  // v3.0.0: every call gets a calibrated win chance and is tiered on it.
  // `config.outcome.enabled === false` keeps the v2.7 conviction layer (tests only).
  const staged = config?.outcome?.enabled === false ? null
    : outcomeStage(legacyClean, gameInfo, gameContext, legacyRecommendedTotals(legacyClean, config), signals, config);
  const clean = staged ? staged.picks : legacyClean;
  const assigned = staged ? staged.assigned : assignTiers(clean, config);
  if (staged) meta.outcome = staged.meta;
  meta.picksPublished = assigned.published.length;
  meta.invalidBetScoreDropped = invalid.length;
  const topPick = assigned.tier1[0] || assigned.tier2[0] || (staged ? assigned.tier3[0] : null) || null;

  const publishedIds = new Set(assigned.published.map(p => p.id));
  // Config-driven coverage floor + cap so NBA can narrow the pool vs MLB.
  const coverageMinScore = config?.coverage?.minScore ?? COVERAGE_MIN_SCORE;
  const coverageMaxPicks = config?.coverage?.maxPicks ?? COVERAGE_MAX_PICKS;
  const coverage = clean
    .filter(p => !publishedIds.has(p.id) && (p.betScore?.total ?? 0) >= coverageMinScore)
    .map(p => ({ ...p, tier: 'coverage', _coverage: true }))
    .sort((a, b) => (b.betScore?.total ?? 0) - (a.betScore?.total ?? 0))
    .slice(0, coverageMaxPicks);
  meta.coverageAvailable = coverage.length;

  // Non-bias validation — log if published picks are uniformly one side
  const favSides = assigned.published.map(p => {
    if (p.market?.type === 'moneyline' || p.market?.type === 'runline') return p.selection?.side;
    return null;
  }).filter(Boolean);
  if (favSides.length >= 4) {
    const allHome = favSides.every(s => s === 'home');
    const allAway = favSides.every(s => s === 'away');
    if (allHome || allAway) {
      console.warn(`[buildNbaPicksV2] ⚠ bias detected: all ${favSides.length} ML/spread picks on ${allHome ? 'home' : 'away'} side`);
      meta.flags.push(allHome ? 'all_home_bias' : 'all_away_bias');
    }
  }

  const legacy = buildLegacyCategories(assigned.published);

  // ── v7 contract: full-slate + hero subset + by-game grouping ──
  // Every pick that survived the candidate stage gets `pickRole`:
  //   - 'hero'     → published (tier1/2/3) AND meets the hero conviction floor
  //   - 'tracking' → everything else (low-conviction or below tier3 floor)
  // Hero is what NBA Home renders. Full-slate is everything (persisted +
  // graded). The two are the same ARRAY of pick objects; pickRole is the
  // discriminator that travels through persistence (rationale.pickRole).
  const HERO_FLOOR = config?.hero?.scoreFloor ?? 0.50;
  // v10: cross-market arbitrage signals (spread vs de-vigged ML) cannot
  // earn hero status purely off bet score. The v9 audit confirmed the
  // signal is honest but small — fine for tracking, not for the curated
  // home view. To enter hero, a cross-market pick must clear a stricter
  // raw-edge floor AND have multi-factor support.
  const HERO_CROSS_MARKET_EDGE = config?.hero?.crossMarketEdge ?? 0.10;
  const HERO_CROSS_MARKET_MULTI_FACTOR = {
    confFloor: config?.hero?.confFloor ?? 0.50,
    sitFloor:  config?.hero?.sitFloor  ?? 0.62,
    mktFloor:  config?.hero?.mktFloor  ?? 0.85,
  };

  function isCrossMarketOnly(p) {
    return p.modelSource === 'spread'
        || p.modelSource === 'devigged_ml'
        || p.modelSource === 'no_vig_blend';
  }
  function multiFactorOk(p) {
    const c = p.betScore?.components || {};
    const supports = [
      (c.modelConfidence ?? 0) >= HERO_CROSS_MARKET_MULTI_FACTOR.confFloor,
      (c.situationalEdge ?? 0) >= HERO_CROSS_MARKET_MULTI_FACTOR.sitFloor,
      (c.marketQuality   ?? 0) >= HERO_CROSS_MARKET_MULTI_FACTOR.mktFloor,
    ];
    return supports.filter(Boolean).length >= 2;
  }
  function isUnderdogPick(p) {
    if (p.market?.type === 'moneyline') return (p.market?.priceAmerican ?? 0) > 0;
    if (p.market?.type === 'runline')  return (p.market?.line ?? 0) > 0;
    return false;
  }

  const HOLD_TIER3_TOTALS = config?.hero?.tier3Totals !== true;
  let heldTier3Totals = 0;
  const heroIds = new Set(staged ? assigned.published.map(p => p.id) : []);
  for (const p of (staged ? [] : assigned.published)) {
    const score = p.betScore?.total ?? 0;
    if (score < HERO_FLOOR) continue;
    // v2.7.0: a tier 3 total is a lean. Through Nov 30, 2026 tier 3 totals
    // went 9-13 as recommended picks against 19-9 for totals in tiers 1
    // and 2. Team picks in tier 3 are not affected.
    if (HOLD_TIER3_TOTALS && p.tier === 'tier3' && p.market?.type === 'total') {
      heldTier3Totals += 1;
      continue;
    }
    // v2.6.0: a ratings side the guard held back (gap too wide to trust, or
    // too thin to matter) is a lean whatever its score.
    if (p.modelSource === 'season_ratings_v1' && p.lowSignalReason) continue;
    if (isCrossMarketOnly(p)) {
      // Stricter cross-market gate
      if (Math.abs(p.rawEdge ?? 0) < HERO_CROSS_MARKET_EDGE) continue;
      if (!multiFactorOk(p)) continue;
    }
    // v12: long-shot ML dog must have recent-form support to enter hero.
    if (p.longShotDogRisk && p.longShotDogRisk.supported === false) continue;
    // v12: large-favorite spread must have recent-margin support.
    if (p.largeFavoriteSpreadRisk && p.largeFavoriteSpreadRisk.supported === false) continue;
    // v12b: ATS short dog must have recent-form support.
    if (p.atsShortDogRisk && p.atsShortDogRisk.supported === false) continue;
    // v13: ATS dog must have a meaningful margin cushion (≥3.5 pts).
    if (p.atsDogCushionRisk && p.atsDogCushionRisk.supported === false) continue;
    // v13: high-volatility totals with thin delta stay tracking.
    if (p.totalsVolatilityRisk && p.totalsVolatilityRisk.capped === true) continue;
    // v13b: series-context — trailing team in blowout series cannot hero.
    if (p.seriesContextGate && p.seriesContextGate.supported === false) continue;
    heroIds.add(p.id);
  }

  if (heldTier3Totals > 0) {
    meta.flags.push('tier3_totals_tracking');
    meta.tier3TotalsHeld = heldTier3Totals;
  }

  // Diversification sanity check: if ≥ 2 cross-market hero candidates
  // remain AND every one of them is on the underdog side, demote the
  // entire group to tracking. This prevents the all-home-favorite slate
  // pathology (every game's small cross-market disagreement biases toward
  // the dog) from filling NBA Home with dogs. The picks stay full-slate
  // tracked and graded — they just don't headline the curated view.
  const xmHeroCandidates = [...heroIds]
    .map(id => assigned.published.find(p => p.id === id))
    .filter(p => p && isCrossMarketOnly(p) && (p.market?.type === 'moneyline' || p.market?.type === 'runline'));
  if (!staged && xmHeroCandidates.length >= 2 && xmHeroCandidates.every(isUnderdogPick)) {
    for (const p of xmHeroCandidates) heroIds.delete(p.id);
    meta.flags.push('cross_market_underdog_diversification');
    console.log(
      `[buildNbaPicksV2] v10 diversification: demoted ${xmHeroCandidates.length} cross-market underdog hero(es) to tracking`
    );
  }
  // v2.6.0 team-pick floor. The curated list should not be totals only:
  // when fewer than `teamPickMin` side picks made hero on their own, the
  // strongest ratings-backed spreads are added, flagged so the pages can
  // label them lower conviction. Only sides with an input of the engine's
  // own qualify (never the cross-market leans the gates above hold back),
  // and never one the ratings guard or the large-favorite check flagged.
  const TEAM_PICK_MIN = config?.hero?.teamPickMin ?? 2;
  const isSideMarket = (p) => p?.market?.type === 'runline' || p?.market?.type === 'moneyline';
  const teamPickFloorIds = new Set();
  const sideHeroGames = new Set(clean.filter(p => heroIds.has(p.id) && isSideMarket(p)).map(p => String(p.gameId)));
  if (!staged && sideHeroGames.size < TEAM_PICK_MIN) {
    const coverPts = (p) => Math.abs(p.selection?.side === 'home' ? p.spreadDebug?.homeCoverEdge : p.spreadDebug?.awayCoverEdge) || 0;
    const eligible = clean
      .filter(p => p.market?.type === 'runline'
        && p.modelSource === 'season_ratings_v1'
        && !p.lowSignalReason
        && !heroIds.has(p.id)
        && !sideHeroGames.has(String(p.gameId))
        && p.largeFavoriteSpreadRisk?.supported !== false
        && !p.flags?.largeSpreadSuppressed)
      .sort((a, b) => coverPts(b) - coverPts(a) || (b.betScore?.total ?? 0) - (a.betScore?.total ?? 0));
    for (const p of eligible.slice(0, TEAM_PICK_MIN - sideHeroGames.size)) {
      heroIds.add(p.id);
      teamPickFloorIds.add(p.id);
    }
    if (teamPickFloorIds.size > 0) meta.flags.push('team_pick_floor');
  }

  // Tag every cleaned candidate so persistence knows the pick role.
  // Tracking picks (below tier3 floor) get tier='tracking' so the row
  // passes validation in picksHistory and lands in the scorecard the
  // next morning. Hero picks keep their assigned tier.
  const fullSlatePicks = clean.map(p => {
    const isHero = heroIds.has(p.id);
    const tier = p.tier || 'tracking';
    const withRole = {
      ...p,
      tier,
      pickRole: isHero ? 'hero' : 'tracking',
      isHeroPick: isHero,
      isLowConviction: !isHero || p.flags?.tracking === true || teamPickFloorIds.has(p.id),
      // Hero through the team-pick floor, not on conviction (v2.6.0).
      teamPickFloor: teamPickFloorIds.has(p.id),
      // Stash the role inside the existing rationale jsonb so persistence
      // (`picksHistory.buildPickRow`) writes it without a schema change.
      rationale: {
        ...(p.rationale || {}),
        pickRole: isHero ? 'hero' : 'tracking',
        ...(teamPickFloorIds.has(p.id) ? { teamPickFloor: true } : {}),
      },
    };
    // v15: attach `displayMetrics` so the UI has canonical labels +
    // descriptions for Edge / Signal Quality / Hit Probability / Bet
    // Score / Role / Opposite Side. Computed AFTER pickRole is set so
    // the role description is correct.
    withRole.displayMetrics = buildDisplayMetrics(withRole);
    return withRole;
  });
  const heroPicks = fullSlatePicks.filter(p => p.isHeroPick);
  const trackingPicks = fullSlatePicks.filter(p => !p.isHeroPick);

  // Group by game so /nba/insights can render the canonical "every
  // playoff game gets ML/ATS/Total" board without re-deriving it client-side.
  const byGameMap = new Map();
  for (const p of fullSlatePicks) {
    const gid = p.gameId;
    if (!gid) continue;
    if (!byGameMap.has(gid)) {
      byGameMap.set(gid, {
        gameId: gid,
        startTime: p.matchup?.startTime || null,
        awayTeam: p.matchup?.awayTeam || null,
        homeTeam: p.matchup?.homeTeam || null,
        picks: { moneyline: null, runline: null, total: null },
      });
    }
    const slot = byGameMap.get(gid);
    const t = p.market?.type;
    if (t === 'moneyline') slot.picks.moneyline = p;
    else if (t === 'runline') slot.picks.runline = p;
    else if (t === 'total') slot.picks.total = p;
  }
  const byGame = Array.from(byGameMap.values())
    .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));

  // v11: editorial-safe `briefingPicks` (stricter than hero). Slide 1
  // and any "Maximus's Picks" surface should consume this list instead
  // of `categories` or raw `heroPicks` so weak cross-market underdogs
  // and ML/spread anomalies are never promoted as headline picks.
  const { briefingPicks, rejectedBriefingCandidates } =
    selectBriefingPicks(fullSlatePicks, config?.briefing || {});

  // v11: per-game odds-mapping diagnostics for /api/nba/picks/built?debug=1.
  // Captures the inputs that fed `pickMoneylineSide` so a future audit
  // doesn't have to reverse-engineer the source order.
  const oddsMappingDiagnostics = {};
  for (const g of byGame) {
    const ml = g.picks?.moneyline;
    if (!ml) continue;
    oddsMappingDiagnostics[g.gameId] = {
      awayTeam: g.awayTeam?.slug,
      homeTeam: g.homeTeam?.slug,
      awayMl: ml.market?.priceAmerican != null && ml.selection?.side === 'away' ? ml.market.priceAmerican : null,
      homeMl: ml.market?.priceAmerican != null && ml.selection?.side === 'home' ? ml.market.priceAmerican : null,
      noVigAway: ml.mlDebug?.awayImplied ?? null,
      noVigHome: ml.mlDebug?.homeImplied ?? null,
      vigPct: ml.mlDebug?.vigPct ?? null,
      modelSource: ml.modelSource ?? null,
      lowSignalReason: ml.lowSignalReason ?? null,
    };
  }

  meta.fullSlatePickCount = fullSlatePicks.length;
  meta.heroPickCount = heroPicks.length;
  meta.trackingPickCount = trackingPicks.length;
  meta.briefingPickCount = briefingPicks.length;
  meta.briefingRejectedCount = rejectedBriefingCandidates.length;
  meta.gamesWithFullSlate = byGame.filter(g =>
    !!g.picks.moneyline && !!g.picks.runline && !!g.picks.total
  ).length;
  // Surface anomaly flags (e.g. ml_spread_anomaly:401871153) so the
  // caller / debug endpoint can show them without re-reading every pick.
  for (const p of fullSlatePicks) {
    if (p.modelSource === 'ml_spread_anomaly') {
      meta.flags.push(`ml_spread_anomaly:${p.gameId}`);
    }
  }

  return {
    sport: 'nba',
    date: today,
    modelVersion,
    configVersion: config?.version || 'nba-picks-unknown',
    generatedAt: new Date().toISOString(),
    topPick,
    tiers: { tier1: assigned.tier1, tier2: assigned.tier2, tier3: assigned.tier3 },
    coverage,
    scorecardSummary: scorecardSummary || null,
    meta,
    legacy: { categories: legacy },
    categories: legacy,
    // v7 contract additions:
    fullSlatePicks,
    heroPicks,
    trackingPicks,
    byGame,
    // v11 editorial layer
    briefingPicks,
    rejectedBriefingCandidates,
    oddsMappingDiagnostics,
  };
}

function buildLegacyCategories(published) {
  const out = { pickEms: [], ats: [], leans: [], totals: [] };
  for (const p of published) {
    if (p.market?.type === 'total') out.totals.push(p);
    else if (p.market?.type === 'runline') out.ats.push(p);
    else if (p.market?.type === 'moneyline') {
      if (p.tier === 'tier3') out.leans.push(p);
      else out.pickEms.push(p);
    }
  }
  return out;
}
