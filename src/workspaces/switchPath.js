/**
 * Where a sport switch should land.
 *
 * Switching sport used to keep the whole local path and swap only the
 * prefix, so '/nfl/teams/chicago-bears' became '/ncaam/teams/chicago-bears'
 * ("Team Not Found"), and '/nfl/ask' became '/ncaam/ask' (no such page).
 *
 * Rule: keep only the section (the first segment after the sport prefix),
 * and only when the target sport has that section. Detail pages (a team,
 * a matchup) never carry their slug across, since slugs are per sport.
 * Anything else lands on the target sport's home.
 *
 * Keep these lists in step with the sport routes in src/App.jsx.
 */
import { WorkspaceId } from './config';

export const SPORT_SECTIONS = {
  [WorkspaceId.CBB]: ['teams', 'games', 'insights', 'trends', 'news', 'alerts', 'bracketology', 'friends', 'join'],
  [WorkspaceId.MLB]: ['teams', 'games', 'insights', 'news', 'season-model', 'compare'],
  [WorkspaceId.NBA]: ['teams', 'games', 'insights', 'news', 'season-intel', 'bracketology'],
  [WorkspaceId.NFL]: ['teams', 'games', 'insights', 'news', 'ask', 'season-model'],
};

/**
 * @param {string} localPath  path with the current sport prefix stripped, e.g. '/teams/chicago-bears'
 * @param {{ id: string, routeBase: string, capabilities?: Object }} target
 * @returns {string} path to navigate to
 */
export function buildSwitchPath(localPath, target) {
  const base = target.routeBase || '';
  const home = base || '/';
  const section = (localPath || '/').split('/').filter(Boolean)[0]?.toLowerCase();
  if (!section) return home;

  const sections = SPORT_SECTIONS[target.id] || [];
  if (!sections.includes(section)) return home;
  if (section === 'bracketology' && target.capabilities && !target.capabilities.bracketology) return home;

  return `${base}/${section}`;
}
