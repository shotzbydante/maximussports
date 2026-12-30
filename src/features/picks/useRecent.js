/**
 * The last seven days for a sport's home page (GET /api/picks/recent):
 * undefined while loading, null when it is unavailable.
 */
import { useEffect, useState } from 'react';

const cache = new Map();
const TTL_MS = 5 * 60_000;

export function fetchRecent(sport) {
  const hit = cache.get(sport);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.promise;
  const promise = fetch(`/api/picks/recent?sport=${sport}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => (d && !d.error && d.recommended ? d : null))
    .catch(() => null);
  cache.set(sport, { at: Date.now(), promise });
  return promise;
}

export default function useRecent(sport) {
  const [data, setData] = useState(undefined);
  useEffect(() => {
    let cancelled = false;
    fetchRecent(sport).then((d) => { if (!cancelled) setData(d); });
    return () => { cancelled = true; };
  }, [sport]);
  return data;
}
