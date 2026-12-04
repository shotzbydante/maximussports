/**
 * The one-field email ask, shared by every form that takes an email from a
 * signed-out reader (the picks wall, under the first pick, Ask Maximus,
 * Max Heat). It cleans and checks the address, asks the server for the
 * email with the code, and records each step with the form's `placement`.
 *
 * `onSent(email)` runs once the server says the email went out (or that one
 * went out under a minute ago, which is the same for the reader).
 */
import { useState } from 'react';
import { normalizeEmail, emailProblem, emailProblemMessage, emailProvider } from './emailAddress.js';
import { requestSignupEmail, sendCountsAsSent, sendErrorMessage } from './signupFlow.js';
import {
  trackEmailCaptureSubmitted, trackSignupEmailSent, trackSignupEmailFailed, trackSignupEmailInvalid,
} from '../../analytics/onboarding';
import { trackSignupStarted } from '../../lib/analytics/posthog';

export default function useEmailSignup({ placement, sport, next, onSent }) {
  const [email, setEmailRaw] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  function setEmail(v) {
    setEmailRaw(v);
    if (error) setError('');
  }

  async function submit(e) {
    e?.preventDefault?.();
    if (sending) return;
    const problem = emailProblem(email);
    if (problem) {
      setError(emailProblemMessage(problem));
      trackSignupEmailInvalid({ reason: problem, placement });
      return;
    }
    const { email: clean, fixed } = normalizeEmail(email);
    const provider = emailProvider(clean);
    if (clean !== email) setEmailRaw(clean);
    setError('');
    setSending(true);
    trackEmailCaptureSubmitted({ placement, sport });
    trackSignupStarted({ method: 'email' });
    const result = await requestSignupEmail({ email: clean, next });
    setSending(false);
    if (!sendCountsAsSent(result)) {
      trackSignupEmailFailed({ reason: result.reason, placement, provider });
      setError(sendErrorMessage(result.reason));
      return;
    }
    trackSignupEmailSent({ placement, provider, corrected: fixed });
    onSent?.(clean);
  }

  return { email, setEmail, sending, error, submit };
}
