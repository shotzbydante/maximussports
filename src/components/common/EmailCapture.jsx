/**
 * EmailCapture — the one-field ask for a signed-out reader.
 *
 * Giving an email sends the confirmation email (a 6-digit code and a link)
 * and turns this form into the code box, right where the reader is. Six
 * digits confirm the address and make the account. Opening the page now and
 * confirming later is one tap below (a guest pass, see
 * features/account/guestPass.js); the bar above the opened page still takes
 * the code. Used by the wall at the foot of a preview page and, on the picks
 * pages, directly under the first pick.
 *
 * Inside an in-app browser (Instagram, Facebook) Google sign-in cannot
 * work, so the second line offers sign-in only and does not mention Google.
 */
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { trackSignupCtaClicked } from '../../analytics/onboarding';
import useEmailSignup from '../../features/account/useEmailSignup';
import { grantGuestPass } from '../../features/account/guestPass';
import { isEmbeddedBrowser } from '../../utils/embeddedBrowser';
import EmailCodeStep from './EmailCodeStep';
import styles from './EmailCapture.module.css';

export default function EmailCapture({ sport, next, placement = 'gate_wall', label, buttonClassName = '', note }) {
  const id = useId();
  const [sentTo, setSentTo] = useState('');
  const { email, setEmail, sending, error, submit } = useEmailSignup({ placement, sport, next, onSent: setSentTo });
  const signInHref = `/settings?next=${encodeURIComponent(next || '/')}`;

  if (sentTo) {
    return (
      <div className={styles.wrap}>
        <EmailCodeStep
          email={sentTo}
          next={next}
          placement={placement}
          onSkip={() => grantGuestPass(sentTo)}
          skipLabel={sport === 'nfl' ? 'Open the picks now, confirm later' : 'Open the page now, confirm later'}
          onChangeEmail={() => setSentTo('')}
        />
      </div>
    );
  }

  return (
    <div className={styles.wrap}>
      <form className={styles.form} onSubmit={submit} noValidate>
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
        {note || <><strong className={styles.lead}>Free. No password, no card.</strong> We email you a 6-digit code to confirm.</>}{' '}
        <Link to={signInHref} className={styles.alt} onClick={() => trackSignupCtaClicked({ placement, sport })}>
          {isEmbeddedBrowser() ? 'Already have an account? Sign in' : 'Use Google or sign in'}
        </Link>
      </p>
    </div>
  );
}
