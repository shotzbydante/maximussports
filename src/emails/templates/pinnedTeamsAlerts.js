/**
 * College Basketball Team Digest: sent only on a day one of the reader's
 * followed teams plays. One card per team playing: its game, where to watch,
 * and the line and its record against the spread when we have them.
 * Everything else is a link to the team's page.
 *
 * @param {object} data
 * @param {Array}  [data.pinnedTeams]   [{ name, slug }] the reader's college teams
 * @param {Array}  [data.scoresToday]   today's games
 * @param {object} [data.atsLeaders]    { best, worst }
 * @param {boolean} [data.isPro]
 * @param {string} [data.unsubscribeUrl]
 */
import { EmailShell, teamLogoImg } from '../EmailShell.js';
import { COLOR, FONT, RADIUS, EMAIL_NAMES, esc, tagged, textLink } from '../kit.js';
import { row, fine, inkHero, proBand, proBandText } from '../blocks.js';
import { buildGameCardData } from '../../../api/_lib/emailGameCards.js';

export const CAMPAIGN = 'ncaam_team_digest';
export const MAX_TEAM_CARDS = 3;

const norm = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-');

/**
 * The team's game today, matched on the whole name only. A loose match would
 * put Michigan State's game on a Michigan follower's card; no card is better
 * than the wrong one.
 */
export function findExactGame(team, scores = []) {
  const want = new Set([norm(team?.name), String(team?.slug || '').toLowerCase()].filter(Boolean));
  return (Array.isArray(scores) ? scores : []).find((g) => want.has(norm(g?.homeTeam)) || want.has(norm(g?.awayTeam))) || null;
}


/** The team's record against the spread, when the leaders list carries it. Matched on the slug or the whole name. */
export function exactAts(team, atsLeaders = {}) {
  const want = new Set([norm(team?.name), String(team?.slug || '').toLowerCase()].filter(Boolean));
  const hit = [...(atsLeaders?.best || []), ...(atsLeaders?.worst || [])]
    .find((a) => want.has(String(a?.slug || '').toLowerCase()) || want.has(norm(a?.name || a?.team)));
  if (!hit) return null;
  const w = hit.atsWins ?? hit.atsW ?? hit.wins;
  const l = hit.atsLosses ?? hit.atsL ?? hit.losses;
  const record = hit.recordLabel || hit.atsRecord || (Number.isFinite(w) && Number.isFinite(l) ? `${w}-${l}` : null);
  return record ? { record } : null;
}
const teamPath = (team) => `/ncaam/teams/${team.slug}`;

/**
 * Split the reader's teams into those with a game today (each with what the
 * card shows) and those without. Pure: the same input gives the same email.
 */
export function digestModel({ pinnedTeams = [], scoresToday = [], atsLeaders = {} } = {}) {
  const playing = [];
  const idle = [];
  const seenGames = new Set();
  for (const team of pinnedTeams) {
    if (!team?.slug) continue;
    const game = findExactGame(team, scoresToday);
    const card = game ? buildGameCardData(game) : null;
    if (!card) { idle.push(team); continue; }
    const isHome = [norm(team.name), team.slug].includes(norm(card.homeTeam));
    const ats = exactAts(team, atsLeaders);
    playing.push({
      team,
      card,
      isHome,
      opponent: isHome ? card.awayTeam : card.homeTeam,
      // Two followed teams can meet: the second card says so instead of repeating the game.
      repeat: card.gameId ? seenGames.has(card.gameId) : false,
      ats,
    });
    if (card.gameId) seenGames.add(card.gameId);
  }
  return { playing, idle };
}

/** Is there anything to send? Only when a followed team plays today. */
export function hasTeamDigestContent(data = {}) {
  return digestModel(data).playing.length > 0;
}

function statusLine(x) {
  const { card, isHome, opponent } = x;
  const versus = `${isHome ? 'vs.' : 'at'} ${opponent}`;
  if (card.statusKind === 'final' && card.awayScore != null) {
    const mine = Number(isHome ? card.homeScore : card.awayScore);
    const theirs = Number(isHome ? card.awayScore : card.homeScore);
    return `${mine > theirs ? 'Won' : mine < theirs ? 'Lost' : 'Final'} ${mine}-${theirs} ${versus}`;
  }
  if (card.statusKind === 'live') return `Live now ${versus}`;
  return [versus, card.timeLabel].filter(Boolean).join(', ');
}

function detailLines(x) {
  const out = [];
  const line = [x.card.spread, x.card.ou].filter(Boolean).join(' · ');
  if (line && x.card.statusKind !== 'final') out.push(['The line', line]);
  if (x.ats) out.push(['Against the spread', x.ats.record]);
  if (x.card.network && x.card.statusKind === 'scheduled') out.push(['Watch', x.card.network]);
  return out;
}

export function getSubject(data = {}) {
  const { playing } = digestModel(data);
  if (playing.length === 1) {
    const x = playing[0];
    return `${x.team.name}${x.card.statusKind === 'scheduled' ? ' today' : ''}: ${statusLine(x)}`;
  }
  if (playing.length > 1) {
    return `Your teams today: ${playing.slice(0, 3).map((x) => x.team.name).join(', ')}`;
  }
  return 'Your college basketball teams';
}

export function getPreviewText(data = {}) {
  const { playing } = digestModel(data);
  return playing.slice(0, MAX_TEAM_CARDS).map((x) => `${x.team.name} ${statusLine(x)}`).join('. ') || 'Your college basketball teams.';
}

function card(x) {
  const url = tagged(teamPath(x.team), CAMPAIGN, 'team_card');
  const details = x.repeat ? [] : detailLines(x);
  return row(`
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:separate;border:1px solid ${COLOR.hair};border-radius:${RADIUS.card}px;">
    <tr><td style="padding:14px 16px;font-family:${FONT};">
      <p style="margin:0;font-size:17px;line-height:24px;font-weight:800;letter-spacing:-0.01em;color:${COLOR.ink};font-family:${FONT};">${teamLogoImg(x.team, 24)}&nbsp; ${esc(x.team.name)}</p>
      <p style="margin:6px 0 0;font-size:15px;line-height:22px;font-weight:600;color:${COLOR.ink};font-family:${FONT};">${esc(statusLine(x))}</p>
      ${details.map(([label, value]) => `<p style="margin:4px 0 0;font-size:14px;line-height:20px;color:${COLOR.ink2};font-family:${FONT};"><span style="color:${COLOR.ink3};">${esc(label)}:</span> ${esc(value)}</p>`).join('')}
      <p style="margin:12px 0 0;font-family:${FONT};">${textLink('Open the team page', url)}</p>
    </td></tr>
  </table>`, '0 24px 10px');
}

export function renderHTML(data = {}) {
  const { isPro = false, unsubscribeUrl = '' } = data;
  const { playing, idle } = digestModel(data);
  const shown = playing.slice(0, MAX_TEAM_CARDS);
  const rest = [...playing.slice(MAX_TEAM_CARDS), ...idle];

  const title = shown.length === 1
    ? `Game day for the ${shown[0].team.name}.`
    : `${playing.length} of your teams play today.`;

  const content = [
    inkHero({ kicker: 'Your teams', title, dek: 'Who they play, when, and where to watch.', sport: 'ncaam' }),
    row('', '14px 24px 0'),
    shown.map(card).join(''),
    rest.length ? row(`<p style="margin:0;font-size:13px;line-height:19px;color:${COLOR.ink3};font-family:${FONT};">Also following: ${rest.map((t) => `<a href="${tagged(teamPath(t.team || t), CAMPAIGN, 'other_teams')}" style="color:${COLOR.blue};text-decoration:none;font-weight:600;">${esc((t.team || t).name)}</a>`).join(', ')}.</p>`, '2px 24px 12px') : '',
    proBand({ campaign: CAMPAIGN, lead: 'teams', isPro }),
    fine('You get this on days a team you follow plays. 21+. For entertainment only. Gambling problem? Call 1-800-GAMBLER.'),
  ].join('');

  return EmailShell({
    content,
    previewText: getPreviewText(data),
    campaign: CAMPAIGN,
    unsubscribeUrl,
    emailName: EMAIL_NAMES.ncaam_team_digest,
    ctaUrl: tagged('/ncaam', CAMPAIGN, 'footer_button'),
    ctaLabel: 'Open college basketball &rarr;',
  });
}

export function renderText(data = {}) {
  const { isPro = false, unsubscribeUrl = '' } = data;
  const { playing } = digestModel(data);
  const out = ['Your college basketball teams today', ''];
  for (const x of playing.slice(0, MAX_TEAM_CARDS)) {
    out.push(`${x.team.name}: ${statusLine(x)}`);
    for (const [label, value] of x.repeat ? [] : detailLines(x)) out.push(`  ${label}: ${value}`);
    out.push(`  ${tagged(teamPath(x.team), CAMPAIGN, 'team_card')}`, '');
  }
  const pro = proBandText({ campaign: CAMPAIGN, lead: 'teams', isPro });
  if (pro) out.push(pro, '');
  out.push('21+. For entertainment only. Gambling problem? Call 1-800-GAMBLER.');
  if (unsubscribeUrl) out.push(`Stop these emails: ${unsubscribeUrl}`);
  return out.join('\n');
}
