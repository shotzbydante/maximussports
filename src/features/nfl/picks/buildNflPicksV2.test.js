import { describe, it, expect } from 'vitest';
import { buildNflPicksV2, NFL_MODEL_VERSION, NFL_DEFAULT_CONFIG, convictionFromProb } from './buildNflPicksV2.js';
import { analyzeGame } from './v2/engine.js';
import { CALIBRATION } from './v2/outcome.js';
import { buildRatings } from './v2/ratings.js';
import { buildQbTable, indexQbWeeks } from './v2/qb.js';
import { buildUnitGrades } from './v2/units.js';
import { league, game, books, KC, LV, BUF, SF, CHI, DET } from './v2/fixtures.js';
import { recommendedPicks, summarizePick, pickWhy } from './pickSummary.js';
import { applyLocks } from './v2/locks.js';

const NOW = new Date('2026-11-22T12:00:00Z');
const asOf = { season: 2026, week: 9 };
const data = league({ strengths: { KC: 6, BUF: 4, SF: 2, DET: 0, CHI: -2, LV: -4, NYJ: -6, MIA: 0 }, weeks: 8 });
const model = {
  ok: true, version: 'v2', asOf,
  ratings: buildRatings({ ...data, asOf }),
  qbTable: buildQbTable({ qbWeeks: data.qbWeeks, asOf }),
  qbIndex: indexQbWeeks(data.qbWeeks),
  unitGrades: buildUnitGrades({ teamWeeks: data.teamWeeks, asOf }),
  schedule: {}, nextDivisional: {}, coachGames: {},
};
const starters = (g) => ({
  [g.gameId]: {
    homeQbId: `qb-${g.teams.home.abbrev}`, homeQbName: `${g.teams.home.abbrev} Starter`,
    awayQbId: `qb-${g.teams.away.abbrev}`, awayQbName: `${g.teams.away.abbrev} Starter`,
    roof: 'outdoors', homeRest: 7, awayRest: 7,
  },
});
function withEngine(g, { weather = null, config, m = model } = {}) {
  const withSchedule = m.ok ? { ...m, schedule: starters(g) } : m;
  return { ...g, engine: analyzeGame({ game: g, model: withSchedule, weather, config }) };
}
// v3.1.0 made the 5+ point spread gap a lean. Most of this file tests what a recommended
// pick looks like, so `build` switches that rule back on; `live` is the engine as it ships.
// The retired rules, switched back on with records that clear the bar, so the recommended path stays tested.
const OLD_CAL = { ...CALIBRATION, side: [{ min: 5, won: 123, lost: 106 }, { min: 0, won: 1868, lost: 1895 }], total: [{ min: 5, won: 59, lost: 40 }, { min: 4, won: 88, lost: 79 }, { min: 0, won: 1858, lost: 1859 }] };
const build = (games, opts = {}) => buildNflPicksV2({ games, now: NOW, ...opts, config: { calibration: OLD_CAL, ...(opts.config || {}), recommend: { spreadGap: true, totalGap: true, windAnyMove: true, ...(opts.config?.recommend || {}) } } });
const live = (games, opts = {}) => buildNflPicksV2({ games, now: NOW, ...opts });

// The ratings make KC much stronger than LV: the projection, with its flatness
// undone, is 5+ points off a KC -3 line, so the data favours KC.
const strong = (id = 'g1', opts = {}) => withEngine(game(id, LV, KC, opts));
// SF at BUF: the projection sits on the line, a coin flip.
const flat = (id = 'g2', away = SF, home = BUF) => withEngine(game(id, away, home));
// One book hanging LV +3.5 when everyone else has +3: a better price, not a likelier outcome.
const hook = () => withEngine(game('g1', SF, BUF, { market: { books: books({ betmgm: { spread: -3.5 } }) } }));

describe('buildNflPicksV2', () => {
  it('returns the canonical contract the shared picks UI and persistence expect', () => {
    const out = build([strong(), flat()]);
    expect(out).toMatchObject({ sport: 'nfl', week: 12, slateLabel: 'Week 12', modelVersion: NFL_MODEL_VERSION, configVersion: NFL_DEFAULT_CONFIG.version });
    for (const k of ['topPick', 'tiers', 'coverage', 'fullSlatePicks', 'heroPicks', 'trackingPicks', 'byGame', 'meta', 'categories', 'legacy']) {
      expect(out).toHaveProperty(k);
    }
    expect(out.byGame).toHaveLength(2);
    expect(out.fullSlatePicks).toHaveLength(6);      // three markets on each game
    expect(NFL_MODEL_VERSION).toBe('nfl-picks-v3.2.0');
  });

  it('as shipped, writes the 5+ point spread gap as a tagged lean, not a pick (v3.1.0)', () => {
    const out = live([strong(), flat()]);
    expect(out.heroPicks).toHaveLength(0);
    const p = out.fullSlatePicks.find((x) => x.id === 'g1-runline-home');
    expect(p).toMatchObject({ pickRole: 'tracking', lowSignalReason: 'no_strong_signal' });
    // Still tagged, so the calibration job keeps grading the rule.
    expect(p.betScore.components.signal).toBe('nfl_spread_gap');
    expect(p.rationale.bullets.join(' ')).toMatch(/too close to a coin flip to bet on/);
    // And saved with its numbers, like every other call.
    expect(p.betScore.components.measure).toMatchObject({ line: -3, gap: expect.any(Number), proj: expect.any(Number) });
    expect(p.betScore.components.measure.gap).toBeGreaterThanOrEqual(5);
    const leanOnFlat = out.fullSlatePicks.find((x) => x.id.startsWith('g2-runline'));
    expect(leanOnFlat.betScore.components.signal ?? null).toBeNull();
    expect(leanOnFlat.betScore.components.measure).toMatchObject({ line: expect.any(Number) });
  });

  it('measures the move from the opening line', () => {
    const out = live([strong()], { opens: { g1: { spreadHome: -4.5, total: 44.5 } } });
    const p = out.fullSlatePicks.find((x) => x.id === 'g1-runline-home');
    // Home opened -4.5 and is -3 now: a point and a half against the home side.
    expect(p.betScore.components.measure).toMatchObject({ open: -4.5, move: -1.5, against: true });
  });

  it('recommends the side the projection favours by 5+ points, at the market line', () => {
    const out = build([strong(), flat()]);
    expect(out.heroPicks).toHaveLength(1);
    const p = out.heroPicks[0];
    expect(p).toMatchObject({
      id: 'g1-runline-home', gameId: 'g1', pickRole: 'hero', tier: 'tier3',
      market: { type: 'runline', line: -3, priceAmerican: -110 },
      selection: { side: 'home', team: 'KC', label: 'KC -3' },
      lowSignalReason: null, modelSource: 'nfl_v2_outcome',
    });
    expect(p.modelProb).toBeCloseTo(0.526, 3);
    expect(p.outcome).toMatchObject({ strong: true, record: { won: 123, lost: 106 } });
    expect(p.edgePoints).toBeGreaterThanOrEqual(5);
    expect(p.displayMetrics).toMatchObject({ hitProbabilityLabel: 'Win chance', hitProbabilityValue: '52.6%' });
    expect(out.topPick.id).toBe(p.id);
    expect(out.categories.ats).toHaveLength(1);
  });

  it('does not recommend a better price at one book: that is not a likelier outcome', () => {
    const out = build([hook()]);
    expect(out.heroPicks).toHaveLength(0);
    expect(out.meta.flags).toContain('no_qualified_edges');
    const p = out.byGame[0].picks.runline;
    expect(p.market.line).toBe(p.selection.side === 'home' ? -3 : 3);     // graded at the market's own line
  });

  it('tracks a lean on each market when the projection sits on the line', () => {
    const out = build([flat()]);
    expect(out.heroPicks).toHaveLength(0);
    expect(out.trackingPicks).toHaveLength(3);
    for (const p of out.trackingPicks) {
      expect(p).toMatchObject({ tier: 'tracking', pickRole: 'tracking', isLowConviction: true });
      // An Over outdoors also waits for a wind forecast.
      expect(p.lowSignalReason).toBe(p.market.type === 'moneyline' ? 'winner_only'
        : p.market.type === 'total' && p.selection.side === 'over' ? 'no_forecast' : 'no_strong_signal');
      expect(p.modelSource).toBe(p.market.type === 'moneyline' ? 'nfl_v2_winner' : 'nfl_v2_outcome');
      expect(p.conviction.score).toBeLessThan(50);
    }
  });

  it('calls the most likely winner on the moneyline, tracked and never recommended', () => {
    const ml = build([strong()]).byGame[0].picks.moneyline;
    expect(ml).toMatchObject({ pickRole: 'tracking', tier: 'tracking', lowSignalReason: 'winner_only', modelSource: 'nfl_v2_winner' });
    expect(ml.selection.side).toBe('home');            // the -160 favourite
    expect(ml.modelProb).toBeGreaterThan(0.5);
    expect(ml.why).toMatch(/^Most likely winner: Kansas City Chiefs, \d+% to win\. We call the winner for the record; our picks are spreads and totals\.$/);
  });

  it('undoes the ratings’ flatness: a big favourite the ratings shade is not an automatic underdog lean', () => {
    // KC at LV: the raw projection is KC by 3.5 against LV -3, which used to read as a lean to KC +.
    const g = withEngine(game('g3', KC, LV));
    const p = build([g]).byGame[0].picks.runline;
    expect(p.selection).toMatchObject({ side: 'away', team: 'KC' });
    expect(p.edgePoints).toBeLessThan(-5);
  });

  it('assigns tiers from fixed win-chance bars, not from the rest of the slate', () => {
    const alone = build([strong()]).heroPicks[0];
    const crowded = build([strong(), flat('g2'), flat('g4', CHI, DET), flat('g5', SF, DET)]).heroPicks.find((p) => p.id === alone.id);
    expect(crowded.tier).toBe(alone.tier);
    expect(crowded.conviction.score).toBe(alone.conviction.score);
    expect(convictionFromProb(0.525)).toBeCloseTo(0.65, 2);
    expect(convictionFromProb(0.56)).toBeCloseTo(0.86, 2);
    expect(convictionFromProb(0.7)).toBe(0.89);           // never "Elite" on one number
  });

  it('holds the game to tracking when a quarterback is in doubt', () => {
    const base = game('g1', LV, KC, {
      injuries: { ok: true, away: { quarterbackStatuses: [{ name: 'LV Starter', status: 'questionable' }] }, home: { quarterbackStatuses: [] } },
    });
    const out = build([withEngine(base)]);
    expect(out.heroPicks).toHaveLength(0);
    const p = out.byGame[0].picks.runline;
    expect(p).toMatchObject({ pickRole: 'tracking', lowSignalReason: 'qb_uncertain' });
    expect(p.flags.qbInjury).toBe(true);
    expect(p.rationale.bullets.join(' ')).toContain('LV Starter is listed questionable');
  });

  it('fails closed when the injury report is missing', () => {
    const out = build([strong('g1', { injuries: undefined })]);
    expect(out.heroPicks).toHaveLength(0);
    expect(out.byGame[0].picks.runline.lowSignalReason).toBe('injury_feed_down');
    expect(out.meta.flags).toContain('injury_feed_down');
  });

  it('recommends a total the projection has 5+ points off the market', () => {
    const g = strong('g1', { market: { books: books({}, { total: 50 }) } });
    const total = build([g], {}).byGame[0].picks.total;
    expect(total).toMatchObject({ pickRole: 'hero', tier: 'tier2', selection: { side: 'under' }, modelSource: 'nfl_v2_outcome' });
    expect(total.modelProb).toBeCloseTo(0.548, 3);
    expect(total.why).toMatch(/^Our projection is \d+\.\d points against a total of 50\. Totals that far off have gone our way 59-40 \(59\.6%\) since 2006\.$/);
  });

  it('does not recommend a game more than a week out', () => {
    const out = build([strong('g1', { hoursOut: 200, now: NOW.getTime() })]);
    expect(out.heroPicks).toHaveLength(0);
    expect(out.byGame[0].picks.runline.lowSignalReason).toBe('outside_window');
  });

  it('shows a game later in the week as a draft card with its lock time', () => {
    const out = build([strong('g1', { hoursOut: 100, now: NOW.getTime() })]);
    expect(out.heroPicks.length).toBeGreaterThan(0);
    expect(out.byGame[0].card).toMatchObject({ phase: 'draft', lockLabel: expect.stringMatching(/9 AM PT/) });
    expect(out.heroPicks[0].card.phase).toBe('draft');
  });

  it('recommends an under in strong wind and says why', () => {
    const g = withEngine(game('g1', SF, BUF), { weather: { tempF: 34, windMph: 21, hoursOut: 20, source: 'nws' } });
    const out = build([g]);
    const total = out.heroPicks.find((p) => p.market.type === 'total');
    expect(total).toMatchObject({ selection: { side: 'under' }, modelSource: 'nfl_v2_wind' });
    expect(['tier1', 'tier2']).toContain(total.tier);
    expect(total.rationale.headline).toContain('21 mph wind');
    expect(total.betScore.components.situationalEdge).toBe(1);
  });

  it('makes no spread or total call without model data, and says the game is held', () => {
    const g = withEngine(game('g1', LV, KC), { m: { ok: false, reasons: ['nflverse unavailable'] } });
    const out = build([g]);
    expect(out.meta.flags).toContain('model_data_gap');
    expect(out.byGame[0].projection).toBeNull();
    expect(out.heroPicks).toHaveLength(0);
    expect(out.byGame[0].picks.runline).toBeNull();
    expect(out.byGame[0].picks.total).toBeNull();
    // Without the schedule file there is no named starter to check against the injury report.
    expect(out.byGame[0].picks.moneyline.lowSignalReason).toBe('qb_uncertain');
  });

  it('shapes each pick for the picks table: id, market, side, line, price, slugs and a positive score', () => {
    const out = build([hook(), flat()]);
    for (const p of out.fullSlatePicks) {
      expect(p.id).toBe(`${p.gameId}-${p.market.type}-${p.selection.side}`);
      expect(['moneyline', 'runline', 'total']).toContain(p.market.type);
      expect(['home', 'away', 'over', 'under']).toContain(p.selection.side);
      if (p.market.type !== 'moneyline') expect(typeof p.market.line).toBe('number');
      expect(typeof p.market.priceAmerican).toBe('number');
      expect(p.matchup.awayTeam.slug).toBeTruthy();
      expect(p.matchup.homeTeam.slug).toBeTruthy();
      expect(p.betScore.total).toBeGreaterThan(0);
      expect(p.betScore.total).toBeLessThanOrEqual(1);
      expect(p.rationale.pickRole).toBe(p.pickRole);
    }
    const heroIds = new Set(out.heroPicks.map((p) => p.id));
    const trackIds = new Set(out.trackingPicks.map((p) => p.id));
    expect(out.fullSlatePicks.length).toBe(heroIds.size + trackIds.size);
    for (const id of heroIds) expect(trackIds.has(id)).toBe(false);
  });

  it('skips live, final and postponed games and games with no engine block', () => {
    const live = { ...hook(), gameId: 'live', status: 'live', gameState: { isLive: true } };
    const done = { ...hook(), gameId: 'done', status: 'final', gameState: { isFinal: true } };
    const off = { ...hook(), gameId: 'ppd', status: 'postponed' };
    const bare = game('bare', LV, KC);
    const out = build([live, done, off, bare]);
    expect(out.fullSlatePicks).toEqual([]);
    expect(out.meta.skippedGames).toBe(1);
  });

  it('returns an empty, well-formed board with no games', () => {
    const out = build([]);
    expect(out.fullSlatePicks).toEqual([]);
    expect(out.tiers).toEqual({ tier1: [], tier2: [], tier3: [] });
    expect(out.topPick).toBeNull();
    expect(out.meta.flags).toEqual([]);
  });

  it('skips a market no book has posted instead of inventing a line', () => {
    const g = withEngine(game('g5', LV, KC, { market: { books: books({}, { total: null }) } }));
    const picks = build([g]).byGame[0].picks;
    expect(picks.total).toBeNull();
    expect(picks.runline).not.toBeNull();
  });
});

describe('the reason on every pick', () => {
  const wx = { weather: { tempF: 34, windMph: 21, hoursOut: 20, source: 'google' } };

  it('gives every pick on the board a sentence and a short form', () => {
    const out = build([hook(), flat(), withEngine(game('g3', CHI, DET), wx)]);
    expect(out.fullSlatePicks.length).toBeGreaterThan(6);
    for (const p of out.fullSlatePicks) {
      expect(p.why, p.id).toMatch(/\w{3,}.*[.!?]$/);
      expect(p.whyShort.length, p.id).toBeGreaterThan(10);
      expect(p.whyShort.length, p.id).toBeLessThan(p.why.length);
      expect(p.rationale.why).toBe(p.why);         // stored with the pick, so it survives a lock
    }
  });

  it('explains a spread pick by the projection, the line and the record behind it', () => {
    const p = build([strong(), flat()]).heroPicks[0];
    expect(p.why).toMatch(/^Our projection makes it KC by \d+\.\d against a line of KC -3\. Gaps of 5\+ points have covered 123-106 \(53\.7%\) since 2006\.$/);
    expect(p.whyShort).toMatch(/^Projection KC by \d+\.\d, line KC -3$/);
  });

  it('explains a wind under by the wind, where it is, and the record behind it', () => {
    const p = build([withEngine(game('g1', SF, BUF), wx)]).heroPicks.find((x) => x.market.type === 'total');
    expect(p.why).toMatch(/^21 mph wind is forecast at Highmark Stadium\. Unders in wind like that have won \d+-\d+ \(\d+\.\d%\) since 2006/);
    expect(p.whyShort).toContain('21 mph wind');
    expect(p.environment).toMatchObject({ indoor: false });
    expect(p.environment.label).toMatch(/^Outdoors.*21 mph wind, 34°F/);
  });

  it('calls the Under in 10+ mph wind, and holds an Over outdoors until there is a forecast', () => {
    const at = (weather) => build([withEngine(game('g1', SF, BUF, { market: { books: books({}, { total: 38 }) } }), { weather })]).byGame[0].picks.total;
    // The projection is well over 38 in calm weather …
    expect(at({ tempF: 50, windMph: 6, hoursOut: 20, source: 'google' })).toMatchObject({ selection: { side: 'over' }, pickRole: 'hero' });
    // … but in 11 mph wind the Under is the likelier outcome, whatever the projection says.
    const windy = at({ tempF: 50, windMph: 11, hoursOut: 20, source: 'google' });
    expect(windy).toMatchObject({ selection: { side: 'under' }, pickRole: 'hero', modelSource: 'nfl_v2_wind' });
    expect(windy.modelProb).toBeCloseTo(0.529, 3);    // the projection disagrees, so the weaker record
    const unknown = at(null);
    expect(unknown).toMatchObject({ selection: { side: 'over' }, pickRole: 'tracking', lowSignalReason: 'no_forecast' });
  });

  it('says a lean is a lean, and why a held pick is held', () => {
    const lean = build([flat()]).byGame[0].picks.runline;
    expect(lean.why).toMatch(/^Lean only, not a recommended pick: our projection makes it BUF by/);
    const held = build([withEngine(game('g1', LV, KC, {
      injuries: { ok: true, away: { quarterbackStatuses: [{ name: 'LV Starter', status: 'questionable' }] }, home: { quarterbackStatuses: [] } },
    }))]).byGame[0].picks.runline;
    expect(held.why).toMatch(/^Held back: a starting quarterback is in doubt/);
    expect(held.whyShort).toMatch(/^Held, quarterback in doubt/);
  });

  it('notes where a neutral-site game is played and whether it is under a roof', () => {
    const mexico = { ...game('g1', LV, KC), venue: { name: 'Estadio Banorte', indoor: null, neutralSite: true } };
    const outdoors = withEngine(mexico, { weather: { tempF: 61, windMph: 7, hoursOut: 20, source: 'google' } });
    expect(outdoors.engine.env).toMatchObject({ indoor: false, venue: 'Estadio Banorte', city: 'Mexico City', neutral: true, wind: 7 });
    expect(outdoors.engine.env.label).toBe('Outdoors at Estadio Banorte, Mexico City: 7 mph wind, 61°F');
    expect(build([outdoors]).byGame[0].picks.total.rationale.bullets.join(' ')).toContain('Conditions: Outdoors at Estadio Banorte');

    const dome = withEngine({ ...game('g2', SF, BUF), venue: { name: 'Caesars Superdome', indoor: null, neutralSite: true } }, wx);
    expect(dome.engine.env).toMatchObject({ indoor: true, wind: null });
    expect(dome.engine.env.label).toBe('Indoors at Caesars Superdome');
    expect(build([dome]).heroPicks.filter((p) => p.modelSource === 'nfl_v2_wind')).toHaveLength(0);

    const unknown = withEngine({ ...game('g3', CHI, DET), venue: { name: 'Nowhere Field', indoor: null, neutralSite: true } }, wx);
    expect(unknown.engine.env).toMatchObject({ located: false, city: null });
  });

  it('states a pick the same way in emails and the briefing, reason included', () => {
    const out = build([strong(), flat()]);
    const [top] = recommendedPicks(out);
    expect(summarizePick(top)).toMatchObject({ matchup: 'LV at KC', pick: 'KC -3', price: '-110' });
    expect(summarizePick(top).why).toBe(top.why);
    // A pick locked before the reason existed still gets its headline.
    expect(pickWhy({ rationale: { headline: 'Old headline' } })).toBe('Old headline.');
  });

  it('keeps the reason on a locked pick and on one demoted behind it', () => {
    const out = build([strong()]);
    const p = out.heroPicks[0];
    const row = { game_id: p.gameId, market_type: p.market.type, selection_side: p.selection.side, line_value: p.market.line,
      price_american: p.market.priceAmerican, tier: p.tier, book: 'BetMGM', locked_at: '2026-11-21T15:00:00Z', expected_value: p.ev,
      payload: { ...p, why: undefined, whyShort: undefined } };
    const locked = applyLocks(out, [row]).heroPicks[0];
    expect(locked.why).toBe(p.why);                // from the stored rationale

    // Locked before the field existed: rebuilt from the stored ticket, in the past tense.
    const old = { ...row, payload: { ...p, why: undefined, whyShort: undefined, rationale: { headline: p.rationale.headline, bullets: [], pickRole: 'hero' } } };
    const legacy = applyLocks(out, [old]).heroPicks[0];
    expect(legacy.why).toMatch(/^BetMGM was paying -110 on KC -3 when this pick was locked; the market’s fair price was -\d+\. That gap was [+-]\d\.\d% expected value\.$/);
    const windOld = { ...old, market_type: 'total', selection_side: 'under', line_value: 40.5, price_american: -105, book: 'DraftKings', expected_value: 0.047,
      payload: { ...old.payload, modelSource: 'nfl_v2_wind', market: { type: 'total', line: 40.5, priceAmerican: -105 }, selection: { side: 'under', label: 'Under 40.5' },
        rationale: { headline: 'Under 40.5: 15 mph wind and -105 at DraftKings', bullets: [], pickRole: 'hero' } } };
    const windLegacy = applyLocks(out, [windOld]).heroPicks[0];
    expect(windLegacy.why).toBe('15 mph wind was forecast when this pick was locked, and unders have won 57% of the time in wind that strong since 2003. DraftKings’s -105 on Under 40.5 was +4.7% expected value.');
  });
});

describe('v3.2.0 defaults (Dec 30, 2026 audit)', () => {
  const live = (games, opts = {}) => buildNflPicksV2({ games, now: NOW, ...opts });
  const windy = () => withEngine(game('g1', SF, BUF, { market: { books: books({}, { total: 38 }) } }), { weather: { tempF: 50, windMph: 14, hoursOut: 20, source: 'google' } });

  it('posts a total 5+ points off the market as a lean, not a pick', () => {
    const total = live([withEngine(game('g1', SF, BUF, { market: { books: books({}, { total: 38 }) } }), { weather: { tempF: 50, windMph: 4, hoursOut: 20, source: 'google' } })]).byGame[0].picks.total;
    expect(total).toMatchObject({ pickRole: 'tracking', lowSignalReason: 'no_strong_signal' });
    expect(total.tier).toBe('tracking');
  });

  it('recommends a wind under only while the total has not dropped a point from its opener', () => {
    const at = (open) => live([windy()], open == null ? {} : { opens: { g1: { total: open } } }).byGame[0].picks.total;
    expect(at(38.5)).toMatchObject({ selection: { side: 'under' }, pickRole: 'hero', modelSource: 'nfl_v2_wind' });
    expect(at(39)).toMatchObject({ selection: { side: 'under' }, pickRole: 'tracking' });   // already down a point: priced in
    expect(at(null)).toMatchObject({ selection: { side: 'under' }, pickRole: 'tracking' }); // no opener on file: cannot tell
    expect(at(39).rationale.bullets.join(' ')).toMatch(/opened at 39/i);
    expect(at(39).rationale.bullets[0]).toMatch(/already dropped for this wind/);
    expect(at(null).rationale.bullets[0]).toMatch(/no opening total on file/);
  });
});
