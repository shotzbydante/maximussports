/**
 * Signals: the handful of reasons the engines recommend a pick, each graded
 * on its own. Pure.
 *
 * A "signal" is one rule that turns a game into a recommended pick: an NBA
 * Top Play total, a college spread a point and a half better than the
 * market, an NFL under in the wind. The calibration job
 * (api/cron/picks/calibrate.js) grades each one every morning from the
 * settled picks and writes the result where the builders read it:
 *
 *   - the season record, which the NBA engine turns into a win chance
 *     (it used to be pasted into outcome.js by hand);
 *   - the record over the signal's last N decided picks. When that window is
 *     full and under break-even, the signal goes on probation: its picks
 *     are still written and graded, as leans, and come back as picks when
 *     the window is back above the bar.
 *
 * New rows carry the signal's key in bet_score_components.signal. Older
 * rows are recognised by sport, market, tier and model version.
 */

/** A -110 bet has to win this often to break even. */
export const BREAK_EVEN = 0.524;
/** Graded picks before this date belong to engines that no longer run. */
export const SIGNALS_SINCE = '2026-11-22';

export const SIGNALS = Object.freeze({
  nba_total_tier1: { sport: 'nba', label: 'NBA Top Play totals', window: 50 },
  // 30, not 50: tier 2 is the signal closest to the line, so it is watched on a shorter leash.
  nba_total_tier2: { sport: 'nba', label: 'NBA recommended totals', window: 30 },
  // A lean since v3.4.0 (Dec 30, 2026): 805-764 against true closing spreads, under break-even.
  nba_signal_agree: { sport: 'nba', label: 'NBA spreads: two or more signals agree', window: 50 },
  nba_rest_spot: { sport: 'nba', label: 'NBA rested road team (a lean since Dec 30)', window: 50, held: true },
  // 100, not 50: college posts dozens of picks a night, so 50 is one slate and one cold night
  // (Dec 15 2026 totals went 8-16) would sideline a signal that is winning over weeks.
  ncaam_spread: { sport: 'ncaam', label: 'College spreads, 1.5+ points better than the market', window: 100 },
  ncaam_total: { sport: 'ncaam', label: 'College totals, 1.5+ points better than the market (1+ before Dec 27)', window: 100 },
  // On trial since ncaam-picks-v2.4.0: 575-508 (53.1%) against the close since 2023-24 in replay (ncaam/picks/boxSignals.js).
  ncaam_box: { sport: 'ncaam', label: 'College spreads from recent box scores: shooting luck, who sat out (on trial)', window: 100, held: true },
  nfl_wind_under: { sport: 'nfl', label: 'NFL unders in 10+ mph wind (total not yet dropped, since Dec 30)', window: 50 },
  nfl_spread_gap: { sport: 'nfl', label: 'NFL spreads 5+ points off our projection', window: 50 },
  // A lean since v3.2.0 (Dec 30, 2026): 31-32 since 2020 at 5+ points.
  nfl_total_gap: { sport: 'nfl', label: 'NFL totals 4+ points off our projection (a lean since Dec 30)', window: 50, held: true },
  // Held on purpose and graded apart, so the record says whether the hold is right (a losing record here means it is).
  nba_total_wide_gap: { sport: 'nba', label: 'NBA totals held: 10+ points off the market', window: 50, held: true },
  nba_injury_hold: { sport: 'nba', label: 'NBA picks held: a leading player in doubt', window: 50, held: true },
});

/**
 * The closing-line gate (Dec 26, 2026 audit). Beating the closing number is
 * the earliest sign a signal is real: college picks that lost to the close
 * went 14-32. A signal whose recent picks have, on average, been worse than
 * the closing line goes on probation even while its record is above water,
 * once at least CLV_MIN_PICKS of that window carry a closing line.
 */
export const CLV_MIN_PICKS = 20;

const HERO = new Set(['tier1', 'tier2', 'tier3']);
const DECIDED = new Set(['won', 'lost']);

/**
 * Which signal a stored pick belongs to, or null.
 * @param {object} row  picks columns: sport, tier, market_type, model_version, slate_date,
 *                      bet_score_components, and `driver` (payload.outcome.driver) where a sport saves one
 */
export function signalOf(row) {
  if (!row) return null;
  const tag = row.bet_score_components?.signal;
  if (tag && SIGNALS[tag]) return tag;
  if (!HERO.has(row.tier)) return null;
  const v = String(row.model_version || '');
  if (row.sport === 'nba') {
    if (row.market_type === 'total' && (row.tier === 'tier1' || row.tier === 'tier2')) return `nba_total_${row.tier}`;
    if (row.market_type === 'runline' && v.startsWith('nba-picks-v3')) return 'nba_rest_spot';
    return null;
  }
  if (row.sport === 'ncaam') {
    // Totals were already taken at a point better in v2.0.0. Spreads were taken at one point then, a different rule.
    if (row.market_type === 'total' && v.startsWith('ncaam-picks-v2')) return 'ncaam_total';
    return null;
  }
  if (row.sport === 'nfl' && v.startsWith('nfl-picks-v3')) {
    if (row.driver === 'wind') return 'nfl_wind_under';
    if (row.market_type === 'runline') return 'nfl_spread_gap';
    if (row.market_type === 'total') return 'nfl_total_gap';
  }
  return null;
}

/** Units for one graded pick: the stored figure, or a -110 ticket when an older row has none. */
function unitsOf(row) {
  if (typeof row.units === 'number' && Number.isFinite(row.units)) return row.units;
  return row.status === 'won' ? 0.91 : row.status === 'lost' ? -1 : 0;
}

const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const rate = (won, lost) => (won + lost > 0 ? r3(won / (won + lost)) : null);

/**
 * One pick per game, market and side: a locked row ahead of an unlocked one, then the newest.
 * (Results sit on one row per pick already; this keeps a re-run from counting twice.)
 */
export function onePerPick(rows = []) {
  const best = new Map();
  const stamp = (r) => `${r.locked_at ? '1' : '0'}|${r.locked_at || ''}|${r.created_at || ''}`;
  for (const r of rows) {
    const key = `${r.sport}|${r.game_id}|${r.market_type}|${r.selection_side}`;
    const cur = best.get(key);
    if (!cur || stamp(r) > stamp(cur)) best.set(key, r);
  }
  return [...best.values()];
}

/**
 * Grade every signal.
 * @param {Array<object>} rows  graded picks: the columns signalOf reads, plus status, units, clv_points,
 *                              start_time, game_id, selection_side, locked_at, created_at
 * @returns {{ generatedAt:string, since:string, breakEven:number, signals:Record<string, object> }}
 */
export function buildSignalScorecard(rows = [], { now = new Date(), since = SIGNALS_SINCE } = {}) {
  const bySignal = new Map(Object.keys(SIGNALS).map((k) => [k, []]));
  for (const row of onePerPick(rows)) {
    if (since && String(row.slate_date || '') < since) continue;
    const key = signalOf(row);
    if (key) bySignal.get(key).push(row);
  }
  const signals = {};
  for (const [key, def] of Object.entries(SIGNALS)) {
    const list = bySignal.get(key).sort((a, b) => String(b.start_time || b.slate_date).localeCompare(String(a.start_time || a.slate_date)));
    const count = (xs, status) => xs.filter((r) => r.status === status).length;
    const decided = list.filter((r) => DECIDED.has(r.status));
    const recent = decided.slice(0, def.window);
    const clv = list.map((r) => r.clv_points).filter((v) => typeof v === 'number' && Number.isFinite(v));
    const won = count(list, 'won'), lost = count(list, 'lost');
    const last = { n: recent.length, won: count(recent, 'won'), lost: count(recent, 'lost') };
    last.winRate = rate(last.won, last.lost);
    const recentClv = recent.map((r) => r.clv_points).filter((v) => typeof v === 'number' && Number.isFinite(v));
    last.clv = recentClv.length ? { points: r2(recentClv.reduce((s, v) => s + v, 0) / recentClv.length), picks: recentClv.length } : null;
    // Probation needs a full window: a new signal is not judged on a handful of games.
    const full = last.n >= def.window;
    const underWater = full && last.winRate < BREAK_EVEN;
    const losingToClose = full && !!last.clv && last.clv.picks >= CLV_MIN_PICKS && last.clv.points < 0;
    // A hold is never "on probation": it is already a lean.
    const probation = !def.held && (underWater || losingToClose);
    signals[key] = {
      key, sport: def.sport, label: def.label, window: def.window,
      record: { won, lost, push: count(list, 'push') },
      winRate: rate(won, lost),
      units: r2(list.reduce((s, r) => s + unitsOf(r), 0)),
      clv: clv.length ? { points: r2(clv.reduce((s, v) => s + v, 0) / clv.length), picks: clv.length } : null,
      last,
      probation,
      probationWhy: probation ? (underWater ? 'record' : 'closing_line') : null,
      ...(def.held ? { held: true } : {}),
      // How many of the graded picks were made while on probation (stored as leans).
      shadow: list.filter((r) => !HERO.has(r.tier)).length,
      latest: list[0]?.slate_date || null,
    };
  }
  return { generatedAt: now.toISOString(), since, breakEven: BREAK_EVEN, signals, tests: buildShadowTests(rows, { since }) };
}

/**
 * The shadow tests: ideas that are logged with every pick but do not change
 * one. Each compares the recommended picks a flag would have dropped with
 * the ones it would have kept, so the case for a rule is a record, not a hunch.
 *
 *   moved_against   the market had moved a point or more against the pick when we made it
 *   sharp_book      the pick's number came from a market-leading book (college)
 *   anchor          the pick still had an edge against a consensus that weights those books up (college)
 *   box_signals     college: recommended spreads the box score signals were with, or against
 *   season_total    NBA: the season-scoring total is on the same side as the pick
 *   nba_signals     NBA spreads: the side each of the five shadow signals named (star, luck, short, rest, agree)
 *   sharp_line      NFL and NBA: calls the sharpest book's number agreed with, against the rest
 *   recent_total    NBA totals: the old week-of-scores projection on the same side as the call, or not
 *   early           our side at the first number we saw for a game (added by the calibration job from early_calls)
 *   model_disagrees college winner calls: our own ratings made the other team likelier (`flagged`),
 *                   and calls made from the ratings because no book had the game (`no_line`)
 *
 * Only rows saved with a `measure` block count (v3.3.0 NBA, v3.1.0 NFL, v2.2.0 college, and later);
 * model_disagrees counts college winner calls saved with a `winModel` block (Dec 30, 2026 on).
 */
export function buildShadowTests(rows = [], { since = SIGNALS_SINCE } = {}) {
  const tests = {};
  const add = (test, sport, bucket, row) => {
    const t = (tests[test] ||= {});
    const s = (t[sport] ||= {});
    const b = (s[bucket] ||= { won: 0, lost: 0, units: 0 });
    b[row.status] += 1;
    b.units = r2(b.units + unitsOf(row));
  };
  for (const row of onePerPick(rows)) {
    if (since && String(row.slate_date || '') < since) continue;
    if (!DECIDED.has(row.status)) continue;
    const wm = row.bet_score_components?.winModel;
    if (row.sport === 'ncaam' && row.market_type === 'moneyline' && wm && typeof wm.p === 'number') {
      add('model_disagrees', row.sport, wm.called ? 'no_line' : wm.disagrees ? 'flagged' : 'rest', row);
    }
    const m = row.bet_score_components?.measure;
    if (!m || typeof m !== 'object') continue;
    const hero = HERO.has(row.tier);
    if (hero && typeof m.move === 'number') add('moved_against', row.sport, m.against ? 'flagged' : 'rest', row);
    if (hero && row.sport === 'ncaam') {
      if (m.box?.side) add('box_signals', row.sport, m.box.side === row.selection_side ? 'agree' : 'disagree', row);
      add('sharp_book', row.sport, m.sharpBook ? 'flagged' : 'rest', row);
      if (typeof m.anchorEdge === 'number') add('anchor', row.sport, m.anchorEdge > 0 ? 'rest' : 'flagged', row);
    }
    // Dec 30, 2026 audit. The five NBA shadow signals: each names a side of the spread; the row's
    // own result is turned around when the signal's side is the other one.
    if (row.sport === 'nba' && row.market_type === 'runline' && m.sig && typeof m.sig === 'object') {
      for (const [key, side] of Object.entries(m.sig)) {
        if (side !== 'home' && side !== 'away') continue;
        const same = side === row.selection_side;
        add('nba_signals', 'nba', key, same ? row : { ...row, status: row.status === 'won' ? 'lost' : 'won', units: null });
      }
    }
    // The sharp book's number against ours: did calls the sharp book had already moved toward do better?
    if ((row.sport === 'nba' || row.sport === 'nfl') && typeof m.sharpEdge === 'number') {
      add('sharp_line', row.sport, `${hero ? 'picks' : 'leans'}_${m.sharpEdge > 0 ? 'sharp_agrees' : m.sharpEdge < 0 ? 'sharp_disagrees' : 'level'}`, row);
    }
    // NBA totals: the old week-of-scores number, now logged beside the model's.
    if (row.sport === 'nba' && row.market_type === 'total' && typeof m.old === 'number' && typeof m.line === 'number' && m.old !== m.line) {
      const oldSide = m.old > m.line ? 'over' : 'under';
      add('recent_total', row.sport, `${hero ? 'picks' : 'leans'}_${oldSide === row.selection_side ? 'agree' : 'disagree'}`, row);
    }
    if (row.sport === 'nba' && row.market_type === 'total' && typeof m.alt === 'number' && typeof m.line === 'number' && m.alt !== m.line) {
      const altSide = m.alt > m.line ? 'over' : 'under';
      add('season_total', row.sport, `${hero ? 'picks' : 'leans'}_${altSide === row.selection_side ? 'agree' : 'disagree'}`, row);
    }
  }
  for (const t of Object.values(tests)) for (const s of Object.values(t)) for (const b of Object.values(s)) b.winRate = rate(b.won, b.lost);
  return tests;
}

/** "17-6 (73.9%)" */
export function signalRecordText(s) {
  if (!s?.record) return '';
  const { won, lost } = s.record;
  return `${won}-${lost}${won + lost ? ` (${((100 * won) / (won + lost)).toFixed(1)}%)` : ''}`;
}
