#!/usr/bin/env node
/**
 * Box score signals, replayed on every season with only what was known the
 * morning of each game, against closing spreads. The code is the live code:
 * the tracker and weights in src/features/ncaam/picks/boxSignals.js, the
 * loader in api/_lib/ncaamBox.js, the ratings with last season carried in.
 *
 *   node scripts/ncaam/boxBacktest.mjs --data DIR --lines lines.csv [--download] [--from 2012]
 *
 * DIR holds the hoopR parquet files (mbb_schedule_Y, team_box_Y, player_box_Y);
 * --download fetches the ones that are missing. lines.csv columns:
 * game_id,spread_home,total,bad,two,morning_home
 *   bad  1 when two sources put the close more than a point apart (left out)
 *   two  1 when two sources agree within a point
 * Each season is scored with weights fitted on the seasons before it. The
 * last lines print the weights fitted on everything before the current
 * season, which are the ones in boxSignals.js, and how far the ratings
 * total has run from results.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import { reduceBox, trackGame, SCHEDULE_COLUMNS, TEAM_COLUMNS, PLAYER_COLUMNS } from '../../api/_lib/ncaamBox.js';
import { createBoxTracker, boxFeatures, fitBox, edgeOf, BOX_FEATURES } from '../../src/features/ncaam/picks/boxSignals.js';
import { buildRatings } from '../../src/features/ncaam/picks/ratings.js';
import { WIN_RATING_PARAMS, winProjection } from '../../src/features/ncaam/picks/winModel.js';

const num = (s) => (s === '' || s == null ? null : Number(s));
const KINDS = [['schedules', 'mbb_schedule', SCHEDULE_COLUMNS], ['team_box', 'team_box', TEAM_COLUMNS], ['player_box', 'player_box', PLAYER_COLUMNS]];

async function load(dir, y, kinds) {
  const out = [];
  for (const [, name, columns] of kinds) {
    const b = fs.readFileSync(path.join(dir, `${name}_${y}.parquet`));
    out.push(await parquetReadObjects({ file: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), compressors, columns }));
  }
  return out;
}
const asResult = (g) => ({ home: g.home, away: g.away, homeScore: g.hp, awayScore: g.ap, neutral: g.neutral });

if (!isMainThread) {
  const { dir, y, prior, lines } = workerData;
  const [schedules, teamBox, playerBox] = await load(dir, y, KINDS);
  const { games, box } = reduceBox({ schedules, teamBox, playerBox });
  const tracker = createBoxTracker();
  const rows = [];
  for (let i = 0; i < games.length;) {
    let j = i;
    while (j < games.length && games[j].day === games[i].day) j += 1;
    const lined = games.slice(i, j).filter((g) => lines[g.id]);
    if (lined.length && i > 0) {
      const ratings = buildRatings(games.slice(0, i).map(asResult), WIN_RATING_PARAMS, prior);
      for (const g of lined) {
        const [sp, tot, bad, two, am] = lines[g.id];
        const p = winProjection({ home: g.home, away: g.away, neutral: g.neutral }, ratings, prior);
        if (!p) continue;
        const f = boxFeatures({ home: tracker.note(g.home), away: tracker.note(g.away), day: g.day, projMargin: p.margin, spreadHome: sp });
        const fm = am == null ? null : boxFeatures({ home: tracker.note(g.home), away: tracker.note(g.away), day: g.day, projMargin: p.margin, spreadHome: am });
        rows.push({ y, d: g.d, f, fm, sp, am, bad, two, neutral: g.neutral, res: g.hp - g.ap, pm: p.margin, pt: p.total, tot, pts: g.hp + g.ap });
      }
    }
    for (const g of games.slice(i, j)) trackGame(tracker, g, box);
    i = j;
  }
  parentPort.postMessage(rows);
} else {
  const args = process.argv.slice(2);
  const opt = (n, f) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : f; };
  const dir = opt('data', './tmp/mbb');
  const from = +opt('from', 2012), to = +opt('to', 2027), scoreFrom = +opt('scoreFrom', 2016);
  const seasons = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  if (args.includes('--download')) {
    fs.mkdirSync(dir, { recursive: true });
    for (const y of seasons) for (const [folder, name] of KINDS) {
      const file = path.join(dir, `${name}_${y}.parquet`);
      if (fs.existsSync(file)) continue;
      const r = await fetch(`https://raw.githubusercontent.com/sportsdataverse/hoopR-mbb-data/main/mbb/${folder}/parquet/${name}_${y}.parquet`);
      if (!r.ok) throw new Error(`${r.status} ${file}`);
      fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
    }
  }
  const lines = {};
  for (const l of fs.readFileSync(opt('lines', './tmp/ncaam_lines.csv'), 'utf8').trim().split('\n').slice(1)) {
    const [id, sp, tot, bad, two, am] = l.split(',').map(num);
    if (sp != null) lines[String(id)] = [sp, tot, bad, two, am];
  }
  // Each season starts from where the last one ended.
  const priors = {};
  let prior = null;
  for (const y of seasons) {
    priors[y] = prior;
    const [schedules] = await load(dir, y, KINDS.slice(0, 1));
    const fin = buildRatings(reduceBox({ schedules }).games.map(asResult), WIN_RATING_PARAMS, prior);
    prior = Object.fromEntries(Object.entries(fin.teams).filter(([, t]) => t.games >= 15).map(([k, t]) => [k, { off: t.off, def: t.def }]));
  }
  const all = [];
  const queue = [...seasons];
  await Promise.all(Array.from({ length: +opt('threads', 4) }, async () => {
    while (queue.length) {
      const y = queue.shift();
      all.push(...await new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { dir, y, prior: priors[y], lines } }); w.on('message', ok); w.on('error', no); }));
    }
  }));
  if (opt('dump', null)) fs.writeFileSync(opt('dump'), JSON.stringify(all));

  const usable = all.filter((r) => r.f && !r.bad);
  for (const r of usable) r.ats = r.res + r.sp;
  const rec = (rows, key = 'pred', line = 'sp') => {
    let w = 0, l = 0;
    for (const r of rows) { const v = (r.res + r[line]) * Math.sign(r[key]); if (v > 0) w += 1; else if (v < 0) l += 1; }
    const n = w + l || 1;
    return `${w}-${l} (${((100 * w) / n).toFixed(1)}%, z ${((w - l) / Math.sqrt(n)).toFixed(1)})`;
  };
  const scored = [];
  for (const y of seasons.filter((s) => s >= scoreFrom)) {
    const { coef, mean } = fitBox(usable.filter((r) => r.y < y).map((r) => ({ f: r.f, y: r.ats })));
    for (const r of usable.filter((x) => x.y === y)) {
      r.pred = edgeOf(r.f, coef, mean);
      r.predAm = r.fm ? edgeOf(r.fm, coef, mean) : null;
      scored.push(r);
    }
  }
  console.log(`${scored.length.toLocaleString('en-US')} games scored, ${scoreFrom} to ${to}, weights from earlier seasons only`);
  for (const t of [0.75, 1, 1.25, 1.5]) {
    const x = scored.filter((r) => Math.abs(r.pred) >= t);
    console.log(`\n${t}+ points: ${rec(x)}`);
    console.log(`  2016-19 ${rec(x.filter((r) => r.y <= 2019))}   2020-23 ${rec(x.filter((r) => r.y >= 2020 && r.y <= 2023))}   2024-27 ${rec(x.filter((r) => r.y >= 2024))}`);
    console.log(`  two sources agree ${rec(x.filter((r) => r.two))}   neutral ${rec(x.filter((r) => r.neutral))}   this season ${rec(x.filter((r) => r.y === to))}`);
    const am = scored.filter((r) => r.predAm != null && Math.abs(r.predAm) >= t);
    console.log(`  taken at the morning number ${rec(am, 'predAm', 'am')}, the same calls at the close ${rec(am, 'predAm')}`);
  }
  console.log('\nBy season, 1+ points:');
  for (const y of seasons.filter((s) => s >= scoreFrom)) console.log(`  ${y} ${rec(scored.filter((r) => r.y === y && Math.abs(r.pred) >= 1))}`);
  const fit = fitBox(usable.filter((r) => r.y < to).map((r) => ({ f: r.f, y: r.ats })));
  const four = (o) => Object.fromEntries(BOX_FEATURES.map((k) => [k, Math.round(o[k] * 1e4) / 1e4]));
  console.log(`\nWeights from ${fit.n.toLocaleString('en-US')} games before ${to}:`, JSON.stringify(four(fit.coef)), 'mean', JSON.stringify(four(fit.mean)));
  for (const [a, b] of [[2013, 2019], [2020, 2024], [2027, 2027]]) {
    const x = all.filter((r) => r.y >= a && r.y <= b);
    const avg = (fn, l = x) => (l.reduce((s, r) => s + fn(r), 0) / l.length).toFixed(2);
    const t = x.filter((r) => r.tot != null);
    console.log(`Ratings ${a}-${b}: total minus result ${avg((r) => r.pt - r.pts)}${t.length ? `, minus closing total ${avg((r) => r.pt - r.tot, t)}` : ''}; margin miss ${avg((r) => Math.abs(r.pm - r.res))} vs close ${avg((r) => Math.abs(-r.sp - r.res))}`);
  }
}
