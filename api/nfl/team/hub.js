/**
 * GET /api/nfl/team/hub?teams=chiefs,bills
 *
 * One call for the "Your teams" cards: record, record against the spread,
 * this week's game and line, Maximus's call, injuries, unit mismatches and
 * headlines for each team asked for.
 *
 * A signed-in account sees every call, as on the picks page; without a
 * session the calls follow the signed-out rules.
 */
import { verifyUserToken } from '../../_lib/supabaseAdmin.js';
import { getUserEntitlements } from '../../_lib/subscription.js';
import { isAdminEmail } from '../../_lib/admin.js';
import { getConnector } from '../../_lib/ask/connector.js';
import { limitsFor, TIERS } from '../../_lib/ask/policy.js';
import { buildNflTeamHub, HUB_MAX_TEAMS } from '../../_lib/teamHub.js';
import { NFL_SLUGS } from '../../../src/sports/nfl/teams.js';

async function tierFor(req) {
  const header = String(req.headers?.authorization || '');
  const token = /^Bearer\s+/i.test(header) ? header.replace(/^Bearer\s+/i, '').trim() : '';
  if (!token) return TIERS.GUEST;
  const user = await verifyUserToken(token).catch(() => null);
  if (!user) return TIERS.GUEST;
  if (isAdminEmail(user.email)) return TIERS.PRO;
  try { return (await getUserEntitlements(user.id)).tier === 'pro' ? TIERS.PRO : TIERS.FREE; } catch { return TIERS.FREE; }
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  // The calls shown depend on who is asking, so this is never shared-cached.
  res.setHeader('Cache-Control', 'private, no-store');

  const slugs = String(req.query?.teams || '')
    .split(',').map((s) => s.trim().toLowerCase()).filter((s) => NFL_SLUGS.has(s)).slice(0, HUB_MAX_TEAMS);
  if (slugs.length === 0) return res.status(200).json({ teams: [], week: null, asOf: null });

  try {
    const tier = await tierFor(req);
    const hub = await buildNflTeamHub(slugs, { connector: getConnector('nfl'), limits: limitsFor(tier) });
    return res.status(200).json({ ...hub, tier });
  } catch (err) {
    console.error('[nfl/team/hub] failed:', err?.message);
    return res.status(200).json({ teams: [], week: null, asOf: null, error: 'unavailable' });
  }
}
