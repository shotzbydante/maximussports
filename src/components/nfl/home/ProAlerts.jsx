/**
 * ProAlerts — the Pro offer on the NFL picks page, for a signed-in free
 * account. It leads with an email the moment a pick is locked, then lists
 * the rest of what Pro adds, so the price is read against all of it.
 *
 * The case for it is the line. A pick is locked at one book's number, and
 * the market often moves off it within hours. When a pick on the board has
 * moved since it was locked, the card says so with that pick's own numbers.
 * Pro accounts see one line confirming alerts are on.
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { startProCheckout, PRO_PRICE_TEXT } from '../../../features/account/upgrade';
import { movedSinceLock } from './pickHelpers';
import { track } from '../../../analytics/index';
import h from './home.module.css';

function lockDay(iso) {
  try { return new Date(iso).toLocaleString('en-US', { weekday: 'long', hour: 'numeric', minute: '2-digit' }); } catch { return ''; }
}

export default function ProAlerts({ isPro, userId, recommended, byGame }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // One event per visit for a free account, so the card's clicks can be read against its views.
  const seen = useRef(false);
  const hasMove = !isPro && !!movedSinceLock(recommended, byGame);
  useEffect(() => {
    if (isPro || seen.current) return;
    seen.current = true;
    track('pro_nudge_shown', { sport: 'nfl', surface: 'nfl_picks_alerts', mode: 'checkout', moved: hasMove });
  }, [isPro, hasMove]);

  if (isPro) {
    return (
      <p className={h.sectionNote}>
        <b>Pick alerts are on.</b> You get an email the moment a pick is locked. <Link to="/settings">Change in Settings</Link>
      </p>
    );
  }

  const moved = movedSinceLock(recommended, byGame);
  async function upgrade() {
    if (busy) return;
    setBusy(true);
    setError('');
    const result = await startProCheckout({ placement: 'nfl_picks_alerts', userId });
    if (!result.ok) { setBusy(false); setError(result.message); }
  }

  return (
    <aside className={h.proCard} aria-label="Pick alerts with Pro">
      <div className={h.proText}>
        <b className={h.proTitle}>Get the next pick the minute it locks</b>
        <p className={h.proBody}>
          {moved
            ? `${moved.label} was locked ${lockDay(moved.when)} at ${moved.taken}. The market is ${moved.now} now. `
            : 'A pick is locked at one book’s line and price, and lines move. '}
          Pro emails you each pick as it is locked, with the price and the book.
        </p>
        <ul className={h.proList}>
          <li><b>Pick alerts</b> by email, the moment a pick locks</li>
          <li><b>Your sportsbook</b>: every pick priced at your book, next to the best number</li>
          <li><b>Follow every team</b> you want, not just three</li>
        </ul>
        {error && <p className={h.proError} role="alert">{error}</p>}
      </div>
      <button type="button" className={h.proBtn} onClick={upgrade} disabled={busy}>
        {busy ? 'Opening checkout…' : `Go Pro, ${PRO_PRICE_TEXT}`}
      </button>
      <p className={h.proFine}>Cancel any time in Settings.</p>
    </aside>
  );
}
