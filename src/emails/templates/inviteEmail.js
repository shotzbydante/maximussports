/**
 * Friend invite: sent when a member invites someone by email
 * (api/social/send-invite-email.js). One job: get the friend to open an
 * account through the inviter's link.
 *
 * It says what the product is today, football first across four sports, and
 * shows nothing it cannot stand behind: no sample picks, no made-up games.
 *
 * @param {object} data
 * @param {string}  [data.inviterName]  display name of the inviter
 * @param {string}   data.inviteLink    full invite URL with the ref param
 */
import { EmailShell } from '../EmailShell.js';
import { COLOR, FONT, esc, button, mascotFor } from '../kit.js';

export const INVITE_POINTS = [
  ['A call on every NFL game.', 'Spread, total and moneyline, each with the price, the sportsbook and the reason.'],
  ['Graded in public.', 'Every pick is locked at a real price and the record is open, wins and losses alike.'],
  ['Your teams in one card.', 'Next game, our call, injuries and the record against the spread for the teams you follow.'],
  ['Ask Maximus.', 'Ask about any game, team or line and get an answer priced across the sportsbooks.'],
];

export function getSubject(data = {}) {
  return data.inviterName ? `${data.inviterName} invited you to Maximus Sports` : 'You are invited to Maximus Sports';
}

const row = (inner, pad = '0 24px 12px') => `
<tr><td style="padding:${pad};font-family:${FONT};" class="section-td">${inner}</td></tr>`;

export function renderHTML(data = {}) {
  const { inviterName, inviteLink = 'https://maximussports.ai/join' } = data;
  const who = inviterName ? esc(inviterName) : 'A friend';
  const points = INVITE_POINTS.map(([title, text]) => `
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;margin-bottom:10px;"><tr>
      <td valign="top" width="22" style="width:22px;font-size:14px;line-height:21px;color:${COLOR.up};font-weight:700;font-family:${FONT};">&#10003;</td>
      <td valign="top" style="font-size:14px;line-height:21px;color:${COLOR.ink2};font-family:${FONT};"><span style="font-weight:700;color:${COLOR.ink};">${title}</span> ${text}</td>
    </tr></table>`).join('');

  const content = `
<tr>
  <td bgcolor="${COLOR.ink}" style="background-color:${COLOR.ink};padding:22px 24px 24px;" class="hero-td">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;"><tr>
      <td valign="top" style="font-family:${FONT};">
        <p style="margin:0;font-size:13px;font-weight:600;color:${COLOR.onInkMeta};font-family:${FONT};">An invitation</p>
        <h1 class="hero-h1" style="margin:8px 0 0;font-size:26px;line-height:30px;font-weight:800;letter-spacing:-0.025em;color:#ffffff;font-family:${FONT};">${who} wants you on Maximus Sports.</h1>
        <p style="margin:10px 0 0;font-size:15px;line-height:22px;color:${COLOR.onInkDim};font-family:${FONT};">Sports betting intelligence for the NFL, NBA, college basketball and MLB. Free to join.</p>
      </td>
      <td valign="top" align="right" width="68" style="width:68px;"><img src="${mascotFor('nfl')}" alt="" width="58" style="display:block;width:58px;height:auto;border:0;margin-left:10px;" /></td>
    </tr></table>
  </td>
</tr>
${row(button('Accept the invitation', inviteLink, { full: true }), '22px 24px 16px')}
${row(`<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:separate;background-color:${COLOR.wash};border-radius:14px;"><tr><td style="padding:16px 16px 6px;font-family:${FONT};">${points}</td></tr></table>`)}
${row(`<p style="margin:0;font-size:12px;line-height:18px;color:${COLOR.ink3};font-family:${FONT};">${who} entered your address to send this one email. You will not hear from us again unless you join. 21+. For entertainment only.</p>`, '4px 24px 8px')}`;

  return EmailShell({
    content,
    previewText: `${who} invited you: a call on every NFL game, graded in public.`,
    campaign: 'invite',
    ctaUrl: inviteLink,
    ctaLabel: 'Join Maximus Sports &rarr;',
  });
}

export function renderText(data = {}) {
  const { inviterName, inviteLink = 'https://maximussports.ai/join' } = data;
  return [
    `${inviterName || 'A friend'} wants you on Maximus Sports.`,
    'Sports betting intelligence for the NFL, NBA, college basketball and MLB. Free to join.',
    '',
    `Accept the invitation: ${inviteLink}`,
    '',
    ...INVITE_POINTS.map(([title, text]) => `+ ${title} ${text}`),
    '',
    `${inviterName || 'A friend'} entered your address to send this one email. You will not hear from us again unless you join.`,
    '21+. For entertainment only.',
  ].join('\n');
}
