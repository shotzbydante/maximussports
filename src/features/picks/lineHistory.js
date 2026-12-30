/**
 * Line history and early calls. Pure.
 *
 * The Dec 30, 2026 audit found the one place our projections have an edge:
 * against the number a game OPENS at. Tested on opening lines from 2011 to
 * 2021-22, NFL spread gaps of 3+ points won 55.0% and the line then moved
 * our way twice as often as against us; NBA totals at 3+ points won 53.3%.
 * Graded at the close the same calls are coin flips, and half a point worse
 * than the opener gives most of the edge back.
 *
 * Two things were missing to act on that: we kept only the latest line for
 * each game, and the test stops in 2022. So:
 *
 *   line_history   every change in a game's spread, total or moneyline, kept for good
 *   early_calls    the side our projection takes the first time we see a
 *                  number, with the number, the projection and the hours to go
 *
 * Early calls are a shadow test. They are never shown or recommended. Each
 * is graded against the number it was made at and against the close, and
 * the calibration job reports the record by sport, market and gap.
 */

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const r1 = (v) => Math.round(v * 10) / 10;

/** Gap buckets the early calls are reported in, largest first. */
export const EARLY_BUCKETS = Object.freeze([{ min: 5, key: 'gap_5_plus' }, { min: 3, key: 'gap_3_to_5' }, { min: 0, key: 'gap_under_3' }]);
/** The gap at which an early call counts toward the headline record. */
export const EARLY_MIN_GAP = 3;

const FIELDS = ['spreadHome', 'total', 'homeMl', 'awayMl', 'sharpSpreadHome', 'sharpTotal'];

/**
 * Which games' numbers have changed since the last look.
 * @param {Record<string, object>|null} last   { [gameId]: { spreadHome, total, ..., startTime } }
 * @param {Array<object>} games                { gameId, startTime, spreadHome, total, homeMl, awayMl, sharpSpreadHome, sharpTotal, projMargin, projTotal, home, away }
 * @returns {{ rows:Array<object>, firsts:Array<{ game:object, market:'runline'|'total' }>, next:Record<string, object> }}
 */
export function foldLines(last, games = [], now = Date.now(), keepMs = 10 * 24 * 3600 * 1000) {
  const next = {};
  for (const [id, o] of Object.entries(last || {})) {
    const t = Date.parse(o?.startTime || '');
    if (Number.isFinite(t) && now - t > keepMs) continue;
    next[id] = o;
  }
  const rows = [];
  const firsts = [];
  for (const g of games) {
    const id = g?.gameId == null ? null : String(g.gameId);
    const start = Date.parse(g?.startTime || '');
    if (!id || !Number.isFinite(start) || start <= now) continue;
    if (!isNum(g.spreadHome) && !isNum(g.total)) continue;
    const prev = next[id] || null;
    const cur = { startTime: g.startTime };
    let changed = !prev;
    for (const k of FIELDS) {
      cur[k] = isNum(g[k]) ? g[k] : (prev?.[k] ?? null);
      if (isNum(g[k]) && prev?.[k] !== g[k]) changed = true;
    }
    if (!changed) continue;
    const firstSpread = isNum(g.spreadHome) && !isNum(prev?.spreadHome);
    const firstTotal = isNum(g.total) && !isNum(prev?.total);
    rows.push({ game: g, id, first: !prev });
    if (firstSpread) firsts.push({ game: g, market: 'runline' });
    if (firstTotal) firsts.push({ game: g, market: 'total' });
    next[id] = cur;
  }
  return { rows, firsts, next };
}

/**
 * The call our projection makes at a first-seen number, or null when there is no projection.
 * Spread numbers are the home line (-4.5 = home lays 4.5); proj is the home margin.
 */
export function earlyCall({ game, market }, now = Date.now()) {
  const line = market === 'total' ? game.total : game.spreadHome;
  const proj = market === 'total' ? game.projTotal : game.projMargin;
  if (!isNum(line) || !isNum(proj)) return null;
  const diff = market === 'total' ? proj - line : proj + line;
  if (diff === 0) return null;
  const side = market === 'total' ? (diff > 0 ? 'over' : 'under') : (diff > 0 ? 'home' : 'away');
  const start = Date.parse(game.startTime || '');
  return {
    market, side, open_line: line, proj: r1(proj), gap: r1(Math.abs(diff)),
    hours_out: Number.isFinite(start) ? r1((start - now) / 3600e3) : null,
  };
}

/**
 * Grade one early call.
 * @param {{ market, side, open_line }} call
 * @param {{ home:number, away:number }} final
 * @param {number|null} closeLine   the last number before the start (home line or total)
 * @returns {{ status:'won'|'lost'|'push', clv:number|null, close_status:'won'|'lost'|'push'|null }}
 */
export function gradeEarlyCall(call, final, closeLine = null) {
  const against = (line) => {
    if (!isNum(line)) return null;
    const res = call.market === 'total'
      ? (final.home + final.away - line) * (call.side === 'over' ? 1 : -1)
      : (final.home - final.away + line) * (call.side === 'home' ? 1 : -1);
    return res > 0 ? 'won' : res < 0 ? 'lost' : 'push';
  };
  // Points the market moved toward the call between the opener and the close.
  const clv = !isNum(closeLine) ? null
    : call.market === 'total'
      ? r1(call.side === 'over' ? closeLine - call.open_line : call.open_line - closeLine)
      : r1(call.side === 'home' ? call.open_line - closeLine : closeLine - call.open_line);
  return { status: against(call.open_line), clv, close_status: against(closeLine) };
}

/**
 * The shadow test's scoreboard: by sport and market, the record at the opener,
 * the record of the same calls at the close, and how the line moved.
 * @param {Array<object>} calls  graded early_calls rows
 */
export function summarizeEarly(calls = []) {
  const out = {};
  for (const c of calls) {
    if (!['won', 'lost', 'push'].includes(c.status)) continue;
    const gap = Number(c.gap);
    const bucket = EARLY_BUCKETS.find((b) => gap >= b.min) || EARLY_BUCKETS[EARLY_BUCKETS.length - 1];
    for (const key of [bucket.key, ...(gap >= EARLY_MIN_GAP ? ['gap_3_plus'] : [])]) {
      const b = (((out[c.sport] ||= {})[c.market] ||= {})[key] ||= { won: 0, lost: 0, push: 0, closeWon: 0, closeLost: 0, movedFor: 0, movedAgainst: 0, clvSum: 0, clvN: 0 });
      b[c.status] += 1;
      if (c.close_status === 'won') b.closeWon += 1;
      if (c.close_status === 'lost') b.closeLost += 1;
      const clv = c.clv == null ? null : Number(c.clv);
      if (isNum(clv)) {
        b.clvSum += clv; b.clvN += 1;
        if (clv > 0) b.movedFor += 1; else if (clv < 0) b.movedAgainst += 1;
      }
    }
  }
  for (const s of Object.values(out)) for (const m of Object.values(s)) for (const b of Object.values(m)) {
    b.winRate = b.won + b.lost ? Math.round((1000 * b.won) / (b.won + b.lost)) / 1000 : null;
    b.clv = b.clvN ? Math.round((100 * b.clvSum) / b.clvN) / 100 : null;
    delete b.clvSum; delete b.clvN;
  }
  return out;
}
