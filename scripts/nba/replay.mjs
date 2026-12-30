#!/usr/bin/env node
/**
 * NBA replay against TRUE closing lines.
 *
 *   node scripts/nba/replay.mjs --data DIR [--download] [--from 2012] [--early scripts/odds/data/early_nba.csv]
 *
 * Why this exists: scripts/nba/backtest.mjs reads a history file whose
 * spread and total are OPENING numbers through 2022-23 (they equal the
 * Sportsbook Review archive's opening line 99.9% of the time and its closing
 * line 17%). scripts/nba/data/lines.csv.gz holds both numbers for each game:
 *
 *   closeM / closeT   the closing spread (home favoured = positive) and total:
 *                     Sportsbook Review close 2011-12 to 2021-22, ESPN's
 *                     game-time spread from 2022-23, near-close totals for
 *                     2023-24 and 2024-25
 *   openM / openT     the opening numbers (Sportsbook Review / the history file)
 *
 * Results and box scores come from sportsdataverse's hoopR files (ESPN data).
 * Every projection uses only games played before the game it is for.
 *
 * It prints what src/features/nba/picks/v2/outcome.js and model.js quote:
 * how far each projection misses by against the close, the rest spot, and
 * the shadow signals, by era.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import { fitRatings, createTracker, projectNbaGame, shadowSignals, ratingsProjection, recentCombined, dayOf } from '../../src/features/nba/picks/v2/model.js';
import { SEASON_RATINGS } from '../../src/features/nba/picks/v2/seasonRatings.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASE = 'https://raw.githubusercontent.com/sportsdataverse/hoopR-nba-data/main/nba';
const args = process.argv.slice(2);
const arg = (k, d = null) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const DIR = arg('data', './.nba-replay');
const FROM = Number(arg('from', 2012));
const FIRST = 2010;
const now = new Date();
const LAST = now.getUTCMonth() >= 8 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();

const FILES = (y) => [
  [`schedules/parquet/nba_schedule_${y}.parquet`, `nba_schedule_${y}.parquet`],
  [`team_box/parquet/team_box_${y}.parquet`, `team_box_${y}.parquet`],
  [`player_box/parquet/player_box_${y}.parquet`, `player_box_${y}.parquet`],
];

async function ensure() {
  fs.mkdirSync(DIR, { recursive: true });
  for (let y = FIRST; y <= LAST; y += 1) {
    for (const [remote, local] of FILES(y)) {
      const p = path.join(DIR, local);
      if (fs.existsSync(p) && !(arg('download') && y === LAST)) continue;
      if (!arg('download')) throw new Error(`${p} is missing: run with --download`);
      const r = await fetch(`${BASE}/${remote}`);
      if (!r.ok) throw new Error(`${remote}: ${r.status}`);
      fs.writeFileSync(p, Buffer.from(await r.arrayBuffer()));
    }
  }
}
async function read(file, columns) {
  const buf = fs.readFileSync(path.join(DIR, file));
  return parquetReadObjects({ file: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), compressors, columns });
}
const num = (v) => { const n = typeof v === 'bigint' ? Number(v) : Number(v); return Number.isFinite(n) ? n : null; };
const ymd = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

await ensure();
const games = [];
const box = new Map();      // `${game}|${team}` -> { threes:[made,att], players:[] }
for (let y = FIRST; y <= LAST; y += 1) {
  const sched = await read(`nba_schedule_${y}.parquet`, ['id', 'game_date', 'date', 'season', 'season_type', 'neutral_site', 'home_id', 'away_id', 'home_score', 'away_score', 'status_type_completed', 'home_display_name', 'away_display_name']);
  for (const s of sched) {
    const hp = num(s.home_score), ap = num(s.away_score), st = num(s.season_type);
    const h = num(s.home_id), a = num(s.away_id);
    if (s.status_type_completed !== true || !(st === 2 || st === 3) || !(hp > 0) || !(ap > 0)) continue;
    if (!(h >= 1 && h <= 30 && a >= 1 && a <= 30)) continue;
    const d = s.game_date ? ymd(s.game_date) : new Date(Date.parse(s.date) - 5 * 3600e3).toISOString().slice(0, 10);
    games.push({ id: String(num(s.id)), d, day: dayOf(d), season: num(s.season), home: String(h), away: String(a), hp, ap, neutral: s.neutral_site === true, homeName: s.home_display_name, awayName: s.away_display_name });
  }
  for (const t of await read(`team_box_${y}.parquet`, ['game_id', 'team_id', 'three_point_field_goals_made', 'three_point_field_goals_attempted'])) {
    box.set(`${num(t.game_id)}|${num(t.team_id)}`, { threes: [num(t.three_point_field_goals_made), num(t.three_point_field_goals_attempted)], players: [] });
  }
  for (const p of await read(`player_box_${y}.parquet`, ['game_id', 'team_id', 'athlete_id', 'athlete_display_name', 'minutes', 'points', 'field_goals_made', 'field_goals_attempted', 'free_throws_made', 'free_throws_attempted', 'rebounds', 'assists', 'steals', 'blocks', 'fouls', 'turnovers'])) {
    const min = num(p.minutes);
    if (!(min > 0)) continue;
    const e = box.get(`${num(p.game_id)}|${num(p.team_id)}`);
    if (!e) continue;
    e.players.push({ id: String(num(p.athlete_id)), name: p.athlete_display_name, min, pts: num(p.points), fgm: num(p.field_goals_made), fga: num(p.field_goals_attempted), ftm: num(p.free_throws_made), fta: num(p.free_throws_attempted), reb: num(p.rebounds), ast: num(p.assists), stl: num(p.steals), blk: num(p.blocks), pf: num(p.fouls), tov: num(p.turnovers) });
  }
}
const seen = new Set();
const G = games.filter((g) => (seen.has(g.id) ? false : seen.add(g.id))).sort((a, b) => a.day - b.day || a.id.localeCompare(b.id));

const lines = new Map();
const csv = zlib.gunzipSync(fs.readFileSync(path.join(HERE, 'data', 'lines.csv.gz'))).toString('utf8').trim().split('\n');
const head = csv[0].split(',');
for (const row of csv.slice(1)) {
  const c = row.split(',');
  const o = {};
  head.forEach((k, i) => { o[k] = c[i] === '' ? null : Number(c[i]); });
  lines.set(String(Math.round(o.game_id)), o);
}

// ── walk forward ──
const tracker = createTracker();
const season = new Map();    // `${season}|${team}` -> { g, diff }
const out = [];
let ratings = null, ratedDay = null, lo = 0;
for (let gi = 0; gi < G.length; gi += 1) {
  const g = G[gi];
  while (G[lo].day < g.day - 8) lo += 1;
  const recent = recentCombined(G.slice(lo, gi), g.home, g.away, g.day);
  if (g.day !== ratedDay) { ratings = fitRatings(G, { asOfDay: g.day, season: g.season }); ratedDay = g.day; }
  const hn = tracker.snapshot(g.home, g.day), an = tracker.snapshot(g.away, g.day);
  const hb = box.get(`${g.id}|${g.home}`), ab = box.get(`${g.id}|${g.away}`);
  const played = (b, id) => !!b && b.players.some((p) => p.id === id);
  const bestOut = {
    home: hn.best && hb?.players.length ? !played(hb, hn.best.id) : undefined,
    away: an.best && ab?.players.length ? !played(ab, an.best.id) : undefined,
  };
  const sh = season.get(`${g.season}|${g.home}`), sa = season.get(`${g.season}|${g.away}`);
  const shr = (s) => (s && s.g >= SEASON_RATINGS.minGames ? (s.diff / s.g) * (s.g / (s.g + SEASON_RATINGS.shrinkGames)) : null);
  const live = shr(sh) != null && shr(sa) != null ? shr(sh) - shr(sa) + (g.neutral ? 0 : SEASON_RATINGS.homeCourt) : null;
  const base = ratings ? ratingsProjection(ratings, g.home, g.away, g.neutral) : null;
  const full = ratings ? projectNbaGame({ ratings, home: g.home, away: g.away, homeNote: hn, awayNote: an, neutral: g.neutral, recent }) : null;
  const sig = shadowSignals({ homeNote: hn, awayNote: an, bestOut: { home: bestOut.home === true, away: bestOut.away === true } });
  // The star signal needs him to have actually played tonight in a replay.
  const hStar = hn.best?.missedLast === true && bestOut.home === false;
  const aStar = an.best?.missedLast === true && bestOut.away === false;
  sig.star = hStar !== aStar ? (hStar ? 'away' : 'home') : null;
  out.push({ g, l: lines.get(g.id) || {}, live, base, full, sig, hn, an, recent });
  for (const [team, b, ob] of [[g.home, hb, ab], [g.away, ab, hb]]) {
    tracker.update({ team, day: g.day, season: g.season, players: b?.players || [], oppThrees: ob ? { made: ob.threes[0], att: ob.threes[1] } : null });
  }
  for (const [team, pf, pa] of [[g.home, g.hp, g.ap], [g.away, g.ap, g.hp]]) {
    const k = `${g.season}|${team}`;
    const s = season.get(k) || { g: 0, diff: 0 };
    s.g += 1; s.diff += pf - pa; season.set(k, s);
  }
}

// ── report ──
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const ERAS = [['2012-15', 2012, 2015], ['2016-19', 2016, 2019], ['2020-23', 2020, 2023], ['2024 on', 2024, 2099]];
const rec = (rows, sideOf, market = 'M') => {
  let w = 0, l = 0;
  for (const r of rows) {
    const line = market === 'M' ? r.l.closeM : r.l.closeT;
    const side = sideOf(r);
    if (!isNum(line) || !side) continue;
    const res = market === 'M' ? (r.g.hp - r.g.ap) - line : (r.g.hp + r.g.ap) - line;
    if (res === 0) continue;
    const win = market === 'M' ? (side === 'home') === (res > 0) : (side === 'over') === (res > 0);
    if (win) w += 1; else l += 1;
  }
  const n = w + l;
  return `${w}-${l}${n ? ` (${((100 * w) / n).toFixed(1)}%)` : ''}`;
};
const byEra = (rows, sideOf, market) => ERAS.map(([n, a, b]) => `${n} ${rec(rows.filter((r) => r.g.season >= a && r.g.season <= b), sideOf, market)}`).join(' | ');
const R = out.filter((r) => r.g.season >= FROM);
const mae = (rows, f) => { const v = rows.map(f).filter(isNum); return v.length ? (v.reduce((s, x) => s + Math.abs(x), 0) / v.length).toFixed(2) : 'n/a'; };

const M = R.filter((r) => isNum(r.l.closeM) && isNum(r.live) && r.full);
console.log(`\nGames ${G.length} (${G[0].d} to ${G[G.length - 1].d}); with a closing spread and every projection: ${M.length}`);
console.log(`MARGIN miss  close ${mae(M, (r) => r.g.hp - r.g.ap - r.l.closeM)} | live season ratings ${mae(M, (r) => r.g.hp - r.g.ap - r.live)} | new ratings ${mae(M, (r) => r.g.hp - r.g.ap - r.base.margin)} | new ratings + rest, missed-last, 3pt luck ${mae(M, (r) => r.g.hp - r.g.ap - r.full.margin)}`);
const T = R.filter((r) => isNum(r.l.closeT) && r.full);
console.log(`TOTAL miss   close ${mae(T, (r) => r.g.hp + r.g.ap - r.l.closeT)} | ratings total ${mae(T, (r) => r.g.hp + r.g.ap - r.base.total)} | last 7 days (the old projection) ${mae(T.filter((r) => isNum(r.recent)), (r) => r.g.hp + r.g.ap - r.recent)} | blend ${mae(T, (r) => r.g.hp + r.g.ap - r.full.total)}   (${T.length} games)`);

console.log('\nSIDES against the closing spread, by the gap between the model and the line');
for (const [lo, hi] of [[0, 2], [2, 4], [4, 6], [6, 99]]) {
  const side = (r) => { if (!r.full || !isNum(r.l.closeM)) return null; const gp = r.full.margin - r.l.closeM; return Math.abs(gp) >= lo && Math.abs(gp) < hi ? (gp > 0 ? 'home' : 'away') : null; };
  console.log(`  gap ${lo}-${hi === 99 ? '+' : hi}  ${rec(R, side).padEnd(24)} ${byEra(R, side)}`);
}
console.log('TOTALS against the closing total, by gap');
for (const [lo, hi] of [[0, 2], [2, 4], [4, 6], [6, 99]]) {
  const side = (r) => { if (!r.full || !isNum(r.l.closeT)) return null; const gp = r.full.total - r.l.closeT; return Math.abs(gp) >= lo && Math.abs(gp) < hi ? (gp > 0 ? 'over' : 'under') : null; };
  console.log(`  gap ${lo}-${hi === 99 ? '+' : hi}  ${rec(R, side, 'T').padEnd(24)} ${byEra(R, side, 'T')}`);
}
console.log('\nSIGNALS against the closing spread');
for (const [name, key] of [['rest spot (rested road team)', 'rest'], ['returning star (fade)', 'star'], ['opponent 3pt luck', 'luck'], ['short-handed last game (fade)', 'short'], ['two or more agree', 'agree']]) {
  console.log(`  ${name.padEnd(32)} ${rec(R, (r) => r.sig[key]).padEnd(24)} ${byEra(R, (r) => r.sig[key])}`);
}
const openRec = (rows, sideOf, market, shade = 0) => {
  let w = 0, l = 0;
  for (const r of rows) {
    const open = market === 'M' ? r.l.openM : r.l.openT;
    const side = sideOf(r);
    if (!isNum(open) || !side) continue;
    const sgn = market === 'M' ? (side === 'home' ? 1 : -1) : (side === 'over' ? 1 : -1);
    const res = ((market === 'M' ? r.g.hp - r.g.ap : r.g.hp + r.g.ap) - open) * sgn - shade;
    if (res === 0) continue;
    if (res > 0) w += 1; else l += 1;
  }
  const n = w + l;
  return `${w}-${l}${n ? ` (${((100 * w) / n).toFixed(1)}%)` : ''}`;
};
const O = R.filter((r) => isNum(r.l.openT) && isNum(r.l.closeT) && r.g.season <= 2022);
console.log(`\nEARLY NUMBERS (${O.length} games with an opening and a closing line, to 2021-22)`);
for (const min of [2, 3, 4, 6]) {
  const tSide = (r) => { if (!r.full) return null; const gp = r.full.total - r.l.openT; return Math.abs(gp) >= min ? (gp > 0 ? 'over' : 'under') : null; };
  const mSide = (r) => { if (!r.full || !isNum(r.l.openM)) return null; const gp = r.full.margin - r.l.openM; return Math.abs(gp) >= min ? (gp > 0 ? 'home' : 'away') : null; };
  console.log(`  total gap ${min}+ at the opener ${openRec(O, tSide, 'T')} | half a point worse ${openRec(O, tSide, 'T', 0.5)} | same picks at the close ${rec(O, tSide, 'T')}`);
  console.log(`  spread gap ${min}+ at the opener ${openRec(O, mSide, 'M')} | same picks at the close ${rec(O, mSide, 'M')}`);
}

// ── early numbers bought from The Odds API (scripts/odds/early-lines.mjs) ──
if (typeof arg('early') === 'string') {
  const { readEarly, findEarly, earlyRecord, recText } = await import('../odds/early.mjs');
  const early = readEarly(arg('early'));
  const E = R.filter((r) => r.full).map((r) => ({ r, e: findEarly(early, r.g.d, r.g.homeName, r.g.awayName) })).filter((x) => x.e);
  console.log(`\nEARLY NUMBERS, 10 AM Eastern on game day (${E.length} games matched from ${arg('early')})`);
  for (const min of [2, 3, 4, 6]) {
    const T = earlyRecord(E.filter((x) => isNum(x.e.total)).map((x) => ({ proj: x.r.full.total, early: x.e.total, close: x.r.l.closeT, actual: x.r.g.hp + x.r.g.ap })), min, 0.5);
    // Spread numbers are home lines (-4.5 = home lays 4.5); the home margin they imply is the negative.
    const M = earlyRecord(E.filter((x) => isNum(x.e.spreadHome)).map((x) => ({ proj: x.r.full.margin, early: -x.e.spreadHome, close: x.r.l.closeM, actual: x.r.g.hp - x.r.g.ap })), min, 0.5);
    console.log(`  total gap ${min}+   early ${recText(T.early)} | half a point worse ${recText(T.shaded)} | same picks at the close ${recText(T.close)} | line moved our way ${T.movedFor}, against ${T.movedAgainst}`);
    console.log(`  spread gap ${min}+  early ${recText(M.early)} | half a point worse ${recText(M.shaded)} | same picks at the close ${recText(M.close)} | line moved our way ${M.movedFor}, against ${M.movedAgainst}`);
  }
}
