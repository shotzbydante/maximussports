/**
 * NcaamSectionTabs — the row of pills that moves between the NCAAM pages on
 * phones and tablets, the same control the NFL and NBA pages use.
 */

import { NavLink } from 'react-router-dom';
import h from '../nfl/home/home.module.css';

const TABS = [
  { to: '/ncaam', label: 'Today', end: true },
  { to: '/ncaam/games', label: 'Games' },
  { to: '/ncaam/insights', label: 'Picks' },
  { to: '/ncaam/teams', label: 'Teams' },
  { to: '/ncaam/trends', label: 'Trends' },
  { to: '/ncaam/news', label: 'News' },
];

export default function NcaamSectionTabs() {
  return (
    <nav className={h.tabs} aria-label="College basketball sections">
      {TABS.map((t) => (
        <NavLink key={t.label} to={t.to} end={t.end} className={({ isActive }) => `${h.tab} ${isActive ? h.tabOn : ''}`}>
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}
