import { useEffect, useRef } from 'react';
import { useOptionalAuth } from '../../context/AuthContext';
import { pickRef } from './pickRef.js';
import { recordPickView } from './pickViews.js';

const DWELL_MS = 1000;

/**
 * Attach the returned ref to a pick's ticket. Once at least half of it (or
 * half a screen of it) has been on screen for a second, the view is recorded, once per session.
 */
export function usePickView(pick, sport, { surface, rank, lean = false } = {}) {
  const el = useRef(null);
  const { user } = useOptionalAuth();
  const userId = user?.id ?? null;
  const key = pick?.id ?? null;

  useEffect(() => {
    const node = el.current;
    if (!node || !key || typeof IntersectionObserver === 'undefined') return undefined;
    let dwell = null;
    const observer = new IntersectionObserver(([entry]) => {
      // Half the ticket, or half the screen for a ticket taller than the screen.
      const screen = entry.rootBounds?.height || window.innerHeight || 0;
      const enough = entry.intersectionRatio >= 0.5 || (screen > 0 && entry.intersectionRect.height >= screen * 0.5);
      if (entry.isIntersecting && enough) {
        if (!dwell) {
          dwell = setTimeout(() => {
            recordPickView(pickRef(pick, sport, { lean }), { surface: surface ?? window.location.pathname, rank, userId });
            observer.disconnect();
          }, DWELL_MS);
        }
      } else if (dwell) {
        clearTimeout(dwell);
        dwell = null;
      }
    }, { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.75, 1] });
    observer.observe(node);
    return () => { observer.disconnect(); if (dwell) clearTimeout(dwell); };
    // The pick object is rebuilt on every board refresh; its id is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, sport, surface, rank, lean, userId]);

  return el;
}
