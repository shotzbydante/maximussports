/**
 * The Daily Brief (email type `global_briefing`).
 *
 * Football first: what happened yesterday and how our calls did, then what
 * kicks off today. The NBA second: last night's scores and picks, then
 * tonight's card. College basketball third, in the same two parts. Each
 * sport's picks are shown the same way as football's: what the pick is, the
 * game and tip time, the price, why, and last night's results graded. The
 * content is worked out in ../dailyBrief/model.js; this file only lays it out.
 *
 * The look follows the app's brief card: an ink panel with the headline,
 * white cards with hairline borders, numbers set large, and the take in a
 * soft green box.
 *
 * Reads `data.dailyBrief` (see buildDailyBrief). The older cross-sport
 * template, globalBriefing.js, is no longer sent; it is kept for its MLB
 * sections until they are rebuilt on this layout.
 */
import { EmailShell } from '../EmailShell.js';
import { button } from '../kit.js';
import { teamCard, teamCardText, otherTeamsLine, followPrompt, followPromptText, proBand, proBandText, askLine, askLineText, blockHead, nflLogo as kitLogo } from '../blocks.js';
import { recordText } from '../dailyBrief/model.js';

const F = "'DM Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,Helvetica,sans-serif";
const INK = '#0b1b33';
const INK2 = '#3b4d68';
const INK3 = '#5d6f8a';
const HAIR = '#e1e7f0';
const WASH = '#f3f6fb';
const BLUE = '#1668e3';
const UP = '#1f7a5c';
const UP_SOFT = '#e8f5ef';
const DOWN = '#b8452f';
const DOWN_SOFT = '#fbeeea';
const SITE = 'https://maximussports.ai';
const UTM = 'utm_source=email&utm_medium=email&utm_campaign=daily_brief';
const NFL_URL = `${SITE}/nfl?${UTM}`;
const NFL_PICKS_URL = `${SITE}/nfl/insights?${UTM}`;
const NBA_URL = `${SITE}/nba?${UTM}`;
const NBA_PICKS_URL = `${SITE}/nba/insights?${UTM}`;
const NCAAM_PICKS_URL = `${SITE}/ncaam/insights?${UTM}`;
const RECORD_URL = `${SITE}/record?${UTM}`;
const CAMPAIGN = 'daily_brief';

const esc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const played = (r) => (r ? r.won + r.lost + r.push : 0);
const nflLogo = (abbrev, size = 26) => kitLogo(abbrev, size);

/* ── Pieces ──────────────────────────────────────────────────────────────── */

const row = (inner, pad = '0 24px 12px') => `
<tr><td style="padding:${pad};font-family:${F};" class="section-td">${inner}</td></tr>`;

const card = (inner, { pad = '14px 16px', border = HAIR, bg = '#ffffff', radius = 14 } = {}) => `
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:separate;border:1px solid ${border};border-radius:${radius}px;background-color:${bg};">
  <tr><td style="padding:${pad};font-family:${F};" class="card-td">${inner}</td></tr>
</table>`;

function hero(b) {
  return `
<tr>
  <td style="background-color:${INK};padding:22px 24px 24px;" class="hero-td">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;">
      <tr>
        <td valign="top" style="font-family:${F};">
          <p style="margin:0;font-size:13px;font-weight:600;color:#9db3d3;font-family:${F};">The Daily Brief, ${esc(b.date)}</p>
          <h1 style="margin:8px 0 0;font-size:27px;line-height:31px;font-weight:800;letter-spacing:-0.025em;color:#ffffff;font-family:${F};">${esc(b.headline)}</h1>
          ${b.dek ? `<p style="margin:10px 0 0;font-size:15px;line-height:22px;color:#d3dcea;font-family:${F};">${esc(b.dek)}</p>` : ''}
        </td>
        <td valign="top" align="right" width="68" style="width:68px;">
          <img src="${SITE}/mascot.png" alt="" width="58" style="display:block;width:58px;height:auto;border:0;margin-left:10px;" />
        </td>
      </tr>
    </table>
  </td>
</tr>`;
}

const sportHead = (name, aside = '') => row(`
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;"><tr>
    <td style="font-size:22px;font-weight:800;letter-spacing:-0.02em;color:${INK};font-family:${F};">${esc(name)}</td>
    <td align="right" style="font-size:13px;color:${INK3};font-family:${F};">${esc(aside)}</td>
  </tr></table>`, '26px 24px 10px');

function tiles(items) {
  const shown = items.filter(Boolean);
  if (!shown.length) return '';
  const width = Math.floor(100 / shown.length);
  const cells = shown.map((t, i) => `
    <td width="${width}%" valign="top" style="padding:${i ? '0 0 0 8px' : '0'};">
      <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:separate;background-color:${WASH};border-radius:12px;">
        <tr><td style="padding:12px 12px 11px;font-family:${F};">
          <p style="margin:0;font-size:25px;line-height:27px;font-weight:800;letter-spacing:-0.03em;color:${INK};font-family:${F};">${esc(t.big)}</p>
          <p style="margin:3px 0 0;font-size:12px;line-height:16px;color:${INK2};font-family:${F};">${esc(t.small)}</p>
        </td></tr>
      </table>
    </td>`).join('');
  return row(`<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;"><tr>${cells}</tr></table>`);
}

const STATUS = {
  won: { word: 'Won', color: UP, bg: UP_SOFT },
  lost: { word: 'Lost', color: DOWN, bg: DOWN_SOFT },
  push: { word: 'Push', color: INK2, bg: WASH },
};
const chip = (status) => {
  const s = STATUS[status] || STATUS.push;
  return `<span style="display:inline-block;font-size:12px;font-weight:700;color:${s.color};background-color:${s.bg};border-radius:999px;padding:2px 9px;font-family:${F};">${s.word}</span>`;
};

/** A graded call: chip, what it was, where it was priced, and the review's note. */
function resultCard({ status, label, meta, metaHtml, note }) {
  return row(card(`
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;"><tr>
      <td style="font-size:17px;font-weight:800;letter-spacing:-0.01em;color:${INK};font-family:${F};">${esc(label)}</td>
      <td align="right" style="white-space:nowrap;">${chip(status)}</td>
    </tr></table>
    ${meta || metaHtml ? `<p style="margin:3px 0 0;font-size:13px;color:${INK3};font-family:${F};">${metaHtml || esc(meta)}</p>` : ''}
    ${note ? `<p style="margin:8px 0 0;font-size:14px;line-height:20px;color:${INK2};font-family:${F};">${esc(note)}</p>` : ''}`,
  { border: status === 'won' ? '#bfe3d3' : status === 'lost' ? '#f1cfc6' : HAIR }), '0 24px 10px');
}

function nflGameCard(g) {
  const pick = g.picks.map((p) => `
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:separate;background-color:${UP_SOFT};border-radius:10px;margin-top:12px;">
      <tr><td style="padding:11px 13px;font-family:${F};">
        <p style="margin:0;font-size:12px;font-weight:700;color:${UP};font-family:${F};">Our pick${p.ev ? ` <span style="font-weight:600;">&middot; ${esc(p.ev)}</span>` : ''}</p>
        <p style="margin:2px 0 0;font-size:21px;line-height:26px;font-weight:800;letter-spacing:-0.02em;color:${INK};font-family:${F};">${esc(p.label)} <span style="font-size:14px;font-weight:600;color:${INK2};letter-spacing:0;">${esc([p.price, p.book ? `at ${p.book}` : ''].filter(Boolean).join(' '))}</span></p>
        ${!g.read && p.why ? `<p style="margin:6px 0 0;font-size:13px;line-height:19px;color:${INK2};font-family:${F};">${esc(p.why)}</p>` : ''}
      </td></tr>
    </table>`).join('');
  return row(card(`
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;"><tr>
      <td style="font-size:17px;font-weight:800;letter-spacing:-0.01em;color:${INK};font-family:${F};">${nflLogo(g.away.abbrev, 24)}&nbsp;${esc(g.away.name)} <span style="font-weight:500;color:${INK3};">at</span> ${nflLogo(g.home.abbrev, 24)}&nbsp;${esc(g.home.name)}</td>
      <td align="right" style="font-size:13px;color:${INK3};white-space:nowrap;font-family:${F};">${esc(g.kickoff)}</td>
    </tr></table>
    ${pick || `<p style="margin:10px 0 0;font-size:14px;color:${INK2};font-family:${F};">No recommended pick on this game.</p>`}
    ${g.read ? `<p style="margin:12px 0 0;font-size:14px;line-height:21px;color:${INK};font-family:${F};">${esc(g.read)}</p>` : ''}
    ${g.leans.length ? `<p style="margin:10px 0 0;font-size:13px;line-height:19px;color:${INK3};font-family:${F};">Leans, not bets: ${esc(g.leans.join(', '))}</p>` : ''}`), '0 24px 12px');
}

const take = (text) => (text ? row(`
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:separate;background-color:${UP_SOFT};border-radius:14px;">
    <tr><td style="padding:13px 16px 14px;font-family:${F};">
      <p style="margin:0;font-size:12px;font-weight:700;color:${UP};font-family:${F};">Maximus’s take</p>
      <p style="margin:4px 0 0;font-size:15px;line-height:22px;color:${INK};font-family:${F};">${esc(text)}</p>
    </td></tr>
  </table>`) : '');

const para = (text, { color = INK2, size = 14 } = {}) => (text ? row(`<p style="margin:0;font-size:${size}px;line-height:${size + 7}px;color:${color};font-family:${F};">${esc(text)}</p>`) : '');
const link = (label, url) => row(`<a href="${url}" style="font-size:14px;font-weight:700;color:${BLUE};text-decoration:none;font-family:${F};">${esc(label)}</a>`, '2px 24px 6px');

/* ── Sections ────────────────────────────────────────────────────────────── */

function nflSeasonLine(s) {
  if (!s) return '';
  const bits = [];
  if (played(s.picks)) bits.push(`picks ${recordText(s.picks)}${s.units != null ? ` (${s.units > 0 ? '+' : ''}${s.units.toFixed(2)} units)` : ''}`);
  if (played(s.leans)) bits.push(`leans ${recordText(s.leans)}`);
  if (!bits.length) return '';
  let line = `Season so far: ${bits.join(', ')}.`;
  if (s.beatClosePct != null) line += ` Our picks beat the closing line ${Math.round(s.beatClosePct)}% of the time.`;
  return para(line, { color: INK3, size: 13 });
}

/** "NO at CHI" with each team's logo beside its code. */
function matchupWithLogos(matchup) {
  const m = /^(\S+) at (\S+)$/.exec(matchup || '');
  if (!m) return esc(matchup || '');
  return `${nflLogo(m[1], 16)}&nbsp;${esc(m[1])} at ${nflLogo(m[2], 16)}&nbsp;${esc(m[2])}`;
}

/** What is still to play: the games, our pick on each, and the way to the board. */
function nflToday(nfl) {
  if (!nfl) return '';
  const out = [];
  const t = nfl.today;
  if (t) {
    out.push(sportHead(t.when === 'tonight' ? 'Tonight in the NFL' : 'Today in the NFL', nfl.week ? `Week ${nfl.week}` : ''));
    for (const g of t.games.slice(0, 3)) out.push(nflGameCard(g));
    if (t.games.length > 3) out.push(para(`And ${t.games.length - 3} more ${t.games.length - 3 === 1 ? 'game' : 'games'} on the board.`, { color: INK3, size: 13 }));
    out.push(take(nfl.take));
    out.push(row(button('See every game four ways', `${NFL_PICKS_URL}&utm_content=today_button`, { full: true }), '2px 24px 8px'));
  } else if (!nfl.yesterday) {
    // A quiet day: no results and no kickoff, so the brief about what is next carries the section.
    out.push(sportHead('NFL', nfl.week ? `Week ${nfl.week}` : ''));
    if (nfl.headline) out.push(para(nfl.headline, { color: INK, size: 17 }));
    out.push(para(nfl.dek));
    for (const text of nfl.next) out.push(row(card(`<p style="margin:0;font-size:14px;line-height:21px;color:${INK};font-family:${F};">${esc(text)}</p>`), '0 24px 10px'));
    out.push(take(nfl.take));
    out.push(row(button('Open the NFL board', `${NFL_PICKS_URL}&utm_content=today_button`, { full: true }), '2px 24px 8px'));
  }
  return out.join('');
}

/** Yesterday, kept short: the records, the recommended picks, and a link to every game. */
function nflYesterday(nfl) {
  const y = nfl?.yesterday;
  if (!y) return '';
  const out = [sportHead(`${y.day} in the NFL`, 'Our calls, graded')];
  out.push(tiles([
    played(y.picks) ? { big: recordText(y.picks), small: 'Recommended picks' } : null,
    played(y.leans) ? { big: recordText(y.leans), small: 'Leans on every other market' } : null,
    played(y.totals) ? { big: recordText(y.totals), small: 'All totals' } : null,
  ]));
  for (const p of y.recommended.slice(0, 3)) {
    out.push(resultCard({
      status: p.status, label: p.label, note: p.note,
      metaHtml: [matchupWithLogos(p.matchup), esc(p.final), esc([p.price, p.book ? `at ${p.book}` : ''].filter(Boolean).join(' '))].filter(Boolean).join(' &middot; '),
    }));
  }
  out.push(nflSeasonLine(nfl.season));
  out.push(link(`All ${y.games.length} ${y.games.length === 1 ? 'game' : 'games'}, every call graded`, `${RECORD_URL}&utm_content=yesterday_link`));
  return out.join('');
}

/** The reader's teams, or the prompt to follow one. */
function teamsBlock(data) {
  const teams = (data.myTeams || []).slice(0, 3);
  const others = data.otherTeams || [];
  if (teams.length === 0 && others.length === 0) return followPrompt({ campaign: CAMPAIGN });
  const out = [];
  if (teams.length) {
    out.push(blockHead(teams.length === 1 ? 'Your team' : 'Your teams', (data.myTeamsTotal || teams.length) > teams.length ? `${teams.length} of ${data.myTeamsTotal}` : ''));
    for (const t of teams) out.push(teamCard(t, { campaign: CAMPAIGN }));
  } else {
    // Follows teams in other sports only: still worth offering football.
    out.push(followPrompt({ campaign: CAMPAIGN }));
  }
  out.push(otherTeamsLine(others, { campaign: CAMPAIGN }));
  return out.join('');
}

/** A pick still to play, laid out like football's: the pick and its price, the game and tip, and why. */
function pickCard(p, { kicker = 'Our pick' } = {}) {
  const price = [p.price, p.book ? `at ${p.book}` : ''].filter(Boolean).join(' ');
  return row(card(`
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;"><tr>
      <td style="font-size:12px;font-weight:700;color:${UP};font-family:${F};">${esc(kicker)}</td>
      <td align="right" style="font-size:13px;color:${INK3};white-space:nowrap;font-family:${F};">${esc(p.tip || '')}</td>
    </tr></table>
    <p style="margin:2px 0 0;font-size:19px;line-height:24px;font-weight:800;letter-spacing:-0.02em;color:${INK};font-family:${F};">${esc(p.label)}${price ? ` <span style="font-size:14px;font-weight:600;color:${INK2};letter-spacing:0;">${esc(price)}</span>` : ''}</p>
    ${p.matchup ? `<p style="margin:3px 0 0;font-size:13px;color:${INK3};font-family:${F};">${esc(p.matchup)}</p>` : ''}
    ${p.why ? `<p style="margin:8px 0 0;font-size:14px;line-height:20px;color:${INK2};font-family:${F};">${esc(p.why)}</p>` : ''}`,
  { border: '#bfe3d3' }), '0 24px 10px');
}

/** A sport's evening card: last night graded (record tiles, up to three results), then up to three picks tonight. */
function nightBlock({ name, lastNight, tonight, season, dek, results, recordTiles, url, linkLabel }) {
  const out = [sportHead(name, tonight?.pickCount ? `${tonight.pickCount} ${tonight.pickCount === 1 ? 'pick' : 'picks'} tonight` : '')];
  if (recordTiles.length) {
    out.push(row(`<p style="margin:0 0 6px;font-size:13px;font-weight:700;color:${INK3};font-family:${F};">Last night, graded</p>`, '0 24px 4px'));
    out.push(tiles(recordTiles));
  }
  for (const r of results) {
    out.push(resultCard({ status: r.status, label: r.label, meta: [r.matchup, r.final, [r.price, r.book ? `at ${r.book}` : ''].filter(Boolean).join(' ')].filter(Boolean).join(' · ') }));
  }
  if (season) out.push(nflSeasonLine(season));
  const picks = tonight?.picks || [];
  if (picks.length) {
    out.push(row(`<p style="margin:6px 0 6px;font-size:13px;font-weight:700;color:${INK3};font-family:${F};">Tonight</p>`, '4px 24px 4px'));
    picks.forEach((p, i) => out.push(pickCard(p, { kicker: i === 0 ? 'Tonight’s strongest pick' : 'Our pick' })));
  } else if (dek) {
    out.push(para(dek));
  }
  if (!lastNight && !picks.length && !dek) return '';
  out.push(link(linkLabel, url));
  return out.join('');
}

function nbaBlock(nba) {
  if (!nba) return '';
  const graded = nba.lastNight?.picks || [];
  const count = nba.tonight?.pickCount || 0;
  return nightBlock({
    name: 'NBA',
    lastNight: nba.lastNight,
    tonight: nba.tonight,
    dek: nba.dek,
    recordTiles: nba.lastNight?.record && played(nba.lastNight.record) ? [{ big: recordText(nba.lastNight.record), small: 'Our NBA picks' }] : [],
    results: graded.slice(0, 3),
    url: `${NBA_PICKS_URL}&utm_content=nba_link`,
    linkLabel: count > 3 ? `All ${count} NBA picks tonight` : 'Tonight’s NBA board and last night’s scores',
  });
}

function ncaamBlock(c) {
  if (!c) return '';
  const l = c.lastNight;
  const count = c.tonight?.pickCount || 0;
  return nightBlock({
    name: 'College basketball',
    lastNight: l,
    tonight: c.tonight,
    season: c.season,
    recordTiles: [
      l && played(l.picks) ? { big: recordText(l.picks), small: 'Recommended picks' } : null,
      l && played(l.leans) ? { big: recordText(l.leans), small: 'Leans on every other market' } : null,
    ].filter(Boolean),
    results: l?.results || [],
    url: `${NCAAM_PICKS_URL}&utm_content=ncaam_link`,
    linkLabel: count > 3 ? `All ${count} college basketball picks tonight` : 'The college basketball board',
  });
}

/** A question worth asking today, from what is on the board. */
function askQuestion(b) {
  const g = b.nfl?.today?.games?.[0];
  if (g) return `Who has the edge in ${g.away.name} at ${g.home.name}?`;
  return 'Which NFL game has the best price this week?';
}

/* ── Public API ──────────────────────────────────────────────────────────── */

const FALLBACK = { date: '', headline: 'The morning brief', dek: 'Today’s board is on the site.', subject: 'The Daily Brief', nfl: null, nba: null, ncaam: null, empty: true };

export function getSubject(data = {}) {
  return data.dailyBrief?.subject || 'The Daily Brief';
}

/**
 * Short on purpose: what is next and our pick on it, the reader's teams,
 * then yesterday in a few lines. Each block ends in a link to the page that
 * holds the rest, so the email is a way in, not a copy of the site.
 *
 * Beyond `dailyBrief`, reads per reader: `myTeams` (followed NFL teams from
 * buildNflTeamHub), `myTeamsTotal`, `otherTeams` ({ name, path } for follows
 * in other sports), `isPro` and `unsubscribeUrl`.
 */
export function renderHTML(data = {}) {
  const b = data.dailyBrief || FALLBACK;
  const followsTeams = (data.myTeams || []).length > 0;
  const content = `
${hero(b)}
${nflToday(b.nfl)}
${b.empty ? row(`<p style="margin:18px 0 0;font-size:15px;line-height:22px;color:${INK2};font-family:${F};">We could not load today’s board for this email. It is live on the site.</p>`) : ''}
${b.empty ? '' : teamsBlock(data)}
${b.empty ? '' : proBand({ campaign: CAMPAIGN, lead: followsTeams ? 'teams' : 'picks', isPro: data.isPro, proof: b.proof })}
${nflYesterday(b.nfl)}
${nbaBlock(b.nba)}
${ncaamBlock(b.ncaam)}
${b.empty ? '' : askLine({ campaign: CAMPAIGN, question: askQuestion(b) })}
${row(`<p style="margin:0;font-size:11px;line-height:17px;color:${INK3};font-family:${F};">21+. For entertainment only. Gambling problem? Call 1-800-GAMBLER.</p>`, '8px 24px 8px')}`;

  return EmailShell({
    content,
    previewText: b.dek || b.headline,
    userId: data.userId || '',
    campaign: CAMPAIGN,
    unsubscribeUrl: data.unsubscribeUrl || '',
    emailName: 'The Daily Brief',
    ctaUrl: `${SITE}/?${UTM}&utm_content=footer_button`,
    ctaLabel: 'Open Maximus Sports &rarr;',
  });
}

export function renderText(data = {}) {
  const b = data.dailyBrief || FALLBACK;
  const out = [`The Daily Brief, ${b.date}`, '', b.headline, b.dek, ''];
  const nfl = b.nfl;
  if (nfl?.today) {
    out.push(`NFL ${nfl.today.when.toUpperCase()}${nfl.week ? `, Week ${nfl.week}` : ''}`, '-'.repeat(32));
    for (const g of nfl.today.games) {
      out.push(`${g.away.name} at ${g.home.name}, ${g.kickoff}`);
      for (const p of g.picks) out.push(`  Our pick: ${p.label} ${p.price}${p.book ? ` at ${p.book}` : ''}${p.ev ? ` (${p.ev})` : ''}`);
      if (g.read) out.push(`  ${g.read}`);
      if (g.leans.length) out.push(`  Leans, not bets: ${g.leans.join(', ')}`);
    }
    if (nfl.take) out.push(`Maximus's take: ${nfl.take}`);
    out.push(`Every game four ways: ${NFL_PICKS_URL}`, '');
  } else if (nfl && !nfl.yesterday) {
    out.push('NFL', '-'.repeat(32));
    for (const t of nfl.next) out.push(`  ${t}`);
    if (nfl.take) out.push(`Maximus's take: ${nfl.take}`);
    out.push(`The NFL board: ${NFL_PICKS_URL}`, '');
  }
  if (!b.empty) {
    const teams = (data.myTeams || []).slice(0, 3);
    if (teams.length) {
      out.push('YOUR TEAMS', '-'.repeat(32));
      for (const t of teams) out.push(teamCardText(t, { campaign: CAMPAIGN }));
      out.push('');
    } else {
      out.push(followPromptText({ campaign: CAMPAIGN }), '');
    }
    const pro = proBandText({ campaign: CAMPAIGN, lead: teams.length ? 'teams' : 'picks', isPro: data.isPro, proof: b.proof });
    if (pro) out.push(pro, '');
  }
  const y = nfl?.yesterday;
  if (y) {
    out.push(`NFL, ${y.day}`, '-'.repeat(32));
    out.push(`Picks ${recordText(y.picks)}, leans ${recordText(y.leans)}, totals ${recordText(y.totals)}`);
    for (const p of y.recommended) out.push(`  ${p.status.toUpperCase()}: ${p.label} (${p.matchup}; ${p.final}). ${p.note}`);
    for (const g of y.games) out.push(`  ${g.away.abbrev} ${g.away.score}, ${g.home.abbrev} ${g.home.score}: ${g.calls.map((c) => `${c.label} ${c.status}`).join('; ')}`);
    out.push(`Every call graded: ${RECORD_URL}`, '');
  }
  const night = (name, part, url) => {
    if (!part) return;
    out.push(name, '-'.repeat(32));
    const l = part.lastNight;
    const rec = l?.record || l?.picks;
    if (rec && played(rec)) out.push(`Last night, our picks: ${recordText(rec)}`);
    for (const r of (l?.results || l?.picks || []).slice(0, 3)) {
      if (r.status) out.push(`  ${r.status.toUpperCase()}: ${r.label} (${[r.matchup, r.final].filter(Boolean).join('; ')})`);
    }
    for (const p of part.tonight?.picks || []) {
      out.push(`Tonight: ${p.label}${p.price ? ` ${p.price}` : ''}${p.book ? ` at ${p.book}` : ''} (${[p.matchup, p.tip].filter(Boolean).join(', ')})${p.why ? `. ${p.why}` : ''}`);
    }
    if (!part.tonight?.picks?.length && part.dek) out.push(part.dek);
    out.push(`The board: ${url}`, '');
  };
  night('NBA', b.nba, NBA_PICKS_URL);
  night('COLLEGE BASKETBALL', b.ncaam, NCAAM_PICKS_URL);
  if (!b.empty) out.push(askLineText({ campaign: CAMPAIGN }), '');
  out.push('21+. For entertainment only. Gambling problem? Call 1-800-GAMBLER.', data.unsubscribeUrl ? `Unsubscribe from The Daily Brief: ${data.unsubscribeUrl}` : `${SITE}/settings to manage emails.`);
  return out.filter((l) => l != null).join('\n');
}
