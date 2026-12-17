/**
 * Blocks every email shares, built on the kit: the followed-team card, the
 * prompt to follow a team, the Pro band and the Ask Maximus line.
 *
 * Each block returns table rows for EmailShell's content, and has a plain
 * text twin. Each takes the email's `campaign` so its links are tagged with
 * the email and the block they sit in.
 *
 * Nothing is invented: a part with no data is left out.
 */
import { COLOR, FONT, RADIUS, SITE, esc, tagged, button, textLink, mascotFor } from './kit.js';
import { NFL_TEAMS } from '../sports/nfl/teams.js';

export const PRO_PRICE_TEXT = '$7.99 a month';

const BY_SLUG = new Map(NFL_TEAMS.map((t) => [t.slug, t]));

export const nflLogoUrl = (abbrev) => (abbrev ? `https://a.espncdn.com/i/teamlogos/nfl/500/${String(abbrev).toLowerCase()}.png` : '');
export const nflLogo = (abbrev, size = 24) => (abbrev
  ? `<img src="${nflLogoUrl(abbrev)}" alt="" width="${size}" height="${size}" style="display:inline-block;width:${size}px;height:${size}px;vertical-align:middle;border:0;" />`
  : '');
const teamUrl = (slug, campaign, content) => tagged(`/nfl/teams/${slug}`, campaign, content);

export const row = (inner, pad = '0 24px 12px') => `
<tr><td style="padding:${pad};font-family:${FONT};" class="section-td">${inner}</td></tr>`;

const card = (inner, { pad = '14px 16px', bg = COLOR.card, border = COLOR.hair } = {}) => `
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:separate;border:1px solid ${border};border-radius:${RADIUS.card}px;background-color:${bg};">
  <tr><td style="padding:${pad};font-family:${FONT};" class="card-td">${inner}</td></tr>
</table>`;

/** A block heading: the title, and a quiet note on the right. */
export function blockHead(title, aside = '') {
  return row(`
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;"><tr>
    <td style="font-size:20px;font-weight:800;letter-spacing:-0.02em;color:${COLOR.ink};font-family:${FONT};">${esc(title)}</td>
    <td align="right" style="font-size:13px;color:${COLOR.ink3};font-family:${FONT};">${esc(aside)}</td>
  </tr></table>`, '24px 24px 10px');
}

function kickoff(iso) {
  if (!iso) return '';
  try {
    return `${new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' })} ET`;
  } catch { return ''; }
}
const signed = (n) => (n > 0 ? `+${n}` : `${n}`);
const american = (n) => (typeof n === 'number' && Number.isFinite(n) ? signed(n) : '');

/* ── The followed-team card ──────────────────────────────────────────────── */

/**
 * The lines of a followed team's card, worked out once for HTML and text.
 * `t` is a team from buildNflTeamHub (api/_lib/teamHub.js).
 */
export function teamCardLines(t) {
  const meta = [t.record, t.ats?.record ? `${t.ats.record} against the spread` : ''].filter(Boolean).join(' · ');
  const g = t.game;
  let game = '';
  if (t.bye) game = 'Bye week.';
  else if (g && g.status === 'final' && g.score) {
    const verb = g.score.us > g.score.them ? 'Beat' : g.score.us < g.score.them ? 'Lost to' : 'Tied';
    game = `${verb} the ${g.opponent.name} ${g.score.us}-${g.score.them}.`;
  } else if (g) {
    const line = [g.spread != null ? `${t.abbrev} ${g.spread === 0 ? 'pick' : signed(g.spread)}` : '', g.total != null ? `total ${g.total}` : ''].filter(Boolean).join(', ');
    game = `${g.isHome ? 'vs' : 'at'} the ${g.opponent.name}, ${kickoff(g.startTime)}${line ? `. ${line}` : ''}`;
  }
  const upcoming = g && g.status !== 'final';
  let call = null;
  if (upcoming && t.pick) {
    const where = [american(t.pick.price), t.pick.book ? `at ${t.pick.book}` : ''].filter(Boolean).join(' ');
    call = { kind: t.pick.recommended ? 'pick' : 'lean', label: t.pick.label, where: t.pick.recommended ? where : '' };
  } else if (upcoming && !t.pickLocked) {
    call = { kind: 'pass', label: 'No bet. The price is fair.', where: '' };
  }
  const p = t.injuries?.players?.[0];
  const more = t.injuries ? (t.injuries.out + t.injuries.doubtful + t.injuries.questionable) - 1 : 0;
  const injury = p ? `${p.name}${p.position ? ` (${p.position})` : ''} is ${String(p.status).toLowerCase()}${more > 0 ? `, and ${more} more on the report` : ''}.` : '';
  const e = t.edges?.[0];
  const edge = e ? `${e.favours === 'us' ? 'Edge' : 'Trouble spot'}: ${e.text}.` : '';
  const news = t.news?.[0] || null;
  return { meta, game, call, injury, edge, news };
}

const CALL_TONE = {
  pick: { label: 'Our pick', color: COLOR.up, bg: COLOR.upSoft },
  lean: { label: 'Lean', color: COLOR.ink2, bg: COLOR.wash },
  pass: { label: 'Pass', color: COLOR.ink2, bg: COLOR.wash },
};

export function teamCard(t, { campaign = '' } = {}) {
  const l = teamCardLines(t);
  const url = teamUrl(t.slug, campaign, 'your_teams');
  const line = (label, text) => (text ? `<p style="margin:6px 0 0;font-size:13px;line-height:19px;color:${COLOR.ink2};font-family:${FONT};"><span style="font-weight:700;color:${COLOR.ink};">${label}</span> ${esc(text)}</p>` : '');
  const tone = l.call ? CALL_TONE[l.call.kind] : null;
  return row(card(`
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;"><tr>
      <td width="44" valign="middle" style="width:44px;"><a href="${url}" style="text-decoration:none;">${nflLogo(t.abbrev, 34)}</a></td>
      <td valign="middle" style="font-family:${FONT};">
        <a href="${url}" style="font-size:17px;font-weight:800;letter-spacing:-0.01em;color:${COLOR.ink};text-decoration:none;font-family:${FONT};">${esc(t.name)}</a>
        ${l.meta ? `<p style="margin:1px 0 0;font-size:13px;color:${COLOR.ink3};font-family:${FONT};">${esc(l.meta)}</p>` : ''}
      </td>
    </tr></table>
    ${l.game ? `<p style="margin:10px 0 0;font-size:14px;line-height:20px;color:${COLOR.ink};font-family:${FONT};">${esc(l.game)}</p>` : ''}
    ${l.call ? `<p style="margin:8px 0 0;font-size:14px;line-height:20px;color:${COLOR.ink};font-family:${FONT};"><span style="display:inline-block;font-size:12px;font-weight:700;color:${tone.color};background-color:${tone.bg};border-radius:${RADIUS.chip}px;padding:2px 9px;font-family:${FONT};">${tone.label}</span>&nbsp; <span style="font-weight:700;">${esc(l.call.label)}</span>${l.call.where ? ` <span style="color:${COLOR.ink2};">${esc(l.call.where)}</span>` : ''}</p>` : ''}
    ${line('Injuries:', l.injury)}
    ${l.edge ? `<p style="margin:6px 0 0;font-size:13px;line-height:19px;color:${COLOR.ink2};font-family:${FONT};">${esc(l.edge)}</p>` : ''}
    ${l.news ? `<p style="margin:6px 0 0;font-size:13px;line-height:19px;color:${COLOR.ink2};font-family:${FONT};"><span style="font-weight:700;color:${COLOR.ink};">News:</span> <a href="${esc(l.news.url)}" style="color:${COLOR.ink2};text-decoration:underline;">${esc(l.news.title)}</a></p>` : ''}
    <p style="margin:12px 0 0;font-family:${FONT};">${textLink(`Open the ${t.nickname} page`, url)}</p>`), '0 24px 10px');
}

export function teamCardText(t, { campaign = '' } = {}) {
  const l = teamCardLines(t);
  const out = [`${t.name}${l.meta ? ` (${l.meta})` : ''}`];
  if (l.game) out.push(`  ${l.game}`);
  if (l.call) out.push(`  ${CALL_TONE[l.call.kind].label}: ${[l.call.label, l.call.where].filter(Boolean).join(' ')}`);
  if (l.injury) out.push(`  Injuries: ${l.injury}`);
  if (l.edge) out.push(`  ${l.edge}`);
  out.push(`  ${teamUrl(t.slug, campaign, 'your_teams')}`);
  return out.join('\n');
}

/** Followed teams in other sports: a logo-free line of links to their pages. */
export function otherTeamsLine(teams = [], { campaign = '' } = {}) {
  if (!teams.length) return '';
  const links = teams.map((t) => `<a href="${tagged(t.path, campaign, 'your_teams_other')}" style="color:${COLOR.blue};font-weight:700;text-decoration:none;">${esc(t.name)}</a>`).join(', ');
  return row(`<p style="margin:0;font-size:13px;line-height:20px;color:${COLOR.ink3};font-family:${FONT};">Also following: ${links}</p>`, '2px 24px 10px');
}

/* ── The prompt to follow a team ─────────────────────────────────────────── */

export const FOLLOW_SUGGESTIONS = ['chiefs', 'cowboys', 'eagles', '49ers', 'bills', 'packers'];

/**
 * For a reader who follows no NFL team: what following gets them, six logos
 * that open those team pages, and a button to all 32.
 */
export function followPrompt({ campaign = '', slugs = FOLLOW_SUGGESTIONS } = {}) {
  const teams = slugs.map((s) => BY_SLUG.get(s)).filter(Boolean);
  const cells = teams.map((t) => `
      <td align="center" width="${Math.floor(100 / teams.length)}%" style="padding:0 2px;">
        <a href="${teamUrl(t.slug, campaign, 'follow_prompt_logo')}" style="text-decoration:none;font-size:11px;font-weight:700;color:${COLOR.ink2};font-family:${FONT};">${nflLogo(t.abbrev, 38)}<br/>${esc(t.nickname)}</a>
      </td>`).join('');
  return row(card(`
    <p style="margin:0;font-size:17px;font-weight:800;letter-spacing:-0.01em;color:${COLOR.ink};font-family:${FONT};">Follow your team</p>
    <p style="margin:4px 0 12px;font-size:14px;line-height:20px;color:${COLOR.ink2};font-family:${FONT};">Its game, our call, the injury report and its record against the spread, on your home page and in your Daily Brief. Free for up to 3 teams.</p>
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;margin:0 0 14px;"><tr>${cells}</tr></table>
    ${button('Pick your teams', tagged('/nfl/teams', campaign, 'follow_prompt'), { full: true })}`, { bg: COLOR.wash, border: COLOR.wash }), '0 24px 12px');
}

export function followPromptText({ campaign = '' } = {}) {
  return `Follow your team: its game, our call, the injury report and its record against the spread, on your home page and in your Daily Brief. Free for up to 3 teams. ${tagged('/nfl/teams', campaign, 'follow_prompt')}`;
}

/* ── The Pro band ────────────────────────────────────────────────────────── */

// Only what Pro includes today (api/_lib/entitlements.js): pick alerts, no cap
// on followed teams, and every pick priced at the reader's sportsbook next to
// the best number (YourBookLine). The Ask question cap is not a selling point:
// free readers rarely reach 10 a day (Dec 2026), so it is left out.
// Since Dec 2026 the pitch says the picks are free and Pro is the platform
// tuned to you, so it never reads as paying for picks.
const PRO_LEADS = {
  // The reader follows teams: lead with following more of them.
  teams: ['Pro follows every team you care about.', 'No limit on the teams you follow, and an email the moment Maximus locks a pick, with the price and the sportsbook. The picks themselves stay free.'],
  // The email carries picks: lead with getting them sooner.
  picks: ['The picks are free. Pro watches for you.', 'Each pick by email the moment it locks, with the price and the sportsbook, before the line moves. And no limit on the teams you follow.'],
};
const PRO_ALSO = `Pro also prices every pick at your sportsbook, next to the best number across the books. ${PRO_PRICE_TEXT}.`;

/**
 * Lead with last night's proof when there is some: how many recommended
 * picks were locked at a better number than the close. `proof` is
 * closingProof() from the Daily Brief model.
 */
function proofLead(proof) {
  if (!proof?.beat) return null;
  const ex = proof.example ? ` ${proof.example.label} was locked; it closed at ${proof.example.close}.` : '';
  return [
    `${proof.beat} of last night’s ${proof.of} picks beat the closing line.`,
    `Pro members got each one by email the moment it locked, before the market moved.${ex}`,
  ];
}

/**
 * The Pro pitch's words and link, worked out once so a differently styled
 * band (the Daily Brief's dark one) says exactly the same thing.
 */
export function proBandCopy({ campaign = '', lead = 'picks', proof = null } = {}) {
  const fromProof = proofLead(proof);
  if (fromProof) lead = 'proof';
  const [title, text] = fromProof || PRO_LEADS[lead] || PRO_LEADS.picks;
  return { lead, title, text, also: PRO_ALSO, proof: fromProof ? proof : null, url: tagged('/settings?openBilling=1', campaign, `pro_band_${lead}`) };
}

/** One Pro pitch, worded the same in every email. Not shown to Pro readers. */
export function proBand({ campaign = '', lead = 'picks', isPro = false, proof = null } = {}) {
  if (isPro) return '';
  const { title, text, url } = proBandCopy({ campaign, lead, proof });
  return row(`
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:separate;background-color:${COLOR.blueSoft};border-radius:${RADIUS.card}px;">
    <tr><td style="padding:14px 16px 16px;font-family:${FONT};">
      <p style="margin:0;font-size:15px;font-weight:800;line-height:21px;color:${COLOR.ink};font-family:${FONT};">${esc(title)}</p>
      <p style="margin:4px 0 12px;font-size:13px;line-height:19px;color:${COLOR.ink2};font-family:${FONT};">${esc(text)} ${esc(PRO_ALSO)}</p>
      ${button('See Maximus Pro', url)}
    </td></tr>
  </table>`, '6px 24px 12px');
}

export function proBandText({ campaign = '', lead = 'picks', isPro = false, proof = null } = {}) {
  if (isPro) return '';
  const fromProof = proofLead(proof);
  if (fromProof) lead = 'proof';
  const [title, text] = fromProof || PRO_LEADS[lead] || PRO_LEADS.picks;
  return `${title} ${text} ${PRO_ALSO} ${tagged('/settings?openBilling=1', campaign, `pro_band_${lead}`)}`;
}

/* ── Ask Maximus ─────────────────────────────────────────────────────────── */

/** One line that opens Ask Maximus. `question` is shown as the example. */
export function askLine({ campaign = '', question = '' } = {}) {
  const url = tagged('/ask', campaign, 'ask_line');
  return row(`
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:separate;border:1px solid ${COLOR.hair};border-radius:${RADIUS.card}px;">
    <tr>
      <td width="52" valign="middle" style="width:52px;padding:10px 0 10px 14px;"><img src="${SITE}/mascot.png" alt="" width="34" style="display:block;width:34px;height:auto;border:0;" /></td>
      <td valign="middle" style="padding:11px 14px 12px 6px;font-family:${FONT};">
        <p style="margin:0;font-size:14px;line-height:20px;color:${COLOR.ink};font-family:${FONT};"><span style="font-weight:800;">Ask Maximus.</span> ${question ? `Try &ldquo;${esc(question)}&rdquo;` : 'Any game, any team, any line.'}</p>
        <p style="margin:2px 0 0;font-family:${FONT};">${textLink('Ask a question', url)}</p>
      </td>
    </tr>
  </table>`, '4px 24px 12px');
}

export function askLineText({ campaign = '' } = {}) {
  return `Ask Maximus about any game, team or line: ${tagged('/ask', campaign, 'ask_line')}`;
}

/* ── Layout rows shared by the short emails ──────────────────────────────── */

export const para = (text, { color = COLOR.ink2, size = 15 } = {}) => row(`<p style="margin:0;font-size:${size}px;line-height:${size + 7}px;color:${color};font-family:${FONT};">${text}</p>`);
export const fine = (text) => row(`<p style="margin:0;font-size:12px;line-height:18px;color:${COLOR.ink3};font-family:${FONT};">${text}</p>`, '6px 24px 8px');

/** The dark band that opens a short email: a kicker, a headline, one line, and the sport's mascot. */
export function inkHero({ kicker, title, dek, sport = 'nfl' }) {
  return `
<tr>
  <td bgcolor="${COLOR.ink}" style="background-color:${COLOR.ink};padding:22px 24px 24px;" class="hero-td">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;"><tr>
      <td valign="top" style="font-family:${FONT};">
        <p style="margin:0;font-size:13px;font-weight:600;color:${COLOR.onInkMeta};font-family:${FONT};">${esc(kicker)}</p>
        <h1 class="hero-h1" style="margin:8px 0 0;font-size:26px;line-height:30px;font-weight:800;letter-spacing:-0.025em;color:#ffffff;font-family:${FONT};">${esc(title)}</h1>
        ${dek ? `<p style="margin:10px 0 0;font-size:15px;line-height:22px;color:${COLOR.onInkDim};font-family:${FONT};">${esc(dek)}</p>` : ''}
      </td>
      <td valign="top" align="right" width="68" style="width:68px;"><img src="${mascotFor(sport)}" alt="" width="58" style="display:block;width:58px;height:auto;border:0;margin-left:10px;" /></td>
    </tr></table>
  </td>
</tr>`;
}
