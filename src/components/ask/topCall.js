/**
 * The week's top call, as a card the chat can show before anyone asks.
 *
 * It comes from /api/nfl/public-week, the payload behind the logged-out
 * home page, so it is what a visitor with no account may already see: the
 * top three picks in full. Showing one costs no question and no model call.
 */

const nick = (t) => t?.nickname || t?.name || t?.abbrev || '';
const signed = (v) => (v > 0 ? `+${v}` : `${v}`);

/**
 * The best-ranked public pick whose game has not started.
 * @param {object|null} week  the public-week payload
 * @returns {{ card: object, lead: string, why: string, more: string }|null}
 */
export function topCall(week) {
  const open = (week?.games || [])
    .filter((g) => g?.pick && g.status === 'upcoming' && g.teams?.away?.slug && g.teams?.home?.slug)
    .sort((x, y) => (x.pick.rank || 99) - (y.pick.rank || 99));
  const g = open[0];
  if (!g) return null;
  const p = g.pick;
  const team = (t) => ({ slug: t.slug, name: nick(t), abbrev: t.abbrev });
  const game = `${nick(g.teams.away)} at ${nick(g.teams.home)}`;
  const price = p.market === 'moneyline'
    ? (p.book ? ` at ${p.book}` : '')
    : `${Number.isFinite(p.price) ? `, ${signed(p.price)}` : ''}${p.book ? ` at ${p.book}` : ''}`;
  return {
    card: {
      id: `top-call-${g.gameId}-${p.market}`,
      type: 'pick',
      gameId: g.gameId,
      recommended: p.role === 'recommended',
      market: p.market,
      side: p.side,
      label: p.label,
      price: p.price,
      book: p.book,
      conviction: p.conviction ?? null,
      why: p.why || '',
      lockedAt: p.lockedAt || null,
      startTime: g.startTime,
      network: g.network || '',
      away: team(g.teams.away),
      home: team(g.teams.home),
    },
    lead: `${p.role === 'recommended' ? 'My top call this week' : 'My strongest lean this week'}: ${p.label} in ${game}${price}.`,
    // What the two chips under the card send.
    why: `Why ${p.label} in ${game}?`,
    more: 'What are your best bets this week?',
  };
}
