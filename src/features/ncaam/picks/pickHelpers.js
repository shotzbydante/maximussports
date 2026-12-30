/**
 * Pure helpers for NCAAM picks, shared by the pages, the brief and Ask
 * Maximus: which calls are recommended, how they are ranked, the lists
 * behind the "Every game" tabs, and where a pick stands in a live game.
 *
 * The grouping rules are the NFL ones (a moneyline is listed only when a
 * price has value), so they are imported, not copied.
 */

import {
  score, isRecommended, byConviction, pickedTeam, whyOf, whyShortOf, oneLiner, evText,
  rankMarket, bestPerGame, rankMoneylineValue, closestMoneyline, moneylineHasValue, VALUE_FLOOR,
} from '../../../components/nfl/home/pickHelpers.js';
import { pickLiveStatus } from '../../nfl/picks/pickLive.js';
import { liveNumber } from '../../picks/liveNumber.js';
import { spreadProbs, totalProbs, expectedValue } from './distribution.js';

export {
  score, isRecommended, byConviction, pickedTeam, whyOf, whyShortOf, oneLiner, evText,
  rankMarket, bestPerGame, rankMoneylineValue, closestMoneyline, moneylineHasValue, VALUE_FLOOR,
};

export const MARKET = { moneyline: 'To win', runline: 'Spread', total: 'Total' };
export const MARKET_NAME = { moneyline: 'Moneyline', runline: 'Spread', total: 'Over/under' };

/** Why a call is held to a lean, when the reason is worth a chip. A plain "no price edge" needs none. */
export const HELD_BACK = {
  stale_price: 'Stale price',
  price_outlier: 'Price out of line',
  outside_window: 'Opens a day out',
  price_guard: 'Extreme price',
  big_spread: 'Mismatch',
  thin_market: 'Few books',
  data_gap: 'Ratings out of line',
  box_shadow: 'On trial',
};
const isHeld = (p) => Boolean(HELD_BACK[p?.lowSignalReason]);

/** Recommended picks, strongest first. */
export function recommendedPicks(board) {
  return [...(board?.heroPicks || (board?.fullSlatePicks || []).filter(isRecommended))].sort(byConviction);
}

/** Every other call on the board: tracked and graded, not picks. */
export function leanPicks(board) {
  return (board?.fullSlatePicks || []).filter((p) => !isRecommended(p)).sort(byConviction);
}

/**
 * The calls that open the page: every recommended pick, topped up to `want`
 * with the strongest leans, one per game, spreads and totals only, and
 * never one that is held back. A lean stays labelled a lean.
 */
export function leadCalls(board, want = 5, { now = Date.now() } = {}) {
  const picks = recommendedPicks(board).filter((p) => Date.parse(p.matchup?.startTime) > now);
  if (picks.length >= want) return picks.slice(0, want);
  const taken = new Set(picks.map((p) => String(p.gameId)));
  const leans = [];
  for (const p of leanPicks(board)) {
    if (leans.length >= want - picks.length) break;
    if (isHeld(p) || p.market?.type === 'moneyline' || taken.has(String(p.gameId))) continue;
    if (!(Date.parse(p.matchup?.startTime) > now)) continue;
    taken.add(String(p.gameId));
    leans.push(p);
  }
  return [...picks, ...leans];
}

/** How many calls a signed-out reader is shown. The same number the NFL page and chat use. */
export const GUEST_FREE_CALLS = 3;

/**
 * The calls a signed-out reader sees: every recommended pick, topped up to
 * three with the strongest leans. One function for the pages and for Ask
 * Maximus, so chat is never a way around the sign-up wall.
 */
export function freeCalls(board, { now = Date.now() } = {}) {
  const picks = recommendedPicks(board).filter((p) => Date.parse(p.matchup?.startTime) > now);
  return leadCalls(board, Math.max(GUEST_FREE_CALLS, picks.length), { now });
}

/** "3-1" or "3-1-1" from a record object; null when nothing is graded. */
export function recordText(r) {
  if (!r) return null;
  const n = (r.won || 0) + (r.lost || 0) + (r.push || 0);
  if (n === 0) return null;
  return r.push > 0 ? `${r.won}-${r.lost}-${r.push}` : `${r.won}-${r.lost}`;
}

/**
 * The three markets for a pick's game as one book quotes them: the book
 * the pick is at when the board carries it, else the consensus.
 */
export function quoteFor(pick, detail, game) {
  const wanted = pick?.lock?.book || pick?.book?.title;
  const book = (detail?.books || []).find((b) => b.title === wanted || (pick?.book?.key && b.key === pick.book.key));
  if (book) {
    return {
      source: book.title, at: book.lastUpdate || null, isBook: true,
      spreadHome: book.spread?.homeLine ?? null,
      moneyline: book.h2h ? { home: book.h2h.home, away: book.h2h.away } : null,
      total: book.total?.line ?? null,
    };
  }
  const m = detail?.market || {};
  const g = game?.market || {};
  const spreadHome = m.spreadHome ?? g.pregameSpread ?? null;
  const total = m.total ?? g.pregameTotal ?? null;
  const moneyline = m.moneyline || g.moneyline || null;
  if (spreadHome == null && total == null && !moneyline) return null;
  const n = m.books || g.booksCount || 0;
  return { source: n ? `a consensus of ${n} books` : 'the market consensus', at: null, isBook: false, spreadHome, moneyline, total };
}

/**
 * Split today's calls into those still to tip off and those in play.
 * `started` rows come from the server (locked picks whose game has begun).
 */
export function splitByStart(board, games) {
  const byId = new Map((games || []).map((g) => [String(g.gameId), g]));
  const inPlay = [];
  for (const p of board?.startedPicks || []) {
    const g = byId.get(String(p.gameId));
    if (g && g.status !== 'upcoming') inPlay.push({ pick: p, game: g });
  }
  const order = { live: 0, final: 1 };
  inPlay.sort((a, b) => ((a.pick.role === 'lean') - (b.pick.role === 'lean')) || (order[a.game.status] ?? 2) - (order[b.game.status] ?? 2));
  return { inPlay };
}

/** Minutes of game time played: two 20-minute halves, then 5-minute overtimes. Null when it cannot be told. */
export function minutesPlayed(game) {
  const gs = game?.gameState || {};
  const period = Number(gs.period);
  if (!Number.isFinite(period) || period < 1) return null;
  const label = String(gs.periodLabel || '');
  const before = period <= 2 ? (period - 1) * 20 : 40 + (period - 3) * 5;
  const length = period <= 2 ? 20 : 5;
  if (/half/i.test(label) && !/\d:\d\d/.test(label)) return 20;
  if (/^end\b/i.test(label)) return before + length;
  const clock = /(\d{1,2}):(\d{2})/.exec(gs.clock || label);
  if (!clock || /[AP]M/i.test(label)) return null;
  const left = Number(clock[1]) + Number(clock[2]) / 60;
  if (left > length) return null;
  return before + (length - left);
}

const EARLY_MINUTES = 8;

/**
 * Where a pick stands in a live or finished game. A live total is read
 * against the pace it needs, and not at all in the first minutes.
 * `text` sits beside the live score; `plain` has no score or clock in it.
 */
export function ncaamLiveStatus(pick, game) {
  const base = pickLiveStatus(pick, game);
  const settled = ['won', 'lost', 'push'].includes(base.verdict);
  const PLAIN = { won: 'won', lost: 'lost', push: 'a push', ahead: 'in front', behind: 'behind', level: 'right on the number' };
  if (pick?.market !== 'total' || base.state !== 'live' || settled) return { ...base, plain: base.verdict ? PLAIN[base.verdict] : '' };
  const points = Number(game.teams?.home?.score) + Number(game.teams?.away?.score);
  const line = Number(pick.line);
  if (!Number.isFinite(points) || !Number.isFinite(line)) return { ...base, plain: '' };
  const played = minutesPlayed(game);
  if (played == null) return { state: 'live', verdict: null, text: `${points} points so far against a total of ${line}.`, plain: 'under way' };
  if (played < EARLY_MINUTES) return { state: 'live', verdict: null, text: `${points} points so far. Too early to read the pace.`, plain: 'too early to read' };
  const full = played <= 40 ? 40 : 40 + Math.ceil((played - 40) / 5) * 5;
  const pace = Math.round((points / played) * full);
  const over = pick.side === 'over';
  const verdict = pace === Math.round(line) ? 'level' : (pace > line) === over ? 'ahead' : 'behind';
  return {
    state: 'live', verdict,
    text: `${points} points so far, on pace for about ${pace} against a total of ${line}.`,
    plain: verdict === 'level' ? 'on pace to land right on the total' : pace > line ? 'on pace to go over the total' : 'on pace to stay under the total',
  };
}

/** The engine's own bar for a spread or a total: a point and a half better than the market's number (NCAAM_DEFAULT_CONFIG.minEdge). */
const LIVE_MIN_EDGE = { runline: 1.5, total: 1.5 };

/**
 * A locked call against the best number on offer now (features/picks/liveNumber.js),
 * priced at the market's fair number for the game. Null for a call that is not locked.
 * @param {object} pick
 * @param {object} detail  the board's entry for the game: books and consensus
 */
export function ncaamLiveNumber(pick, detail) {
  if (!pick?.lock || !detail) return null;
  const m = detail.market || {};
  const side = pick.selection?.side;
  const type = pick.market?.type;
  const priceTicket = ({ line, price }) => {
    let p = null;
    if (type === 'runline' && Number.isFinite(m.fairMargin)) p = spreadProbs(m.fairMargin, side === 'home' ? line : -line, side);
    else if (type === 'total' && Number.isFinite(m.fairTotal)) p = totalProbs(m.fairTotal, line, side);
    else if (type === 'moneyline' && Number.isFinite(m.fairHomeWin)) { const win = side === 'home' ? m.fairHomeWin : 1 - m.fairHomeWin; p = { win, push: 0, lose: 1 - win }; }
    if (!p || !(p.win + p.lose > 0)) return null;
    return { win: p.win / (p.win + p.lose), ev: expectedValue(p, price) };
  };
  return liveNumber(pick, detail.books, { consensus: m, priceTicket, minEdge: LIVE_MIN_EDGE[type] ?? null });
}
