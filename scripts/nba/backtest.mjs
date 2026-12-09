#!/usr/bin/env node
/**
 * NBA picks engine backtest against closing lines.
 *
 *   node scripts/nba/backtest.mjs --download          fetch the odds file into ./tmp/nba-odds
 *   node scripts/nba/backtest.mjs                     print the report
 *   node scripts/nba/backtest.mjs --from 2020         seasons ending 2020 onward only
 *
 * Replays every game, using only games already played, and asks what the
 * live engine's inputs say against the closing spread and total:
 *
 *   - season ratings (shrunk scoring margin per game plus home court, as in
 *     src/features/nba/picks/v2/seasonRatings.js)
 *   - the recent-scoring fair total (combined score of each team's games in
 *     the last 7 days, as in api/_lib/seriesPaceFairTotal.js)
 *   - rest: who played the day before
 *
 * The records it prints are the ones pasted into
 * src/features/nba/picks/v2/outcome.js. Rerun after changing any input.
 *
 * Data: OddsData.sqlite from github.com/kyleskom/NBA-Machine-Learning-Sports-Betting
 * (scores, closing spread and total, days of rest; 2007-08 to Jan 2026).
 * Older tables carry the spread unsigned; the favourite is read from the moneylines.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SEASON_RATINGS, projectHomeMarginFromRatings } from '../../src/features/nba/picks/v2/seasonRatings.js';

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, f) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : f; };
const dir = path.resolve(opt('data', './tmp/nba-odds'));
const file = path.join(dir, 'OddsData.sqlite');
const from = Number(opt('from', 2008));
const URL = 'https://raw.githubusercontent.com/kyleskom/NBA-Machine-Learning-Sports-Betting/master/Data/OddsData.sqlite';

if (flag('download')) {
  fs.mkdirSync(dir, { recursive: true });
  const r = await fetch(URL);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  console.log(`saved ${file}`);
}

const db = new DatabaseSync(file, { readOnly: true });
const tables = [];
for (let y = 2007; y <= 2022; y += 1) tables.push([`odds_${y}-${String(y + 1).slice(2)}_new`, y + 1]);
tables.push(['2023-24', 2024], ['2024-25', 2025], ['odds_2025-26', 2026]);

const num = (v) => { const n = Number(String(v ?? '').trim().replace(/^PK$/i, '0')); return Number.isFinite(n) ? n : null; };
const games = [];
for (const [t, season] of tables) {
  if (season < from) continue;
  for (const r of db.prepare(`select * from "${t}"`).all()) {
    const mlH = num(r.ML_Home), mlA = num(r.ML_Away), spread = num(r.Spread), total = num(r.OU);
    const pts = num(r.Points), wm = num(r.Win_Margin);
    if (mlH == null || mlA == null || spread == null || total == null || pts == null || wm == null) continue;
    const homeFav = mlH < mlA;
    games.push({
      season, date: String(r.Date).slice(0, 10), home: r.Home, away: r.Away,
      mkt: homeFav ? Math.abs(spread) : -Math.abs(spread), // closing line as the home team's expected margin
      total, res: wm, resTotal: pts, hp: (pts + wm) / 2, ap: (pts - wm) / 2,
      restH: num(r.Days_Rest_Home), restA: num(r.Days_Rest_Away),
    });
  }
}
games.sort((a, b) => a.date.localeCompare(b.date));

// ── Replay ──
const rows = [];
const bySeason = new Map();
for (const g of games) { if (!bySeason.has(g.season)) bySeason.set(g.season, []); bySeason.get(g.season).push(g); }
for (const [, list] of bySeason) {
  const team = new Map(); // slug -> { diff, games }
  const log = []; // finished games for the 7-day window
  let i = 0;
  while (i < list.length) {
    const day = list[i].date;
    const todays = [];
    while (i < list.length && list[i].date === day) todays.push(list[i++]);
    const cutoff = new Date(Date.parse(day) - 7 * 864e5).toISOString().slice(0, 10);
    const recent = log.filter((x) => x.date >= cutoff);
    for (const g of todays) {
      const th = team.get(g.home), ta = team.get(g.away);
      const ratingsMargin = th && ta ? projectHomeMarginFromRatings({
        home: { pointDiff: th.diff / th.games, games: th.games },
        away: { pointDiff: ta.diff / ta.games, games: ta.games },
      }) : null;
      const totals = recent.filter((x) => [x.home, x.away].some((t) => t === g.home || t === g.away)).map((x) => x.resTotal);
      rows.push({ ...g, ratingsMargin, recentTotal: totals.length >= 3 ? totals.reduce((a, b) => a + b, 0) / totals.length : null });
    }
    for (const g of todays) {
      for (const [t, d] of [[g.home, g.res], [g.away, -g.res]]) {
        const s = team.get(t) || { diff: 0, games: 0 }; s.diff += d; s.games += 1; team.set(t, s);
      }
      log.push(g);
    }
  }
}

// ── Report ──
const pct = (w, l) => (w + l ? `${((100 * w) / (w + l)).toFixed(1)}%` : '-');
const z = (w, l) => (w + l ? ((w - (w + l) / 2) / Math.sqrt((w + l) / 4)).toFixed(1) : '-');
function ats(list, sideOf) { let w = 0, l = 0; for (const r of list) { const c = sideOf(r) * (r.res - r.mkt); if (c > 0) w += 1; else if (c < 0) l += 1; } return { w, l }; }
function ou(list, sideOf) { let w = 0, l = 0; for (const r of list) { const c = sideOf(r) * (r.resTotal - r.total); if (c > 0) w += 1; else if (c < 0) l += 1; } return { w, l }; }
const show = (x) => `${x.w}-${x.l} (${pct(x.w, x.l)}, z ${z(x.w, x.l)})`;
const halves = [['all', () => true], ['to 2019', (r) => r.season <= 2019], ['2020 on', (r) => r.season >= 2020], ['2023 on', (r) => r.season >= 2023]];
const line = (label, fn) => console.log(`  ${label.padEnd(48)} ${halves.map(([h, f]) => `${h}: ${show(fn(rows.filter(f)))}`).join('   ')}`);

console.log(`\nNBA backtest: ${rows.length} games, seasons ending ${from}-2026, closing lines.`);
console.log(`Home-court and shrink from SEASON_RATINGS (home court ${SEASON_RATINGS.homeCourt}, shrink ${SEASON_RATINGS.shrinkGames} games).\n`);

console.log('Rest (days since last game; 1 = played yesterday)');
const spot = (r) => r.restH === 1 && r.restA >= 2;
line('Road team ATS: home played yesterday, road did not', (l) => ats(l.filter(spot), () => -1));
line('Home team ATS: road played yesterday, home did not', (l) => ats(l.filter((r) => r.restA === 1 && r.restH >= 2), () => 1));
line('Under: both played yesterday', (l) => ou(l.filter((r) => r.restH === 1 && r.restA === 1), () => -1));
line('Under: either played yesterday', (l) => ou(l.filter((r) => r.restH === 1 || r.restA === 1), () => -1));

console.log('\nSeason ratings side against the closing spread, by gap (points)');
for (const [lo, hi] of [[0, 2], [2, 4], [4, 6], [6, 8], [8, 99]]) {
  line(`gap ${lo}-${hi}`, (l) => { const b = l.filter((r) => r.ratingsMargin != null && Math.abs(r.ratingsMargin - r.mkt) >= lo && Math.abs(r.ratingsMargin - r.mkt) < hi); return ats(b, (r) => Math.sign(r.ratingsMargin - r.mkt)); });
}
console.log('\nRecent-scoring fair total against the closing total, by gap (points)');
for (const [lo, hi] of [[0, 3], [3, 6], [6, 10], [10, 99]]) {
  line(`gap ${lo}-${hi}`, (l) => { const b = l.filter((r) => r.recentTotal != null && Math.abs(r.recentTotal - r.total) >= lo && Math.abs(r.recentTotal - r.total) < hi); return ou(b, (r) => Math.sign(r.recentTotal - r.total)); });
}
console.log('\nPlain sides and totals');
line('Over, every game', (l) => ou(l, () => 1));
line('Home dog ATS', (l) => ats(l.filter((r) => r.mkt < 0), () => 1));
line('Dog of 10+ ATS', (l) => ats(l.filter((r) => Math.abs(r.mkt) >= 10), (r) => -Math.sign(r.mkt)));
line('Under, total 230+', (l) => ou(l.filter((r) => r.total >= 230), () => -1));
