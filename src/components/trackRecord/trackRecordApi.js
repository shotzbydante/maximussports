/* Client fetcher for /api/picks/track-record, shared by every card on a page. */

let inFlight = null;
let last = { data: null, ts: 0 };
const TTL = 5 * 60 * 1000;

export async function fetchTrackRecord() {
  if (last.data && Date.now() - last.ts < TTL) return last.data;
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const res = await fetch('/api/picks/track-record');
      if (!res.ok) return { sports: [] };
      const data = await res.json();
      last = { data, ts: Date.now() };
      return data;
    } catch {
      return { sports: [] };
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

/** "+5.3u" */
export const unitsText = (u) => `${u > 0 ? '+' : ''}${Number(u).toFixed(1)}u`;

/** "Last 7 days" */
export const windowText = (days) => `Last ${days} days`;

/** "Final 78-70", or ''. */
export function finalText(h) {
  if (h?.awayScore == null || h?.homeScore == null) return '';
  return `Final ${h.away?.abbr || h.away?.name || ''} ${h.awayScore}, ${h.home?.abbr || h.home?.name || ''} ${h.homeScore}`;
}

/** The logo that goes with a hit: the side picked, or none for a total. */
export const hitTeam = (h) => (h.market === 'total' ? null : h.side === 'home' ? h.home : h.away);
