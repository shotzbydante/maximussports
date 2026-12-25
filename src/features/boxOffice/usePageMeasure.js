import { useEffect } from 'react';
import { track } from '../../analytics/index';

const DWELL_MARKS = [5, 15, 30, 60];

/** <p>_viewed once, then <p>_dwell at 5, 15, 30 and 60 seconds of the page being on screen. */
export default function usePageMeasure(ed) {
  useEffect(() => {
    track(`${ed.events}_viewed`, { edition: ed.slug, campaign: ed.campaign, picks: ed.picks.length });
    let seen = 0;
    let next = 0;
    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      seen += 1;
      if (seen >= DWELL_MARKS[next]) {
        track(`${ed.events}_dwell`, { edition: ed.slug, seconds: DWELL_MARKS[next] });
        next += 1;
        if (next >= DWELL_MARKS.length) clearInterval(timer);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [ed]);
}
