/**
 * useNflTeamHub — what the "Your teams" cards show for the NFL teams asked for.
 *
 * One request for all of them, repeated only when the list or the session
 * changes. Resolves to an empty map on any failure, so a card falls back to
 * the little it already knows instead of breaking.
 */
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { fetchNflTeamHub } from '../api/nfl';

export default function useNflTeamHub(slugs) {
  const { session } = useAuth();
  const token = session?.access_token || null;
  const key = useMemo(() => [...(slugs || [])].sort().join(','), [slugs]);
  const [state, setState] = useState({ key: '', bySlug: {} });

  useEffect(() => {
    if (!key) return undefined;
    let cancelled = false;
    fetchNflTeamHub(key.split(','), token).then((hub) => {
      if (cancelled) return;
      setState({ key, bySlug: Object.fromEntries((hub.teams || []).map((t) => [t.slug, t])) });
    });
    return () => { cancelled = true; };
  }, [key, token]);

  // A team unfollowed since the last answer drops out at once.
  const bySlug = useMemo(() => {
    const wanted = new Set(key ? key.split(',') : []);
    return Object.fromEntries(Object.entries(state.bySlug).filter(([slug]) => wanted.has(slug)));
  }, [state.bySlug, key]);

  return { bySlug, loading: !!key && state.key !== key };
}
