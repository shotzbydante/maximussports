/** Small formatters shared by the slip page and the slip email. */

export const SPORT_LABEL = { nfl: 'NFL', nba: 'NBA', ncaam: 'College basketball', mlb: 'MLB' };

export const fmtPrice = (p) => (p == null || Number.isNaN(Number(p)) ? null : (Number(p) > 0 ? `+${Number(p)}` : `${Number(p)}`));

export function matchupText(item) {
  const a = item.away?.name || item.away?.short;
  const h = item.home?.name || item.home?.short;
  return a && h ? `${a} at ${h}` : (a || h || 'Game');
}

export function priceText(item) {
  const price = fmtPrice(item.price);
  if (!price) return null;
  return item.book ? `${price} at ${item.book.replace(/^Consensus.*$/i, 'the consensus line')}` : price;
}

export function startText(iso, timeZone) {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
    ...(timeZone ? { timeZone } : {}),
  }).format(d);
}

export const winChanceText = (p) => (typeof p === 'number' && p > 0 && p < 1 ? `${(p * 100).toFixed(1)}%` : null);

/** "3 picks across 2 sports" */
export function slipSummary(items) {
  const n = items.length;
  const sports = new Set(items.map((i) => i.sport)).size;
  if (n === 0) return 'No picks yet';
  return `${n} ${n === 1 ? 'pick' : 'picks'}${sports > 1 ? ` across ${sports} sports` : ''}`;
}

/** "Over 223.5 hit, plus 2 more you looked at." */
export function calledItLine(data) {
  const hits = Array.isArray(data?.hits) ? data.hits : [];
  if (hits.length === 0) return null;
  const extra = hits.length - 1 + (Number(data.more) || 0);
  return extra > 0 ? `${hits[0].label} hit, plus ${extra} more you looked at.` : `${hits[0].label} hit. You looked at it before the game.`;
}

const toDecimal = (p) => {
  const n = Number(p);
  if (p == null || !Number.isFinite(n) || (n > -100 && n < 100)) return null;
  return n > 0 ? 1 + n / 100 : 1 + 100 / Math.abs(n);
};

/**
 * The price of every pick played together as one parlay, at the prices saved
 * in the slip. Null when fewer than two picks, or when any pick has no price.
 */
export function parlayPrice(items) {
  if (!Array.isArray(items) || items.length < 2) return null;
  let d = 1;
  for (const it of items) {
    const x = toDecimal(it.price);
    if (x == null) return null;
    d *= x;
  }
  const american = d >= 2 ? Math.round((d - 1) * 100) : Math.round(-100 / (d - 1));
  return fmtPrice(american);
}

/** "Bills -2.5 (-115)" */
export function pickLine(item) {
  const price = fmtPrice(item.price);
  return [item.label || 'Pick', price ? `(${price})` : null].filter(Boolean).join(' ');
}

/**
 * For a pick saved after its locked number had moved: what was on offer then.
 * "Our locked number. When you saved it the best on offer was -3.5 (-115) at FanDuel, 2 points worse."
 */
export function nowNote(item) {
  const n = item?.now;
  if (!n || !n.quote || n.status === 'open') return null;
  const gap = typeof n.points === 'number' && n.points > 0 ? `, ${n.points === 0.5 ? 'half a point' : n.points === 1 ? '1 point' : `${n.points} points`} worse` : '';
  return `Our locked number. When you saved it the best on offer was ${n.quote}${n.book ? ` at ${n.book}` : ''}${gap}.`;
}
