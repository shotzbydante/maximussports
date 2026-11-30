/**
 * Locked tickets and closing-line value for NCAAM. Pure.
 *
 * A recommended pick is shown as the ticket it was locked at until the game
 * tips off, whatever the books do afterwards. This module lays stored locks
 * over a freshly built board and prices a stored ticket against a newer
 * consensus.
 */

import { spreadProbs, totalProbs, expectedValue } from './distribution.js';
import { fmtLine, fmtOdds } from './buildNcaamPicks.js';

function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const round3 = (v) => (isNum(v) ? Math.round(v * 1000) / 1000 : null);

/** Expected value of a ticket (market, side, line, price) at a fair number. */
export function ticketEv({ market, side, line, price }, fair = {}) {
  const p = num(price) ?? -110;
  if (market === 'runline') {
    if (!isNum(fair.fairMargin) || !isNum(num(line))) return null;
    const homeLine = side === 'home' ? num(line) : -num(line);
    return round3(expectedValue(spreadProbs(fair.fairMargin, homeLine, side), p));
  }
  if (market === 'total') {
    if (!isNum(fair.fairTotal) || !isNum(num(line))) return null;
    return round3(expectedValue(totalProbs(fair.fairTotal, num(line), side), p));
  }
  if (!isNum(fair.fairHomeWin)) return null;
  const win = side === 'home' ? fair.fairHomeWin : 1 - fair.fairHomeWin;
  return round3(expectedValue({ win, push: 0, lose: 1 - win }, p));
}

/**
 * Closing-line value for a graded pick row against the closing snapshot.
 * `clvPoints` is points better (+) or worse (-) than the close; null for a moneyline.
 */
export function closingLineValue(row, close) {
  const fair = { fairMargin: num(close?.fair_margin), fairTotal: num(close?.fair_total), fairHomeWin: num(close?.fair_home_win) };
  const clvEv = ticketEv({ market: row.market_type, side: row.selection_side, line: row.line_value, price: row.price_american }, fair);
  let closingLine = null, clvPoints = null;
  const line = num(row.line_value);
  if (row.market_type === 'runline' && isNum(num(close?.spread_home)) && isNum(line)) {
    closingLine = row.selection_side === 'home' ? num(close.spread_home) : -num(close.spread_home);
    clvPoints = line - closingLine;
  } else if (row.market_type === 'total' && isNum(num(close?.total)) && isNum(line)) {
    closingLine = num(close.total);
    clvPoints = row.selection_side === 'over' ? closingLine - line : line - closingLine;
  }
  return { closingLine, clvPoints, clvEv };
}

function labelFor(row, pick) {
  const m = pick?.matchup || {};
  const team = row.selection_side === 'home' ? m.homeTeam : m.awayTeam;
  if (row.market_type === 'total') return `${row.selection_side === 'over' ? 'Over' : 'Under'} ${num(row.line_value)}`;
  if (row.market_type === 'runline') return `${team?.name || ''} ${fmtLine(num(row.line_value))}`.trim();
  return `${team?.name || ''} ${fmtOdds(num(row.price_american))}`.trim();
}

const lockOf = (row, evNow) => ({
  line: num(row.line_value), price: num(row.price_american), book: row.book || null,
  lockedAt: row.locked_at, evAtLock: num(row.expected_value), evNow,
});

/**
 * Lay stored locks over a fresh board. Mutates and returns the board.
 *
 *   - A locked recommended pick replaces whatever the engine now says about
 *     that game and market, and stays recommended until tip-off.
 *   - A locked lean keeps the side and number it was locked at.
 */
export function applyLocks(board, lockedRows = []) {
  if (!board || lockedRows.length === 0) return board;
  const games = new Map((board.byGame || []).map((g) => [String(g.gameId), g]));
  const earliest = new Map();
  for (const r of lockedRows) {
    const key = `${r.game_id}|${r.market_type}|${r.tier !== 'tracking' ? 'h' : 't'}`;
    const cur = earliest.get(key);
    if (!cur || String(r.locked_at) < String(cur.locked_at)) earliest.set(key, r);
  }
  const drop = new Set();
  const add = [];
  for (const [key, row] of earliest) {
    const g = games.get(String(row.game_id));
    if (!g) continue; // tipped off, or off the board
    const hero = key.endsWith('|h');
    const current = g.picks?.[row.market_type] || null;
    const evNow = ticketEv({ market: row.market_type, side: row.selection_side, line: row.line_value, price: row.price_american }, g.market);
    if (hero) {
      const base = row.payload || current;
      if (!base) continue;
      const ticket = {
        ...base,
        id: row.pick_key || base.id,
        pickRole: 'hero',
        tier: row.tier,
        isLowConviction: false,
        lowSignalReason: null,
        lock: lockOf(row, evNow),
      };
      if (current && current.id !== ticket.id) drop.add(current.id);
      if (current) drop.add(current.id);
      // The other side-market call gives way to a locked side bet.
      if (row.market_type !== 'total') {
        const other = row.market_type === 'runline' ? 'moneyline' : 'runline';
        if (g.picks?.[other] && !earliest.has(`${row.game_id}|${other}|h`)) { drop.add(g.picks[other].id); g.picks[other] = null; }
      }
      g.picks[row.market_type] = ticket;
      add.push(ticket);
    } else if (current && current.pickRole !== 'hero' && !earliest.has(`${row.game_id}|${row.market_type}|h`)) {
      const sameCall = current.selection?.side === row.selection_side && num(current.market?.line) === num(row.line_value);
      if (!sameCall) {
        current.selection = { ...current.selection, side: row.selection_side, label: labelFor(row, current) };
        current.market = { ...current.market, line: num(row.line_value), priceAmerican: num(row.price_american) };
        current.id = row.pick_key || current.id;
        current.why = row.rationale?.why || current.why;
        current.whyShort = row.rationale?.whyShort || current.whyShort;
        if (row.book) current.book = { key: null, title: row.book };
      }
      current.lock = lockOf(row, evNow);
    }
  }
  const keep = (board.fullSlatePicks || []).filter((p) => !drop.has(p.id));
  const all = [...keep, ...add];
  const heroes = all.filter((p) => p.pickRole === 'hero').sort((a, b) => (b.conviction?.score ?? 0) - (a.conviction?.score ?? 0));
  board.fullSlatePicks = all;
  board.heroPicks = heroes;
  board.trackingPicks = all.filter((p) => p.pickRole !== 'hero');
  board.tiers = { tier1: heroes.filter((p) => p.tier === 'tier1'), tier2: heroes.filter((p) => p.tier === 'tier2'), tier3: heroes.filter((p) => p.tier === 'tier3') };
  board.topPick = heroes[0] || null;
  board.meta = { ...board.meta, picksPublished: heroes.length };
  return board;
}

/** A locked row reduced to what the in-play list and the chat need, with names from the game. */
export function startedPick(row, game) {
  const side = row.selection_side;
  const team = side === 'home' ? game.teams.home : side === 'away' ? game.teams.away : null;
  const line = num(row.line_value);
  const price = num(row.price_american);
  const label = row.market_type === 'total' ? `${side === 'over' ? 'Over' : 'Under'} ${line}`
    : row.market_type === 'runline' ? `${team?.name || ''} ${fmtLine(line)}`.trim()
      : `${team?.name || ''} ${fmtOdds(price)}`.trim();
  return {
    id: row.pick_key || String(row.id),
    gameId: String(row.game_id),
    market: row.market_type,
    side,
    line,
    price,
    book: row.book || null,
    label,
    role: row.tier === 'tracking' ? 'lean' : 'pick',
    why: row.rationale?.why || null,
    lockedAt: row.locked_at,
    evAtLock: num(row.expected_value),
  };
}
