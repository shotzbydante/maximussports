/**
 * Box score signals for college spreads (shadow test). Pure.
 *
 * The Dec 30, 2026 audit tested 124 ideas against 72,829 closing
 * spreads. None is big alone. Together, a handful that describe how a
 * team's last games were unusual do beat the close:
 *
 *   luck      3-point shooting, its own and its opponents', over the last ten
 *             games against a normal rate: it does not last, the line half
 *             believes it
 *   ft        the same for free throws
 *   star      the leading scorer missed the last game. The line overrates
 *             what comes next, whether or not that player is back
 *   outPts    points a game of the regulars who missed the last game
 *   lastMar   the last margin
 *   b2b       played yesterday
 *   gap       our ratings against the line, capped at 8 points
 *
 * Each is home minus away; `boxEdge` turns them into points on the home
 * side of the spread. The weights below are fitted by
 * `node scripts/ncaam/boxBacktest.mjs`, which also replays every season
 * with weights fitted only on the seasons before it. BOX_RECORD holds what
 * that replay printed.
 *
 * Shadow only: written on every game that clears EDGE_MIN as a graded lean
 * under the signal `ncaam_box`, never as a recommended pick, until its live
 * record says otherwise.
 */

import { solve } from '../../nba/picks/v2/model.js';

export const BOX_PARAMS = Object.freeze({
  /** Games the shooting-luck window covers, and the fewest it needs. */
  window: 10,
  minGames: 5,
  /** Normal rates the luck is measured against. */
  threeRate: 0.342,
  ftRate: 0.715,
  /** Who counts as a regular: over the eight games before the last one. */
  rosterGames: 8,
  regularMinutes: 24,
  regularShare: 0.6,
  marginCap: 30,
  gapCap: 8,
});

export const BOX_FEATURES = Object.freeze(['luck', 'ft', 'star', 'outPts', 'lastMar', 'b2b', 'gap']);

/** Points on the home side per unit of each feature, and the average each is measured from. */
export const BOX_COEF = Object.freeze({
  luck: 0.0586, ft: 0.0542, star: -0.4905, outPts: -0.0375, lastMar: 0.0101, b2b: -0.8812, gap: 0.083,
});
export const BOX_MEAN = Object.freeze({
  luck: -0.1675, ft: -0.0173, star: -0.0005, outPts: -0.0249, lastMar: -0.2724, b2b: -0.02, gap: -0.3995,
});

/**
 * Calls of EDGE_MIN or more in the replay, against the closing spread, weights from earlier seasons
 * only. All of 2015-16 on, and the last four seasons, which are weaker. Neutral floors 233-230.
 */
export const BOX_RECORD = Object.freeze({
  all: Object.freeze({ won: 1694, lost: 1405 }),
  recent: Object.freeze({ won: 575, lost: 508 }),
});

/** Points the signals have to add up to before a side is called. */
export const EDGE_MIN = 1;

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const clip = (v, c) => Math.max(-c, Math.min(c, v));
const r2 = (v) => Math.round(v * 100) / 100;
const sum = (xs) => xs.reduce((s, v) => s + v, 0);

/**
 * Walk one season's games in date order and keep what the signals need.
 * A team's note is its state before its next game.
 */
export function createBoxTracker(cfg = BOX_PARAMS) {
  const T = new Map();
  const team = (id) => {
    if (!T.has(id)) T.set(id, []);
    return T.get(id);
  };
  return {
    /**
     * @param {object} a
     * @param {string} a.team
     * @param {number} a.day      days since 1970
     * @param {number} a.margin   final margin from this team's side
     * @param {{ tpm, tpa, ftm, fta }|null} a.own   this team's shooting
     * @param {{ tpm, tpa, ftm, fta }|null} a.opp   the opponent's
     * @param {Array<{ id:string, name?:string, min:number, pts:number }>} a.players  who played
     */
    update({ team: id, day, margin, own = null, opp = null, players = [] }) {
      const list = team(id);
      list.push({ day, margin, own, opp, players: new Map(players.filter((p) => p.min > 0).map((p) => [p.id, p])) });
      if (list.length > cfg.window) list.shift();
      list.n = (list.n || 0) + 1;
    },
    /** Null until the team has enough games, or when its last game has no box score. */
    note(id) {
      const list = T.get(id);
      if (!list || (list.n || 0) < cfg.minGames) return null;
      const last = list[list.length - 1];
      if (!last.players.size) return null;
      const shot = list.filter((g) => g.own && g.opp && isNum(g.own.tpa) && isNum(g.opp.tpa));
      if (shot.length < 3) return null;
      // Points a game above a normal rate from three, and from the line.
      const over = (side, made, att, rate, pts) => (pts * sum(shot.map((g) => (g[side][made] || 0) - rate * (g[side][att] || 0)))) / cfg.window;
      const before = list.slice(0, -1).slice(-cfg.rosterGames);
      const seen = new Map();
      for (const g of before) {
        for (const p of g.players.values()) {
          const e = seen.get(p.id) || { id: p.id, name: p.name || null, n: 0, min: 0, pts: 0 };
          e.n += 1; e.min += p.min; e.pts += p.pts || 0; e.name = p.name || e.name;
          seen.set(p.id, e);
        }
      }
      const regulars = [...seen.values()]
        .filter((e) => e.n >= Math.max(2, cfg.regularShare * before.length) && e.min / e.n >= cfg.regularMinutes)
        .map((e) => ({ id: e.id, name: e.name, ppg: e.pts / e.n }));
      if (regulars.length < 2) return null;
      const top = regulars.reduce((a, p) => (p.ppg > a.ppg ? p : a));
      const out = regulars.filter((p) => !last.players.has(p.id));
      return {
        games: list.n, lastDay: last.day,
        luck: r2(over('opp', 'tpm', 'tpa', cfg.threeRate, 3) - over('own', 'tpm', 'tpa', cfg.threeRate, 3)),
        ft: r2(over('opp', 'ftm', 'fta', cfg.ftRate, 1) - over('own', 'ftm', 'fta', cfg.ftRate, 1)),
        star: out.some((p) => p.id === top.id) ? 1 : 0,
        outPts: r2(sum(out.map((p) => p.ppg))),
        lastMar: clip(last.margin, cfg.marginCap),
        out: out.sort((a, b) => b.ppg - a.ppg).slice(0, 3).map((p) => ({ name: p.name, ppg: r2(p.ppg) })),
      };
    },
    teams: () => [...T.keys()],
  };
}

/**
 * The features for one game, home minus away. Null when either team has no note.
 * @param {object} a
 * @param {object|null} a.home, a.away   notes from the tracker
 * @param {number} a.day                 day of the game (days since 1970, Eastern)
 * @param {number} a.projMargin          ratings margin, home minus away
 * @param {number} a.spreadHome          home line (-4.5 = home lays 4.5)
 */
export function boxFeatures({ home, away, day, projMargin, spreadHome }, cfg = BOX_PARAMS) {
  if (!home || !away || !isNum(projMargin) || !isNum(spreadHome)) return null;
  return {
    luck: home.luck - away.luck,
    ft: home.ft - away.ft,
    star: home.star - away.star,
    outPts: home.outPts - away.outPts,
    lastMar: home.lastMar - away.lastMar,
    b2b: (day - home.lastDay === 1 ? 1 : 0) - (day - away.lastDay === 1 ? 1 : 0),
    gap: clip(projMargin + spreadHome, cfg.gapCap),
  };
}

/** Points the signals add to the home side of the spread; negative favours the road team. */
export function edgeOf(f, coef = BOX_COEF, mean = BOX_MEAN) {
  if (!f) return null;
  return sum(BOX_FEATURES.map((k) => coef[k] * (f[k] - mean[k])));
}

/**
 * The shadow call for one game.
 * @returns {{ side:'home'|'away', pts:number, call:boolean, reasons:string[] }|null}
 */
export function boxEdge(game, { coef = BOX_COEF, mean = BOX_MEAN, min = EDGE_MIN } = {}) {
  const f = boxFeatures(game);
  const pts = edgeOf(f, coef, mean);
  if (!isNum(pts) || pts === 0) return null;
  const side = pts > 0 ? 'home' : 'away';
  const parts = BOX_FEATURES.map((k) => ({ k, v: coef[k] * (f[k] - mean[k]) * Math.sign(pts) }))
    .filter((x) => x.v >= 0.2).sort((a, b) => b.v - a.v);
  return { side, pts: r2(Math.abs(pts)), call: Math.abs(pts) >= min, reasons: parts.slice(0, 3).map((x) => x.k) };
}

/**
 * Fit the weights by ridge regression on standardised features. Used by the backtest.
 * @param {Array<{ f:object, y:number }>} rows  y: result against the spread, home side
 */
export function fitBox(rows, { ridge = 300, cap = 30, features = BOX_FEATURES } = {}) {
  const n = rows.length;
  const mean = {}, sd = {}, coef = {};
  for (const k of BOX_FEATURES) { mean[k] = 0; coef[k] = 0; }
  for (const k of features) {
    mean[k] = sum(rows.map((r) => r.f[k])) / n;
    sd[k] = Math.sqrt(sum(rows.map((r) => (r.f[k] - mean[k]) ** 2)) / n) || 1;
  }
  const yBar = sum(rows.map((r) => clip(r.y, cap))) / n;
  const p = features.length;
  const A = Array.from({ length: p }, (_, i) => Array.from({ length: p }, (_u, j) => (i === j ? ridge : 0)));
  const b = new Array(p).fill(0);
  for (const r of rows) {
    const x = features.map((k) => (r.f[k] - mean[k]) / sd[k]);
    const y = clip(r.y, cap) - yBar;
    for (let i = 0; i < p; i += 1) { b[i] += x[i] * y; for (let j = 0; j < p; j += 1) A[i][j] += x[i] * x[j]; }
  }
  const w = solve(A, b);
  features.forEach((k, i) => { coef[k] = w ? w[i] / sd[k] : 0; });
  return { coef, mean, n };
}
