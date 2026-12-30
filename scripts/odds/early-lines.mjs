#!/usr/bin/env node
/**
 * Early lines from The Odds API's historical snapshots (Dec 30, 2026 audit, item 5).
 *
 * The audit found one real edge in these engines: the gap between our
 * projection and the FIRST number a book posts (NBA totals 3+ points off the
 * opener 53.3%, NFL spreads 3+ points 55.0%), and none at the close. The free
 * archives that showed it stop in 2021-22. This script pulls an early number
 * for every game since, so the two replays can say whether the edge is still
 * there:
 *
 *   node scripts/odds/early-lines.mjs --sport nfl --from 2022 --to 2026            (dry run: what it would cost)
 *   ODDS_API_KEY=... node scripts/odds/early-lines.mjs --sport nfl --from 2022 --to 2026 --go
 *   ODDS_API_KEY=... node scripts/odds/early-lines.mjs --sport nba --from 2022 --to 2026 --go [--every 2]
 *
 *   node scripts/nfl/backtest.mjs --data DIR --from 2022 --to 2026 --early scripts/odds/data/early_nfl.csv
 *   node scripts/nba/replay.mjs --data DIR --early scripts/odds/data/early_nba.csv
 *
 * What it asks for. One snapshot of the whole board at a fixed moment:
 *   NFL  each Tuesday at noon Eastern, September to mid-February: the week's
 *        games five days out, after the look-ahead lines have been reposted
 *   NBA  each day at 10 AM Eastern, mid-October to late June: that night's
 *        games, hours before most of the day's betting
 * A game's early number is the median across the books in the first snapshot
 * that has it. Pinnacle's own number is kept beside it when `--region eu`
 * (or `us,eu`) is asked for.
 *
 * What it costs. The historical endpoint needs a paid plan and, at the time
 * of writing, charges 10 credits per market per region per snapshot, so 20 a
 * snapshot here. The dry run prints the count; the first real request prints
 * what the API actually charged (`x-requests-last`) and the run stops if that
 * is more than expected. Every snapshot is cached under --cache, so a rerun
 * or a resumed run spends nothing on what it already has.
 *
 * The key is read from ODDS_API_KEY and never printed or written.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const arg = (k, d = null) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };

const SPORT = arg('sport', 'nfl');
const KEY = { nfl: 'americanfootball_nfl', nba: 'basketball_nba' }[SPORT];
if (!KEY) { console.error('--sport must be nfl or nba'); process.exit(1); }
const FROM = Number(arg('from', 2022)), TO = Number(arg('to', 2026));
const EVERY = Math.max(1, Number(arg('every', 1)));
const REGION = String(arg('region', 'us'));
const CACHE = path.resolve(String(arg('cache', path.join(HERE, 'data', 'snapshots', SPORT))));
const OUT = path.resolve(String(arg('out', path.join(HERE, 'data', `early_${SPORT}.csv`))));
const PER_CALL = 10 * 2 * REGION.split(',').length;
const BASE = 'https://api.the-odds-api.com/v4/historical/sports';

/** Noon (NFL) or 10 AM (NBA) Eastern on a calendar day, as a UTC instant. Eastern is UTC-4 from mid-March to early November. */
function eastern(y, m, d, hour) {
  const probe = new Date(Date.UTC(y, m - 1, d, 12));
  const off = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false }).format(probe)) - 12;
  return new Date(Date.UTC(y, m - 1, d, hour - off));
}

/** The moments to ask for: season `y` is the one that starts in the autumn of year y. */
function moments() {
  const out = [];
  const now = Date.now();
  for (let y = FROM; y <= TO; y += 1) {
    const [start, end] = SPORT === 'nfl' ? [Date.UTC(y, 8, 1), Date.UTC(y + 1, 1, 15)] : [Date.UTC(y, 9, 15), Date.UTC(y + 1, 5, 25)];
    let n = 0;
    for (let t = start; t <= end; t += 864e5) {
      const d = new Date(t);
      if (SPORT === 'nfl' && d.getUTCDay() !== 2) continue;
      n += 1;
      if (SPORT === 'nba' && (n - 1) % EVERY) continue;
      const at = eastern(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), SPORT === 'nfl' ? 12 : 10);
      if (at.getTime() < now) out.push(at);
    }
  }
  return out;
}

const median = (v) => { const s = [...v].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const half = (v) => Math.round(v * 2) / 2;
const etDay = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));

/** One event's median spread (home line) and total, and Pinnacle's when it is there. */
export function eventLines(ev) {
  const spreads = [], totals = [];
  let sharpSpread = null, sharpTotal = null;
  for (const bm of ev.bookmakers || []) {
    for (const mk of bm.markets || []) {
      if (mk.key === 'spreads') {
        const h = (mk.outcomes || []).find((o) => o.name === ev.home_team);
        if (h && Number.isFinite(h.point)) { spreads.push(h.point); if (bm.key === 'pinnacle') sharpSpread = h.point; }
      } else if (mk.key === 'totals') {
        const o = (mk.outcomes || []).find((x) => x.name === 'Over');
        if (o && Number.isFinite(o.point)) { totals.push(o.point); if (bm.key === 'pinnacle') sharpTotal = o.point; }
      }
    }
  }
  return {
    spreadHome: spreads.length ? half(median(spreads)) : null, total: totals.length ? half(median(totals)) : null,
    books: Math.max(spreads.length, totals.length), sharpSpread, sharpTotal,
  };
}

async function main() {
  const list = moments();
  const have = (at) => fs.existsSync(path.join(CACHE, `${at.toISOString().replace(/[:.]/g, '-')}.json`));
  const todo = list.filter((at) => !have(at));
  console.log(`${SPORT.toUpperCase()} ${FROM} to ${TO}: ${list.length} snapshots, ${list.length - todo.length} already cached, ${todo.length} to fetch.`);
  console.log(`Expected cost: ${todo.length} x ${PER_CALL} = ${(todo.length * PER_CALL).toLocaleString('en-US')} credits (region ${REGION}, spreads and totals).`);
  if (!arg('go')) { console.log('Dry run. Add --go, with ODDS_API_KEY set, to fetch.'); if (!list.some(have)) return; }
  if (arg('go')) {
    const apiKey = process.env.ODDS_API_KEY;
    if (!apiKey) { console.error('ODDS_API_KEY is not set.'); process.exit(1); }
    fs.mkdirSync(CACHE, { recursive: true });
    let spent = 0;
    for (const [i, at] of todo.entries()) {
      const url = `${BASE}/${KEY}/odds?regions=${REGION}&markets=spreads,totals&oddsFormat=american&dateFormat=iso&date=${at.toISOString().replace(/\.\d+Z$/, 'Z')}&apiKey=${apiKey}`;
      const r = await fetch(url);
      if (!r.ok) {
        console.error(`Stopped at ${at.toISOString()}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
        break;
      }
      const cost = Number(r.headers.get('x-requests-last'));
      const left = r.headers.get('x-requests-remaining');
      if (Number.isFinite(cost)) spent += cost;
      fs.writeFileSync(path.join(CACHE, `${at.toISOString().replace(/[:.]/g, '-')}.json`), JSON.stringify(await r.json()));
      if (i === 0) {
        console.log(`First snapshot cost ${Number.isFinite(cost) ? cost : 'an unreported number of'} credits; ${left ?? '?'} left.`);
        if (Number.isFinite(cost) && cost > PER_CALL && !arg('any-cost')) { console.error(`That is more than the ${PER_CALL} expected. Stopping. Rerun with --any-cost to continue.`); break; }
      }
      if ((i + 1) % 25 === 0) console.log(`  ${i + 1} of ${todo.length}, ${spent} credits spent, ${left ?? '?'} left`);
      await new Promise((res) => setTimeout(res, 250));
    }
    console.log(`Fetched. ${spent} credits spent this run.`);
  }

  // The first snapshot that has a game is its early number.
  const horizon = (SPORT === 'nfl' ? 7 : 1.5) * 864e5;
  const seen = new Map();
  for (const at of list) {
    const file = path.join(CACHE, `${at.toISOString().replace(/[:.]/g, '-')}.json`);
    if (!fs.existsSync(file)) continue;
    const snap = JSON.parse(fs.readFileSync(file, 'utf8'));
    const taken = Date.parse(snap.timestamp || at.toISOString());
    for (const ev of snap.data || []) {
      const start = Date.parse(ev.commence_time);
      if (!(start > taken) || start - taken > horizon || seen.has(ev.id)) continue;
      const l = eventLines(ev);
      if (l.spreadHome == null && l.total == null) continue;
      seen.set(ev.id, [SPORT, new Date(taken).toISOString(), ev.commence_time, etDay(ev.commence_time), ev.home_team, ev.away_team, l.spreadHome ?? '', l.total ?? '', l.books, l.sharpSpread ?? '', l.sharpTotal ?? '']);
    }
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, ['sport,snapshot,commence,date_et,home,away,spread_home,total,books,sharp_spread_home,sharp_total', ...[...seen.values()].map((r) => r.join(','))].join('\n') + '\n');
  console.log(`${seen.size} games written to ${path.relative(process.cwd(), OUT)}.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
