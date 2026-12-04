/**
 * ConfirmEmailBar — sits above a preview page that a guest pass has opened,
 * and under an Ask Maximus answer or the Max Heat form once an email is given.
 *
 * It says the page is open on this device, and lets the reader finish the
 * account without leaving: type the code from the email. The link in the
 * email does the same thing from whichever browser it opens in.
 */
import { clearGuestPass, GUEST_PASS_DAYS } from '../../features/account/guestPass';
import { trackGuestPassConfirmed } from '../../analytics/onboarding';
import EmailCodeStep from './EmailCodeStep';
import styles from './ConfirmEmailBar.module.css';

// `placement` is the form the email came from when the bar follows it straight away
// (Ask, Max Heat); above a page opened earlier it is confirm_bar.
export default function ConfirmEmailBar({ email, next, placement = 'confirm_bar' }) {
  return (
    <aside className={styles.bar} aria-label="Confirm your email">
      <EmailCodeStep
        email={email}
        next={next}
        placement={placement}
        variant="bar"
        autoFocus={placement !== 'confirm_bar'}
        intro={(
          <p className={styles.text}>
            <b>Open on this device for {GUEST_PASS_DAYS} days.</b>{' '}
            To keep it and get the picks by email, enter the 6-digit code we sent to <span className={styles.email}>{email}</span>.
          </p>
        )}
        onVerified={() => { trackGuestPassConfirmed(); clearGuestPass(); }}
        onChangeEmail={() => clearGuestPass()}
      />
    </aside>
  );
}
