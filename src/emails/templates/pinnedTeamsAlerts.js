/**
 * College Basketball Team Digest: sent only on a day one of the reader's
 * followed teams plays. One card per team playing: its game, where to watch,
 * the line and its record against the spread when we have them, and our call
 * on the game (the recommended pick, else the lean, with its price), the way
 * the NFL picks email shows a pick. Everything else is a link to the team's page.
 *
 * @param {object} data
 * @param {Array}  [data.pinnedTeams]   [{ name, slug }] the reader's college teams
 * @param {Array}  [data.scoresToday]   today's games
 * @param {object} [data.atsLeaders]    { best, worst }
 * @param {Array}  [data.ncaamCalls]    today's picks as /api/ncaam/picks/scorecard lists them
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
/**
 * Our calls on one game, recommended first, at most one per market. Matched
 * on the game id: the picks store's team slugs are not the same as a
 * reader's followed-team slugs.
 */
export function callsForGame(gameId, calls = []) {
  if (!gameId) return [];
  const mine = (Array.isArray(calls) ? calls : []).filter((p) => p && String(p.gameId) === String(gameId) && p.label);
  mine.sort((a, b) => (a.pickRole === b.pickRole ? (b.conviction || 0) - (a.conviction || 0) : a.pickRole === 'hero' ? -1 : 1));
  const seen = new Set();
  return mine.filter((p) => (seen.has(p.market) ? false : seen.add(p.market))).slice(0, 2).map((p) => ({
    label: p.label,
    recommended: p.pickRole === 'hero',
    price: Number.isFinite(Number(p.price)) && p.price != null ? `${Number(p.price) > 0 ? '+' : ''}${Number(p.price)}` : '',
    book: p.book || '',
    status: p.status || 'pending',
  }));
}

export function digestModel({ pinnedTeams = [], scoresToday = [], atsLeaders = {}, ncaamCalls = [] } = {}) {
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
      calls: callsForGame(card.gameId, ncaamCalls),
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

const callPrice = (c) => [c.price, c.book ? `at ${c.book}` : ''].filter(Boolean).join(' ');

/** Our call on the game: a green box for a recommended pick, a plain line for a lean. */
function callsHtml(calls = []) {
  if (!calls.length) return '';
  return calls.map((c) => (c.recommended ? `
      <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:separate;background-color:#e8f5ef;border-radius:10px;margin-top:12px;">
        <tr><td style="padding:10px 12px;font-family:${FONT};">
          <p style="margin:0;font-size:12px;font-weight:700;color:#1f7a5c;font-family:${FONT};">Our pick</p>
          <p style="margin:2px 0 0;font-size:18px;line-height:23px;font-weight:800;letter-spacing:-0.01em;color:${COLOR.ink};font-family:${FONT};">${esc(c.label)}${callPrice(c) ? ` <span style="font-size:13px;font-weight:600;color:${COLOR.ink2};letter-spacing:0;">${esc(callPrice(c))}</span>` : ''}</p>
        </td></tr>
      </table>` : `
      <p style="margin:10px 0 0;font-size:14px;line-height:20px;color:${COLOR.ink2};font-family:${FONT};"><span style="color:${COLOR.ink3};">Our lean, not a bet:</span> <strong style="color:${COLOR.ink};">${esc(c.label)}</strong>${callPrice(c) ? ` ${esc(callPrice(c))}` : ''}</p>`)).join('');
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
      ${x.repeat ? '' : callsHtml(x.calls)}
      <p style="margin:12px 0 0;font-family:${FONT};">${textLink(x.calls?.length ? 'The full breakdown on the team page' : 'Open the team page', url)}</p>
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
    inkHero({ kicker: 'Your teams', title, dek: shown.some((x) => x.calls?.length) ? 'Who they play, when, where to watch, and our call on the game.' : 'Who they play, when, and where to watch.', sport: 'ncaam' }),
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
    for (const c of x.repeat ? [] : x.calls || []) out.push(`  ${c.recommended ? 'Our pick' : 'Our lean, not a bet'}: ${c.label}${callPrice(c) ? ` ${callPrice(c)}` : ''}`);
    out.push(`  ${tagged(teamPath(x.team), CAMPAIGN, 'team_card')}`, '');
  }
  const pro = proBandText({ campaign: CAMPAIGN, lead: 'teams', isPro });
  if (pro) out.push(pro, '');
  out.push('21+. For entertainment only. Gambling problem? Call 1-800-GAMBLER.');
  if (unsubscribeUrl) out.push(`Stop these emails: ${unsubscribeUrl}`);
  return out.join('\n');
}
