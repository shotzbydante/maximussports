import { useEffect, useState } from 'react';
import { fetchInjurySummary } from '../../api/gameReport';

/** The sport's injury summary, shared by every card on the page. */
export function useInjurySummary(sport) {
  const [data, setData] = useState(null);
  useEffect(() => {
    let cancelled = false;
    fetchInjurySummary(sport).then((d) => { if (!cancelled) setData(d); });
    return () => { cancelled = true; };
  }, [sport]);
  return data;
}

/** The game page for a pick's game, where the full report lives. */
export function gameReportPath(sport, { away, home, gameId }) {
  if (sport === 'ncaam') return gameId ? `/ncaam/games/${gameId}#report` : null;
  if (!away?.slug || !home?.slug) return null;
  return `/${sport}/games/${away.slug}-at-${home.slug}#report`;
}
