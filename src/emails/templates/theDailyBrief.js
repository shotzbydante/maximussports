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
 * The look (Dec 2026) is the dark navy of the logged-out landing page and
 * the CMGO report, from ../darkKit.js: one navy hero with the wordmark, the
 * headline and Maximus, a "last night" scoreboard, then one navy card per
 * part, each with a cyan kicker. Records are set large and coloured by how
 * the night went; every graded call carries a won/lost chip.
 *
 * Reads `data.dailyBrief` (see buildDailyBrief). The older cross-sport
 * template, globalBriefing.js, is no longer sent; it is kept for its MLB
 * sections until they are rebuilt on this layout.
 */
import { esc, SITE as KIT_SITE, tagged } from '../kit.js';
import { teamCardLines, teamCardText, followPromptText, proBandCopy, proBandText, askLineText, FOLLOW_SUGGESTIONS } from '../blocks.js';
import { DARK, DFONT, TABLE_ATTRS as T, DarkEmailShell, drow, kicker, label, section, tile, chip, recordColor, statTiles, says, dbutton, dlink, nflLogoDark } from '../darkKit.js';
import { recordText } from '../dailyBrief/model.js';
import { NFL_TEAMS } from '../../sports/nfl/teams.js';

const SITE = KIT_SITE;
const UTM = 'utm_source=email&utm_medium=email&utm_campaign=daily_brief';
const NFL_PICKS_URL = `${SITE}/nfl/insights?${UTM}`;
const NBA_PICKS_URL = `${SITE}/nba/insights?${UTM}`;
const NCAAM_PICKS_URL = `${SITE}/ncaam/insights?${UTM}`;
const RECORD_URL = `${SITE}/record?${UTM}`;
const CAMPAIGN = 'daily_brief';
const TEAM_BY_SLUG = new Map(NFL_TEAMS.map((t) => [t.slug, t]));

const played = (r) => (r ? r.won + r.lost + r.push : 0);
const priceAt = (p) => [p.price, p.book ? `at ${p.book}` : ''].filter(Boolean).join(' ');
const C = DARK;
const P = (inner, style = '') => `<p style="margin:0;font-family:${DFONT};${style}">${inner}</p>`;

/* ── The hero ────────────────────────────────────────────────────────────── */

/** Last night across sports, one tile each: the recommended picks when there were any, else the leans. */
function glanceTiles(b) {
  const out = [];
  const y = b.nfl?.yesterday;
  if (y) {
    const r = played(y.picks) ? y.picks : played(y.leans) ? y.leans : null;
    if (r) out.push({ label: `NFL ${played(y.picks) ? 'picks' : 'leans'}`, value: recordText(r), color: recordColor(r), sub: y.day });
  }
  const nba = b.nba?.lastNight?.record;
  if (played(nba)) out.push({ label: 'NBA picks', value: recordText(nba), color: recordColor(nba), sub: 'Last night' });
  const c = b.ncaam?.lastNight;
  const cr = played(c?.picks) ? c.picks : played(c?.leans) ? c.leans : null;
  if (cr) out.push({ label: `College ${played(c.picks) ? 'picks' : 'leans'}`, value: recordText(cr), color: recordColor(cr), sub: 'Last night' });
  return out;
}

function hero(b) {
  const glance = glanceTiles(b);
  return drow(`
  <table ${T} width="100%" bgcolor="${C.hero}" style="border-collapse:separate;background-color:${C.hero};border:1px solid ${C.line};border-radius:18px;">
    <tr><td style="padding:22px 22px 20px;font-family:${DFONT};" class="dk-hero-td">
      <table ${T} width="100%" style="border-collapse:collapse;"><tr>
        <td valign="top" style="font-family:${DFONT};">
          <a href="${tagged('/', CAMPAIGN, 'header')}" style="text-decoration:none;"><img src="${SITE}/logo-wordmark.png" alt="Maximus Sports" width="132" style="display:block;width:132px;height:auto;border:0;" /></a>
          <p style="margin:18px 0 0;font-size:11px;line-height:15px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:${C.cyan};font-family:${DFONT};">The Daily Brief${b.date ? `<br/><span style="color:${C.text3};letter-spacing:0.08em;">${esc(b.date)}</span>` : ''}</p>
        </td>
        <td valign="bottom" align="right" width="104" style="width:104px;padding-left:8px;" class="dk-mascot"><img src="${SITE}/mascot.png" alt="" width="104" style="display:block;width:104px;height:auto;border:0;" /></td>
      </tr></table>
      <h1 class="dk-h1" style="margin:10px 0 0;font-size:30px;line-height:34px;font-weight:800;letter-spacing:-0.025em;color:${C.text};font-family:${DFONT};">${esc(b.headline)}</h1>
      ${b.dek ? `<p style="margin:12px 0 0;font-size:15px;line-height:23px;color:${C.text2};font-family:${DFONT};">${esc(b.dek)}</p>` : ''}
      ${glance.length ? `<table ${T} width="100%" style="border-collapse:collapse;margin-top:18px;"><tr><td>${label('Last night, graded')}${statTiles(glance)}</td></tr></table>` : ''}
    </td></tr>
  </table>`, '0 16px 14px');
}

/* ── Pieces ──────────────────────────────────────────────────────────────── */

/** A graded call: what it was and the chip, then the game, the price and the note. */
function resultRow({ status, label: what, metaHtml, note }, i = 0) {
  return tile(`
    <table ${T} width="100%" style="border-collapse:collapse;"><tr>
      <td style="font-size:16px;line-height:21px;font-weight:800;letter-spacing:-0.01em;color:${C.text};font-family:${DFONT};">${esc(what)}</td>
      <td align="right" valign="top" style="white-space:nowrap;padding-left:8px;">${chip(status)}</td>
    </tr></table>
    ${metaHtml ? P(metaHtml, `margin-top:4px;font-size:12px;line-height:18px;color:${C.text3};`) : ''}
    ${note ? P(esc(note), `margin-top:8px;font-size:13px;line-height:19px;color:${C.text2};`) : ''}`,
  { pad: '12px 14px', mt: i ? 8 : 0, accent: status === 'won' ? C.up : status === 'lost' ? C.down : '' });
}

/** "NO at CHI" with each team's logo beside its code. */
function matchupWithLogos(matchup) {
  const m = /^(\S+) at (\S+)$/.exec(matchup || '');
  if (!m) return esc(matchup || '');
  return `${nflLogoDark(m[1], 16)}&nbsp;${esc(m[1])} at ${nflLogoDark(m[2], 16)}&nbsp;${esc(m[2])}`;
}

/** A season's record in one strip of small stats. */
function seasonStrip(s) {
  if (!s) return '';
  const cells = [];
  if (played(s.picks)) cells.push(['Picks', recordText(s.picks), s.units != null ? `${s.units > 0 ? '+' : ''}${s.units.toFixed(2)} units` : '']);
  if (played(s.leans)) cells.push(['Leans', recordText(s.leans), '']);
  if (s.beatClosePct != null) cells.push(['Beat the close', `${Math.round(s.beatClosePct)}%`, 'of our picks']);
  if (!cells.length) return '';
  return `${label('Season so far', 16)}
  <table ${T} width="100%" bgcolor="${C.tile}" style="border-collapse:separate;background-color:${C.tile};border:1px solid ${C.line};border-radius:12px;"><tr>
    ${cells.map(([k, v, sub], i) => `<td width="${Math.floor(100 / cells.length)}%" valign="top" style="padding:11px 10px;${i ? `border-left:1px solid ${C.line2};` : ''}font-family:${DFONT};">
      <p style="margin:0;font-size:10px;line-height:13px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:${C.text3};font-family:${DFONT};">${esc(k)}</p>
      <p style="margin:3px 0 0;font-size:16px;line-height:21px;font-weight:800;color:${C.text};white-space:nowrap;font-family:${DFONT};">${esc(v)}</p>
      ${sub ? `<p style="margin:1px 0 0;font-size:11px;line-height:15px;color:${C.text3};font-family:${DFONT};">${esc(sub)}</p>` : ''}
    </td>`).join('')}
  </tr></table>`;
}

/** What each record tile means, in a reader's words. */
const RECORD_WORDS = {
  picks: ['Picks', 'Our recommended bets'],
  leans: ['Leans', 'Graded calls, not bets'],
  totals: ['Totals', 'Every over/under call'],
};
const recordTile = (kind, r) => (played(r) ? { label: RECORD_WORDS[kind][0], value: recordText(r), color: recordColor(r), sub: RECORD_WORDS[kind][1] } : null);

/* ── NFL ─────────────────────────────────────────────────────────────────── */

function nflGameTile(g, i) {
  const picks = g.picks.map((p) => `
    <table ${T} width="100%" style="border-collapse:separate;margin-top:12px;"><tr>
      <td width="3" bgcolor="${C.up}" style="width:3px;background-color:${C.up};border-radius:3px;font-size:0;line-height:0;">&nbsp;</td>
      <td bgcolor="${C.upBg}" style="background-color:${C.upBg};padding:11px 13px;border-radius:0 10px 10px 0;font-family:${DFONT};">
        ${P(`Our pick${p.ev ? ` &middot; ${esc(p.ev)}` : ''}`, `font-size:11px;line-height:14px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:${C.up};`)}
        ${P(esc(p.label), `margin-top:3px;font-size:22px;line-height:27px;font-weight:800;letter-spacing:-0.02em;color:${C.text};`)}
        ${priceAt(p) ? P(esc(priceAt(p)), `margin-top:2px;font-size:14px;line-height:19px;font-weight:700;color:${C.text2};`) : ''}
        ${!g.read && p.why ? P(esc(p.why), `margin-top:6px;font-size:13px;line-height:19px;color:${C.text2};`) : ''}
      </td>
    </tr></table>`).join('');
  return tile(`
    <table ${T} width="100%" style="border-collapse:collapse;"><tr>
      <td style="font-size:16px;line-height:24px;font-weight:800;color:${C.text};font-family:${DFONT};">${nflLogoDark(g.away.abbrev, 24)}&nbsp;${esc(g.away.name)} <span style="font-weight:500;color:${C.text3};">at</span> ${nflLogoDark(g.home.abbrev, 24)}&nbsp;${esc(g.home.name)}</td>
      <td align="right" valign="top" style="font-size:12px;line-height:24px;font-weight:700;color:${C.text3};white-space:nowrap;padding-left:8px;font-family:${DFONT};">${esc(g.kickoff)}</td>
    </tr></table>
    ${picks || P('No recommended pick on this game.', `margin-top:10px;font-size:14px;line-height:20px;color:${C.text2};`)}
    ${g.read ? P(esc(g.read), `margin-top:12px;font-size:14px;line-height:21px;color:${C.text};`) : ''}
    ${g.leans.length ? P(`<span style="font-weight:800;color:${C.sky};">Leans, not bets:</span> ${esc(g.leans.join(', '))}`, `margin-top:10px;font-size:13px;line-height:19px;color:${C.text2};`) : ''}`,
  { mt: i ? 10 : 0 });
}

/** What is still to play: the games, our pick on each, and the way to the board. */
function nflToday(nfl) {
  if (!nfl) return '';
  const t = nfl.today;
  if (t) {
    const more = t.games.length - 3;
    return section({
      kick: t.when === 'tonight' ? 'Tonight' : 'Today',
      title: t.when === 'tonight' ? 'Tonight in the NFL' : 'Today in the NFL',
      aside: nfl.week ? `Week ${nfl.week}` : '',
      body: t.games.slice(0, 3).map(nflGameTile).join('')
        + (more > 0 ? P(`And ${more} more ${more === 1 ? 'game' : 'games'} on the board.`, `margin-top:10px;font-size:13px;color:${C.text3};`) : '')
        + says(nfl.take, 'Maximus’s take')
        + dbutton('See every game four ways', `${NFL_PICKS_URL}&utm_content=today_button`),
    });
  }
  if (nfl.yesterday) return '';
  // A quiet day: no results and no kickoff, so the brief about what is next carries the section.
  return section({
    kick: 'Up next',
    title: 'NFL',
    aside: nfl.week ? `Week ${nfl.week}` : '',
    body: (nfl.headline ? P(esc(nfl.headline), `font-size:17px;line-height:24px;font-weight:700;color:${C.text};`) : '')
      + (nfl.dek ? P(esc(nfl.dek), `margin-top:8px;font-size:14px;line-height:21px;color:${C.text2};`) : '')
      + nfl.next.map((text) => tile(P(esc(text), `font-size:14px;line-height:21px;color:${C.text};`), { mt: 10 })).join('')
      + says(nfl.take, 'Maximus’s take')
      + dbutton('Open the NFL board', `${NFL_PICKS_URL}&utm_content=today_button`),
  });
}

/** Last night's headline game: the final, with every call we made on it graded. */
function finalTile(g) {
  const side = (t, won) => `
    <tr>
      <td width="34" style="width:34px;padding:3px 0;">${nflLogoDark(t.abbrev, 28)}</td>
      <td style="padding:3px 0;font-size:17px;line-height:22px;font-weight:${won ? 800 : 600};color:${won ? C.text : C.text3};font-family:${DFONT};">${esc(t.name)}</td>
      <td align="right" style="padding:3px 0;font-size:26px;line-height:30px;font-weight:800;letter-spacing:-0.02em;color:${won ? C.text : C.text3};font-family:${DFONT};">${esc(t.score)}</td>
    </tr>`;
  const winner = g.winner?.abbrev;
  const calls = (g.calls || []).map((c) => `
    <tr>
      <td style="padding:9px 0 9px;border-top:1px solid ${C.line2};font-family:${DFONT};">
        ${P(`${esc(c.label)}${c.price && !String(c.label).endsWith(c.price) ? ` <span style="font-weight:600;color:${C.text3};font-size:12px;">${esc(c.price)}</span>` : ''}`, `font-size:14px;line-height:20px;font-weight:800;color:${C.text};`)}
        ${P(c.recommended ? 'Recommended pick' : 'Lean', `font-size:11px;line-height:15px;color:${C.text3};`)}
      </td>
      <td align="right" valign="top" style="padding:10px 0 0;border-top:1px solid ${C.line2};white-space:nowrap;">${chip(c.status)}</td>
    </tr>`).join('');
  return tile(`
    ${label('Final')}
    <table ${T} width="100%" style="border-collapse:collapse;">${side(g.away, g.away.abbrev === winner)}${side(g.home, g.home.abbrev === winner)}</table>
    ${calls ? `<table ${T} width="100%" style="border-collapse:collapse;margin-top:10px;">${calls}</table>` : ''}`, { mt: 4 });
}

/** Yesterday: the records, the headline game, the recommended picks, the season, and a link to every game. */
function nflYesterday(nfl) {
  const y = nfl?.yesterday;
  if (!y) return '';
  const recs = y.recommended.slice(0, 3);
  // The headline game gets its own tile when it carried no recommended pick, so a
  // Thursday with only leans still shows what happened.
  const spot = y.spotlight && !recs.some((p) => p.matchup === `${y.spotlight.away.abbrev} at ${y.spotlight.home.abbrev}`) ? y.spotlight : null;
  const n = y.games.length;
  const body = statTiles([recordTile('picks', y.picks), recordTile('leans', y.leans), recordTile('totals', y.totals)])
    + (spot ? finalTile(spot) : '')
    + (recs.length ? label('Our recommended picks', spot ? 16 : 8) + recs.map((p, i) => resultRow({
      status: p.status, label: p.label, note: p.note,
      metaHtml: [matchupWithLogos(p.matchup), esc(p.final), esc(priceAt(p))].filter(Boolean).join(' &middot; '),
    }, i)).join('') : '')
    + seasonStrip(nfl.season)
    + dlink(n === 1 ? 'Every call on the game, graded' : `All ${n} games, every call graded`, `${RECORD_URL}&utm_content=yesterday_link`);
  return section({ kick: 'Our calls, graded', title: `${y.day} in the NFL`, aside: nfl.week ? `Week ${nfl.week}` : '', body });
}

/* ── Your teams ──────────────────────────────────────────────────────────── */

function teamTile(t, i) {
  const l = teamCardLines(t);
  const url = tagged(`/nfl/teams/${t.slug}`, CAMPAIGN, 'your_teams');
  const line = (k, text) => (text ? P(`<span style="font-weight:800;color:${C.text};">${k}</span> ${esc(text)}`, `margin-top:6px;font-size:13px;line-height:19px;color:${C.text2};`) : '');
  return tile(`
    <table ${T} width="100%" style="border-collapse:collapse;"><tr>
      <td width="46" valign="middle" style="width:46px;"><a href="${url}" style="text-decoration:none;">${nflLogoDark(t.abbrev, 36)}</a></td>
      <td valign="middle" style="font-family:${DFONT};">
        <a href="${url}" style="font-size:17px;line-height:22px;font-weight:800;color:${C.text};text-decoration:none;font-family:${DFONT};">${esc(t.name)}</a>
        ${l.meta ? P(esc(l.meta), `margin-top:1px;font-size:12px;line-height:17px;color:${C.text3};`) : ''}
      </td>
    </tr></table>
    ${l.game ? P(esc(l.game), `margin-top:10px;font-size:14px;line-height:20px;color:${C.text};`) : ''}
    ${l.call ? P(`${chip(l.call.kind)}&nbsp; <span style="font-weight:800;color:${C.text};">${esc(l.call.label)}</span>${l.call.where ? ` <span style="color:${C.text2};">${esc(l.call.where)}</span>` : ''}`, `margin-top:8px;font-size:14px;line-height:22px;`) : ''}
    ${line('Injuries:', l.injury)}
    ${l.edge ? P(esc(l.edge), `margin-top:6px;font-size:13px;line-height:19px;color:${C.text2};`) : ''}
    ${l.news ? P(`<span style="font-weight:800;color:${C.text};">News:</span> <a href="${esc(l.news.url)}" style="color:${C.text2};text-decoration:underline;">${esc(l.news.title)}</a>`, `margin-top:6px;font-size:13px;line-height:19px;color:${C.text2};`) : ''}
    ${dlink(`Open the ${t.nickname} page`, url, { mt: 12 })}`, { mt: i ? 10 : 0 });
}

const otherTeams = (others) => (others.length
  ? P(`Also following: ${others.map((t) => `<a href="${tagged(t.path, CAMPAIGN, 'your_teams_other')}" style="color:${C.sky};font-weight:700;text-decoration:none;">${esc(t.name)}</a>`).join(', ')}`, `margin-top:12px;font-size:13px;line-height:20px;color:${C.text3};`)
  : '');

function followCard(others = []) {
  const teams = FOLLOW_SUGGESTIONS.map((s) => TEAM_BY_SLUG.get(s)).filter(Boolean);
  const cells = teams.map((t) => `
    <td align="center" width="${Math.floor(100 / teams.length)}%" style="padding:0 2px;">
      <a href="${tagged(`/nfl/teams/${t.slug}`, CAMPAIGN, 'follow_prompt_logo')}" style="text-decoration:none;font-size:11px;line-height:15px;font-weight:700;color:${C.text2};font-family:${DFONT};">${nflLogoDark(t.abbrev, 38)}<br/>${esc(t.nickname)}</a>
    </td>`).join('');
  return section({
    kick: 'Make it yours',
    title: 'Follow your team',
    body: P('Its game, our call, the injury report and its record against the spread, on your home page and in this email. Free for up to 3 teams.', `font-size:14px;line-height:21px;color:${C.text2};`)
      + `<table ${T} width="100%" style="border-collapse:collapse;margin-top:16px;"><tr>${cells}</tr></table>`
      + dbutton('Pick your teams', tagged('/nfl/teams', CAMPAIGN, 'follow_prompt'))
      + otherTeams(others),
  });
}

/** The reader's teams, high up. A reader who follows none gets the prompt lower down (followCard). */
function teamsBlock(data) {
  const teams = (data.myTeams || []).slice(0, 3);
  if (!teams.length) return '';
  const total = data.myTeamsTotal || teams.length;
  return section({
    kick: 'Following',
    title: teams.length === 1 ? 'Your team' : 'Your teams',
    aside: total > teams.length ? `${teams.length} of ${total}` : '',
    body: teams.map(teamTile).join('') + otherTeams(data.otherTeams || []),
  });
}

/* ── Pro ─────────────────────────────────────────────────────────────────── */

function proCard({ lead, isPro, proof }) {
  if (isPro) return '';
  const copy = proBandCopy({ campaign: CAMPAIGN, lead, proof });
  const big = copy.proof
    ? `<p class="dk-big" style="margin:8px 0 0;font-size:40px;line-height:42px;font-weight:800;letter-spacing:-0.03em;color:${C.sky};font-family:${DFONT};">${copy.proof.beat} of ${copy.proof.of}</p>
       ${P('of last night’s recommended picks beat the closing line.', `margin-top:4px;font-size:17px;line-height:23px;font-weight:800;color:${C.text};`)}`
    : P(esc(copy.title), `margin-top:6px;font-size:20px;line-height:26px;font-weight:800;letter-spacing:-0.02em;color:${C.text};`);
  return drow(`
  <table ${T} width="100%" bgcolor="${C.pro}" style="border-collapse:separate;background-color:${C.pro};border:1px solid ${C.blue};border-radius:16px;">
    <tr><td style="padding:20px 20px 20px;font-family:${DFONT};" class="dk-card-body">
      ${kicker('Maximus Pro')}
      ${big}
      ${P(esc(copy.text), `margin-top:8px;font-size:14px;line-height:21px;color:${C.text2};`)}
      ${P(esc(copy.also), `margin-top:8px;font-size:13px;line-height:19px;color:${C.text3};`)}
      ${dbutton('See Maximus Pro', copy.url)}
    </td></tr>
  </table>`);
}

/* ── Basketball ──────────────────────────────────────────────────────────── */

/** A pick still to play: the pick and its price, the game and tip, and why. */
function pickTile(p, i, strongest) {
  return tile(`
    <table ${T} width="100%" style="border-collapse:collapse;"><tr>
      <td style="font-family:${DFONT};">${P(esc(strongest ? 'Strongest pick tonight' : 'Our pick'), `font-size:11px;line-height:14px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:${strongest ? C.up : C.cyan};`)}</td>
      <td align="right" style="font-size:12px;line-height:14px;font-weight:700;color:${C.text3};white-space:nowrap;font-family:${DFONT};">${esc(p.tip || '')}</td>
    </tr></table>
    ${P(esc(p.label), `margin-top:4px;font-size:20px;line-height:25px;font-weight:800;letter-spacing:-0.02em;color:${C.text};`)}
    ${priceAt(p) ? P(esc(priceAt(p)), `margin-top:2px;font-size:14px;line-height:19px;font-weight:700;color:${C.text2};`) : ''}
    ${p.matchup ? P(esc(p.matchup), `margin-top:3px;font-size:13px;line-height:18px;color:${C.text3};`) : ''}
    ${p.why ? P(esc(p.why), `margin-top:8px;font-size:13px;line-height:19px;color:${C.text2};`) : ''}`,
  { mt: i ? 8 : 0, accent: strongest ? C.up : '' });
}

/** Last night's finals as a two-column list of scores, for a night with no graded picks. */
function finalsGrid(games = []) {
  const list = games.slice(0, 6);
  if (!list.length) return '';
  const cell = (g) => {
    const aw = !g.homeWon;
    const t = (abbr, score, won) => `<span style="font-weight:${won ? 800 : 600};color:${won ? C.text : C.text3};">${esc(abbr)} ${esc(score)}</span>`;
    return (right) => `<td width="50%" style="padding:${right ? '0 0 8px 4px' : '0 4px 8px 0'};"><table ${T} width="100%" bgcolor="${C.tile}" style="border-collapse:separate;background-color:${C.tile};border:1px solid ${C.line};border-radius:10px;"><tr><td style="padding:9px 12px;font-size:14px;line-height:19px;font-family:${DFONT};">${t(g.away.abbrev, g.away.score, aw)} <span style="color:${C.text3};">&middot;</span> ${t(g.home.abbrev, g.home.score, !aw)}</td></tr></table></td>`;
  };
  const rows = [];
  for (let i = 0; i < list.length; i += 2) rows.push(`<tr>${cell(list[i])(false)}${list[i + 1] ? cell(list[i + 1])(true) : '<td></td>'}</tr>`);
  return label('Last night’s finals', 14) + `<table ${T} width="100%" style="border-collapse:collapse;">${rows.join('')}</table>`;
}

/** A sport's evening card: last night graded, the season, then up to three picks tonight. */
function nightSection({ name, tonight, season, dek, results, recordTiles, finals, url, linkLabel }) {
  const picks = tonight?.picks || [];
  if (!recordTiles.length && !results.length && !picks.length && !dek) return '';
  let body = '';
  if (recordTiles.length) body += label('Last night, graded') + statTiles(recordTiles);
  if (results.length) body += results.map((r, i) => resultRow({ status: r.status, label: r.label, metaHtml: esc([r.matchup, r.final, priceAt(r)].filter(Boolean).join(' · ')) }, i)).join('');
  if (season) body += seasonStrip(season);
  if (picks.length) {
    body += label('Tonight', body ? 18 : 0) + picks.map((p, i) => pickTile(p, i, i === 0)).join('');
  } else {
    if (dek) body += P(esc(dek), `${body ? 'margin-top:14px;' : ''}font-size:14px;line-height:21px;color:${C.text2};`);
    if (!results.length) body += finalsGrid(finals);
  }
  body += dlink(linkLabel, url);
  return section({
    kick: picks.length ? 'Last night and tonight' : 'Last night',
    title: name,
    aside: tonight?.pickCount ? `${tonight.pickCount} ${tonight.pickCount === 1 ? 'pick' : 'picks'} tonight` : '',
    body,
  });
}

function nbaBlock(nba) {
  if (!nba) return '';
  const count = nba.tonight?.pickCount || 0;
  return nightSection({
    name: 'NBA',
    tonight: nba.tonight,
    dek: nba.dek,
    recordTiles: [nba.lastNight?.record && played(nba.lastNight.record) ? { label: 'Our NBA picks', value: recordText(nba.lastNight.record), color: recordColor(nba.lastNight.record), sub: 'Last night' } : null].filter(Boolean),
    results: (nba.lastNight?.picks || []).slice(0, 3),
    finals: nba.lastNight?.games || [],
    url: `${NBA_PICKS_URL}&utm_content=nba_link`,
    linkLabel: count > 3 ? `All ${count} NBA picks tonight` : 'Tonight’s NBA board and last night’s scores',
  });
}

function ncaamBlock(c) {
  if (!c) return '';
  const l = c.lastNight;
  const count = c.tonight?.pickCount || 0;
  return nightSection({
    name: 'College basketball',
    tonight: c.tonight,
    season: c.season,
    recordTiles: [l && recordTile('picks', l.picks), l && recordTile('leans', l.leans)].filter(Boolean),
    results: l?.results || [],
    url: `${NCAAM_PICKS_URL}&utm_content=ncaam_link`,
    linkLabel: count > 3 ? `All ${count} college basketball picks tonight` : 'The college basketball board',
  });
}

/* ── Ask Maximus ─────────────────────────────────────────────────────────── */

/** A question worth asking today, from what is on the board. */
function askQuestion(b) {
  const g = b.nfl?.today?.games?.[0];
  if (g) return `Who has the edge in ${g.away.name} at ${g.home.name}?`;
  return 'Which NFL game has the best price this week?';
}

function askCard(question) {
  const url = tagged('/ask', CAMPAIGN, 'ask_line');
  return drow(`
  <table ${T} width="100%" bgcolor="${C.card}" style="border-collapse:separate;background-color:${C.card};border:1px solid ${C.line};border-radius:16px;">
    <tr>
      <td width="76" valign="middle" style="width:76px;padding:14px 0 14px 16px;"><img src="${SITE}/mascot.png" alt="" width="60" style="display:block;width:60px;height:auto;border:0;" /></td>
      <td valign="middle" align="left" style="padding:16px 18px 16px 10px;text-align:left;font-family:${DFONT};">
        ${kicker('Ask Maximus')}
        ${P(`Try &ldquo;${esc(question)}&rdquo;`, `margin-top:5px;font-size:15px;line-height:21px;font-weight:700;color:${C.text};`)}
        ${dlink('Ask a question', url, { mt: 6 })}
      </td>
    </tr>
  </table>`);
}

/* ── Public API ──────────────────────────────────────────────────────────── */

const FALLBACK = { date: '', headline: 'The morning brief', dek: 'Today’s board is on the site.', subject: 'The Daily Brief', nfl: null, nba: null, ncaam: null, empty: true };
const FINEPRINT = '21+. For entertainment only. Gambling problem? Call 1-800-GAMBLER.';

export function getSubject(data = {}) {
  return data.dailyBrief?.subject || 'The Daily Brief';
}

/**
 * Short on purpose: what is next and our pick on it, the reader's teams,
 * last night graded, then Pro, the NBA and college basketball. Each block
 * ends in a link to the page that holds the rest, so the email is a way in,
 * not a copy of the site. A reader who follows no NFL team is asked to
 * follow one after the content, not before it.
 *
 * Beyond `dailyBrief`, reads per reader: `myTeams` (followed NFL teams from
 * buildNflTeamHub), `myTeamsTotal`, `otherTeams` ({ name, path } for follows
 * in other sports), `isPro` and `unsubscribeUrl`.
 */
export function renderHTML(data = {}) {
  const b = data.dailyBrief || FALLBACK;
  const followsTeams = (data.myTeams || []).length > 0;
  const content = b.empty
    ? `${hero(b)}${drow(tile(P('We could not load today’s board for this email. It is live on the site.', `font-size:15px;line-height:22px;color:${C.text2};`)))}`
    : [
      hero(b),
      nflToday(b.nfl),
      teamsBlock(data),
      nflYesterday(b.nfl),
      proCard({ lead: followsTeams ? 'teams' : 'picks', isPro: data.isPro, proof: b.proof }),
      nbaBlock(b.nba),
      ncaamBlock(b.ncaam),
      followsTeams ? '' : followCard(data.otherTeams || []),
      askCard(askQuestion(b)),
    ].join('');

  return DarkEmailShell({
    content,
    previewText: b.dek || b.headline,
    userId: data.userId || '',
    campaign: CAMPAIGN,
    unsubscribeUrl: data.unsubscribeUrl || '',
    emailName: 'The Daily Brief',
    ctaUrl: `${SITE}/?${UTM}&utm_content=footer_button`,
    ctaLabel: 'Open Maximus Sports &rarr;',
    fineprint: FINEPRINT,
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
