/**
 * AskEmailGate — the one-field email ask, inside the chat.
 *
 * An email opens the rest of the chat on this device straight away (a guest
 * pass), lifts the guest's daily question cap, and sends the confirmation
 * code. The code box follows in the chat itself (ConfirmEmailBar), right
 * under the answer, so it is on screen where the reader is.
 */

import { Link } from 'react-router-dom';
import useEmailSignup from '../../features/account/useEmailSignup';
import { grantGuestPass } from '../../features/account/guestPass';
import { trackSignupCtaClicked } from '../../analytics/onboarding';
import a from './ask.module.css';

export default function AskEmailGate({ placement, cta = 'Open every call', next = '/nfl/ask', onDone }) {
  const id = `ask-email-${placement}`;
  const { email, setEmail, sending, error, submit } = useEmailSignup({
    placement, sport: 'nfl', next,
    onSent: (value) => { onDone?.(value); grantGuestPass(value); },
  });

  return (
    <form className={a.gate} onSubmit={submit} noValidate>
      <label className={a.srOnly} htmlFor={id}>Email address</label>
      <input
        id={id}
        className={a.gateInput}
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
      />
      <button type="submit" className={a.gateBtn} disabled={sending}>{sending ? 'Opening…' : cta}</button>
      {error && <p id={`${id}-error`} className={a.gateError} role="alert">{error}</p>}
      <p className={a.gateFoot}>
        Free. No password, no card.{' '}
        <Link to={`/settings?next=${encodeURIComponent(next)}`} onClick={() => trackSignupCtaClicked({ placement, sport: 'nfl' })}>Use Google or sign in</Link>
      </p>
    </form>
  );
}
