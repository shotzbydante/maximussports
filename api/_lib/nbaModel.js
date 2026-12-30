/**
 * The NBA model's data: ratings and team notes from box scores, rebuilt
 * each morning and kept in KV for the picks builder.
 *
 * Source: sportsdataverse's hoopR files (ESPN box scores, refreshed daily):
 *   schedules/parquet/nba_schedule_Y.parquet    results
 *   team_box/parquet/team_box_Y.parquet         3-pointers made and attempted
 *   player_box/parquet/player_box_Y.parquet     who played, minutes, box line
 *
 * The maths is in src/features/nba/picks/v2/model.js. This file only loads,
 * reduces and stores. Best effort throughout: with no model the builder
 * falls back to season margins and last week's scores, as before v3.4.0.
 */

import { parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import { createCache } from '../_cache.js';
import { getJson, setJson } from '../_globalCache.js';
import { NBA_ESPN_IDS } from '../../src/sports/nba/teams.js';
import { fitRatings, createTracker, dayOf } from '../../src/features/nba/picks/v2/model.js';

export const KV_NBA_MODEL = 'nba:model:v1';
const BASE = 'https://raw.githubusercontent.com/sportsdataverse/hoopR-nba-data/main/nba';
const TTL_SEC = 4 * 24 * 3600;
/** A model older than this is not used: the ratings are fine, but "sat out the last game" is not. */
export const MAX_AGE_MS = 3 * 24 * 3600 * 1000;
const FETCH_TIMEOUT_MS = 15_000;
const memo = createCache(20 * 60 * 1000);

const slugOf = Object.fromEntries(Object.entries(NBA_ESPN_IDS).map(([slug, id]) => [String(id), slug]));
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const ymd = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v || '').slice(0, 10));

/** The season an NBA date falls in, named by the year it ends (Oct 2026 to Jun 2027 is 2027). */
export function nbaSeasonFor(now = new Date()) {
  return now.getUTCMonth() >= 8 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
}

async function readParquet(path, columns) {
  const r = await fetch(`${BASE}/${path}`, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!r.ok) throw new Error(`hoopR ${r.status} for ${path}`);
  return parquetReadObjects({ file: await r.arrayBuffer(), compressors, columns });
}

/** Reduce the raw rows to what the model reads. Exported for tests. */
export function reduceRows({ schedules = [], teamBox = [], playerBox = [] }) {
  const games = [];
  const seen = new Set();
  for (const s of schedules) {
    const id = String(num(s.id));
    const home = slugOf[String(num(s.home_id))], away = slugOf[String(num(s.away_id))];
    const hp = num(s.home_score), ap = num(s.away_score), st = num(s.season_type);
    if (seen.has(id) || !home || !away || s.status_type_completed !== true || !(st === 2 || st === 3) || !(hp > 0) || !(ap > 0)) continue;
    seen.add(id);
    // game_date is the Eastern calendar date; `date` is UTC and rolls past midnight for evening tips.
    const d = s.game_date ? ymd(s.game_date) : new Date(Date.parse(s.date) - 5 * 3600e3).toISOString().slice(0, 10);
    games.push({ id, d, day: dayOf(d), season: num(s.season), home, away, hp, ap, neutral: s.neutral_site === true });
  }
  games.sort((a, b) => a.day - b.day || a.id.localeCompare(b.id));
  const box = new Map();
  for (const t of teamBox) {
    const slug = slugOf[String(num(t.team_id))];
    if (!slug) continue;
    box.set(`${num(t.game_id)}|${slug}`, { threes: { made: num(t.three_point_field_goals_made), att: num(t.three_point_field_goals_attempted) }, players: [] });
  }
  for (const p of playerBox) {
    const min = num(p.minutes);
    if (!(min > 0)) continue;
    const e = box.get(`${num(p.game_id)}|${slugOf[String(num(p.team_id))]}`);
    if (!e) continue;
    e.players.push({
      id: String(num(p.athlete_id)), name: p.athlete_display_name || null, min,
      pts: num(p.points), fgm: num(p.field_goals_made), fga: num(p.field_goals_attempted),
      ftm: num(p.free_throws_made), fta: num(p.free_throws_attempted), reb: num(p.rebounds),
      ast: num(p.assists), stl: num(p.steals), blk: num(p.blocks), pf: num(p.fouls), tov: num(p.turnovers),
    });
  }
  return { games, box };
}

/**
 * Ratings and team notes as of a day. Pure given its rows; exported for tests.
 * @returns {{ ok:boolean, asOf:string, dataThrough:string|null, season:number, ratings:object|null, notes:Record<string,object> }}
 */
export function buildModel({ games, box }, { now = new Date(), season = nbaSeasonFor(now) } = {}) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const asOfDay = dayOf(today);
  const ratings = fitRatings(games, { asOfDay, season });
  const tracker = createTracker();
  for (const g of games) {
    if (g.day >= asOfDay || asOfDay - g.day > 420) continue;
    const hb = box.get(`${g.id}|${g.home}`), ab = box.get(`${g.id}|${g.away}`);
    // A game with no box score yet would read as "everyone sat out": stop the notes there.
    tracker.update({ team: g.home, day: g.day, season: g.season, players: hb?.players || [], oppThrees: ab?.threes || null, noBox: !hb?.players?.length });
    tracker.update({ team: g.away, day: g.day, season: g.season, players: ab?.players || [], oppThrees: hb?.threes || null, noBox: !ab?.players?.length });
  }
  const notes = {};
  const lastBoxDay = {};
  for (const g of games) {
    for (const t of [g.home, g.away]) {
      if (box.get(`${g.id}|${t}`)?.players?.length) lastBoxDay[t] = Math.max(lastBoxDay[t] || 0, g.day);
    }
  }
  for (const t of tracker.teams()) {
    const s = tracker.snapshot(t, null);
    // Only trust "sat out the last game" when the last game on file has its box score.
    const boxed = lastBoxDay[t] === s.lastDay;
    notes[t] = { ...s, rest: undefined, boxed };
  }
  const played = games.filter((g) => g.day < asOfDay);
  return {
    ok: !!ratings && Object.keys(ratings.teams).length >= 28,
    asOf: now.toISOString(),
    dataThrough: played.length ? played[played.length - 1].d : null,
    season,
    ratings,
    notes,
  };
}

/** Pull the files, build the model, store it. */
export async function refreshNbaModel({ now = new Date(), store = true } = {}) {
  const season = nbaSeasonFor(now);
  const S = ['id', 'game_date', 'date', 'season', 'season_type', 'neutral_site', 'home_id', 'away_id', 'home_score', 'away_score', 'status_type_completed'];
  const T = ['game_id', 'team_id', 'three_point_field_goals_made', 'three_point_field_goals_attempted'];
  const P = ['game_id', 'team_id', 'athlete_id', 'athlete_display_name', 'minutes', 'points', 'field_goals_made', 'field_goals_attempted', 'free_throws_made', 'free_throws_attempted', 'rebounds', 'assists', 'steals', 'blocks', 'fouls', 'turnovers'];
  const [s1, s0, tb, pb] = await Promise.all([
    readParquet(`schedules/parquet/nba_schedule_${season}.parquet`, S),
    readParquet(`schedules/parquet/nba_schedule_${season - 1}.parquet`, S).catch(() => []),
    readParquet(`team_box/parquet/team_box_${season}.parquet`, T),
    readParquet(`player_box/parquet/player_box_${season}.parquet`, P),
  ]);
  const model = buildModel(reduceRows({ schedules: [...s0, ...s1], teamBox: tb, playerBox: pb }), { now, season });
  if (store && model.ok) {
    await setJson(KV_NBA_MODEL, model, { exSeconds: TTL_SEC });
    memo.set(KV_NBA_MODEL, model);
  }
  return model;
}

/** The stored model, or null when there is none or it is too old. Never throws. */
export async function getNbaModel({ now = Date.now(), buildIfMissing = false } = {}) {
  try {
    const hit = memo.get(KV_NBA_MODEL);
    if (hit) return hit;
    let model = await getJson(KV_NBA_MODEL).catch(() => null);
    const fresh = (m) => !!m?.ok && now - Date.parse(m.asOf || 0) <= MAX_AGE_MS;
    if (!fresh(model) && buildIfMissing) {
      model = await Promise.race([
        refreshNbaModel().catch((e) => { console.warn(`[nbaModel] build failed: ${e?.message}`); return null; }),
        new Promise((resolve) => setTimeout(() => resolve(null), 12_000)),
      ]);
    }
    if (!fresh(model)) return null;
    memo.set(KV_NBA_MODEL, model);
    return model;
  } catch { return null; }
}
