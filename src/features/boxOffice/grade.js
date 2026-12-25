/**
 * Grades a Box Office / Holiday Special pick from a final score, and reads a
 * game's state from the live feeds (/api/nfl/live/games, /api/nba/live/games).
 *
 * A pick carries `bet`: { market: 'total', side: 'over'|'under', line } or
 * { market: 'spread', side: 'home'|'away', line } where `line` is the number
 * that side gets (Celtics -6.5 at home is { side: 'home', line: -6.5 }).
 */

const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));

/** @returns {'hit'|'miss'|'push'|null} null when the pick or the score can't be graded. */
export function gradePick(bet, score) {
  const away = num(score?.away);
  const home = num(score?.home);
  const line = num(bet?.line);
  if (!bet || line === null || away === null || home === null || [away, home, line].some(Number.isNaN)) return null;
  let diff;
  if (bet.market === 'total') {
    if (bet.side !== 'over' && bet.side !== 'under') return null;
    diff = bet.side === 'over' ? away + home - line : line - (away + home);
  } else if (bet.market === 'spread') {
    if (bet.side !== 'home' && bet.side !== 'away') return null;
    diff = (bet.side === 'home' ? home - away : away - home) + line;
  } else {
    return null;
  }
  if (diff === 0) return 'push';
  return diff > 0 ? 'hit' : 'miss';
}

/**
 * Where a pick stands. The edition's own `final` wins (it is checked by hand
 * against the graded record); otherwise the live feed's game; otherwise the
 * clock.
 * @returns {{ state: 'upcoming'|'live'|'final', score: {away:number,home:number}|null, period: string, result: 'hit'|'miss'|'push'|null }}
 */
export function standingOf(pick, game, now = Date.now()) {
  if (pick.final) return { state: 'final', score: pick.final, period: '', result: gradePick(pick.bet, pick.final) };
  if (game && (game.status === 'final' || game.status === 'live')) {
    const score = { away: num(game.teams?.away?.score), home: num(game.teams?.home?.score) };
    const known = score.away !== null && score.home !== null;
    if (game.status === 'final') return { state: 'final', score: known ? score : null, period: '', result: known ? gradePick(pick.bet, score) : null };
    return { state: 'live', score: known ? score : null, period: game.gameState?.periodLabel || '', result: null };
  }
  const start = new Date(pick.startTime).getTime();
  if (Number.isNaN(start) || now < start) return { state: 'upcoming', score: null, period: '', result: null };
  // Started, and the feed has no word: in play for three hours, then over with no score to show.
  return now < start + 3 * 3600e3
    ? { state: 'live', score: null, period: '', result: null }
    : { state: 'final', score: null, period: '', result: null };
}

/** Hits, misses and pushes among graded picks. */
export function tally(standings) {
  const out = { hit: 0, miss: 0, push: 0 };
  for (const st of standings) if (st.result) out[st.result] += 1;
  return out;
}
