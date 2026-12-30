/**
 * What every call is saved with, pick or lean, so it can be studied later. Pure.
 *
 * The Dec 26, 2026 audit could not answer simple questions about the leans
 * (how far was our projection from the line? had the market already moved?)
 * because only recommended picks kept their numbers. Each engine now writes
 * the same small block into `betScore.components.measure`, which every store
 * saves as `bet_score_components` on every row:
 *
 *   proj   our projected margin (home minus away) or total, when the engine has one
 *   line   the market number the call was made against
 *   gap    proj minus line, signed toward the pick's side (positive = we agree by that much)
 *   open   the market number when we first saw the game
 *   move   points the market has moved toward the pick's side since then
 *          (negative = the market has moved against the pick)
 *
 * It also holds the two shadow tests the audit asked for. Neither changes a
 * pick; the calibration job reads the flags and reports how flagged picks
 * did against the rest, which is the evidence for turning either into a rule.
 *
 *   against     the market moved MOVE_AGAINST points or more against the pick before it was made
 *   sharpBook   the pick's number came from a market-leading book (college)
 *   anchorEdge  points better than a consensus that weights those books up (college)
 */

/** A move of this many points against a pick is the shadow test's flag. */
export const MOVE_AGAINST = 1;

/** Books that take the largest bets and tend to move first. Weighted up in the anchor. */
export const SHARP_BOOKS = Object.freeze(['circasports', 'pinnacle']);
/** How many times a sharp book's line counts in the anchor's median. */
export const SHARP_WEIGHT = 3;

function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
const r1 = (v) => (isNum(v) ? Math.round(v * 10) / 10 : null);

/**
 * Points the market has moved toward a pick's side since the opening number.
 * Spread numbers are the home line (-4.5 = home lays 4.5).
 * @param {{ kind:'runline'|'total', side:string, open:number, now:number }} a
 * @returns {number|null}
 */
export function moveToward({ kind, side, open, now }) {
  if (!isNum(open) || !isNum(now)) return null;
  if (kind === 'total') return r1(side === 'over' ? now - open : open - now);
  if (kind === 'runline') return r1(side === 'home' ? open - now : now - open);
  return null;
}

/**
 * How far our projection sits from the market, toward the pick's side.
 * @param {{ kind:'runline'|'total', side:string, proj:number, line:number }} a
 *   runline: proj is the projected home margin, line is the home line
 */
export function gapToward({ kind, side, proj, line }) {
  if (!isNum(proj) || !isNum(line)) return null;
  if (kind === 'total') return r1(side === 'over' ? proj - line : line - proj);
  if (kind === 'runline') return r1(side === 'home' ? proj + line : -(proj + line));
  return null;
}

/**
 * The block saved with a call. Keys with nothing to say are left out, so a
 * moneyline or a game with no opening number costs a few bytes.
 * @param {object} a
 * @param {'runline'|'total'|'moneyline'} a.kind
 * @param {string} a.side
 * @param {number} [a.proj]  projected home margin or total
 * @param {number} [a.line]  market home line or total the call was made against
 * @param {number} [a.open]  the same market number when first seen
 * @param {object} [a.extra] sport-specific numbers (wind, hours out, book flags)
 */
export function measureOf({ kind, side, proj = null, line = null, open = null, extra = null } = {}) {
  const out = {};
  if (isNum(proj)) out.proj = r1(proj);
  if (isNum(line)) out.line = line;
  const gap = gapToward({ kind, side, proj, line });
  if (isNum(gap)) out.gap = gap;
  if (isNum(open)) out.open = open;
  const move = moveToward({ kind, side, open, now: line });
  if (isNum(move)) {
    out.move = move;
    if (move <= -MOVE_AGAINST) out.against = true;
  }
  for (const [k, v] of Object.entries(extra || {})) {
    if (v === null || v === undefined || v === false) continue;
    out[k] = typeof v === 'number' ? r1(v) : v;
  }
  return out;
}

/**
 * The number at the sharpest book in the feed, and how it compares with the
 * number a call was made at. `sharpEdge` is in points toward the call's side:
 * positive means the sharp book has already moved our way, so the consensus
 * number we took is the better one; negative means the sharp book disagrees.
 * Logged on NFL and NBA calls since Dec 30, 2026 (college logs `anchorEdge`).
 * @returns {{ sharp?:number, sharpEdge?:number, sharpBk?:string }}
 */
export function sharpExtra({ kind, side, line, sharp, book = null }) {
  if (!isNum(sharp) || !isNum(line)) return {};
  const edge = moveToward({ kind, side, open: line, now: sharp });
  return { sharp, ...(isNum(edge) ? { sharpEdge: edge } : {}), ...(book ? { sharpBk: book } : {}) };
}

/**
 * The sharpest book's spread and total from a list of per-book lines.
 * The first of SHARP_BOOKS that has a number wins, market by market.
 * @param {Array<{ key:string, spreadHome?:number, total?:number }>} books
 */
export function sharpLines(books = [], sharp = SHARP_BOOKS) {
  const out = { spreadHome: null, total: null, book: null };
  for (const key of ['pinnacle', ...sharp.filter((k) => k !== 'pinnacle')]) {
    const b = books.find((x) => x?.key === key);
    if (!b) continue;
    if (out.spreadHome == null && isNum(b.spreadHome)) { out.spreadHome = b.spreadHome; out.book = out.book || key; }
    if (out.total == null && isNum(b.total)) { out.total = b.total; out.book = out.book || key; }
  }
  return out.spreadHome == null && out.total == null ? null : out;
}

/**
 * The opening number for one game and market from the store's map.
 * @param {Record<string, { spreadHome?:number, total?:number }>|null} opens
 */
export function openFor(opens, gameId, kind) {
  const o = opens?.[String(gameId)];
  if (!o) return null;
  const v = kind === 'total' ? o.total : kind === 'runline' ? o.spreadHome : null;
  return isNum(v) ? v : null;
}

/**
 * Fold the current numbers into the stored opening numbers. A game keeps the
 * first number seen for each market; a market that had none gets one when it
 * appears. Games long over are dropped. Pure.
 *
 * @param {Record<string, object>|null} stored
 * @param {Array<{ gameId:string, startTime:string, spreadHome?:number, total?:number }>} games
 * @returns {{ map:Record<string, object>, added:number }}
 */
export function foldOpens(stored, games = [], now = Date.now(), keepMs = 5 * 24 * 3600 * 1000) {
  const map = {};
  for (const [id, o] of Object.entries(stored || {})) {
    const tip = Date.parse(o?.startTime || '');
    if (Number.isFinite(tip) && now - tip > keepMs) continue;
    map[id] = o;
  }
  let added = 0;
  for (const g of games) {
    const id = g?.gameId == null ? null : String(g.gameId);
    if (!id) continue;
    const tip = Date.parse(g.startTime || '');
    if (Number.isFinite(tip) && tip <= now) continue; // a game under way has no opening number to find
    const cur = map[id] || { startTime: g.startTime || null, at: new Date(now).toISOString() };
    let changed = !map[id];
    for (const k of ['spreadHome', 'total']) {
      if (!isNum(cur[k]) && isNum(g[k])) { cur[k] = g[k]; changed = true; }
    }
    if (!isNum(cur.spreadHome) && !isNum(cur.total)) continue;
    if (changed) { map[id] = cur; added += 1; }
  }
  return { map, added };
}

/**
 * A consensus line with the sharp books counted SHARP_WEIGHT times.
 * @param {Array<{ key:string, line:number }>} lines  one per book
 * @returns {number|null} rounded to the half point
 */
export function anchorLine(lines = [], sharp = SHARP_BOOKS, weight = SHARP_WEIGHT) {
  const all = [];
  let hasSharp = false;
  for (const x of lines) {
    if (!isNum(x?.line)) continue;
    const n = sharp.includes(x.key) ? weight : 1;
    if (n > 1) hasSharp = true;
    for (let i = 0; i < n; i += 1) all.push(x.line);
  }
  if (!all.length || !hasSharp) return null;
  all.sort((a, b) => a - b);
  const m = Math.floor(all.length / 2);
  const med = all.length % 2 ? all[m] : (all[m - 1] + all[m]) / 2;
  const r = Math.round(med * 2) / 2;
  return r === 0 ? 0 : r;
}
