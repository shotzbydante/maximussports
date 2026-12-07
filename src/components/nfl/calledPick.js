/* Helpers for CalledPick: the ?called= link and how a graded pick reads. */

import { getNflTeamBySlug } from '../../sports/nfl/teams';

const MARKETS = new Set(['runline', 'total', 'moneyline']);
/** `401873097-runline` → { gameId, market }, or null. */
export function parseCalled(value) {
  const m = /^(\d{5,})-(runline|total|moneyline)$/.exec(String(value || '').trim().toLowerCase());
  return m && MARKETS.has(m[2]) ? { gameId: m[1], market: m[2] } : null;
}

function fmtLine(v) {
  const n = Number(v);
  if (v == null || !Number.isFinite(n)) return '';
  return n > 0 ? `+${n}` : n === 0 ? 'PK' : `${n}`;
}
export function fmtPrice(v) {
  const n = Number(v);
  if (v == null || !Number.isFinite(n)) return '';
  return n > 0 ? `+${n}` : `${n}`;
}

/** "Browns +7", "Under 42", "Browns moneyline". */
export function pickName(p) {
  if (p.market === 'total') return p.label;
  const team = getNflTeamBySlug(p.side === 'home' ? p.homeTeam : p.awayTeam);
  const name = team?.nickname || (p.side === 'home' ? p.homeAbbrev : p.awayAbbrev) || '';
  return p.market === 'runline' ? `${name} ${fmtLine(p.line)}`.trim() : `${name} moneyline`;
}

export function lockedText(iso) {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleString('en-US', {
      weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles',
    }).replace(':00', '') + ' PT';
  } catch { return null; }
}
export function dayText(p) {
  try {
    return new Date(p.startTime || `${p.slateDate}T18:00:00Z`).toLocaleDateString('en-US', {
      weekday: 'long', month: 'short', day: 'numeric', timeZone: 'America/New_York',
    });
  } catch { return p.slateDate; }
}

