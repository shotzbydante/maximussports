/**
 * The switch between the two social pages, with one line on what each is for.
 * Content Studio (/dashboard): make a post by hand. Social queue
 * (/dashboard/social): the automatic daily recaps and their schedule.
 */
import { NavLink } from 'react-router-dom';
import styles from './SocialNav.module.css';

const PAGES = [
  { to: '/dashboard', title: 'Content Studio', blurb: 'Design a post by hand and publish it to Instagram.' },
  { to: '/dashboard/social', title: 'Social queue', blurb: 'Recaps, evening teases, same-night results and explainers for Instagram and X: review, schedule, post.' },
];

export default function SocialNav() {
  return (
    <nav className={styles.nav} aria-label="Social pages">
      {PAGES.map((p) => (
        <NavLink key={p.to} to={p.to} end className={({ isActive }) => `${styles.tab} ${isActive ? styles.active : ''}`}>
          <span className={styles.title}>{p.title}</span>
          <span className={styles.blurb}>{p.blurb}</span>
        </NavLink>
      ))}
    </nav>
  );
}
