/**
 * Maximus ratings for men's college basketball. Pure.
 *
 * One number per team for scoring and one for points allowed, both
 * adjusted for who the games were against and where they were played, from
 * this season's final scores only. A team's rating is the gap between the
 * two: how many points better than an average Division I team it has
 * played, on a neutral floor.
 *
 *   home points = league average + home offense + away defense + half of home court
 *   away points = league average + away offense + home defense - half of home court
 *
 * Solved by ridge regression (alternating updates), so a team with three
 * games is pulled most of the way back to average and one with thirty is
 * left nearly alone. Blowouts are capped so a 60-point win over an
 * overmatched opponent counts as a comfortable win, not as two.
 *
 * What this is not: it knows nothing about injuries, transfers, who sat
 * out, or possessions. In November it runs on a handful of games per team.
 * It is used for leans and for context on the page; it never moves the
 * fair number a recommended pick is priced against.
 */

export const RATING_PARAMS = Object.freeze({
  /** Games of "average team" mixed into every team. Higher pulls harder to the mean. */
  ridge: 5,
  /** A margin beyond this many points is counted as this many. */
  marginCap: 28,
  /** Points of home-court advantage, split between the two scores. */
  homeCourt: 3.0,
  /** A team with fewer games than this is treated as outside Division I once the season is under way. */
  minGamesForField: 3,
  /** Median games per team before the `minGamesForField` filter applies. */
  fieldFilterAfter: 5,
  /** Games a team needs before a projection is made from its rating. */
  minGamesToProject: 5,
  iterations: 60,
  /**
   * Share of last season's offense and defense numbers a team starts this season with, when a
   * `prior` is passed to buildRatings. Without a prior every team starts from average (0).
   */
  priorCarry: 0.9,
});

function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
const r1 = (v) => (isNum(v) ? Math.round(v * 10) / 10 : null);

function capped(home, away, cap) {
  const margin = home - away;
  const over = Math.abs(margin) - cap;
  if (over <= 0) return [home, away];
  const shift = (over / 2) * Math.sign(margin);
  return [home - shift, away + shift];
}

function median(a) {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * @param {Array<{home:string, away:string, homeScore:number, awayScore:number, neutral?:boolean}>} results
 *        finals, each team named by a stable key (our slug)
 * @param {object} [params]  overrides for RATING_PARAMS
 * @param {Record<string, {off:number, def:number}>|null} [prior]  last season's final numbers by team key.
 *        A team is pulled toward `priorCarry` x these instead of toward average, so a team that was
 *        20 points better than average last season does not start this one as an average team.
 * @returns {{ teams: Record<string, {off:number, def:number, rating:number, games:number, rank:number, offRank:number, defRank:number}>,
 *             average:number, homeCourt:number, games:number, teamCount:number }}
 */
export function buildRatings(results = [], params = RATING_PARAMS, prior = null) {
  const p = { ...RATING_PARAMS, ...params };
  const start = (team, key) => {
    const v = prior?.[team]?.[key];
    return isNum(v) ? v * p.priorCarry : 0;
  };
  let games = (results || []).filter((g) => g && g.home && g.away && g.home !== g.away
    && isNum(g.homeScore) && isNum(g.awayScore) && (g.homeScore > 0 || g.awayScore > 0));

  // A non-Division I opponent shows up for one or two games and would be
  // rated as an average team. Once the season is under way, drop those games.
  const count = (list) => {
    const n = new Map();
    for (const g of list) { n.set(g.home, (n.get(g.home) || 0) + 1); n.set(g.away, (n.get(g.away) || 0) + 1); }
    return n;
  };
  let played = count(games);
  if (median([...played.values()]) >= p.fieldFilterAfter) {
    games = games.filter((g) => played.get(g.home) >= p.minGamesForField && played.get(g.away) >= p.minGamesForField);
    played = count(games);
  }
  if (games.length === 0) return { teams: {}, average: null, homeCourt: p.homeCourt, games: 0, teamCount: 0 };

  const rows = games.map((g) => {
    const [h, a] = capped(g.homeScore, g.awayScore, p.marginCap);
    return { home: g.home, away: g.away, h, a, hc: g.neutral ? 0 : p.homeCourt / 2 };
  });
  const average = rows.reduce((s, r) => s + r.h + r.a, 0) / (rows.length * 2);

  const off = new Map(), def = new Map();
  const offStart = new Map(), defStart = new Map();
  for (const k of played.keys()) {
    offStart.set(k, start(k, 'off')); defStart.set(k, start(k, 'def'));
    off.set(k, offStart.get(k)); def.set(k, defStart.get(k));
  }
  const byTeam = new Map([...played.keys()].map((k) => [k, []]));
  for (const r of rows) { byTeam.get(r.home).push(r); byTeam.get(r.away).push(r); }

  for (let i = 0; i < p.iterations; i += 1) {
    for (const [team, list] of byTeam) {
      let sumOff = 0, sumDef = 0;
      for (const r of list) {
        if (r.home === team) {
          sumOff += r.h - average - def.get(r.away) - r.hc;
          sumDef += r.a - average - off.get(r.away) + r.hc;
        } else {
          sumOff += r.a - average - def.get(r.home) + r.hc;
          sumDef += r.h - average - off.get(r.home) - r.hc;
        }
      }
      off.set(team, (sumOff + p.ridge * offStart.get(team)) / (list.length + p.ridge));
      def.set(team, (sumDef + p.ridge * defStart.get(team)) / (list.length + p.ridge));
    }
  }

  const teams = {};
  for (const k of played.keys()) {
    teams[k] = { off: r1(off.get(k)), def: r1(def.get(k)), rating: r1(off.get(k) - def.get(k)), games: played.get(k) };
  }
  const rankBy = (key, dir) => {
    const order = Object.keys(teams).sort((x, y) => dir * (teams[y][key] - teams[x][key]) || x.localeCompare(y));
    order.forEach((k, i) => { teams[k][`${key === 'rating' ? 'rank' : `${key}Rank`}`] = i + 1; });
  };
  rankBy('rating', 1);
  rankBy('off', 1);
  rankBy('def', -1); // fewest points allowed is first
  return { teams, average: r1(average), homeCourt: p.homeCourt, games: rows.length, teamCount: Object.keys(teams).length };
}

/**
 * Project one game from the ratings. Null when either team is missing or
 * has too few games to say anything.
 * @returns {{ margin:number, total:number, homePoints:number, awayPoints:number, sample:number }|null}
 */
export function projectGame({ home, away, neutral = false }, ratings, params = RATING_PARAMS) {
  const p = { ...RATING_PARAMS, ...params };
  const h = ratings?.teams?.[home];
  const a = ratings?.teams?.[away];
  if (!h || !a || !isNum(ratings.average)) return null;
  if (h.games < p.minGamesToProject || a.games < p.minGamesToProject) return null;
  const hc = neutral ? 0 : (ratings.homeCourt ?? p.homeCourt) / 2;
  const homePoints = ratings.average + h.off + a.def + hc;
  const awayPoints = ratings.average + a.off + h.def - hc;
  return {
    margin: r1(homePoints - awayPoints),
    total: r1(homePoints + awayPoints),
    homePoints: r1(homePoints),
    awayPoints: r1(awayPoints),
    sample: Math.min(h.games, a.games),
  };
}
