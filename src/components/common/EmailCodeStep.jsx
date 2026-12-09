/**
 * EmailCodeStep — the emailed code box, shown right where the reader gave
 * their email.
 *
 * Why it is here and not only in a bar at the top of the page: inside
 * Instagram the reader gives their email halfway down the picks page. Until
 * December 2026 the page then opened at once and the code box sat in a bar
 * at the very top, off screen. Two of every three people who gave an email
 * never confirmed it, so no account was made. The code box now takes the
 * place of the email field, and opening the page without confirming is one
 * tap below it.
 *
 * A whole code (CODE_LENGTH digits) submits by itself, so the code iOS offers above the keyboard
 * (it reads it from Mail) confirms in one tap. On success the page goes
 * through /auth/callback, the same door as the emailed link.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { getSupabase } from '../../lib/supabaseClient';
import {
  requestSignupEmail, verifySignupCode, codeErrorMessage, cleanCode, isCompleteCode, callbackPath,
  sendCountsAsSent, RESEND_COOLDOWN_SECONDS, CODE_LENGTH, CODE_WORD, isFullCode,
} from '../../features/account/signupFlow';
import { emailProvider } from '../../features/account/emailAddress';
import {
  trackSignupCodeStepViewed, trackSignupCodeSubmitted, trackSignupCodeFailed, trackSignupCodeVerified,
  trackSignupCodeSkipped, trackSignupCodeResent, trackSignupEmailChanged, trackSignupEmailSent,
} from '../../analytics/onboarding';
import { isEmbeddedBrowser } from '../../utils/embeddedBrowser';
import styles from './EmailCodeStep.module.css';

export default function EmailCodeStep({
  email, next, placement, intro, onVerified, onSkip, skipLabel = 'Open the page now, confirm later',
  onChangeEmail, autoFocus = true, variant = 'card',
}) {
  const id = useId();
  const inputRef = useRef(null);
  const shownAt = useRef(Date.now());
  const lastTried = useRef('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [wait, setWait] = useState(RESEND_COOLDOWN_SECONDS);
  const [resent, setResent] = useState(false);
  const embedded = isEmbeddedBrowser();

  useEffect(() => {
    trackSignupCodeStepViewed({ placement, embedded, provider: emailProvider(email) });
    if (autoFocus) {
      try { inputRef.current?.focus({ preventScroll: true }); } catch { /* old browsers */ }
      try { inputRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch { /* ignore */ }
    }
    // Once per code step: the placement and address do not change while it is shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const seconds = () => Math.round((Date.now() - shownAt.current) / 1000);

  async function verify(token, { auto = false } = {}) {
    if (busy || !isCompleteCode(token)) return;
    lastTried.current = token;
    setBusy(true);
    setError('');
    trackSignupCodeSubmitted({ embedded, placement, auto });
    const result = await verifySignupCode({ supabase: getSupabase(), email, code: token });
    if (!result.ok) {
      setBusy(false);
      trackSignupCodeFailed({ reason: result.reason, embedded, placement });
      setError(codeErrorMessage(result.reason));
      return;
    }
    trackSignupCodeVerified({ embedded, placement, secondsToCode: seconds() });
    try { onVerified?.(); } catch { /* never block sign-in */ }
    window.location.assign(callbackPath(next));
  }

  function onInput(e) {
    const v = cleanCode(e.target.value);
    setCode(v);
    if (error) setError('');
    // A whole code sends itself, without waiting for a tap. Not the same code
    // twice, so a wrong one does not loop.
    if (isFullCode(v) && v !== lastTried.current) verify(v, { auto: true });
  }

  async function resend() {
    if (wait > 0) return;
    setWait(RESEND_COOLDOWN_SECONDS);
    const result = await requestSignupEmail({ email, next });
    const ok = sendCountsAsSent(result);
    trackSignupCodeResent({ placement, ok, reason: result.ok ? undefined : result.reason });
    if (ok) {
      trackSignupEmailSent({ resend: true, placement, provider: emailProvider(email) });
      setResent(true);
      setCode('');
      lastTried.current = '';
    } else {
      setError('We could not send another email just now. Try again in a minute.');
    }
  }

  function skip() {
    trackSignupCodeSkipped({ embedded, placement, secondsOnStep: seconds() });
    onSkip?.();
  }

  function change() {
    trackSignupEmailChanged({ placement });
    onChangeEmail?.();
  }

  return (
    <div className={`${styles.step} ${variant === 'bar' ? styles.bar : ''}`} aria-live="polite">
      {intro ?? (
        <>
          <p className={styles.title}>Check your email for a {CODE_WORD} code</p>
          <p className={styles.text}>
            We sent it to <span className={styles.email}>{email}</span>. It is in the subject line, so you can read it off the notification. It can take a minute, and it may be in Promotions or Spam.
          </p>
        </>
      )}
      <form className={styles.form} onSubmit={(e) => { e.preventDefault(); verify(code); }} noValidate>
        <label className={styles.srOnly} htmlFor={id}>{CODE_WORD} code</label>
        <input
          ref={inputRef}
          id={id}
          className={styles.code}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="one-time-code"
          placeholder={"12345678".slice(0, CODE_LENGTH)}
          maxLength={10}
          value={code}
          onChange={onInput}
          disabled={busy}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        <button type="submit" className={styles.go} disabled={busy || !isCompleteCode(code)}>
          {busy ? 'Checking…' : 'Confirm'}
        </button>
      </form>
      {error && <p id={`${id}-error`} className={styles.error} role="alert">{error}</p>}
      {resent && !error && <p className={styles.note}>Sent again. Use the code in the newest email.</p>}
      <div className={styles.links}>
        <button type="button" className={styles.link} onClick={resend} disabled={wait > 0 || busy}>
          {wait > 0 ? `Resend in ${wait}s` : 'Resend code'}
        </button>
        {onChangeEmail && <button type="button" className={styles.link} onClick={change} disabled={busy}>Wrong email?</button>}
      </div>
      {onSkip && (
        <button type="button" className={styles.skip} onClick={skip} disabled={busy}>{skipLabel}</button>
      )}
    </div>
  );
}
