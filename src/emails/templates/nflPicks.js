/**
 * NFL Picks: the recurring football email (preference key nfl_picks).
 *
 * Sent Thursday at 5 PM ET (Sunday's games are inside the 72-hour pick
 * window by then, and Thursday night has not kicked off) and Sunday at 9 AM ET,
 * in season, by /api/email/run-daily. It
 * reads the live picks board at send time, so it says what the app says:
 * the recommended picks with line, price, book and reason, the lean on every
 * other upcoming game, and the matchups of the NFL teams the reader follows.
 * Games that have kicked off are left out. If nothing is upcoming the run
 * skips the send (see hasNflPicksContent).
 */

import { EmailShell } from '../EmailShell.js';
import { COLOR, FONT as KIT_FONT, RADIUS } from '../kit.js';
import { teamCard, teamCardText, followPrompt, followPromptText } from '../blocks.js';
import { NFL_TEAMS } from '../../sports/nfl/teams.js';
import { launchPicks, launchLeans, pickCard, leanCard, sectionTitle } from './nflLaunch.js';

const F = KIT_FONT;
const NAVY = COLOR.ink;
const TEXT = COLOR.ink;
const BODY = COLOR.ink2;
const DIM = COLOR.ink3;
const BORDER = COLOR.hair;
const SITE = 'https://maximussports.ai';
const UTM = 'utm_source=email&utm_medium=email&utm_campaign=nfl_picks';
const PICKS_URL = `${SITE}/nfl/insights?${UTM}`;
const RECORD_URL = `${SITE}/record?${UTM}`;
const PRO_URL = `${SITE}/settings?openBilling=1&${UTM}&utm_content=pro_band`;

const NFL_SLUGS = new Set(NFL_TEAMS.map((t) => t.slug));
const CAMPAIGN = 'nfl_picks';
/** Does this reader follow an NFL team at all? */
const followsNfl = (data) => (data.myTeams || []).length > 0 || (data.pinnedSlugs || []).some((s) => NFL_SLUGS.has(s));

const esc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function kickoff(iso) {
  if (!iso) return '';
  try {
    return `${new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' })} ET`;
  } catch { return ''; }
}

const signed = (n) => (n > 0 ? `+${n}` : `${n}`);

/** Upcoming games on the board, earliest first. */
function upcomingGames(board, now) {
  return (board?.byGame || [])
    .filter((g) => g?.startTime && Date.parse(g.startTime) > now)
    .sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime));
}

/**
 * The reader's NFL teams that still have a game this week: who they play,
 * the line, and what the board says about the game.
 */
export function yourTeams(board, pinnedSlugs = [], { now = Date.now(), picks = [], leans = [] } = {}) {
  const follow = new Set(pinnedSlugs);
  if (follow.size === 0) return [];
  const callFor = (g) => {
    const label = `${g.awayTeam?.shortName} at ${g.homeTeam?.shortName}`;
    const rec = picks.find((p) => p.matchup === label);
    if (rec) return { kind: 'pick', text: `${rec.pick}${rec.price ? ` (${rec.price}${rec.book ? `, ${rec.book}` : ''})` : ''}` };
    const lean = leans.find((p) => p.matchup === label);
    if (lean) return { kind: 'lean', text: lean.pick };
    return { kind: 'none', text: 'No bet. The price is fair.' };
  };
  const rows = [];
  for (const g of upcomingGames(board, now)) {
    for (const side of ['awayTeam', 'homeTeam']) {
      const team = g[side];
      if (!team?.slug || !follow.has(team.slug)) continue;
      const home = side === 'homeTeam';
      const opp = home ? g.awayTeam : g.homeTeam;
      const spreadHome = g.market?.spreadHome;
      const spread = Number.isFinite(spreadHome) ? `${team.shortName} ${signed(home ? spreadHome : -spreadHome)}` : null;
      const total = Number.isFinite(g.market?.total) ? `total ${g.market.total}` : null;
      rows.push({
        slug: team.slug,
        team: team.name,
        logo: team.logo || null,
        record: team.record || '',
        versus: `${home ? 'vs' : 'at'} ${opp?.name || opp?.shortName || ''}`,
        kickoff: g.startTime,
        line: [spread, total].filter(Boolean).join(', '),
        call: callFor(g),
      });
    }
  }
  return rows;
}

/** Everything the email shows, worked out once for HTML, text and the subject. */
export function nflPicksContent(data = {}) {
  const now = data.now ?? Date.now();
  const board = data.nflPicksBoard || data.board || null;
  const picks = launchPicks(board, { now });
  const leans = launchLeans(board, { now });
  const games = upcomingGames(board, now).length;
  return {
    week: board?.week || null,
    picks,
    leans,
    games,
    teams: yourTeams(board, data.pinnedSlugs, { now, picks, leans }),
  };
}

/** False when there is nothing upcoming to say; the run skips the send. */
export function hasNflPicksContent(data = {}) {
  const c = nflPicksContent(data);
  return c.picks.length + c.leans.length > 0;
}

function headline(c) {
  if (c.picks.length === 0) return 'No bet clears the bar.';
  const passed = Math.max(0, c.games - new Set(c.picks.map((p) => p.matchup)).size);
  return `${plural(c.picks.length, 'pick')}.${passed > 0 ? ` ${plural(passed, 'game')} passed.` : ''}`;
}

export function getSubject(data = {}) {
  const c = nflPicksContent(data);
  const wk = c.week ? `NFL Week ${c.week}` : 'NFL';
  if (c.picks.length > 0) return `${wk}: ${plural(c.picks.length, 'pick')} from Maximus`;
  return `${wk}: no bets yet, ${plural(c.leans.length, 'lean')} on the board`;
}

function teamRow(t) {
  const tone = t.call.kind === 'pick' ? { c: '#166534', bg: '#ecfdf3', label: 'Our pick' }
    : t.call.kind === 'lean' ? { c: '#475569', bg: '#f1f5f9', label: 'Lean' }
      : { c: '#475569', bg: '#f1f5f9', label: 'Pass' };
  const img = t.logo
    ? `<img src="${esc(t.logo)}" alt="" width="28" height="28" style="display:block;width:28px;height:28px;border:0;" />`
    : '';
  return `
<tr>
  <td style="padding:0 24px 10px;" class="section-td">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:separate;border:1px solid ${BORDER};border-radius:${RADIUS.card}px;">
      <tr>
        <td width="44" valign="top" style="width:44px;padding:13px 0 12px 14px;">${img}</td>
        <td valign="top" style="padding:12px 16px 12px 8px;font-family:${F};">
          <p style="margin:0;font-size:14px;font-weight:700;color:${TEXT};line-height:19px;font-family:${F};">${esc(t.team)}${t.record ? ` <span style="font-weight:500;color:${DIM};">${esc(t.record)}</span>` : ''}</p>
          <p style="margin:2px 0 0;font-size:13px;color:${BODY};line-height:19px;font-family:${F};">${esc(t.versus)}, ${esc(kickoff(t.kickoff))}${t.line ? `. ${esc(t.line)}` : ''}</p>
          <p style="margin:7px 0 0;font-size:13px;color:${NAVY};line-height:19px;font-family:${F};"><span style="display:inline-block;font-size:10px;font-weight:700;color:${tone.c};background-color:${tone.bg};border-radius:3px;padding:2px 7px;margin-right:6px;">${tone.label}</span><span style="font-weight:700;">${esc(t.call.text)}</span></p>
        </td>
      </tr>
    </table>
  </td>
</tr>`;
}

/** "One tap and you're in. We'll send one more before we stop." */
export function leadNote(data = {}) {
  const left = Math.max(0, (data.leadMaxSends || 2) - (data.leadSendNo || 1));
  return `One tap and you're in, with every game on the site and these emails each Thursday and Sunday. ${left > 0 ? `We'll send ${left === 1 ? 'one more' : left} before we stop asking.` : 'This is the last one we send until you confirm.'}`;
}

export function renderHTML(data = {}) {
  const c = nflPicksContent(data);
  const { userId } = data;
  const wk = c.week ? `NFL Week ${c.week}` : 'NFL';

  // A light hero: Gmail's dark mode flips a dark panel to a light one and
  // leaves it stranded in a dark email, so the hero is drawn light and turns
  // dark with the rest of the page.
  const dek = c.picks.length > 0
    ? `${plural(c.games, 'game')} left this week. Each pick is locked at the price shown and graded in public.`
    : `${plural(c.games, 'game')} left this week, and no sportsbook is paying more than the fair price on any of them. So we pass. New picks post in the app as lines move.`;
  const hero = `
<tr>
  <td style="padding:22px 24px 18px;border-bottom:1px solid ${COLOR.hair};" class="hero-td">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;">
      <tr>
        <td valign="middle" style="font-family:${F};">
          <p style="margin:0 0 6px;font-size:13px;font-weight:700;color:${COLOR.blue};font-family:${F};">${wk} picks</p>
          <h1 class="hero-h1" style="margin:0;font-size:27px;font-weight:800;color:${TEXT};line-height:1.15;letter-spacing:-0.02em;font-family:${F};">${esc(headline(c))}</h1>
          <p style="margin:8px 0 0;font-size:15px;color:${BODY};line-height:22px;font-family:${F};">${esc(dek)}</p>
        </td>
        <td width="76" valign="middle" align="right" style="width:76px;padding-left:10px;">
          <img src="${SITE}/mascot.png" alt="" width="68" height="68" style="display:block;width:68px;height:68px;border:0;" />
        </td>
      </tr>
    </table>
  </td>
</tr>`;

  // An unconfirmed sign-up: they asked for these picks on the site but never confirmed.
  const confirmBlock = data.confirmUrl ? `
<tr>
  <td style="padding:16px 24px 4px;" class="section-td">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:separate;background-color:${COLOR.blueSoft};border-radius:${RADIUS.card}px;">
      <tr>
        <td style="padding:14px 16px;font-family:${F};">
          <p style="margin:0;font-size:14px;font-weight:700;color:${NAVY};line-height:20px;font-family:${F};">You asked for the picks on maximussports.ai. Confirm your email to keep getting them.</p>
          <p style="margin:4px 0 0;font-size:13px;color:${BODY};line-height:19px;font-family:${F};">${esc(leadNote(data))}</p>
          <p style="margin:10px 0 0;font-family:${F};"><a href="${esc(data.confirmUrl)}" style="display:inline-block;background-color:${COLOR.blue};color:#ffffff;font-size:13px;font-weight:700;text-decoration:none;padding:9px 16px;border-radius:6px;font-family:${F};">Confirm my email</a></p>
        </td>
      </tr>
    </table>
  </td>
</tr>` : '';

  const picksBlock = c.picks.length > 0
    ? `${sectionTitle('Recommended', c.picks.length === 1 ? 'The pick' : 'The picks')}${c.picks.map(pickCard).join('')}`
    : '';

  // Readers who are not Pro: what the alert is, shown with this email's own picks.
  const moved = c.picks.filter((p) => p.moveText).length;
  const proBlock = !data.isPro && c.picks.length > 0 ? `
<tr>
  <td style="padding:4px 24px 14px;" class="section-td">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:separate;background-color:${COLOR.blueSoft};border-radius:${RADIUS.card}px;">
      <tr>
        <td style="padding:14px 16px;font-family:${F};">
          <p style="margin:0;font-size:14px;font-weight:700;color:${NAVY};line-height:20px;font-family:${F};">Pro members got ${c.picks.length === 1 ? 'this pick' : 'each of these picks'} by email the moment it locked.</p>
          <p style="margin:4px 0 0;font-size:13px;color:${BODY};line-height:19px;font-family:${F};">${moved > 0 ? `${moved === c.picks.length ? (moved === 1 ? 'Its' : 'Each one&rsquo;s') : `${moved} of these picks&rsquo;`} locked number is still better than the market now. ` : ''}Pick alerts the moment a pick locks, and every pick priced at your sportsbook next to the best number, for $7.99 a month.</p>
          <p style="margin:10px 0 0;font-family:${F};"><a href="${PRO_URL}" style="display:inline-block;background-color:${COLOR.blue};color:#ffffff;font-size:13px;font-weight:700;text-decoration:none;padding:9px 16px;border-radius:6px;font-family:${F};">Get pick alerts</a></p>
        </td>
      </tr>
    </table>
  </td>
</tr>` : '';

  // The full followed-team card when the run built it (data.myTeams, from
  // buildNflTeamHub); the short row from the board otherwise. A reader who
  // follows no NFL team is asked to pick one.
  const hubTeams = (data.myTeams || []).slice(0, 3);
  const teamsTitle = (n) => sectionTitle('Your teams', n === 1 ? 'Your team this week' : 'Your teams this week');
  const teamsBlock = hubTeams.length > 0
    ? `${teamsTitle(hubTeams.length)}${hubTeams.map((t) => teamCard(t, { campaign: CAMPAIGN })).join('')}`
    : c.teams.length > 0
      ? `${teamsTitle(c.teams.length)}${c.teams.map(teamRow).join('')}`
      : followsNfl(data) ? '' : `<tr><td style="height:8px;font-size:0;line-height:0;">&nbsp;</td></tr>${followPrompt({ campaign: CAMPAIGN })}`;

  const leansBlock = c.leans.length > 0
    ? `${sectionTitle('Leans, not recommended bets', 'The rest of the board')}
<tr>
  <td style="padding:0 24px 12px;" class="section-td">
    <p style="margin:0;font-size:13px;color:${BODY};line-height:19px;font-family:${F};">A lean is the side our ratings prefer when no price beats fair. It is graded like a pick and never recommended.</p>
  </td>
</tr>${c.leans.map(leanCard).join('')}`
    : '';

  const close = `
<tr>
  <td style="padding:18px 24px 6px;" class="section-td">
    <p style="margin:0;font-size:13px;color:${BODY};line-height:20px;font-family:${F};">Every game is on <a href="${PICKS_URL}" style="color:${COLOR.blue};font-weight:700;text-decoration:none;">the full board</a>, and every past pick is on <a href="${RECORD_URL}" style="color:${COLOR.blue};font-weight:700;text-decoration:none;">the public record</a>.</p>
    <p style="margin:12px 0 0;font-size:11px;color:${DIM};line-height:17px;font-family:${F};">21+. For entertainment only. Lines move: check the price before you bet. Gambling problem? Call 1-800-GAMBLER.</p>
  </td>
</tr>`;

  return EmailShell({
    content: [hero, confirmBlock, picksBlock, proBlock, teamsBlock, leansBlock, close].join('\n'),
    previewText: c.picks.length > 0
      ? `${c.picks.map((p) => p.pick).join(', ')}. Price, book and reason inside.`
      : `No bet clears the bar yet. ${plural(c.leans.length, 'lean')} on the games left.`,
    userId,
    campaign: 'nfl_picks',
    unsubscribeUrl: data.unsubscribeUrl || '',
    emailName: 'NFL Picks',
    ctaUrl: `${PICKS_URL}&utm_content=footer_button`,
    ctaLabel: 'Open the NFL board &rarr;',
  });
}

export function renderText(data = {}) {
  const c = nflPicksContent(data);
  const wk = c.week ? `NFL Week ${c.week}` : 'NFL';
  const out = [`${wk}: ${headline(c)}`, ''];
  if (data.confirmUrl) out.push('You asked for the picks on maximussports.ai. Confirm your email to keep getting them.', leadNote(data), `Confirm: ${data.confirmUrl}`, '');
  if (c.picks.length > 0) {
    out.push('RECOMMENDED');
    for (const p of c.picks) {
      out.push(`- ${p.pick}${p.price ? ` (${p.price}${p.book ? ` at ${p.book}` : ''})` : ''}, ${p.matchup}, ${kickoff(p.kickoff)}`);
      if (p.why) out.push(`  Why: ${p.why}`);
      if (p.moveText) out.push(`  ${p.moveText}`);
    }
    out.push('');
    if (!data.isPro) out.push(`Pro members got these by email the moment each locked. Pick alerts for $7.99 a month: ${PRO_URL}`, '');
  } else {
    out.push('Nothing is recommended right now. No sportsbook is paying more than the fair price on the games left.', '');
  }
  const hubTeams = (data.myTeams || []).slice(0, 3);
  if (hubTeams.length > 0) {
    out.push('YOUR TEAMS');
    for (const t of hubTeams) out.push(teamCardText(t, { campaign: CAMPAIGN }));
    out.push('');
  } else if (c.teams.length === 0 && !followsNfl(data)) {
    out.push(followPromptText({ campaign: CAMPAIGN }), '');
  } else if (c.teams.length > 0) {
    out.push('YOUR TEAMS');
    for (const t of c.teams) out.push(`- ${t.team} ${t.versus}, ${kickoff(t.kickoff)}${t.line ? `. ${t.line}` : ''}. ${t.call.kind === 'pick' ? 'Our pick: ' : t.call.kind === 'lean' ? 'Lean: ' : ''}${t.call.text}`);
    out.push('');
  }
  if (c.leans.length > 0) {
    out.push('LEANS (not recommended bets)');
    for (const p of c.leans) out.push(`- ${p.pick}, ${p.matchup}, ${kickoff(p.kickoff)}${p.why ? `. ${p.why}` : ''}`);
    out.push('');
  }
  out.push(`The full board: ${PICKS_URL}`, `The public record: ${RECORD_URL}`, '', '21+. For entertainment only. Gambling problem? Call 1-800-GAMBLER.', data.unsubscribeUrl ? `Unsubscribe from NFL Picks: ${data.unsubscribeUrl}` : 'Manage your emails: https://maximussports.ai/settings');
  return out.join('\n');
}
