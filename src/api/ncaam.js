/**
 * Client fetchers for the NCAAM pages. Each memoizes its last good response
 * briefly and coalesces concurrent calls, so several sections on one page
 * share a request. On failure they resolve to an empty payload of the right
 * shape.
 */

function createFetcher(url, { ttlMs, empty, shape = (d) => d }) {
  let inFlight = null;
  let last = { data: null, ts: 0 };
  return async function fetcher({ force = false } = {}) {
    const now = Date.now();
    if (!force && last.data != null && now - last.ts < ttlMs) return last.data;
    if (inFlight) return inFlight;
    inFlight = (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) return empty;
        const out = shape(await res.json());
        last = { data: out, ts: Date.now() };
        return out;
      } catch {
        return empty;
      } finally {
        inFlight = null;
      }
    })();
    return inFlight;
  };
}

const EMPTY_SLATE = { games: [], counts: { live: 0, upcoming: 0, final: 0 }, totalGames: 0, featuredGames: 0, scope: 'featured', top25: [] };
const slateShape = (d) => ({
  games: d.games ?? [],
  counts: d.counts ?? { live: 0, upcoming: 0, final: 0 },
  totalGames: d.totalGames ?? (d.games ?? []).length,
  featuredGames: d.featuredGames ?? 0,
  scope: d.scope || 'featured',
  top25: d.top25 ?? [],
  oddsAsOf: d.oddsAsOf ?? null,
});

/** Today's featured games (a ranked team, or a team the app covers), with the AP Top 25. */
export const fetchNcaamGames = createFetcher('/api/ncaam/live/games?scope=featured&top25=1', { ttlMs: 30 * 1000, empty: EMPTY_SLATE, shape: slateShape });

/** Every Division I game today. */
export const fetchNcaamAllGames = createFetcher('/api/ncaam/live/games?scope=all', { ttlMs: 30 * 1000, empty: { ...EMPTY_SLATE, scope: 'all' }, shape: slateShape });

/** The picks board: recommended picks, leans, picks in play, and the numbers behind each game. */
export const fetchNcaamPicks = createFetcher('/api/ncaam/picks/built', { ttlMs: 60 * 1000, empty: null });

/** The graded record. */
export const fetchNcaamScorecard = createFetcher('/api/ncaam/picks/scorecard', { ttlMs: 5 * 60 * 1000, empty: null });
/** The scorecard over the longest window (21 days), for a recap link to a past night (NcaamCalledNight). */
export const fetchNcaamScorecard21 = createFetcher('/api/ncaam/picks/scorecard?days=21', { ttlMs: 5 * 60 * 1000, empty: null });
