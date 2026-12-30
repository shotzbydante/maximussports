#!/usr/bin/env node
/**
 * Win model backtest: the Maximus ratings replayed season by season, each season starting from
 * the one before, scored on picking the winner.
 *
 *   node scripts/ncaam/winModelBacktest.mjs --games ./tmp/ncaam_games.csv
 *   node scripts/ncaam/winModelBacktest.mjs --games ./tmp/ncaam_games.csv --dump ./tmp/prior.json --dumpSeason 2026
 *
 * Input CSV columns: game_id,season,day,home_id,away_id,home_score,away_score,neutral
 * (season is the year it ends in; every final, lined or not). The Dec 2026 file was built from
 * the sportsdataverse ESPN schedules, 2011-12 to Dec 28, 2026.
 * --dump writes the final ratings of --dumpSeason, the source of priorRatings2026.js.
 */
import fs from 'node:fs';
import { buildRatings, projectGame } from '../../src/features/ncaam/picks/ratings.js';
import { WIN_RATING_PARAMS, WIN_SD } from '../../src/features/ncaam/picks/winModel.js';
import { homeWinProb } from '../../src/features/ncaam/picks/distribution.js';

const args = process.argv.slice(2);
const opt = (n, f) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : f; };
const from = +opt('from', 2017);
const scoreFrom = +opt('scoreFrom', from + 1);
const dump = opt('dump', null);
const dumpSeason = +opt('dumpSeason', 0);

const rows = fs.readFileSync(opt('games', './tmp/ncaam_games.csv'), 'utf8').trim().split('\n').slice(1).map((l) => {
  const v = l.split(',');
  return { season: +v[1], date: v[2], home: v[3], away: v[4], homeScore: +v[5], awayScore: +v[6], neutral: v[7] === '1' };
});

const tally = () => ({ n: 0, right: 0, brier: 0 });
const add = (t, margin, sd, won) => { t.n += 1; if ((margin > 0) === won) t.right += 1; t.brier += (homeWinProb(margin, sd) - (won ? 1 : 0)) ** 2; };
const show = (label, t) => console.log(`${label.padEnd(46)} ${String(t.n).padStart(6)} games  winners ${(100 * t.right / (t.n || 1)).toFixed(1)}%  Brier ${(t.brier / (t.n || 1)).toFixed(4)}`);
const same = { plain: tally(), carried: tally() };
const early = tally();

let prior = null;
for (const s of [...new Set(rows.map((r) => r.season))].filter((x) => x >= from).sort()) {
  const games = rows.filter((r) => r.season === s).sort((a, b) => a.date.localeCompare(b.date));
  let i = 0;
  for (const day of [...new Set(games.map((g) => g.date))]) {
    while (i < games.length && games[i].date < day) i += 1;
    const past = games.slice(0, i);
    if (past.length === 0 || s < scoreFrom) continue;
    const plain = past.length >= 200 ? buildRatings(past) : null;
    const carried = buildRatings(past, WIN_RATING_PARAMS, prior);
    for (const g of games.filter((x) => x.date === day)) {
      const won = g.homeScore > g.awayScore;
      const a = plain ? projectGame(g, plain) : null;
      const b = projectGame(g, carried, { minGamesToProject: a ? 5 : 1 });
      if (a && b) { add(same.plain, a.margin, 9, won); add(same.carried, b.margin, WIN_SD, won); }
      else if (b && prior?.[g.home] && prior?.[g.away]) add(early, b.margin, WIN_SD, won);
    }
  }
  const fin = buildRatings(games, WIN_RATING_PARAMS, prior);
  prior = Object.fromEntries(Object.entries(fin.teams).filter(([, t]) => t.games >= 15).map(([k, t]) => [k, { off: t.off, def: t.def }]));
  if (dump && s === dumpSeason) fs.writeFileSync(dump, JSON.stringify(prior));
}
console.log(`\nSeasons ${scoreFrom} on, each starting from the season before:`);
show('Ratings from zero (live until Dec 2026)', same.plain);
show('Ratings with last season carried in, same games', same.carried);
show('Early games only the carried ratings can call', early);
