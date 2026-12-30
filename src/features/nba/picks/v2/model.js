/**
 * The NBA model (nba-picks-v3.4.0). Pure.
 *
 * Until now a spread lean came from each team's season scoring margin and a
 * total from the last week of combined scores. The Dec 30, 2026 audit
 * measured both against true closing lines: margins missed by 10.45 points
 * a game against the market's 10.00, and totals by 15.26 against 13.89.
 *
 * This is the replacement, chosen by replaying every game since 2010 with
 * only what was known the morning of the game (scripts/nba/replay.mjs):
 *
 *   ratings   each team's offence and defence in points a game, fitted to
 *             every game of the last 14 months at once so the schedule is
 *             accounted for. A game counts for less the older it is
 *             (half its weight after about 100 days), last season's games
 *             count 0.7, and a blowout is capped at 25 points.
 *   margin    ratings + home court + rest + who sat out each team's last
 *             game + how hot each team's opponents have shot from three
 *   total     seven parts the ratings total to three parts the combined
 *             score of the two teams' games over the last week (the old
 *             projection), which tested better than either alone
 *
 * It closes about a third of the gap to the closing spread (10.19 to 10.28)
 * and most of the gap on totals (about 14.4). It still does not beat the
 * closing line, so it is the number behind a lean and a projection, never a
 * reason to recommend a bet on its own. Against OPENING totals it has won
 * 53 to 54% at gaps of three points or more (2014 to 2022), which is what
 * the early-number shadow test (api/_lib/lineHistory.js) is checking live.
 *
 * The same pass over the box scores produces the three shadow signals that
 * did hold up against the closing spread (see SHADOW below).
 */

export const MODEL_PARAMS = Object.freeze({
  /** Days for a game's weight to fall to 1/e. */
  tau: 150,
  /** Weight on games from an earlier season. */
  carry: 0.7,
  /** Ridge penalty on each team's offence and defence. */
  ridge: 3,
  /** A margin beyond this many points is treated as this many. */
  marginCap: 25,
  /** How far back games are read, in days. */
  lookbackDays: 420,
  /** Fewer weighted-in games than this and there are no ratings. */
  minGames: 150,
});

/** Margin adjustments, fitted on 2019-2026 (home minus away, in points). */
export const MARGIN_COEF = Object.freeze({
  /** Per day of extra rest, each side capped at four days. */
  restDay: 0.25,
  /** The home team played yesterday. */
  homeBackToBack: -2.2,
  /** The road team played yesterday. */
  awayBackToBack: 2.1,
  /** Per point of 3-point percentage (0.01 = one point) that opponents have shot above the team's season norm, home minus away. */
  oppThreeLuck: 4,
  /** Per game-score point of regulars who sat out the last game, away minus home. */
  missedLast: 0.08,
});

/** With no recent games to blend, the ratings total keeps this share of its distance from the league average. */
export const TOTAL_KEEP = 0.9;
/** total = intercept + ratings x ratings total + recent x last week's combined scores. Fitted on 2019-2026. */
export const TOTAL_BLEND = Object.freeze({ intercept: 5.87, ratings: 0.701, recent: 0.276, minGames: 3, days: 7 });

/**
 * The average combined score of every game either team played in the last week.
 * @param {Array<{ day:number, home:string, away:string, hp:number, ap:number }>} games  finals, any order
 * @returns {number|null} null with fewer than TOTAL_BLEND.minGames games
 */
export function recentCombined(games, home, away, day, cfg = TOTAL_BLEND) {
  let sum = 0, n = 0;
  for (const g of games || []) {
    if (!isNum(g?.day) || g.day >= day || day - g.day > cfg.days) continue;
    if (!isNum(g.hp) || !isNum(g.ap) || !(g.hp > 0) || !(g.ap > 0)) continue;
    if (g.home !== home && g.away !== home && g.home !== away && g.away !== away) continue;
    sum += g.hp + g.ap; n += 1;
  }
  return n >= cfg.minGames ? sum / n : null;
}

/** What makes a player a "regular", and the three shadow signals' bars. */
export const SHADOW = Object.freeze({
  /** A regular: at least this many appearances in the trailing window, averaging this many minutes, seen in the team's last six games. */
  minAppearances: 5,
  minMinutes: 18,
  seenWithinGames: 6,
  window: 10,
  /** Opponent 3-point luck: the gap between the two teams that put a game in the top third (0.03 = three points of percentage). */
  luckGap: 0.034,
  /** Short-handed last game: game-score points of regulars who sat, the top-third gap between the teams. */
  missedGap: 14.8,
});

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const r2 = (v) => Math.round(v * 100) / 100;
const r4 = (v) => Math.round(v * 10000) / 10000;

/** Days since 1970 for a YYYY-MM-DD date. */
export function dayOf(ymd) {
  const t = Date.parse(`${String(ymd).slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(t) ? Math.round(t / 864e5) : null;
}

/** Solve A x = b in place (Gaussian elimination, partial pivoting). A is n x n. */
export function solve(A, b) {
  const n = b.length;
  for (let c = 0; c < n; c += 1) {
    let p = c;
    for (let r = c + 1; r < n; r += 1) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-12) return null;
    if (p !== c) { [A[p], A[c]] = [A[c], A[p]]; [b[p], b[c]] = [b[c], b[p]]; }
    for (let r = c + 1; r < n; r += 1) {
      const f = A[r][c] / A[c][c];
      if (f === 0) continue;
      for (let k = c; k < n; k += 1) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r -= 1) {
    let s = b[r];
    for (let k = r + 1; k < n; k += 1) s -= A[r][k] * x[k];
    x[r] = s / A[r][r];
  }
  return x;
}

/**
 * Offence and defence ratings for every team from the games before `asOfDay`.
 *
 * Each game is two rows: home points = mu + off[home] - def[away] + hca/2,
 * away points = mu + off[away] - def[home] - hca/2 (no hca at a neutral site).
 *
 * @param {Array<{ day:number, season:number, home:string, away:string, hp:number, ap:number, neutral?:boolean }>} games
 * @param {{ asOfDay:number, season:number }} at   ratings for games played on this day, in this season
 * @returns {{ teams:Record<string,{off:number,def:number}>, hca:number, mu:number, games:number }|null}
 */
export function fitRatings(games, { asOfDay, season }, params = MODEL_PARAMS) {
  const rows = [];
  const ids = new Map();
  for (const g of games) {
    if (!isNum(g.day) || g.day >= asOfDay || asOfDay - g.day > params.lookbackDays) continue;
    if (!isNum(g.hp) || !isNum(g.ap) || g.hp <= 0 || g.ap <= 0) continue;
    const w = Math.exp(-(asOfDay - g.day) / params.tau) * (g.season === season ? 1 : params.carry);
    if (w <= 1e-4) continue;
    for (const t of [g.home, g.away]) if (!ids.has(t)) ids.set(t, ids.size);
    rows.push({ g, w });
  }
  if (rows.length < params.minGames) return null;
  const T = ids.size;
  const n = 2 * T + 2;
  const A = Array.from({ length: n }, () => new Array(n).fill(0));
  const b = new Array(n).fill(0);
  const add = (cols, vals, y, w) => {
    for (let i = 0; i < cols.length; i += 1) {
      b[cols[i]] += w * vals[i] * y;
      for (let j = 0; j < cols.length; j += 1) A[cols[i]][cols[j]] += w * vals[i] * vals[j];
    }
  };
  for (const { g, w } of rows) {
    const h = ids.get(g.home), a = ids.get(g.away);
    const m = Math.max(-params.marginCap, Math.min(params.marginCap, g.hp - g.ap));
    const tot = g.hp + g.ap;
    const hc = g.neutral ? 0 : 0.5;
    add([h, T + a, 2 * T, 2 * T + 1], [1, -1, hc, 1], (tot + m) / 2, w);
    add([a, T + h, 2 * T, 2 * T + 1], [1, -1, -hc, 1], (tot - m) / 2, w);
  }
  for (let i = 0; i < 2 * T; i += 1) A[i][i] += params.ridge;
  A[2 * T][2 * T] += 0.01;
  A[2 * T + 1][2 * T + 1] += 1e-6;
  const x = solve(A, b);
  if (!x) return null;
  const teams = {};
  for (const [id, i] of ids) teams[id] = { off: r2(x[i]), def: r2(x[T + i]) };
  return { teams, hca: r2(x[2 * T]), mu: r2(x[2 * T + 1]), games: rows.length };
}

/** Margin (home minus away) and total from the ratings alone. Null when a team is unrated. */
export function ratingsProjection(ratings, home, away, neutral = false) {
  const H = ratings?.teams?.[home], A = ratings?.teams?.[away];
  if (!H || !A) return null;
  const hc = neutral ? 0 : 0.5 * ratings.hca;
  const hp = ratings.mu + H.off - A.def + hc;
  const ap = ratings.mu + A.off - H.def - hc;
  return { margin: hp - ap, total: hp + ap };
}

/** A player's game score (Hollinger's, with all rebounds at the defensive weight). */
export function gameScore(p) {
  const n = (v) => (isNum(v) ? v : 0);
  return n(p.pts) + 0.4 * n(p.fgm) - 0.7 * n(p.fga) - 0.4 * (n(p.fta) - n(p.ftm))
    + 0.315 * n(p.reb) + 0.7 * n(p.ast) + n(p.stl) + 0.7 * n(p.blk) - 0.4 * n(p.pf) - n(p.tov);
}

const mean = (xs) => (xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : 0);

/**
 * Walk a season's box scores in order and keep, for each team, what the
 * signals need. `snapshot(team)` is the state before the team's next game.
 */
export function createTracker(cfg = SHADOW) {
  const T = new Map();
  const team = (id) => {
    if (!T.has(id)) T.set(id, { n: 0, days: [], roster: new Map(), opp3: [], s3: [0, 0], lastDay: null, season: null });
    return T.get(id);
  };
  const regulars = (t) => {
    const out = [];
    for (const [id, v] of t.roster) {
      if (t.n - v.last > cfg.seenWithinGames || v.m.length < cfg.minAppearances) continue;
      const min = mean(v.m);
      if (min < cfg.minMinutes) continue;
      out.push({ id, name: v.name, min, val: mean(v.v), last: v.last });
    }
    return out;
  };
  return {
    /** Before a game: rest, the regulars who sat out the last game, the best player, opponent 3-point luck. */
    snapshot(id, day) {
      const t = team(id);
      const regs = regulars(t);
      const sat = regs.filter((p) => p.last < t.n - 1);
      const top = regs.length ? regs.reduce((a, p) => (p.val > a.val ? p : a)) : null;
      const q = t.opp3;
      const made = q.reduce((s, x) => s + x[0], 0), att = q.reduce((s, x) => s + x[1], 0);
      const oppLuck = q.length >= 5 && t.s3[1] > 200 && att > 0 ? made / att - t.s3[0] / t.s3[1] : null;
      return {
        games: t.n,
        lastDay: t.lastDay,
        rest: isNum(day) && isNum(t.lastDay) ? day - t.lastDay : null,
        regulars: regs.length,
        missedLastVal: r2(sat.reduce((s, p) => s + p.val, 0)),
        missedLastMin: r2(sat.reduce((s, p) => s + p.min, 0)),
        sat: sat.sort((a, b) => b.val - a.val).slice(0, 4).map((p) => ({ id: p.id, name: p.name, val: r2(p.val) })),
        best: top ? { id: top.id, name: top.name, val: r2(top.val), missedLast: top.last < t.n - 1 } : null,
        oppThreeLuck: oppLuck == null ? null : r4(oppLuck),
      };
    },
    /**
     * After a game.
     * @param {object} a
     * @param {string} a.team, a.day, a.season
     * @param {Array<{ id, name, min, ... }>} a.players   who played (minutes > 0), with box score lines
     * @param {{ made:number, att:number }|null} a.oppThrees   the opponent's 3-pointers in this game
     */
    update({ team: id, day, season, players = [], oppThrees = null, noBox = false }) {
      const t = team(id);
      if (t.season !== season) { t.s3 = [0, 0]; t.season = season; }
      // A game with no box score counts for rest only; it must not read as "everyone sat out".
      if (noBox) { t.lastDay = day; return; }
      for (const p of players) {
        if (!(p.min > 0)) continue;
        if (!t.roster.has(p.id)) t.roster.set(p.id, { name: p.name, m: [], v: [], last: -99 });
        const e = t.roster.get(p.id);
        e.name = p.name || e.name;
        e.m.push(p.min); e.v.push(gameScore(p));
        if (e.m.length > cfg.window) { e.m.shift(); e.v.shift(); }
        e.last = t.n;
      }
      if (oppThrees && isNum(oppThrees.made) && isNum(oppThrees.att)) {
        t.opp3.push([oppThrees.made, oppThrees.att]);
        if (t.opp3.length > cfg.window) t.opp3.shift();
        t.s3[0] += oppThrees.made; t.s3[1] += oppThrees.att;
      }
      t.n += 1;
      t.lastDay = day;
    },
    teams: () => [...T.keys()],
  };
}

/**
 * The full projection for one game.
 * @param {object} a
 * @param {object} a.ratings           fitRatings output
 * @param {string} a.home, a.away      team keys in ratings.teams
 * @param {object} [a.homeNote], [a.awayNote]   tracker snapshots ({ rest, missedLastVal, oppThreeLuck })
 * @param {boolean} [a.neutral]
 * @param {number|null} [a.recent]     recentCombined for the two teams
 * @returns {{ margin:number, total:number, parts:object }|null}
 */
export function projectNbaGame({ ratings, home, away, homeNote = null, awayNote = null, neutral = false, recent = null }, coef = MARGIN_COEF) {
  const base = ratingsProjection(ratings, home, away, neutral);
  if (!base) return null;
  const cap = (d) => (isNum(d) ? Math.max(0, Math.min(4, d)) : null);
  const hr = cap(homeNote?.rest), ar = cap(awayNote?.rest);
  const rest = hr != null && ar != null
    ? coef.restDay * (hr - ar) + (homeNote.rest === 1 ? coef.homeBackToBack : 0) + (awayNote.rest === 1 ? coef.awayBackToBack : 0)
    : 0;
  const missed = isNum(homeNote?.missedLastVal) && isNum(awayNote?.missedLastVal)
    ? coef.missedLast * (awayNote.missedLastVal - homeNote.missedLastVal) : 0;
  const luck = isNum(homeNote?.oppThreeLuck) && isNum(awayNote?.oppThreeLuck)
    ? coef.oppThreeLuck * (homeNote.oppThreeLuck - awayNote.oppThreeLuck) : 0;
  const league = 2 * ratings.mu;
  return {
    margin: r2(base.margin + rest + missed + luck),
    total: r2(isNum(recent)
      ? TOTAL_BLEND.intercept + TOTAL_BLEND.ratings * base.total + TOTAL_BLEND.recent * recent
      : league + TOTAL_KEEP * (base.total - league)),
    parts: { ratings: r2(base.margin), rest: r2(rest), missed: r2(missed), luck: r2(luck), ratingsTotal: r2(base.total), recentTotal: isNum(recent) ? r2(recent) : null },
  };
}

/**
 * The shadow signals for one game: which side each one points to against
 * the spread, or null. None of these recommends a pick yet; each is saved
 * with the game's spread call and graded by the calibration job.
 *
 *   star   fade a team whose best player sat out its last game and is
 *          expected back tonight (833-737, 53.1%, against the closing
 *          spread since 2012; the market prices him at full strength)
 *   luck   back the team whose opponents have shot hotter from three over
 *          its last ten games (2,586-2,409, 51.8%; that evens out)
 *   short  fade the team that was more short-handed in its last game
 *          (2,828-2,603, 52.1%)
 *   rest   the rested road team against a home team that played last night
 *          (805-764, 51.3%)
 *   agree  the side two or more of short, luck and rest point to, with none
 *          against (539-446, 54.7%)
 *
 * @param {object} a
 * @param {object} a.homeNote, a.awayNote   tracker snapshots
 * @param {{ home?:boolean, away?:boolean }} [a.bestOut]  is each team's best player out or doubtful tonight (injury report)
 */
export function shadowSignals({ homeNote, awayNote, bestOut = {} }, cfg = SHADOW) {
  const out = { star: null, luck: null, short: null, rest: null, agree: null };
  if (!homeNote || !awayNote) return out;
  const hStar = homeNote.best?.missedLast === true && bestOut.home !== true;
  const aStar = awayNote.best?.missedLast === true && bestOut.away !== true;
  if (hStar !== aStar) out.star = hStar ? 'away' : 'home';
  if (isNum(homeNote.oppThreeLuck) && isNum(awayNote.oppThreeLuck)) {
    const d = homeNote.oppThreeLuck - awayNote.oppThreeLuck;
    if (Math.abs(d) >= cfg.luckGap) out.luck = d > 0 ? 'home' : 'away';
  }
  if (isNum(homeNote.missedLastVal) && isNum(awayNote.missedLastVal)) {
    const d = awayNote.missedLastVal - homeNote.missedLastVal;
    if (Math.abs(d) >= cfg.missedGap) out.short = d > 0 ? 'home' : 'away';
  }
  if (homeNote.rest === 1 && isNum(awayNote.rest) && awayNote.rest !== 1) out.rest = 'away';
  const votes = [out.short, out.luck, out.rest].filter(Boolean);
  const home = votes.filter((v) => v === 'home').length, away = votes.length - home;
  if (home >= 2 && away === 0) out.agree = 'home';
  if (away >= 2 && home === 0) out.agree = 'away';
  return out;
}
