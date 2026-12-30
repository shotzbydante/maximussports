#!/usr/bin/env node
/**
 * NCAAM ratings backtest against closing spreads.
 *
 *   node scripts/ncaam/backtest.mjs --games ./tmp/ncaam_games.csv
 *   node scripts/ncaam/backtest.mjs --games ./tmp/ncaam_games.csv --prior
 *
 * --prior replays the ratings the engine has used since v2.3.0: each season starts from the one
 * before (winModel.js), so the file should hold every season in order, lined or not.
 * --homeOnly leaves neutral floors out (the ESPN archive's favorite is unreliable there).
 *
 * Replays every day of each season in the file, rating teams only on games
 * already played (the same buildRatings/projectGame the live engine uses),
 * and asks: when the ratings disagree with the closing spread, who covers?
 *
 * Input CSV columns: season,date,home,away,homeScore,awayScore,neutral,mktMargin
 * where mktMargin is the closing line as the home team's expected margin
 * (home -4.5 is 4.5). Rows without mktMargin still feed the ratings.
 * The Dec 2026 file was built from sportsdataverse ESPN play-by-play
 * (`game_spread`, seasons 2021-22 and 2022-23; later seasons carry no line).
 */
import fs from 'node:fs';
import { buildRatings, projectGame } from '../../src/features/ncaam/picks/ratings.js';
import { WIN_RATING_PARAMS } from '../../src/features/ncaam/picks/winModel.js';

const args = process.argv.slice(2);
const opt = (n, f) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : f; };
const file = opt('games', './tmp/ncaam_games.csv');
const out = opt('out', null);
const carry = args.includes('--prior');
const homeOnly = args.includes('--homeOnly');

const lines = fs.readFileSync(file, 'utf8').trim().split('\n');
const head = lines[0].split(',');
const rows = lines.slice(1).map((l) => {
  const v = l.split(','); const o = {};
  head.forEach((h, i) => { o[h] = v[i]; });
  return {
    season: +o.season, date: o.date, home: o.home, away: o.away,
    homeScore: +o.homeScore, awayScore: +o.awayScore, neutral: o.neutral === '1' || o.neutral === 'True',
    mkt: o.mktMargin === '' || o.mktMargin == null ? null : +o.mktMargin,
  };
});

const results = [];
let prior = null;
const seasons = [...new Set(rows.map((r) => r.season))].sort();
for (const s of seasons) {
  const games = rows.filter((r) => r.season === s).sort((a, b) => a.date.localeCompare(b.date));
  const days = [...new Set(games.map((g) => g.date))];
  for (const day of days) {
    const past = games.filter((g) => g.date < day);
    if (past.length < 200) continue;
    const ratings = carry ? buildRatings(past, WIN_RATING_PARAMS, prior) : buildRatings(past);
    for (const g of games.filter((x) => x.date === day && x.mkt != null && !(homeOnly && x.neutral))) {
      const p = projectGame(g, ratings);
      if (!p) continue;
      results.push({ season: s, date: day, mkt: g.mkt, proj: p.margin, total: p.total, sample: p.sample,
        res: g.homeScore - g.awayScore, resTotal: g.homeScore + g.awayScore, neutral: g.neutral,
        hr: ratings.teams[g.home]?.rating, ar: ratings.teams[g.away]?.rating });
    }
  }
  if (carry) {
    const fin = buildRatings(games, WIN_RATING_PARAMS, prior);
    prior = Object.fromEntries(Object.entries(fin.teams).filter(([, t]) => t.games >= 15).map(([k, t]) => [k, { off: t.off, def: t.def }]));
  }
}
if (out) fs.writeFileSync(out, JSON.stringify(results));

const pct = (w, l) => (w + l ? ((100 * w) / (w + l)).toFixed(1) : '-');
function record(list, sideOf) {
  let w = 0, l = 0;
  for (const r of list) { const c = sideOf(r) * (r.res - r.mkt); if (c > 0) w += 1; else if (c < 0) l += 1; }
  return { w, l };
}
function slope(xs, ys) {
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let sxy = 0, sxx = 0; xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; });
  return { slope: sxy / sxx, intercept: my - (sxy / sxx) * mx };
}
const fit = slope(results.map((r) => r.mkt), results.map((r) => r.proj));
console.log(`\nNCAAM ratings vs closing spreads: ${results.length} games, seasons ${seasons.join(', ')}`);
console.log(`Ratings as a function of the line: proj = ${fit.intercept.toFixed(2)} + ${fit.slope.toFixed(3)} x line`);
const w = slope(results.map((r) => r.proj - r.mkt), results.map((r) => r.res - r.mkt));
console.log(`Weight (share of the ratings' disagreement that shows up in results): ${w.slope.toFixed(3)}`);
const mae = (k) => results.reduce((a, r) => a + Math.abs(r.res - r[k]), 0) / results.length;
console.log(`MAE ratings ${mae('proj').toFixed(2)}, close ${mae('mkt').toFixed(2)}`);

for (const [label, gapOf] of [
  ['raw gap', (r) => r.proj - r.mkt],
  ['rescaled gap', (r) => (r.proj - fit.intercept) / fit.slope - r.mkt],
]) {
  console.log(`\nSide the ratings favour, by ${label} (whole sample / first half of season Nov-Dec / Jan on)`);
  for (const [lo, hi] of [[0, 2], [2, 4], [4, 6], [6, 8], [8, 10], [10, 99]]) {
    const b = results.filter((r) => Math.abs(gapOf(r)) >= lo && Math.abs(gapOf(r)) < hi);
    const sideOf = (r) => Math.sign(gapOf(r));
    const all = record(b, sideOf);
    const early = record(b.filter((r) => /-(11|12)-/.test(r.date)), sideOf);
    const late = record(b.filter((r) => !/-(11|12)-/.test(r.date)), sideOf);
    const fav = record(b.filter((r) => Math.sign(gapOf(r)) === Math.sign(r.mkt)), sideOf);
    const dog = record(b.filter((r) => Math.sign(gapOf(r)) !== Math.sign(r.mkt)), sideOf);
    console.log(`  ${String(lo).padStart(2)}-${String(hi).padEnd(2)}  ${all.w}-${all.l} (${pct(all.w, all.l)}%)   Nov-Dec ${early.w}-${early.l} (${pct(early.w, early.l)}%)   Jan+ ${late.w}-${late.l} (${pct(late.w, late.l)}%)   on fav ${fav.w}-${fav.l}  on dog ${dog.w}-${dog.l}`);
  }
}
