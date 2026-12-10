/**
 * Checkout reminder: one email to a signed-in account that opened Stripe
 * Checkout for Pro and left without paying. Sent by
 * api/_lib/checkoutRecovery.js when Stripe reports the session expired.
 *
 * The button is Stripe's own recovery link, which reopens the same checkout.
 * It is sent once per abandoned checkout and never to an account that is
 * already Pro. It names only what Pro includes today (api/_lib/entitlements.js).
 */

import { EmailShell } from '../EmailShell.js';
import { COLOR, FONT as KIT_FONT, RADIUS } from '../kit.js';

const F = KIT_FONT;
const NAVY = COLOR.ink;
const TEXT = COLOR.ink;
const BODY = COLOR.ink2;
const DIM = COLOR.ink3;
const BORDER = COLOR.hair;
const BLUE = COLOR.blue;
const GREEN = '#16a34a';
const SITE = 'https://maximussports.ai';

export const PRO_PRICE_TEXT = '$7.99 a month';

const esc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** What Pro adds. The first entry leads when the checkout started from that surface. */
const BENEFITS = {
  alerts: ['Pick alerts', 'An email the moment Maximus locks a pick, with the price and the sportsbook, before the line moves.'],
  ask: ['Your sportsbook', 'Every pick priced at the book you use, next to the best number across the books.'],
  depth: ['The full board', 'Every pick and insight with its reasoning, and no limit on the teams you follow.'],
};

export function benefitsFor(placement = '') {
  const order = String(placement).startsWith('ask') ? ['ask', 'alerts', 'depth'] : ['alerts', 'ask', 'depth'];
  return order.map((k) => BENEFITS[k]);
}

export function getSubject() {
  return 'Your Maximus Pro checkout is still open';
}

function benefitRow([title, text]) {
  return `
<tr>
  <td style="padding:0 24px 10px;" class="section-td">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:separate;border:1px solid ${BORDER};border-left:4px solid ${GREEN};border-radius:${RADIUS.card}px;">
      <tr>
        <td width="34" valign="top" style="padding:14px 0 13px 16px;font-size:16px;line-height:20px;color:${GREEN};font-weight:800;font-family:${F};">&#10003;</td>
        <td valign="top" style="padding:14px 16px 13px 4px;font-family:${F};" class="card-td">
          <p style="margin:0 0 3px;font-size:15px;font-weight:800;color:${TEXT};line-height:20px;font-family:${F};">${esc(title)}</p>
          <p style="margin:0;font-size:13px;color:${BODY};line-height:20px;font-family:${F};">${esc(text)}</p>
        </td>
      </tr>
    </table>
  </td>
</tr>`;
}

export function renderHTML({ displayName = '', recoveryUrl, userId = '', placement = '' } = {}) {
  const url = recoveryUrl || `${SITE}/settings`;
  const hero = `
<tr>
  <td bgcolor="${NAVY}" style="background-color:${NAVY};padding:24px 24px 24px;" class="hero-td">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;">
      <tr>
        <td valign="middle">
          <p style="margin:0 0 8px;font-size:11px;font-weight:700;color:${COLOR.onInkMeta};letter-spacing:0.14em;text-transform:uppercase;font-family:${F};">Maximus Pro</p>
          <h1 class="hero-h1" style="margin:0;font-size:26px;font-weight:800;color:#ffffff;line-height:1.15;letter-spacing:-0.02em;font-family:${F};">Your checkout is still open.</h1>
          <p style="margin:10px 0 0;font-size:14px;color:${COLOR.onInkDim};line-height:21px;font-family:${F};">${displayName ? `${esc(displayName)}, you` : 'You'} started going Pro and stopped at the payment page. Nothing was charged. Pick up where you left off whenever you like.</p>
        </td>
        <td width="92" valign="middle" align="right" style="padding-left:10px;">
          <img src="${SITE}/mascot.png" width="84" alt="Maximus" style="display:block;width:84px;height:auto;border:0;" />
        </td>
      </tr>
    </table>
    <table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:separate;margin-top:18px;">
      <tr>
        <td bgcolor="${BLUE}" style="background-color:${BLUE};border-radius:999px;">
          <a href="${esc(url)}" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:800;color:#ffffff;text-decoration:none;white-space:nowrap;font-family:${F};">Finish checkout&nbsp;&rarr;</a>
        </td>
      </tr>
    </table>
    <p style="margin:12px 0 0;font-size:13px;color:#b9c9de;line-height:19px;font-family:${F};">${PRO_PRICE_TEXT}. Cancel any time.</p>
  </td>
</tr>`;
  const title = `
<tr><td height="22" style="height:22px;font-size:0;line-height:0;">&nbsp;</td></tr>
<tr>
  <td style="padding:0 24px 10px;" class="section-td">
    <p style="margin:0 0 4px;font-size:10px;font-weight:700;color:${BLUE};letter-spacing:0.12em;text-transform:uppercase;font-family:${F};">What Pro adds</p>
    <h2 style="margin:0;font-size:19px;font-weight:800;color:${TEXT};line-height:1.3;letter-spacing:-0.01em;font-family:${F};">Three things you don&rsquo;t get on free</h2>
  </td>
</tr>`;
  const close = `
<tr>
  <td style="padding:8px 24px 6px;" class="section-td">
    <p style="margin:0;font-size:13px;color:${BODY};line-height:20px;font-family:${F};">Every pick is locked at a real price and graded in public, win or lose. Pro doesn&rsquo;t change the picks. It gets them to you sooner and lets you ask more about them.</p>
    <p style="margin:12px 0 0;font-size:12px;color:${DIM};line-height:18px;font-family:${F};">You&rsquo;re getting this because you opened a Pro checkout on maximussports.ai and didn&rsquo;t finish it. This is the only reminder we&rsquo;ll send about it. The link reopens your checkout on Stripe and works for 30 days.</p>
    <p style="margin:10px 0 0;font-size:11px;color:${DIM};line-height:17px;font-family:${F};">21+. For entertainment only. Picks are not guarantees. Gambling problem? Call 1-800-GAMBLER.</p>
  </td>
</tr>`;
  return EmailShell({
    content: [hero, title, benefitsFor(placement).map(benefitRow).join(''), close].join('\n'),
    previewText: `Nothing was charged. Finish going Pro for ${PRO_PRICE_TEXT}, or ignore this and stay on free.`,
    userId,
    campaign: 'checkout_recovery',
    ctaUrl: url,
    ctaLabel: 'Finish checkout &rarr;',
  });
}

export function renderText({ displayName = '', recoveryUrl, placement = '' } = {}) {
  const url = recoveryUrl || `${SITE}/settings`;
  const out = [
    'Your Maximus Pro checkout is still open.',
    '',
    `${displayName ? `${displayName}, you` : 'You'} started going Pro and stopped at the payment page. Nothing was charged.`,
    '',
    `Finish checkout (${PRO_PRICE_TEXT}, cancel any time):`,
    url,
    '',
    'What Pro adds:',
    ...benefitsFor(placement).map(([t, d]) => `- ${t}: ${d}`),
    '',
    "This is the only reminder we'll send about this checkout. The link works for 30 days.",
    '',
    '21+. For entertainment only. Picks are not guarantees. Gambling problem? Call 1-800-GAMBLER.',
  ];
  return out.join('\n');
}
