/**
 * The admin section's page switch, with one line on what each page is for.
 * Social: Content Studio (/dashboard) makes a post by hand; Social queue
 * (/dashboard/social) runs the automatic posts. Analytics: Picks engine
 * (/dashboard/engine) is the private picks-engine analytics page.
 */
import { NavLink } from 'react-router-dom';
import styles from './SocialNav.module.css';

const GROUPS = [
  {
    label: 'Social',
    pages: [
      { to: '/dashboard', title: 'Content Studio', blurb: 'Design a post by hand and publish it to Instagram.' },
      { to: '/dashboard/social', title: 'Social queue', blurb: 'Recaps, evening teases, same-night results and explainers for Instagram and X: review, schedule, post.' },
    ],
  },
  {
    label: 'Analytics',
    pages: [
      { to: '/dashboard/engine', title: 'Picks engine', blurb: 'Private: every graded pick, sliced any way, before anything goes public.' },
    ],
  },
];

export default function SocialNav() {
  return (
    <nav className={styles.nav} aria-label="Admin pages">
      {GROUPS.map((g) => (
        <div key={g.label} className={styles.group}>
          <p className={styles.groupLabel}>{g.label}</p>
          <div className={styles.tabs}>
            {g.pages.map((p) => (
              <NavLink key={p.to} to={p.to} end className={({ isActive }) => `${styles.tab} ${isActive ? styles.active : ''}`}>
                <span className={styles.title}>{p.title}</span>
                <span className={styles.blurb}>{p.blurb}</span>
              </NavLink>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}
