/**
 * StickyGuestCTA — premium floating bottom banner for unauthenticated users.
 *
 * Shows on OPEN pages (home, briefings) to encourage account creation.
 * Automatically hidden on PREVIEW pages (which have their own in-page gate)
 * and for authenticated users. Dismissable per session.
 */

import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getRouteAccess } from '../../hooks/useAuthGate';
import styles from './StickyGuestCTA.module.css';
import { trackSignupCtaClicked } from '../../analytics/onboarding';

export default function StickyGuestCTA({
  headline = 'Get the full Maximus Sports experience',
  ctaLabel = 'Create Free Account',
  ctaRoute = '/settings',
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [dismissed, setDismissed] = useState(false);

  // Hide for authenticated users
  if (user) return null;
  // Hide if dismissed this session
  if (dismissed) return null;
  // Hide on preview-gated pages (they have their own in-page CTA)
  if (getRouteAccess(location.pathname) === 'preview') return null;
  // The sign-up page is the thing this bar asks for. Over it, the bar only
  // covers the form, and on a phone that is the email field and the code field.
  if (location.pathname === '/settings' || location.pathname.startsWith('/auth/')) return null;
  // The chat asks for the email itself, after an answer. Here the bar covered
  // the starter questions and the box to type in on a phone.
  if (location.pathname === '/ask' || location.pathname === '/nfl/ask') return null;
  // The MAX HEAT 5 page has its own email ask among the picks.
  if (location.pathname === '/max-heat') return null;
  // The Holiday Special has its own account ask near the top; the bar covered its headline on a phone.
  if (location.pathname === '/claus' || location.pathname === '/boxofficespecial/maximus-claus') return null;

  return (
    <div className={styles.stickyBar}>
      <div className={styles.inner}>
        <div className={styles.textCol}>
          <p className={styles.headline}>{headline}</p>
          <p className={styles.sub}>Save teams, unlock insights, and personalize your feed.</p>
        </div>
        <div className={styles.actions}>
          <button
            className={styles.ctaBtn}
            onClick={() => { trackSignupCtaClicked({ placement: 'sticky_bar' }); navigate(ctaRoute); }}
          >
            {ctaLabel}
          </button>
          <button
            className={styles.dismissBtn}
            onClick={() => setDismissed(true)}
            aria-label="Dismiss"
          >
            &times;
          </button>
        </div>
      </div>
    </div>
  );
}
