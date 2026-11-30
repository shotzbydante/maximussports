/**
 * NCAAM picks engine. Pure: games in, board out.
 *
 * Built on the same idea as the NFL engine (docs/nfl-picks-engine-v2.md).
 *
 *   Recommended pick   one sportsbook's posted line and price beat the
 *                      market's own fair number, taken across every book
 *                      that has the game, by a fixed margin of expected
 *                      value. Named with its price and its book.
 *   Lean               the side or total Maximus ratings prefer against the
 *                      market line. Tracked and graded, scored 25 to 49 so
 *                      it can never outrank a recommended pick.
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

export const NCAAM_MODEL_VERSION = 'ncaam-picks-v1.0.0';

export const NCAAM_DEFAULT_CONFIG = Object.freeze({
  version: 'ncaam-picks-v1-2026-11-30a',
  sport: 'ncaam',
  /**
   * Minimum expected value per unit staked for each tier. Higher than the
   * NFL bars (4 / 2.5 / 1.5%): college prices are noisier and a gap between
   * books is more often a slow book than a mistake.
   */
  evThresholds: Object.freeze({ tier1: 0.05, tier2: 0.035, tier3: 0.025, thin: 0.005 }),
  maxPerTier: Object.freeze({ tier1: 3, tier2: 4, tier3: 5 }),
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
  early_ratings: 'Too few games this season to rate one of these teams. Tracked, not recommended.',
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
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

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
/** A lean scores 25 to 49 by how far the ratings sit from the market line. */
export function leanScore(gap) {
  return Math.min(0.49, 0.25 + 0.04 * Math.abs(isNum(gap) ? gap : 0));
}
function valueLeanScore(ev, bar) {
  if (!isNum(ev) || ev <= 0 || !isNum(bar) || bar <= 0) return 0.25;
  return Math.min(0.49, 0.25 + 0.24 * (ev / bar));
}
function convictionLabel(total) {
  if (total >= 0.8) return 'Strong';
  if (total >= 0.7) return 'Solid';
  if (total >= 0.5) return 'Pick';
  return 'Lean';
}
function tierForEv(ev, t) {
  if (!isNum(ev)) return null;
  if (ev >= t.tier1) return 'tier1';
  if (ev >= t.tier2) return 'tier2';
  if (ev >= t.tier3) return 'tier3';
  return null;
}

function makePick({ game, kind, side, line, price, book, probs, ev, tier, role, reason, score, why, whyShort, bullets, modelSource, projection, consensus, gap }) {
  const away = teamShape(game.teams.away);
  const home = teamShape(game.teams.home);
  const team = side === 'away' ? away : side === 'home' ? home : null;
  const label = kind === 'total'
    ? `${side === 'over' ? 'Over' : 'Under'} ${line}`
    : kind === 'runline'
      ? `${team.name} ${fmtLine(line)}`
      : `${team.name} ${fmtOdds(price)}`.trim();
  const isHero = role === 'hero';
  const winShare = probs && probs.win + probs.lose > 0 ? probs.win / (probs.win + probs.lose) : null;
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
    betScore: { total: round3(score), components: { ev: round3(ev), gap: r1(gap), books: consensus?.books ?? 0 }, weights: null },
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
      edgeLabel: 'Expected value',
      edgeValue: pct1(ev),
      signalQualityDescription: isHero
        ? 'The book and price this pick is graded at. Expected value assumes you get this number or better.'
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

/** "DraftKings has Duke -6.5 at -105. Nine books make the fair price -118." */
function heroWhy({ kind, offer, label, consensus, sideLine, team }) {
  const books = consensus.counts?.[kind === 'runline' ? 'spread' : kind === 'total' ? 'total' : 'moneyline'] ?? consensus.books;
  const fairPrice = fmtOdds(probToAmerican(offer.probs.win / (offer.probs.win + offer.probs.lose)));
  const n = cap(count(books));
  if (kind === 'moneyline') {
    return {
      why: `${offer.title} pays ${fmtOdds(offer.price)} on ${team}. ${n} books make the fair price ${fairPrice}.`,
      whyShort: `${fmtOdds(offer.price)} beats a fair ${fairPrice}`,
    };
  }
  const market = kind === 'total' ? consensus.total : sideLine;
  const off = isNum(market) && offer.line !== market;
  if (off) {
    const marketText = kind === 'total' ? `${market}` : fmtLine(market);
    return {
      why: `${offer.title} has ${label} at ${fmtOdds(offer.price)}; the market across ${count(books)} books is at ${marketText}.`,
      whyShort: `${offer.title} is off the market number`,
    };
  }
  return {
    why: `${offer.title} has ${label} at ${fmtOdds(offer.price)}. ${n} books make the fair price ${fairPrice}.`,
    whyShort: `${fmtOdds(offer.price)} beats a fair ${fairPrice}`,
  };
}

export function buildNcaamPicks({
  games = [],
  ratings = null,
  config = NCAAM_DEFAULT_CONFIG,
  modelVersion = NCAAM_MODEL_VERSION,
  now = new Date(),
} = {}) {
  const cfg = { ...NCAAM_DEFAULT_CONFIG, ...(config || {}) };
  const thresholds = { ...NCAAM_DEFAULT_CONFIG.evThresholds, ...(cfg.evThresholds || {}) };
  const guards = { ...NCAAM_DEFAULT_CONFIG.guards, ...(cfg.guards || {}) };
  const nowMs = now.getTime();
  const meta = { totalCandidates: 0, qualifiedGames: 0, skippedGames: 0, picksPublished: 0, flags: [], heldByReason: {}, booksSeen: [] };
  const hold = (reason) => { meta.heldByReason[reason] = (meta.heldByReason[reason] || 0) + 1; };

  const upcoming = (games || []).filter((g) => g && g.status === 'upcoming' && g.teams?.home?.slug && g.teams?.away?.slug)
    .sort((a, b) => Date.parse(a.startTime || 0) - Date.parse(b.startTime || 0));
  meta.totalCandidates = upcoming.length;

  // Leans are written for the featured games, soonest first.
  const leanGames = new Set(upcoming.filter((g) => g.featured).slice(0, cfg.maxLeanGames).map((g) => String(g.gameId)));
  const bookSet = new Set();
  const heroCandidates = [];
  const all = [];
  const byGame = [];

  for (const game of upcoming) {
    const books = game.market?.books || [];
    for (const b of books) bookSet.add(b.key);
    const consensus = buildConsensus(books, cfg.market);
    const wantLeans = leanGames.has(String(game.gameId));
    if (consensus.books === 0 && !wantLeans) { meta.skippedGames += 1; continue; }
    meta.qualifiedGames += 1;

    const home = game.teams.home;
    const away = game.teams.away;
    const neutral = !!game.venue?.neutralSite;
    const projection = projectGame({ home: home.slug, away: away.slug, neutral }, ratings);
    const hoursOut = (Date.parse(game.startTime || '') - nowMs) / 3_600_000;
    const fair = { margin: consensus.fairMargin, total: consensus.fairTotal, homeWin: consensus.fairHomeWin };
    const priced = (market, side) => priceOffers({ market, side, books, fair, consensus, params: cfg.market });
    const offers = {
      runline: { home: priced('spread', 'home'), away: priced('spread', 'away') },
      moneyline: { home: priced('moneyline', 'home'), away: priced('moneyline', 'away') },
      total: { over: priced('total', 'over'), under: priced('total', 'under') },
    };
    const picks = { moneyline: null, runline: null, total: null };
    const teamOf = (side) => (side === 'home' ? home : away);
    const sideLine = (side) => (isNum(consensus.spreadHome) ? (side === 'home' ? consensus.spreadHome : -consensus.spreadHome) : null);

    // ── Value: the best clean offer on each side of each market ──
    const gameHeroes = [];
    for (const kind of ['runline', 'moneyline', 'total']) {
      for (const side of Object.keys(offers[kind])) {
        const list = offers[kind][side];
        const top = list[0];
        const clean = bestOffer(list);
        // The best clean number, or, when only a flagged one clears the bar, that one held back.
        let offer = clean && tierForEv(clean.ev, thresholds) ? clean : null;
        let reason = null;
        if (!offer) {
          if (!top || !(top.flags.stale || top.flags.implausible) || !tierForEv(top.ev, thresholds)) continue;
          offer = top;
          reason = top.flags.stale ? 'stale_price' : 'price_outlier';
        }
        const tier = tierForEv(offer.ev, thresholds);
        if (reason) { /* held below */ }
        else if (!(hoursOut <= cfg.lockWindowHours)) reason = 'outside_window';
        else if (kind === 'moneyline' && (offer.price < guards.mlMaxFavorite || offer.price > guards.mlMaxUnderdog)) reason = 'price_guard';
        else if (kind === 'runline' && Math.abs(offer.line) > guards.maxSpread) reason = 'big_spread';
        const team = kind === 'total' ? null : teamOf(side);
        const label = kind === 'total' ? `${side === 'over' ? 'Over' : 'Under'} ${offer.line}`
          : kind === 'runline' ? `${team.name} ${fmtLine(offer.line)}` : `${team.name} ${fmtOdds(offer.price)}`;
        const words = heroWhy({ kind, offer, label, consensus, sideLine: sideLine(side), team: team?.name });
        const book = { key: offer.book, title: offer.title, updated: offer.updated };
        if (reason) {
          hold(reason);
          if (!wantLeans) continue;
          // Shown on a featured game so the reader sees why a good-looking number is not a pick.
          const held = makePick({
            game, kind, side, line: kind === 'moneyline' ? null : offer.line, price: offer.price, book, probs: offer.probs, ev: offer.ev,
            role: 'tracking', reason, score: valueLeanScore(offer.ev, thresholds.tier3),
            why: `${words.why} ${HOLD_REASONS[reason].replace(' Tracked, not recommended.', '')}`,
            whyShort: HOLD_SHORT[reason], modelSource: 'price', projection, consensus,
          });
          if (!picks[kind] || (picks[kind].ev ?? 0) < held.ev) picks[kind] = held;
          continue;
        }
        gameHeroes.push(makePick({
          game, kind, side, line: kind === 'moneyline' ? null : offer.line, price: offer.price, book, probs: offer.probs, ev: offer.ev,
          tier, role: 'hero', score: convictionFromEv(offer.ev), ...words,
          bullets: [
            `Expected value ${pct1(offer.ev)} at this price, against the consensus of ${consensus.books} books.`,
            projection ? `Maximus ratings: ${projection.margin >= 0 ? home.name : away.name} by ${Math.abs(projection.margin)}, total ${projection.total}. Context only: the pick is the price.` : null,
          ].filter(Boolean),
          modelSource: 'price', projection, consensus,
        }));
      }
    }
    // One side bet per game: the spread and the moneyline are the same opinion.
    const sides = gameHeroes.filter((p) => p.market.type !== 'total').sort((a, b) => b.ev - a.ev);
    const totals = gameHeroes.filter((p) => p.market.type === 'total').sort((a, b) => b.ev - a.ev);
    const sideHero = sides[0] || null;
    for (const p of [sideHero, totals[0]].filter(Boolean)) { heroCandidates.push(p); picks[p.market.type] = p; }

    // ── Leans, on featured games: the ratings against the market line ──
    if (wantLeans) {
      const thin = consensus.books < (cfg.market?.minBooks ?? 5);
      const noRatings = !projection;
      // A recommended side bet is the only side call on its game: no second opinion beside it.
      if (!sideHero && !picks.runline && isNum(consensus.spreadHome)) {
        const marketMargin = -consensus.spreadHome;
        const gap = projection ? r1(projection.margin - marketMargin) : null;
        // No ratings yet: no opinion, so no lean on the side.
        if (gap != null && gap !== 0) {
          const side = gap > 0 ? 'home' : 'away';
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
            score: reason ? 0.25 : leanScore(gap), why: reason === 'data_gap' ? `${why} A gap that wide usually means the ratings are missing a player.` : why,
            whyShort: reason ? HOLD_SHORT[reason] : `Ratings: ${fav} by ${by}`,
            modelSource: 'ratings', projection, consensus, gap,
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
            score: reason ? 0.25 : leanScore(gap * 0.75),
            why: `Maximus ratings project ${projection.total} points (${away.name} ${projection.awayPoints}, ${home.name} ${projection.homePoints}); the total is ${consensus.total}.`,
            whyShort: reason ? HOLD_SHORT[reason] : `Ratings project ${projection.total}`,
            modelSource: 'ratings', projection, consensus, gap,
          });
        }
      }
      // A moneyline is judged on value alone: listed only when a price beats fair.
      if (!sideHero && !picks.moneyline && isNum(consensus.fairHomeWin)) {
        const best = ['home', 'away'].map((side) => ({ side, offer: bestOffer(offers.moneyline[side]) }))
          .filter((x) => x.offer).sort((a, b) => b.offer.ev - a.offer.ev)[0];
        if (best && best.offer.ev >= thresholds.thin) {
          const { side, offer } = best;
          const extreme = offer.price < guards.mlMaxFavorite || offer.price > guards.mlMaxUnderdog;
          const reason = extreme ? 'price_guard' : 'thin_value';
          const fairPrice = fmtOdds(probToAmerican(offer.probs.win));
          picks.moneyline = makePick({
            game, kind: 'moneyline', side, line: null, price: offer.price,
            book: { key: offer.book, title: offer.title, updated: offer.updated }, probs: offer.probs, ev: offer.ev,
            role: 'tracking', reason, score: valueLeanScore(offer.ev, thresholds.tier3),
            why: `${offer.title} pays ${fmtOdds(offer.price)} on ${teamOf(side).name}; the market’s fair price is ${fairPrice}.`,
            whyShort: HOLD_SHORT[reason], modelSource: 'price', projection, consensus,
          });
        }
      }
      if (noRatings) hold('early_ratings');
      for (const p of Object.values(picks)) if (p && p.pickRole !== 'hero') all.push(p);
    }

    const rate = (t) => {
      const r = ratings?.teams?.[t.slug];
      return r ? { rating: r.rating, rank: r.rank, off: r.off, offRank: r.offRank, def: r.def, defRank: r.defRank, games: r.games } : null;
    };
    if (wantLeans || gameHeroes.length > 0) {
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
        ratings: { away: rate(away), home: rate(home), teams: ratings?.teamCount ?? null },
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
  for (const p of [...heroCandidates].sort((a, b) => (b.ev ?? 0) - (a.ev ?? 0))) {
    if (tiers[p.tier].length < caps[p.tier]) { tiers[p.tier].push(p); continue; }
    p.pickRole = 'tracking'; p.rationale.pickRole = 'tracking'; p.tier = 'tracking';
    p.isLowConviction = true; p.lowSignalReason = 'no_price_edge';
    p.conviction = { label: 'Lean', score: 49 }; p.betScore.total = 0.49;
    demoted.push(p);
  }
  const published = [...tiers.tier1, ...tiers.tier2, ...tiers.tier3];
  all.push(...published, ...demoted.filter((p) => p.featured));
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
      model: { evThresholds: thresholds, lockWindowHours: cfg.lockWindowHours },
    },
  };
}
