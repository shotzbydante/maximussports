/**
 * GET  /api/max-heat/card      the week's MAX HEAT 5, with live scores and results
 * GET  /api/max-heat/card?sport=ncaam   the college basketball card, same shape
 * POST /api/max-heat/card      publish this week's card from the board (admin or cron);
 *                              does nothing when the week already has a card
 *
 * Public and cacheable: the card is the same for everyone.
 */

import { getMaxHeat, publishMaxHeat } from '../_lib/maxHeat.js';
import { getCollegeHeat } from '../_lib/maxHeatCollege.js';
import { requireAdminOrCron } from '../_lib/requireAuth.js';

export default async function handler(req, res) {
  if (req.method === 'POST') {
    if (!(await requireAdminOrCron(req, res))) return undefined;
    try {
      const result = await publishMaxHeat();
      res.setHeader('Cache-Control', 'no-store');
      return res.status(result.ok ? 200 : 500).json(result);
    } catch (err) {
      console.error('[max-heat/card] publish failed:', err?.message);
      return res.status(500).json({ ok: false, published: false, reason: 'error' });
    }
  }
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  try {
    const body = req.query?.sport === 'ncaam' ? await getCollegeHeat() : await getMaxHeat();
    const hold = body.summary?.live > 0 || body.phase === 'live' ? 30 : 120;
    res.setHeader('Cache-Control', `public, s-maxage=${hold}, stale-while-revalidate=${hold * 5}`);
    return res.status(200).json(body);
  } catch (err) {
    console.error('[max-heat/card]', err?.message);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ ok: false, published: false, picks: [], summary: { won: 0, lost: 0, push: 0, live: 0, upcoming: 0 } });
  }
}
