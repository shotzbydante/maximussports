/**
 * EmailCapture — the one-field ask for a signed-out reader.
 *
 * Giving an email sends the confirmation email (a code and a link)
 * and turns this form into the code box, right where the reader is. Six
 * digits confirm the address and make the account. Opening the page now and
 * confirming later is one tap below (a guest pass, see
 * features/account/guestPass.js); the bar above the opened page still takes
 * the code. Used by the wall at the foot of a preview page and, on the picks
 * pages, directly under the first pick.
 *
 * `row` puts the field and the button on one line, for an ask inside a pick
 * card where every pixel of the first phone screen counts.
 *
 * Inside an in-app browser (Instagram, Facebook) Google sign-in cannot
 * work, so the second line offers sign-in only and does not mention Google.
 *
 * Event: email_capture_shown { placement, sport } once, when half the form
 * has been on screen for a second. Before this, only the wall at the foot of
 * a page (signup_wall_viewed) said it was seen, so an ask higher up the page
 * looked like it was never reached.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { track } from '../../analytics/index';
import { Link } from 'react-router-dom';
import { trackSignupCtaClicked } from '../../analytics/onboarding';
import useEmailSignup from '../../features/account/useEmailSignup';
import { grantGuestPass } from '../../features/account/guestPass';
import { markWelcome } from '../../features/account/welcomeAfterSignup';
import { isEmbeddedBrowser } from '../../utils/embeddedBrowser';
import EmailCodeStep from './EmailCodeStep';
import styles from './EmailCapture.module.css';

export default function EmailCapture({ sport, next, placement = 'gate_wall', label, buttonClassName = '', note, row = false }) {
  const id = useId();
  const [sentTo, setSentTo] = useState('');
  const { email, setEmail, sending, error, submit } = useEmailSignup({ placement, sport, next, onSent: setSentTo });
  const signInHref = `/settings?next=${encodeURIComponent(next || '/')}`;
  const formRef = useRef(null);

  useEffect(() => {
    const el = formRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    let timer = null;
    const io = new IntersectionObserver((entries) => {
      clearTimeout(timer);
      if (!entries[entries.length - 1]?.isIntersecting) return;
      timer = setTimeout(() => {
        io.disconnect();
        track('email_capture_shown', { placement, sport });
      }, 1000);
    }, { threshold: 0.5 });
    io.observe(el);
    return () => { clearTimeout(timer); io.disconnect(); };
  }, [placement, sport]);

  if (sentTo) {
    return (
      <div className={styles.wrap}>
        <EmailCodeStep
          email={sentTo}
          next={next}
          placement={placement}
          onVerified={() => markWelcome({ sport, placement })}
          onSkip={() => grantGuestPass(sentTo)}
          skipLabel={sport === 'nfl' ? 'Open the picks now, confirm later' : 'Open the page now, confirm later'}
          onChangeEmail={() => setSentTo('')}
        />
      </div>
    );
  }

  return (
    <div className={`${styles.wrap} ${row ? styles.wrapRow : ''}`}>
      <form className={`${styles.form} ${row ? styles.formRow : ''}`} onSubmit={submit} noValidate ref={formRef}>
        <label className={styles.srOnly} htmlFor={id}>Email address</label>
        <input
          id={id}
          className={styles.input}
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          data-email-capture={placement}
        />
        <button type="submit" className={`${styles.button} ${buttonClassName}`} disabled={sending}>
          {sending ? 'Sending…' : (label || (sport === 'nfl' ? 'Email me every pick' : 'Continue with email'))}
        </button>
        {error && <p id={`${id}-error`} className={styles.error} role="alert">{error}</p>}
      </form>
      <p className={styles.foot}>
        {note || <><strong className={styles.lead}>Free. No password, no card.</strong> We email you a code to confirm.</>}{' '}
        <Link to={signInHref} className={styles.alt} onClick={() => trackSignupCtaClicked({ placement, sport })}>
          {isEmbeddedBrowser() ? 'Already have an account? Sign in' : 'Use Google or sign in'}
        </Link>
      </p>
    </div>
  );
}
