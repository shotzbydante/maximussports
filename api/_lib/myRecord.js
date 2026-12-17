/**
 * My Record: a person's own scoreboard, built from what they did on Maximus.
 *
 *   - Your slip: every pick they saved (slip_items), graded at the line and
 *     price they saved it at, with units at that price and whether the
 *     number beat the closing line.
 *   - Picks you looked at: every recommended pick they opened (pick_views),
 *     graded at the line they saw, one per pick.
 *
 * Grading follows the Called It rules (calledIt.js): a saved pick at the
 * same line is used when there is one; otherwise the line is graded against
 * the game's final score. Nothing here is a bet the person placed: it is
 * what they saved or looked at, and the page and email say so.
 *
 * Free and Pro see the same record.
 */
import { gradeAtLine, lineFromLabel } from './calledIt.js';
import { resolveTeamLogo } from '../../src/utils/teamLogo.js';

const DAY = 86_400_000;
export const WINDOW_DAYS = 30;
export const MAX_ROWS = 500;

const SETTLED = new Set(['won', 'lost', 'push']);
const near = (a, b) => a != null && b != null && Math.abs(Number(a) - Number(b)) < 0.01;
const num = (x) => (x == null || x === '' || !Number.isFinite(Number(x)) ? null : Number(x));

/** Profit on one unit at an American price; null with no price. */
export function unitsFor(status, price) {
  const p = num(price);
  if (status === 'push') return 0;
  if (status === 'lost') return -1;
  if (status !== 'won' || p == null || (p > -100 && p < 100)) return null;
  return p > 0 ? p / 100 : 100 / Math.abs(p);
}

/** Moneyline from the final score: the side in the key won outright. */
export function gradeMoneyline(pickKey, score) {
  const side = /-(?:moneyline|ml)-(home|away)$/i.exec(String(pickKey ?? ''))?.[1];
  if (!side || !score || score.away == null || score.home == null) return null;
  const mine = side === 'home' ? score.home : score.away;
  const theirs = side === 'home' ? score.away : score.home;
  return mine > theirs ? 'won' : mine < theirs ? 'lost' : 'push';
}

/**
 * Did the number someone took beat where the market closed? Over: a lower
 * total is better. Under and spreads: a higher number is better.
 * @returns {boolean|null} null when either number is missing, they match, or a moneyline
 */
export function beatClose(pickKey, label, line, close) {
  const l = num(line); const c = num(close);
  // Same number as the close: neither beat nor missed, so it is left out.
  if (l == null || c == null || near(l, c)) return null;
  const key = String(pickKey ?? ''); const text = String(label ?? '');
  if (/-total-over$/i.test(key) || /^over\b/i.test(text)) return l < c;
  if (/-total-under$/i.test(key) || /^under\b/i.test(text)) return l > c;
  if (/-(?:spread|runline)-(home|away)$/i.test(key)) return l > c;
  return null;
}

/**
 * A team's logo: the one saved with the pick when there is one, else the
 * sport's own ESPN logo for the slug. College slugs that are ESPN ids
 * ("ncaa-2348") map straight to ESPN's college logo.
 */
export function logoFor(sport, slug, saved = null) {
  if (saved) return saved;
  const id = /^ncaa-(\d+)$/i.exec(String(slug ?? ''))?.[1];
  if (id) return `https://a.espncdn.com/i/teamlogos/ncaa/500/${id}.png`;
  return slug ? resolveTeamLogo({ sport, slug }) : null;
}

/** "troy-trojans" -> "Troy Trojans"; an id-only slug ("ncaa-2348") -> null. */
export function slugName(slug) {
  const bare = String(slug ?? '').replace(/^[a-z]+:/, '');
  if (!bare || /^[a-z]+-\d+$/i.test(bare)) return null;
  if (/^[a-z]{2,4}$/.test(bare)) return bare.toUpperCase();
  return bare.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

/**
 * The graded facts for each game and each pick, from picks + pick_results.
 * @returns {{ byKey: Map, scoreByGame: Map, closeByKey: Map, teamsByGame: Map }}
 */
export function indexGraded(pickRows = [], resultRows = []) {
  const results = new Map(resultRows.map((r) => [r.pick_id, r]));
  const byKey = new Map();
  const scoreByGame = new Map();
  const closeByKey = new Map();
  const teamsByGame = new Map();
  const rows = [...pickRows].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  for (const row of rows) {
    const k = `${row.sport}:${row.pick_key}`;
    const g = `${row.sport}:${row.game_id}`;
    if (row.closing_line != null && !closeByKey.has(k)) closeByKey.set(k, Number(row.closing_line));
    // Names from a saved payload win; a bare slug is only a last resort.
    const m = row.payload?.matchup || {};
    const named = m.awayTeam && m.homeTeam;
    const have = teamsByGame.get(g);
    if (named && (!have || have.fromSlug)) {
      teamsByGame.set(g, {
        away: m.awayTeam.shortName || m.awayTeam.abbrev || m.awayTeam.name || null,
        home: m.homeTeam.shortName || m.homeTeam.abbrev || m.homeTeam.name || null,
        awayLogo: logoFor(row.sport, m.awayTeam.slug || row.away_team_slug, m.awayTeam.logo),
        homeLogo: logoFor(row.sport, m.homeTeam.slug || row.home_team_slug, m.homeTeam.logo),
      });
    } else if (!have && row.away_team_slug && row.home_team_slug) {
      teamsByGame.set(g, {
        away: slugName(row.away_team_slug), home: slugName(row.home_team_slug), fromSlug: true,
        awayLogo: logoFor(row.sport, row.away_team_slug), homeLogo: logoFor(row.sport, row.home_team_slug),
      });
    }
    const res = results.get(row.id);
    if (!res || !SETTLED.has(res.status)) continue;
    const score = res.final_away_score != null && res.final_home_score != null ? { away: res.final_away_score, home: res.final_home_score } : null;
    if (score && !scoreByGame.has(g)) scoreByGame.set(g, { ...score, settledAt: res.settled_at });
    const list = byKey.get(k) || [];
    list.push({ status: res.status, line: row.line_value == null ? null : Number(row.line_value), settledAt: res.settled_at });
    byKey.set(k, list);
  }
  return { byKey, scoreByGame, closeByKey, teamsByGame };
}

/** Grade one call at the line the person had. 'pending' until the game is graded. */
export function gradeCall({ sport, pick_key, game_id, label, line }, idx) {
  const k = `${sport}:${pick_key}`;
  const seen = line != null ? Number(line) : lineFromLabel(label);
  const versions = idx.byKey.get(k) || [];
  const exact = versions.find((v) => (seen == null ? v.line == null : near(v.line, seen)));
  if (exact) return { status: exact.status, settledAt: exact.settledAt, score: idx.scoreByGame.get(`${sport}:${game_id}`) || null };
  const score = idx.scoreByGame.get(`${sport}:${game_id}`);
  if (!score) return { status: 'pending', settledAt: null, score: null };
  const status = gradeAtLine(label, pick_key, score) || gradeMoneyline(pick_key, score);
  return status ? { status, settledAt: score.settledAt, score } : { status: 'pending', settledAt: null, score };
}

const blankTally = () => ({ won: 0, lost: 0, push: 0, pending: 0 });

function tallyOf(items) {
  const t = blankTally();
  for (const it of items) t[it.status] = (t[it.status] || 0) + 1;
  return t;
}

const gameIdOf = (sport, row) => row.game_id ?? (String(row.pick_key).match(/(\d{6,})/)?.[1] ?? null);

/**
 * The whole record for one person.
 * @param {object} input { slip: slip_items rows, views: pick_views rows, idx: indexGraded(), now }
 */
export function buildMyRecord({ slip = [], views = [], idx, now = Date.now(), sinceDays = WINDOW_DAYS } = {}) {
  const since = now - sinceDays * DAY;

  const slipItems = slip.map((row) => {
    const s = row.snapshot || {};
    const call = { sport: row.sport, pick_key: row.pick_key, game_id: gameIdOf(row.sport, row), label: s.label ?? null, line: s.line ?? null };
    const g = gradeCall(call, idx);
    const close = idx.closeByKey.get(`${row.sport}:${row.pick_key}`) ?? null;
    const teams = idx.teamsByGame.get(`${row.sport}:${call.game_id}`) || {};
    return {
      sport: row.sport, pick_key: row.pick_key, label: call.label, line: num(call.line), price: num(s.price), book: s.book ?? null,
      recommended: s.recommended === true, startTime: s.start_time ?? null, addedAt: row.added_at,
      away: s.away?.short || s.away?.name || teams.away || null, home: s.home?.short || s.home?.name || teams.home || null,
      awayLogo: logoFor(row.sport, s.away?.slug, s.away?.logo) || teams.awayLogo || null,
      homeLogo: logoFor(row.sport, s.home?.slug, s.home?.logo) || teams.homeLogo || null,
      status: g.status, score: g.score ? { away: g.score.away, home: g.score.home } : null, settledAt: g.settledAt,
      units: unitsFor(g.status, s.price), close, beatClose: beatClose(row.pick_key, call.label, call.line, close),
    };
  }).filter((it) => Date.parse(it.addedAt || it.startTime || 0) >= since || it.status === 'pending');

  // One entry per pick viewed: the first time they saw it, at the line they saw.
  const firstView = new Map();
  for (const v of [...views].sort((a, b) => Date.parse(a.first_viewed_at) - Date.parse(b.first_viewed_at))) {
    if (!v.recommended || !v.selection_label) continue;
    if (Date.parse(v.first_viewed_at) < since) continue;
    const k = `${v.sport}:${v.pick_key}`;
    if (!firstView.has(k)) firstView.set(k, v);
  }
  const lookedItems = [...firstView.values()].map((v) => {
    const g = gradeCall({ sport: v.sport, pick_key: v.pick_key, game_id: v.game_id, label: v.selection_label, line: null }, idx);
    const teams = idx.teamsByGame.get(`${v.sport}:${v.game_id}`) || {};
    return { sport: v.sport, pick_key: v.pick_key, label: v.selection_label, viewedAt: v.first_viewed_at, away: teams.away || null, home: teams.home || null, awayLogo: teams.awayLogo || null, homeLogo: teams.homeLogo || null, status: g.status, score: g.score ? { away: g.score.away, home: g.score.home } : null, settledAt: g.settledAt };
  });

  const settledSlip = slipItems.filter((i) => SETTLED.has(i.status));
  const priced = settledSlip.filter((i) => i.units != null);
  const closeChecked = slipItems.filter((i) => i.beatClose != null);
  const bySport = {};
  for (const it of [...slipItems, ...lookedItems]) {
    const b = bySport[it.sport] || (bySport[it.sport] = { slip: blankTally(), looked: blankTally() });
    b[slipItems.includes(it) ? 'slip' : 'looked'][it.status] += 1;
  }
  const pendingLast = (a, b) => (a.status === 'pending') - (b.status === 'pending');
  const newestFirst = (a, b) => pendingLast(a, b) || Date.parse(b.settledAt || b.startTime || b.viewedAt || b.addedAt || 0) - Date.parse(a.settledAt || a.startTime || a.viewedAt || a.addedAt || 0);

  return {
    windowDays: sinceDays,
    slip: {
      tally: tallyOf(slipItems),
      units: priced.length ? Math.round(priced.reduce((s, i) => s + i.units, 0) * 100) / 100 : null,
      pricedCount: priced.length,
      beatClose: closeChecked.length ? { beat: closeChecked.filter((i) => i.beatClose).length, of: closeChecked.length } : null,
      items: slipItems.sort(newestFirst),
    },
    looked: { tally: tallyOf(lookedItems), items: lookedItems.sort(newestFirst) },
    bySport,
    empty: slipItems.length === 0 && lookedItems.length === 0,
  };
}

const chunk = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, (i + 1) * n));

/** Read everything one person's record needs. */
export async function loadMyRecord(sb, userId, { now = Date.now(), sinceDays = WINDOW_DAYS } = {}) {
  const sinceIso = new Date(now - sinceDays * DAY).toISOString();
  const [{ data: slip, error: sErr }, { data: views, error: vErr }] = await Promise.all([
    sb.from('slip_items').select('sport, pick_key, game_id, slate_date, snapshot, added_at').eq('user_id', userId).limit(MAX_ROWS),
    sb.from('pick_views').select('sport, pick_key, game_id, selection_label, recommended, first_viewed_at').eq('user_id', userId).eq('recommended', true).gte('first_viewed_at', sinceIso).limit(MAX_ROWS),
  ]);
  if (sErr) throw new Error(`slip_items: ${sErr.message}`);
  if (vErr) throw new Error(`pick_views: ${vErr.message}`);

  const gamesBySport = new Map();
  for (const r of [...(slip || []), ...(views || [])]) {
    const g = gameIdOf(r.sport, r);
    if (g) gamesBySport.set(r.sport, (gamesBySport.get(r.sport) || new Set()).add(String(g)));
  }
  const pickRows = [];
  for (const [sport, games] of gamesBySport) {
    for (const part of chunk([...games], 100)) {
      const { data, error } = await sb.from('picks')
        .select('id, sport, game_id, pick_key, line_value, closing_line, away_team_slug, home_team_slug, payload, created_at')
        .eq('sport', sport).in('game_id', part).limit(5000);
      if (error) throw new Error(`picks: ${error.message}`);
      pickRows.push(...(data || []));
    }
  }
  const resultRows = [];
  for (const part of chunk(pickRows.map((p) => p.id), 200)) {
    const { data, error } = await sb.from('pick_results').select('pick_id, status, final_away_score, final_home_score, settled_at').in('pick_id', part);
    if (error) throw new Error(`pick_results: ${error.message}`);
    resultRows.push(...(data || []));
  }
  return buildMyRecord({ slip: slip || [], views: views || [], idx: indexGraded(pickRows, resultRows), now, sinceDays });
}
