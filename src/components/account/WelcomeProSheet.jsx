/**
 * WelcomeProSheet: the welcome Pro offer for people who sign up inline.
 *
 * The email box under a pick confirms and reloads the page (see
 * features/account/welcomeAfterSignup.js). On the other side, a free account
 * that just signed up gets one small sheet at the foot of the screen: a
 * line that says they're in, then the same WelcomeProCard Settings shows on
 * its finish screen. "Not now" closes it for good; it never comes back on
 * its own.
 *
 * Events: welcome_pro_viewed (from the card, source 'inline'),
 * welcome_pro_dismissed { sport }; checkout placement 'welcome_inline'.
 */
import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { usePlan } from '../../hooks/usePlan';
import { track } from '../../analytics/index';
import { peekWelcome, clearWelcome } from '../../features/account/welcomeAfterSignup';
import WelcomeProCard from './WelcomeProCard';
import s from './WelcomeProSheet.module.css';

/** Long enough to outlast the reload that ends a sign-up. */
const SHOW_DELAY_MS = 1500;

export default function WelcomeProSheet() {
  const { user } = useAuth();
  const { planTier, isLoading } = usePlan();
  // Read when the sheet mounts: Layout mounts it only once someone is signed in.
  const [note, setNote] = useState(() => peekWelcome());
  const [ready, setReady] = useState(false);
  const show = !!note && !!user && !isLoading && planTier === 'free';

  // The page that took the code is signed in for a moment before it reloads
  // through /auth/callback. Until Dec 13 2026 the sheet mounted there, spent the
  // note, and vanished with the reload, so the 6:19 AM sign-up never saw it.
  // Now the note is spent only once the sheet has been up for SHOW_DELAY_MS.
  useEffect(() => {
    if (!show) return undefined;
    const t = setTimeout(() => { clearWelcome(); setReady(true); }, SHOW_DELAY_MS);
    return () => clearTimeout(t);
  }, [show]);

  if (!show || !ready) return null;

  const close = () => { track('welcome_pro_dismissed', { sport: note.sport }); setNote(null); };

  return (
    <div className={s.sheet} role="dialog" aria-label="You're in" data-launcher-clear="">
      <div className={s.head}>
        <p className={s.hello}><span className={s.tick} aria-hidden="true">✓</span> You’re in. Every pick is open.</p>
        <button type="button" className={s.close} onClick={close}>Not now</button>
      </div>
      <WelcomeProCard userId={user.id} sport={note.sport} source="inline" />
    </div>
  );
}
