import { describe, it, expect } from 'vitest';
import { fitRatings, ratingsProjection, projectNbaGame, shadowSignals, recentCombined, dayOf, solve, MARGIN_COEF, TOTAL_BLEND, TOTAL_KEEP, SHADOW } from './model.js';

// A four-team league with known strengthp: each game's score is the two teams' offence and defence, plus home court.
const TEAMS = { a: [118, 108], b: [114, 110], c: [110, 114], d: [106, 116] };   // [points scored, points allowed] against an average team
const AVG = 112;
function season(start = dayOf('2026-10-20'), rounds = 60) {
  const ids = Object.keys(TEAMS);
  const games = [];
  let day = start;
  for (let r = 0; r < rounds; r += 1) {
    for (let i = 0; i < ids.length; i += 1) for (let j = 0; j < ids.length; j += 1) {
      if (i === j || (i + j + r) % 3) continue;
      const h = ids[i], a = ids[j];
      games.push({ day, season: 2027, home: h, away: a, hp: TEAMS[h][0] + TEAMS[a][1] - AVG + 1.5, ap: TEAMS[a][0] + TEAMS[h][1] - AVG - 1.5 });
    }
    day += 1;
  }
  return games;
}

describe('nba model ratings', () => {
  const games = season();
  const asOfDay = games[games.length - 1].day + 1;
  const ratings = fitRatings(games, { asOfDay, season: 2027 }, { tau: 150, carry: 0.7, ridge: 3, marginCap: 25, lookbackDays: 420, minGames: 50 });

  it('solves a small linear system', () => {
    const x = solve([[2, 1], [1, 3]], [5, 10]);
    expect(x[0]).toBeCloseTo(1, 6);
    expect(x[1]).toBeCloseTo(3, 6);
  });

  it('ranks the teams in order and finds home court', () => {
    expect(ratings).toBeTruthy();
    const net = (t) => ratings.teams[t].off + ratings.teams[t].def;
    expect(net('a')).toBeGreaterThan(net('b'));
    expect(net('b')).toBeGreaterThan(net('c'));
    expect(net('c')).toBeGreaterThan(net('d'));
    expect(ratings.hca).toBeGreaterThan(1.5);
    expect(ratings.hca).toBeLessThan(4);
  });

  it('never uses a game on or after the day it is asked about', () => {
    const cut = games[Math.floor(games.length / 2)].day;
    const early = fitRatings(games, { asOfDay: cut, season: 2027 }, { tau: 150, carry: 0.7, ridge: 3, marginCap: 25, lookbackDays: 420, minGames: 20 });
    const only = fitRatings(games.filter((g) => g.day < cut), { asOfDay: cut, season: 2027 }, { tau: 150, carry: 0.7, ridge: 3, marginCap: 25, lookbackDays: 420, minGames: 20 });
    expect(early.teams.a).toEqual(only.teams.a);
    expect(early.games).toBe(only.games);
  });

  it('returns nothing on too little data, and no projection for a team it has not seen', () => {
    expect(fitRatings(games.slice(0, 10), { asOfDay, season: 2027 })).toBeNull();
    expect(ratingsProjection(ratings, 'a', 'zzz')).toBeNull();
    expect(projectNbaGame({ ratings, home: 'a', away: 'zzz' })).toBeNull();
  });

  it('projects a margin near the true gap, and less home edge on a neutral floor', () => {
    const p = ratingsProjection(ratings, 'a', 'd');
    expect(p.margin).toBeGreaterThan(12);
    expect(p.margin).toBeLessThan(24);
    expect(ratingsProjection(ratings, 'a', 'd', true).margin).toBeLessThan(p.margin);
  });

  it('adds rest, who sat out last game and opponent three-point luck to the margin', () => {
    const base = projectNbaGame({ ratings, home: 'b', away: 'c' });
    expect(base.parts).toMatchObject({ rest: 0, missed: 0, luck: 0 });
    const tired = projectNbaGame({ ratings, home: 'b', away: 'c', homeNote: { rest: 1 }, awayNote: { rest: 3 } });
    expect(tired.parts.rest).toBeCloseTo(MARGIN_COEF.restDay * (1 - 3) + MARGIN_COEF.homeBackToBack, 2);
    expect(tired.margin).toBeLessThan(base.margin);
    const short = projectNbaGame({ ratings, home: 'b', away: 'c', homeNote: { missedLastVal: 20 }, awayNote: { missedLastVal: 0 } });
    expect(short.parts.missed).toBeCloseTo(-20 * MARGIN_COEF.missedLast, 2);
    const lucky = projectNbaGame({ ratings, home: 'b', away: 'c', homeNote: { oppThreeLuck: 0.03 }, awayNote: { oppThreeLuck: -0.01 } });
    expect(lucky.parts.luck).toBeCloseTo(0.04 * MARGIN_COEF.oppThreeLuck, 2);
  });

  it('blends the ratings total with last week’s scores, or shrinks it when there is no recent week', () => {
    const base = ratingsProjection(ratings, 'b', 'c');
    const blended = projectNbaGame({ ratings, home: 'b', away: 'c', recent: 230 });
    expect(blended.total).toBeCloseTo(TOTAL_BLEND.intercept + TOTAL_BLEND.ratings * base.total + TOTAL_BLEND.recent * 230, 1);
    const alone = projectNbaGame({ ratings, home: 'b', away: 'c' });
    expect(alone.total).toBeCloseTo(2 * ratings.mu + TOTAL_KEEP * (base.total - 2 * ratings.mu), 1);
  });

  it('averages the combined score of both teams’ games in the last week only', () => {
    const g = [
      { day: 100, home: 'a', away: 'b', hp: 110, ap: 100 },
      { day: 103, home: 'c', away: 'a', hp: 120, ap: 118 },
      { day: 104, home: 'b', away: 'd', hp: 100, ap: 96 },
      { day: 90, home: 'a', away: 'd', hp: 150, ap: 150 },   // too old
      { day: 104, home: 'c', away: 'd', hp: 90, ap: 90 },    // neither team
    ];
    expect(recentCombined(g, 'a', 'b', 105)).toBeCloseTo((210 + 238 + 196) / 3, 5);
    expect(recentCombined(g.slice(0, 2), 'a', 'b', 105)).toBeNull();   // fewer than three games
  });
});

describe('nba shadow signals', () => {
  const note = (o = {}) => ({ rest: 2, oppThreeLuck: 0, missedLastVal: 0, best: { name: 'X', missedLast: false }, ...o });

  it('fades the team whose best player sat out its last game, unless he is out again tonight', () => {
    const homeNote = note({ best: { name: 'Star', missedLast: true } });
    expect(shadowSignals({ homeNote, awayNote: note() }).star).toBe('away');
    expect(shadowSignals({ homeNote, awayNote: note(), bestOut: { home: true } }).star).toBeNull();
    expect(shadowSignals({ homeNote, awayNote: note({ best: { name: 'Y', missedLast: true } }) }).star).toBeNull();
  });

  it('backs the team whose opponents have shot hotter from three, past a gap', () => {
    expect(shadowSignals({ homeNote: note({ oppThreeLuck: SHADOW.luckGap + 0.001 }), awayNote: note() }).luck).toBe('home');
    expect(shadowSignals({ homeNote: note({ oppThreeLuck: 0.01 }), awayNote: note() }).luck).toBeNull();
  });

  it('fades the team that was more short-handed last game, and names the rested road team', () => {
    expect(shadowSignals({ homeNote: note({ missedLastVal: SHADOW.missedGap + 1 }), awayNote: note() }).short).toBe('away');
    expect(shadowSignals({ homeNote: note({ rest: 1 }), awayNote: note({ rest: 2 }) }).rest).toBe('away');
    expect(shadowSignals({ homeNote: note({ rest: 1 }), awayNote: note({ rest: 1 }) }).rest).toBeNull();
  });

  it('calls agreement only when two or more point the same way and none the other', () => {
    const two = shadowSignals({ homeNote: note({ rest: 1, missedLastVal: 30 }), awayNote: note() });
    expect(two).toMatchObject({ short: 'away', rest: 'away', agree: 'away' });
    const split = shadowSignals({ homeNote: note({ rest: 1, oppThreeLuck: 0.05 }), awayNote: note() });
    expect(split).toMatchObject({ luck: 'home', rest: 'away', agree: null });
    expect(shadowSignals({ homeNote: null, awayNote: note() })).toEqual({ star: null, luck: null, short: null, rest: null, agree: null });
  });
});
