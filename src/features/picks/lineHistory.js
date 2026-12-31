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
 * Every early call is graded against the number it was made at and against
 * the close, and the calibration job reports the record by sport, market
 * and gap.
 *
 * Since Dec 30, 2026 the ones at 3+ points are shown on the board as
 * "Early picks" (earlyStatus, earlyPicks): a designation of their own, not
 * a recommended pick, and only while the number holds. The replays lose
 * most of the edge half a point from the opener, so once the line has moved
 * that far toward our side the early pick is marked as gone.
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

/** Points the line can move toward an early call before the early number counts as gone. */
export const EARLY_GONE_AT = 0.5;

/**
 * Markets whose early calls are shown as early picks, by sport (a sport not
 * listed shows every market). The Dec 30, 2026 replay on 2022 to 2026
 * Tuesday numbers (1,377 NFL games): total gaps of 3+ went 146-122 (54.5%),
 * spread gaps of 3+ went 175-185 (48.6%). The 2011 to 2021 spread edge did
 * not hold, so NFL early picks are totals only. Spread calls are still
 * stored and graded.
 */
export const EARLY_MARKETS = { nfl: ['total'] };

/**
 * A higher gap an early pick needs, by sport and market (EARLY_MIN_GAP
 * where none is set). NBA, Dec 31, 2026 replay on 2022 to 2026 game-day
 * 10 AM Eastern numbers (3,119 games): total gaps of 3+ went 774-754
 * (50.7%) and spread gaps of 3+ went 524-501 (51.1%), both under the 52.4%
 * a bet needs. Total gaps of 6+ went 340-288 (54.1%), in line with 710-609
 * (53.8%) at openers from 2011 to 2021-22. The 6 point cutoff was read off
 * the same 2022 to 2026 games, so treat 54% as the top of what to expect.
 */
export const EARLY_GAPS = { nba: { total: 6 } };
/** What a sport shows as early picks: { markets, gaps }, either one null when there is no rule. */
export const earlyRule = (sport) => ({ markets: EARLY_MARKETS[sport] ?? (EARLY_GAPS[sport] ? Object.keys(EARLY_GAPS[sport]) : null), gaps: EARLY_GAPS[sport] ?? null });

/**
 * Where an early call stands against the number on the board now.
 *   open    the opening number, or within reach of it, is still there
 *   better  the line has moved away from our side: a better number than the opener
 *   gone    the line has moved EARLY_GONE_AT or more toward our side
 * @param {{ market:'runline'|'total', side:string, open_line:number }} call   spread numbers are the home line
 * @param {number|null} nowLine
 * @returns {{ state:'open'|'better'|'gone', moved:number|null }}  moved: points toward our side since the opener
 */
export function earlyStatus(call, nowLine) {
  const open = Number(call?.open_line);
  if (!isNum(nowLine) || !isNum(open)) return { state: 'open', moved: null };
  const moved = call.market === 'total'
    ? r1(call.side === 'over' ? nowLine - open : open - nowLine)
    : r1(call.side === 'home' ? open - nowLine : nowLine - open);
  return { state: moved >= EARLY_GONE_AT ? 'gone' : moved < 0 ? 'better' : 'open', moved };
}

const lineText = (v) => (v === 0 ? 'PK' : v > 0 ? `+${v}` : `${v}`);
/** "Under 224.5" or "Celtics -4.5": the call at a number (home line for spreads). */
export function earlyLabel(call, line, names = {}) {
  if (!isNum(line)) return null;
  if (call.market === 'total') return `${call.side === 'over' ? 'Over' : 'Under'} ${line}`;
  const team = call.side === 'home' ? names.home : names.away;
  return `${team || (call.side === 'home' ? 'Home' : 'Away')} ${lineText(call.side === 'home' ? line : -line)}`;
}

/**
 * The early picks for a board: stored early calls at EARLY_MIN_GAP or more
 * on games that have not started, each with where it stands now.
 * @param {Array<object>} calls   early_calls rows
 * @param {Array<object>} games   { gameId, startTime, spreadHome, total, home:{name,slug,abbrev}, away:{...} }
 */
export function earlyPicks(calls = [], games = [], now = Date.now(), markets = null, gaps = null) {
  const byId = new Map(games.map((g) => [String(g.gameId), g]));
  const out = [];
  for (const c of calls) {
    const g = byId.get(String(c.game_id));
    const start = Date.parse(g?.startTime || c.start_time || '');
    if (!g || !Number.isFinite(start) || start <= now) continue;
    const gap = Number(c.gap);
    if (!(gap >= EARLY_MIN_GAP)) continue;
    if (markets && !markets.includes(c.market)) continue;
    if (gaps && gap < (gaps[c.market] ?? EARLY_MIN_GAP)) continue;
    const call = { market: c.market, side: c.side, open_line: Number(c.open_line) };
    const nowLine = c.market === 'total' ? g.total : g.spreadHome;
    const st = earlyStatus(call, isNum(nowLine) ? nowLine : null);
    const names = { home: g.home?.name, away: g.away?.name };
    out.push({
      gameId: String(c.game_id), market: c.market, side: c.side, startTime: g.startTime,
      openLine: call.open_line, nowLine: isNum(nowLine) ? nowLine : null, proj: c.proj == null ? null : Number(c.proj), gap,
      calledAt: c.created_at || null, state: st.state, moved: st.moved,
      label: earlyLabel(call, call.open_line, names), nowLabel: isNum(nowLine) ? earlyLabel(call, nowLine, names) : null,
      home: g.home || null, away: g.away || null,
    });
  }
  // What can still be taken first, the widest gap first, then the ones that are gone.
  const rank = { open: 0, better: 0, gone: 1 };
  return out.sort((a, b) => rank[a.state] - rank[b.state] || b.gap - a.gap || Date.parse(a.startTime) - Date.parse(b.startTime));
}
