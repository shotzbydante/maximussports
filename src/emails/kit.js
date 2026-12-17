/**
 * The email kit: one palette, one type stack, one button and one way to tag
 * links, shared by every email Maximus Sports sends.
 *
 * The look is the Daily Brief's (ink panel, white cards with hairline
 * borders, numbers set large), which follows the app's brief card and the
 * November 2026 brand pack (brand/README). Templates import from here
 * instead of declaring their own colours, so two emails cannot drift apart.
 *
 * Brand rules that apply to email:
 *   - On a light surface the logo is the navy one (/brand/logo-navy.png).
 *   - A team's logo sits beside its name wherever the name appears.
 *   - Each sport's section uses that sport's 2D mascot (see mascotFor).
 */

export const SITE = 'https://maximussports.ai';

export const FONT = "'DM Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,Helvetica,sans-serif";

export const COLOR = Object.freeze({
  ink: '#0b1b33', // headlines, hero panel
  ink2: '#3b4d68', // body
  ink3: '#5d6f8a', // meta
  hair: '#e1e7f0', // card borders, rules
  wash: '#f3f6fb', // tiles
  page: '#f7f8fa', // behind the email
  card: '#ffffff',
  blue: '#1668e3', // links and the one primary button
  blueSoft: '#eef4fd',
  up: '#1f7a5c',
  upSoft: '#e8f5ef',
  down: '#b8452f',
  downSoft: '#fbeeea',
  onInk: '#ffffff',
  onInkDim: '#d3dcea',
  onInkMeta: '#9db3d3',
});

export const RADIUS = Object.freeze({ card: 14, tile: 12, button: 8, chip: 999 });

const MASCOT = {
  nfl: '/mascot.png',
  nba: '/mascot-basketball.png',
  ncaam: '/mascot-basketball.png',
  mlb: '/mascot-mlb.png',
};

/** The 2D mascot for a sport's section. Football is the brand default. */
export function mascotFor(sport) {
  return `${SITE}${MASCOT[String(sport || '').toLowerCase()] || MASCOT.nfl}`;
}

export const esc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Tag a link so a click can be traced to the email and the block it came from.
 * `campaign` is the email type (daily_brief, nfl_picks, welcome); `content`
 * is the block (hero, your_teams, pro_band, footer). Paths are made absolute.
 * A link that is not ours (Stripe checkout, a confirmation link) is returned as is.
 */
export function tagged(url, campaign, content = '') {
  const raw = String(url || SITE);
  const abs = raw.startsWith('/') ? `${SITE}${raw}` : raw;
  let u;
  try { u = new URL(abs); } catch { return abs; }
  if (u.hostname !== 'maximussports.ai' && u.hostname !== 'www.maximussports.ai') return abs;
  if (!campaign) return u.toString();
  u.searchParams.set('utm_source', 'email');
  u.searchParams.set('utm_medium', 'email');
  u.searchParams.set('utm_campaign', campaign);
  if (content) u.searchParams.set('utm_content', content);
  return u.toString();
}

/** The primary button. One per block at most; `full` stretches it across the card. */
export function button(label, url, { full = false, color = COLOR.blue } = {}) {
  return `
<table role="presentation" cellpadding="0" cellspacing="0" border="0"${full ? ' width="100%"' : ''} style="border-collapse:separate;${full ? 'width:100%;' : ''}">
  <tr>
    <td align="center" bgcolor="${color}" style="background-color:${color};border-radius:${RADIUS.button}px;">
      <a href="${esc(url)}" class="cta-link" style="display:block;padding:13px 22px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;text-align:center;line-height:1.3;border-radius:${RADIUS.button}px;font-family:${FONT};">${label}</a>
    </td>
  </tr>
</table>`;
}

/** A quiet text link with an arrow, for "see all" lines under a block. */
export function textLink(label, url) {
  return `<a href="${esc(url)}" style="font-size:14px;font-weight:700;color:${COLOR.blue};text-decoration:none;font-family:${FONT};">${esc(label)} &rarr;</a>`;
}

/**
 * What each email is called, everywhere a reader sees its name: the email
 * itself, Settings, and the unsubscribe page. Keyed by preference key.
 */
export const EMAIL_NAMES = Object.freeze({
  global_briefing: 'The Daily Brief',
  nfl_picks: 'NFL Picks',
  nfl_pick_alerts: 'NFL pick alerts',
  nfl_team_picks: 'picks on your teams',
  called_it: 'Called it alerts',
  my_record_weekly: 'My Record weekly',
  mlb_briefing: 'MLB Briefing',
  mlb_team_digest: 'MLB Team Digest',
  mlb_picks: 'MLB Picks',
  ncaam_briefing: 'College Basketball Briefing',
  ncaam_team_digest: 'College Basketball Team Digest',
  ncaam_picks: 'College Basketball Picks',
});
