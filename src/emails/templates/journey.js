/**
 * The account journey: three short emails, each sent once, each with one job.
 *
 *   confirmReminder  a day after a sign-up that was never confirmed
 *   followNudge      two days in, to an account that follows no team
 *   teamPick         when Maximus has a recommended pick on a followed team's game
 *
 * Sent by api/_lib/emailJourney.js (cron: /api/cron/email/journey).
 */
import { EmailShell } from '../EmailShell.js';
import { COLOR, FONT, SITE, esc, tagged, button, mascotFor } from '../kit.js';
import { followPrompt, followPromptText, proBand, proBandText, nflLogo, FOLLOW_SUGGESTIONS } from '../blocks.js';
import { NFL_TEAMS } from '../../sports/nfl/teams.js';

const BY_SLUG = new Map(NFL_TEAMS.map((t) => [t.slug, t]));
const row = (inner, pad = '0 24px 12px') => `
<tr><td style="padding:${pad};font-family:${FONT};" class="section-td">${inner}</td></tr>`;
const p = (text, { color = COLOR.ink2, size = 15 } = {}) => row(`<p style="margin:0;font-size:${size}px;line-height:${size + 7}px;color:${color};font-family:${FONT};">${text}</p>`);
const fine = (text) => row(`<p style="margin:0;font-size:12px;line-height:18px;color:${COLOR.ink3};font-family:${FONT};">${text}</p>`, '6px 24px 8px');

function hero({ kicker, title, dek, sport = 'nfl' }) {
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

/* ── Confirm reminder ────────────────────────────────────────────────────── */

export const confirmReminder = {
  campaign: 'confirm_reminder',
  getSubject: () => 'Your Maximus Sports account is one tap from ready',
  renderHTML({ confirmUrl = '#' } = {}) {
    const content = [
      hero({ kicker: 'One step left', title: 'Confirm your email to finish signing up.', dek: 'You started an account yesterday. One tap opens it.' }),
      row(button('Confirm and open my account', confirmUrl, { full: true }), '22px 24px 14px'),
      p('<span style="font-weight:700;color:' + COLOR.ink + ';">What is waiting:</span> a call on every NFL game with the price and the reason, your teams on your home page, and Ask Maximus for any game or line.'),
      fine('This link signs you in, so do not forward it. It is the only reminder we will send. Did not sign up? Ignore this and nothing happens.'),
    ].join('');
    return EmailShell({ content, previewText: 'One tap and your account is open.', campaign: this.campaign, ctaUrl: confirmUrl, ctaLabel: 'Confirm email &rarr;' });
  },
  renderText({ confirmUrl = '' } = {}) {
    return ['Confirm your email to finish signing up for Maximus Sports.', '', confirmUrl, '', 'This link signs you in, so do not forward it. It is the only reminder we will send. Did not sign up? Ignore this email.'].join('\n');
  },
};

/* ── Follow nudge ────────────────────────────────────────────────────────── */

export const followNudge = {
  campaign: 'follow_nudge',
  getSubject: () => 'Pick your team and Maximus does the rest',
  renderHTML({ displayName = '', unsubscribeUrl = '' } = {}) {
    const content = [
      hero({ kicker: 'Make it yours', title: 'Which team is yours?', dek: `${displayName ? `${displayName}, follow` : 'Follow'} a team and it leads your home page and your Daily Brief.` }),
      row('', '14px 24px 0'),
      followPrompt({ campaign: this.campaign }),
      p('Each team you follow gets a card: its next game and the line, our call on it, the injury report, its record against the spread and the position matchups that decide it.'),
      fine('We will not ask again.'),
    ].join('');
    return EmailShell({ content, previewText: 'Its game, our call, injuries and its record against the spread, in one card.', campaign: this.campaign, unsubscribeUrl, emailName: 'The Daily Brief', ctaUrl: tagged('/nfl/teams', this.campaign, 'footer_button'), ctaLabel: 'See all 32 teams &rarr;' });
  },
  renderText() {
    return ['Which team is yours?', '', followPromptText({ campaign: this.campaign }), '', 'We will not ask again.'].join('\n');
  },
};

/* ── A pick on a followed team's game ────────────────────────────────────── */

function kickoff(iso) {
  try { return `${new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' })} ET`; } catch { return ''; }
}

/**
 * @param {object} data
 * @param {Array}  data.picks  [{ teamSlug, pick, price, book, matchup, away, home, kickoff, why }]
 */
export const teamPick = {
  campaign: 'team_pick',
  getSubject({ picks = [] } = {}) {
    const names = [...new Set(picks.map((x) => BY_SLUG.get(x.teamSlug)?.nickname).filter(Boolean))];
    if (names.length === 1) return `Maximus has a pick on the ${names[0]} game`;
    if (names.length > 1) return `Maximus has picks on your teams: ${names.slice(0, 3).join(', ')}`;
    return 'Maximus has a pick on your team’s game';
  },
  renderHTML({ picks = [], isPro = false, unsubscribeUrl = '' } = {}) {
    const cards = picks.map((x) => {
      const team = BY_SLUG.get(x.teamSlug);
      const where = [x.price, x.book ? `at ${x.book}` : ''].filter(Boolean).join(' ');
      const url = tagged(team ? `/nfl/teams/${team.slug}` : '/nfl/insights', this.campaign, 'pick_card');
      return row(`
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:separate;border:1px solid ${COLOR.hair};border-radius:14px;">
    <tr><td style="padding:14px 16px;font-family:${FONT};">
      <p style="margin:0;font-size:13px;color:${COLOR.ink3};font-family:${FONT};">${nflLogo(x.away, 18)}&nbsp;${esc(x.away)} at ${nflLogo(x.home, 18)}&nbsp;${esc(x.home)} &middot; ${esc(kickoff(x.kickoff))}</p>
      <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:separate;background-color:${COLOR.upSoft};border-radius:10px;margin-top:10px;">
        <tr><td style="padding:11px 13px;font-family:${FONT};">
          <p style="margin:0;font-size:12px;font-weight:700;color:${COLOR.up};font-family:${FONT};">Our pick</p>
          <p style="margin:2px 0 0;font-size:21px;line-height:26px;font-weight:800;letter-spacing:-0.02em;color:${COLOR.ink};font-family:${FONT};">${esc(x.pick)} <span style="font-size:14px;font-weight:600;color:${COLOR.ink2};letter-spacing:0;">${esc(where)}</span></p>
        </td></tr>
      </table>
      ${x.why ? `<p style="margin:10px 0 0;font-size:14px;line-height:20px;color:${COLOR.ink2};font-family:${FONT};"><span style="font-weight:700;color:${COLOR.ink};">Why:</span> ${esc(x.why)}</p>` : ''}
      <p style="margin:12px 0 0;font-family:${FONT};"><a href="${url}" style="font-size:14px;font-weight:700;color:${COLOR.blue};text-decoration:none;font-family:${FONT};">${team ? `Open the ${esc(team.nickname)} page` : 'Open the board'} &rarr;</a></p>
    </td></tr>
  </table>`, '0 24px 10px');
    }).join('');
    const content = [
      hero({ kicker: 'Your teams', title: picks.length === 1 ? 'A pick on your team’s game.' : 'Picks on your teams’ games.', dek: 'Locked at the price shown and graded in public. Lines move, so check the price before you bet.' }),
      row('', '14px 24px 0'),
      cards,
      proBand({ campaign: this.campaign, lead: 'picks', isPro }),
      fine('You get this because you follow the team. 21+. For entertainment only. Gambling problem? Call 1-800-GAMBLER.'),
    ].join('');
    return EmailShell({ content, previewText: picks.map((x) => `${x.pick} in ${x.matchup}`).join(', '), campaign: this.campaign, unsubscribeUrl, emailName: 'picks on your teams', ctaUrl: tagged('/nfl/insights', this.campaign, 'footer_button'), ctaLabel: 'Open the NFL board &rarr;' });
  },
  renderText({ picks = [], isPro = false, unsubscribeUrl = '' } = {}) {
    const out = ['Maximus has a pick on your team’s game.', ''];
    for (const x of picks) out.push(`${x.pick} ${[x.price, x.book ? `at ${x.book}` : ''].filter(Boolean).join(' ')}`.trim(), `${x.matchup}, ${kickoff(x.kickoff)}`, x.why || '', '');
    const pro = proBandText({ campaign: this.campaign, lead: 'picks', isPro });
    if (pro) out.push(pro, '');
    out.push(`${SITE}/nfl/insights`, '', '21+. For entertainment only. Gambling problem? Call 1-800-GAMBLER.');
    if (unsubscribeUrl) out.push(`Stop these emails: ${unsubscribeUrl}`);
    return out.join('\n');
  },
};

export { FOLLOW_SUGGESTIONS };
