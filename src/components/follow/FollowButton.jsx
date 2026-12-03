/**
 * FollowButton: the one Follow control used on team pages, team lists and
 * game pages in every sport.
 *
 * `compact` is the small pill for cards, `icon` the star for table rows, and
 * `label` names the team when two buttons sit side by side. Inside a link or
 * a clickable card it stops the tap from also opening the card.
 */
import { Link } from 'react-router-dom';
import useFollowTeam from '../../hooks/useFollowTeam';
import styles from './FollowButton.module.css';

export default function FollowButton({ sport, slug, name, surface, compact = false, icon = false, label: said, className = '' }) {
  const { isFollowing, toggle, busy, notice, clearNotice } = useFollowTeam(sport, surface);
  const on = isFollowing(slug);
  const label = said ? `${on ? 'Following' : 'Follow'} ${said}` : on ? 'Following' : compact ? 'Follow' : 'Follow team';

  const onClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    toggle(slug);
  };

  return (
    <span className={`${styles.wrap} ${compact || icon ? styles.wrapCompact : ''} ${className}`}>
      <button
        type="button"
        className={`${styles.btn} ${compact ? styles.compact : ''} ${icon ? styles.icon : ''} ${on ? styles.on : ''}`}
        onClick={onClick}
        disabled={busy}
        aria-pressed={on}
        aria-label={name ? `${on ? 'Stop following' : 'Follow'} ${name}` : undefined}
        title={icon ? (on ? 'Following' : 'Follow') : undefined}
      >
        {icon ? (
          <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
          </svg>
        ) : (
          <>
            {on && (
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                <path d="M2.5 6.2l2.3 2.3 4.7-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
            {label}
          </>
        )}
      </button>
      {notice && (
        <span className={styles.notice} role="status" onClick={(e) => e.stopPropagation()}>
          <span>{notice.message}</span>
          {notice.kind === 'limit' && <Link to="/settings">Upgrade to Pro</Link>}
          <button type="button" className={styles.dismiss} onClick={(e) => { e.preventDefault(); e.stopPropagation(); clearNotice(); }} aria-label="Dismiss">×</button>
        </span>
      )}
    </span>
  );
}
