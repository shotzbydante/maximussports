import { useEffect, useMemo, useState } from 'react';
import { topCall } from './topCall';

const ENDPOINT = '/api/nfl/public-week';

/**
 * The week's top call for an empty chat page.
 * @returns {object|null|undefined} undefined while loading, null when there is none.
 */
export function useTopCall(enabled) {
  const [week, setWeek] = useState(undefined);
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    fetch(ENDPOINT)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => { if (alive) setWeek(data?.ok ? data : null); })
      .catch(() => { if (alive) setWeek(null); });
    return () => { alive = false; };
  }, [enabled]);
  return useMemo(() => (week === undefined ? undefined : topCall(week)), [week]);
}

