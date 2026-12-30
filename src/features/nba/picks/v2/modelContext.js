/**
 * Turn the stored NBA model (api/_lib/nbaModel.js) into what one game needs. Pure.
 *
 * The model is rebuilt each morning from box scores that can lag the
 * scoreboard by a day. Rest is read from the scoreboard, which is current.
 * "Sat out the last game" is only used when the model's last game for a
 * team is the same game the scoreboard says was its last; otherwise it is
 * left out for that team, because the wrong game would be worse than none.
 */

import { dayOf, projectNbaGame, shadowSignals, recentCombined } from './model.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const etDay = (iso) => {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return null;
  return dayOf(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t)));
};
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();

/** Scoreboard games (any status) reduced to finals the model can read. */
export function finalsForModel(windowGames = []) {
  const out = [];
  for (const g of windowGames) {
    if (!(g?.gameState?.isFinal || g?.status === 'final')) continue;
    const hp = Number(g.teams?.home?.score), ap = Number(g.teams?.away?.score);
    const day = etDay(g.startTime);
    if (!isNum(day) || !(hp > 0) || !(ap > 0)) continue;
    out.push({ day, home: g.teams.home.slug, away: g.teams.away.slug, hp, ap });
  }
  return out;
}

/**
 * @param {object} a
 * @param {object} a.game      normalized upcoming game
 * @param {object} a.model     the stored model ({ ratings, notes })
 * @param {Array}  a.finals    finalsForModel(windowGames)
 * @param {Record<string, Array<{name,status}>>|null} [a.injuries]  injury lists by team slug
 * @returns {null | { margin, total, parts, signals, notes }}
 */
export function gameModelContext({ game, model, finals = [], injuries = null }) {
  const home = game?.teams?.home?.slug, away = game?.teams?.away?.slug;
  const day = etDay(game?.startTime);
  if (!home || !away || !isNum(day) || !model?.ratings) return null;
  const note = (slug) => {
    const n = model.notes?.[slug];
    if (!n) return null;
    // The team's last game before this one, by the scoreboard and by the model.
    const boardLast = finals.filter((f) => (f.home === slug || f.away === slug) && f.day < day).reduce((m, f) => Math.max(m, f.day), -1);
    const last = Math.max(boardLast, isNum(n.lastDay) && n.lastDay < day ? n.lastDay : -1);
    const current = n.boxed === true && isNum(n.lastDay) && n.lastDay === last;
    return {
      rest: last > 0 ? day - last : null,
      oppThreeLuck: n.oppThreeLuck ?? null,
      missedLastVal: current ? n.missedLastVal : null,
      best: current ? n.best : null,
      sat: current ? n.sat : [],
      current,
    };
  };
  const hn = note(home), an = note(away);
  const proj = projectNbaGame({
    ratings: model.ratings, home, away, homeNote: hn, awayNote: an,
    neutral: game?.venue?.neutralSite === true,
    recent: recentCombined(finals, home, away, day),
  });
  if (!proj) return null;
  const outTonight = (slug, n) => {
    if (!n?.best || !injuries) return undefined;
    const p = (injuries[slug] || []).find((x) => norm(x.name) === norm(n.best.name));
    return !!p && ['out', 'doubtful'].includes(p.status);
  };
  const signals = shadowSignals({ homeNote: hn, awayNote: an, bestOut: { home: outTonight(home, hn), away: outTonight(away, an) } });
  // Without an injury report we cannot say the star is back, so the star signal stays quiet.
  if (!injuries) signals.star = null;
  return {
    margin: proj.margin, total: proj.total, parts: proj.parts, signals,
    notes: {
      home: hn ? { rest: hn.rest, sat: hn.sat, best: hn.best, oppThreeLuck: hn.oppThreeLuck } : null,
      away: an ? { rest: an.rest, sat: an.sat, best: an.best, oppThreeLuck: an.oppThreeLuck } : null,
    },
  };
}
