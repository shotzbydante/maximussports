/**
 * College box scores for the shadow spread signals: each team's shooting
 * luck and who sat out its last game, rebuilt each morning and kept in KV
 * for the picks builder.
 *
 * Source: sportsdataverse's hoopR files (ESPN box scores, refreshed daily).
 * Team ids and game ids are ESPN's. The maths is in
 * src/features/ncaam/picks/boxSignals.js; this file only loads, reduces and
 * stores. Best effort: with no notes the board is built without the signals.
 */

import { parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import { createCache } from '../_cache.js';
import { getJson, setJson } from '../_globalCache.js';
import { createBoxTracker } from '../../src/features/ncaam/picks/boxSignals.js';
import { dayOf } from '../../src/features/nba/picks/v2/model.js';

export const KV_NCAAM_BOX = 'ncaam:box:v1';
const BASE = 'https://raw.githubusercontent.com/sportsdataverse/hoopR-mbb-data/main/mbb';
const TTL_SEC = 4 * 24 * 3600;
/** "Missed the last game" goes out of date quickly, so older notes than this are not used. */
export const MAX_AGE_MS = 36 * 3600 * 1000;
const FETCH_TIMEOUT_MS = 20_000;
const memo = createCache(20 * 60 * 1000);

const num = (v) => { if (v == null || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const ymd = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v || '').slice(0, 10));

export const SCHEDULE_COLUMNS = ['id', 'game_date', 'home_id', 'away_id', 'home_score', 'away_score', 'status_type_completed', 'neutral_site'];
export const TEAM_COLUMNS = ['game_id', 'team_id', 'three_point_field_goals_made', 'three_point_field_goals_attempted', 'free_throws_made', 'free_throws_attempted'];
export const PLAYER_COLUMNS = ['game_id', 'team_id', 'athlete_id', 'athlete_display_name', 'minutes', 'points'];

/** The season a college date falls in, named by the year it ends. */
export function ncaamSeasonFor(now = new Date()) {
  return now.getUTCMonth() >= 9 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
}

/** Today's Eastern date as a day number. */
export function easternDay(at = new Date()) {
  return dayOf(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at));
}

async function readParquet(path, columns) {
  const r = await fetch(`${BASE}/${path}`, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!r.ok) throw new Error(`hoopR ${r.status} for ${path}`);
  return parquetReadObjects({ file: await r.arrayBuffer(), compressors, columns });
}

/** Raw rows as finals in date order, and each side's box score. Shared with scripts/ncaam/boxBacktest.mjs. */
export function reduceBox({ schedules = [], teamBox = [], playerBox = [] }) {
  const games = new Map();
  for (const s of schedules) {
    const id = num(s.id), home = num(s.home_id), away = num(s.away_id), hp = num(s.home_score), ap = num(s.away_score);
    if (!id || !home || !away || home === away || s.status_type_completed !== true || !(hp > 0) || !(ap > 0)) continue;
    const d = ymd(s.game_date);
    games.set(id, { id: String(id), d, day: dayOf(d), home: String(home), away: String(away), hp, ap, neutral: s.neutral_site === true });
  }
  const box = new Map();
  const entry = (gameId, teamId) => {
    const key = `${num(gameId)}|${num(teamId)}`;
    if (!box.has(key)) box.set(key, { shot: null, players: [] });
    return box.get(key);
  };
  for (const t of teamBox) {
    if (num(t.three_point_field_goals_attempted) == null) continue;
    entry(t.game_id, t.team_id).shot = {
      tpm: num(t.three_point_field_goals_made), tpa: num(t.three_point_field_goals_attempted),
      ftm: num(t.free_throws_made), fta: num(t.free_throws_attempted),
    };
  }
  for (const p of playerBox) {
    const min = num(p.minutes);
    if (!(min > 0)) continue;
    entry(p.game_id, p.team_id).players.push({ id: String(num(p.athlete_id)), name: p.athlete_display_name || null, min, pts: num(p.points) || 0 });
  }
  return { games: [...games.values()].sort((a, b) => a.day - b.day || Number(a.id) - Number(b.id)), box };
}

/** Feed one finished game to a tracker, both sides. */
export function trackGame(tracker, g, box) {
  const h = box.get(`${g.id}|${g.home}`), a = box.get(`${g.id}|${g.away}`);
  tracker.update({ team: g.home, day: g.day, margin: g.hp - g.ap, own: h?.shot || null, opp: a?.shot || null, players: h?.players || [] });
  tracker.update({ team: g.away, day: g.day, margin: g.ap - g.hp, own: a?.shot || null, opp: h?.shot || null, players: a?.players || [] });
}

/** Every team's note as of a day. Pure given its rows. */
export function buildBoxNotes(rows, { now = new Date() } = {}) {
  const { games, box } = reduceBox(rows);
  const today = easternDay(now);
  const tracker = createBoxTracker();
  const played = games.filter((g) => g.day < today);
  for (const g of played) trackGame(tracker, g, box);
  const notes = {};
  // A game from the last three days with no result on file yet means "the last game" would be the wrong one.
  const have = new Set(played.map((g) => g.id));
  const waiting = new Set();
  for (const s of rows.schedules || []) {
    const day = dayOf(ymd(s.game_date));
    if (day >= today || today - day > 3 || have.has(String(num(s.id)))) continue;
    waiting.add(String(num(s.home_id))); waiting.add(String(num(s.away_id)));
  }
  for (const t of tracker.teams()) {
    const n = waiting.has(t) ? null : tracker.note(t);
    if (n) notes[t] = n;
  }
  return { ok: Object.keys(notes).length >= 150, asOf: now.toISOString(), dataThrough: played.at(-1)?.d || null, games: played.length, notes };
}

/** Pull the files, build the notes, store them. */
export async function refreshNcaamBox({ now = new Date(), store = true } = {}) {
  const y = ncaamSeasonFor(now);
  const [schedules, teamBox, playerBox] = await Promise.all([
    readParquet(`schedules/parquet/mbb_schedule_${y}.parquet`, SCHEDULE_COLUMNS),
    readParquet(`team_box/parquet/team_box_${y}.parquet`, TEAM_COLUMNS),
    readParquet(`player_box/parquet/player_box_${y}.parquet`, PLAYER_COLUMNS),
  ]);
  const out = buildBoxNotes({ schedules, teamBox, playerBox }, { now });
  if (store && out.ok) {
    await setJson(KV_NCAAM_BOX, out, { exSeconds: TTL_SEC });
    memo.set(KV_NCAAM_BOX, out);
  }
  return out;
}

/** The stored notes by ESPN team id, or null when there are none or they are old. Never throws. */
export async function getNcaamBox({ now = Date.now() } = {}) {
  try {
    const box = memo.get(KV_NCAAM_BOX) || await getJson(KV_NCAAM_BOX);
    if (!box?.ok || now - Date.parse(box.asOf || 0) > MAX_AGE_MS) return null;
    memo.set(KV_NCAAM_BOX, box);
    return box;
  } catch { return null; }
}
