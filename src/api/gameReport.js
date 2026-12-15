/**
 * Client fetchers for the injury report and game headlines. Results are
 * memoized briefly and concurrent calls share one request, so a page of
 * pick cards asks the server once.
 */

const TTL_MS = 5 * 60 * 1000;
const memo = new Map();

function cached(key, url, empty) {
  const hit = memo.get(key);
  if (hit && (hit.promise || Date.now() - hit.ts < TTL_MS)) return hit.promise || Promise.resolve(hit.data);
  const promise = fetch(url)
    .then((r) => (r.ok ? r.json() : empty))
    .catch(() => empty)
    .then((data) => {
      // A failed load is retried on the next call instead of being remembered.
      if (data === empty) memo.delete(key); else memo.set(key, { data, ts: Date.now() });
      return data;
    });
  memo.set(key, { promise, ts: Date.now() });
  return promise;
}

const EMPTY_SUMMARY = { teams: {}, ok: false };

/** Who may miss the next game, by team slug, for one sport. */
export function fetchInjurySummary(sport) {
  return cached(`summary:${sport}`, `/api/games/report?sport=${encodeURIComponent(sport)}`, EMPTY_SUMMARY);
}

/** One game's full report: both teams' injuries and the headlines about them. */
export function fetchGameReport({ sport, away, home, gameId, awayName, homeName }) {
  const q = new URLSearchParams({ sport, away, home });
  if (gameId) q.set('gameId', String(gameId));
  if (awayName) q.set('awayName', awayName);
  if (homeName) q.set('homeName', homeName);
  return cached(`game:${sport}:${away}:${home}`, `/api/games/report?${q}`, null);
}
