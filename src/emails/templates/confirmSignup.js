/**
 * Confirm Signup email template.
 * Sent via /api/auth/send-confirm-signup when a user submits their email,
 * and via /api/auth/send-welcome (isWelcome) once the account exists.
 *
 * Order matters here: the one thing the reader has to do is confirm, so the
 * button comes first, right under the headline. What they get comes after it,
 * football first. The raw link is the fallback and sits last, small.
 *
 * The code is the same confirmation as the button, for someone who signed up
 * inside an app's browser (Instagram, Facebook) and wants to finish there.
 * Since December 2026 it comes first, above the button: most sign-ups start
 * inside Instagram, where the button opens a different browser. It also leads
 * the subject line, so it can be read off the notification.
 *
 * @param {{ confirmUrl: string, code?: string, isWelcome?: boolean }} opts
 */

import { EmailShell, spacerRow, sectionLabel } from '../EmailShell.js';
import { followPrompt, followPromptText, PRO_PRICE_TEXT } from '../blocks.js';

const F = "'DM Sans',Arial,Helvetica,sans-serif";
const SITE = 'https://maximussports.ai';

/** What an account gets. Football leads; every line is something in the app today. */
export const BENEFITS = [
  ['A call on every NFL game.', 'Spread, total and moneyline, with picks locked at a real price and graded in public.'],
  ['Your teams in one card.', 'Follow a team for its next game, our call, injuries and its record against the spread.'],
  ['Matchups down to the position group.', 'Every starter rated, for every game and all 32 teams.'],
  ['Ask Maximus.', 'Ask about any game, team or line and get an answer priced across the sportsbooks.'],
  ['Emails worth opening.', 'The Daily Brief every morning, and NFL Picks on Thursday and Sunday.'],
];

/** 37875203 reads as "3787 5203": easier to hold in your head while switching apps. */
export function groupCode(code) {
  return code.length === 8 ? `${code.slice(0, 4)} ${code.slice(4)}` : code;
}

/** Digits only, or nothing: the code is shown and typed, never linked. */
function cleanCode(code) {
  const c = String(code ?? '').trim();
  return /^\d{4,10}$/.test(c) ? c : '';
}

export function getSubject({ isWelcome = false, code = '' } = {}) {
  if (isWelcome) return 'Welcome to Maximus Sports';
  const c = cleanCode(code);
  return c ? `${c} is your Maximus Sports code` : 'Confirm your email for Maximus Sports';
}

const esc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function benefitRow([title, text], last) {
  return `
              <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;${last ? '' : 'margin-bottom:10px;'}">
                <tr>
                  <td valign="top" width="22" style="width:22px;padding-top:1px;font-size:14px;line-height:21px;color:#16a34a;font-weight:700;font-family:${F};">&#10003;</td>
                  <td valign="top" style="font-size:14px;color:#4a5568;font-family:${F};line-height:21px;"><span style="font-weight:700;color:#1a1a2e;">${title}</span> ${text}</td>
                </tr>
              </table>`;
}

export function renderHTML({ confirmUrl = '#', code = '', isWelcome = false } = {}) {
  const url = esc(confirmUrl);
  const otp = isWelcome ? '' : cleanCode(code);
  const headline = isWelcome ? 'Welcome to Maximus Sports' : 'Confirm your email';
  const subhead = isWelcome
    ? 'Your account is ready. Start by picking your teams.'
    : otp ? 'Enter this code on the sign-up page, or tap the button below.' : 'One tap and your account is ready.';
  const actionUrl = url;
  const actionLabel = otp ? 'Or confirm with one tap' : 'Confirm email';

  const content = `
    ${spacerRow(8)}

    <!-- HERO: headline, then the one action -->
    <tr>
      <td style="padding:22px 24px 8px;text-align:center;" class="hero-td">
        <img
          src="${SITE}/mascot.png"
          alt="Maximus, the Maximus Sports mascot"
          width="112"
          style="width:112px;height:auto;max-width:112px;display:block;margin:0 auto 14px;border:0;outline:none;"
        />
        <h1 class="hero-h1"
            style="margin:0 0 8px;font-size:26px;font-weight:800;color:#1a1a2e;letter-spacing:-0.02em;font-family:${F};line-height:1.2;">
          ${headline}
        </h1>
        <p style="margin:0 auto;font-size:15px;color:#4a5568;font-family:${F};line-height:1.6;max-width:400px;">
          ${subhead}
        </p>
      </td>
    </tr>
    ${otp ? `
    <!-- CODE: first, because most sign-ups start inside Instagram, where the
         button opens a different browser. Grouped in fours to read and type. -->
    <tr>
      <td align="center" style="padding:6px 24px 6px;" class="section-td">
        <table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:separate;background-color:#f1f6fe;border:1px solid #c9dcfb;border-radius:10px;">
          <tr>
            <td align="center" style="padding:14px 26px 14px;">
              <p style="margin:0 0 6px;font-size:13px;font-weight:700;color:#1668e3;font-family:${F};line-height:1.4;">Your code</p>
              <p style="margin:0;font-size:32px;font-weight:800;color:#1a1a2e;letter-spacing:0.14em;font-family:'Courier New',Courier,monospace;line-height:1.2;white-space:nowrap;">${groupCode(otp)}</p>
            </td>
          </tr>
        </table>
        <p style="margin:10px auto 0;font-size:13px;color:#4a5568;font-family:${F};line-height:1.5;max-width:400px;">
          Type all ${otp.length} digits on the page where you signed up. Asked for more than one email? Use the newest code.
        </p>
      </td>
    </tr>` : ''}
    ${isWelcome ? '<tr><td style="height:16px;font-size:0;line-height:0;">&nbsp;</td></tr>' : `
    <tr>
      <td align="center" style="padding:14px 24px 26px;" class="section-td">
        <table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:separate;">
          <tr>
            <td align="center" bgcolor="#1668e3" style="background-color:#1668e3;border-radius:8px;">
              <a href="${actionUrl}" target="_blank"
                 style="display:inline-block;padding:14px 34px;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;font-family:${F};line-height:1;border-radius:8px;">
                ${actionLabel}
              </a>
            </td>
          </tr>
        </table>
      </td>
    </tr>`}


    ${isWelcome ? followPrompt({ campaign: 'welcome' }) : ''}

    <!-- WHAT YOU GET -->
    <tr>
      <td style="padding:0 24px 4px;" class="section-td">
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%"
               style="background-color:#f9fafb;border:1px solid #e8ecf0;border-radius:8px;border-collapse:separate;">
          <tr>
            <td style="padding:16px 18px 16px;" class="card-td">
              <div style="margin-bottom:12px;">${sectionLabel('WHAT YOU GET')}</div>
${BENEFITS.map((b, i) => benefitRow(b, i === BENEFITS.length - 1)).join('')}
            </td>
          </tr>
        </table>
      </td>
    </tr>

    ${spacerRow(10)}

    <!-- FREE VS PRO -->
    <tr>
      <td style="padding:0 24px 4px;" class="section-td">
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;">
          <tr>
            <td width="48%" valign="top"
                style="background-color:#f9fafb;border:1px solid #e8ecf0;border-radius:8px;padding:14px 15px;">
              <p style="margin:0 0 6px;font-size:13px;font-weight:700;color:#1a1a2e;font-family:${F};line-height:1.3;">Free</p>
              <p style="margin:0;font-size:12px;color:#6b7280;font-family:${F};line-height:1.65;">
                Every pick, price and reason<br/>
                The full card for 3 teams<br/>
                10 Ask Maximus questions a day
              </p>
            </td>
            <td width="4%" style="font-size:0;line-height:0;" aria-hidden="true">&nbsp;</td>
            <td width="48%" valign="top"
                style="background-color:#eef4fb;border:1px solid #c6daf0;border-radius:8px;padding:14px 15px;">
              <p style="margin:0 0 6px;font-size:13px;font-weight:700;color:#1a1a2e;font-family:${F};line-height:1.3;">Pro</p>
              <p style="margin:0 0 8px;font-size:12px;color:#4a5568;font-family:${F};line-height:1.65;">
                Pick alerts the moment a pick locks<br/>
                Unlimited teams<br/>
                Every sportsbook&rsquo;s price, and 150 questions a day
              </p>
              <a href="${SITE}/settings?openBilling=1"
                 style="font-size:12px;color:#2d6ca8;text-decoration:none;font-weight:600;font-family:${F};">
                See Pro, ${PRO_PRICE_TEXT}
              </a>
            </td>
          </tr>
        </table>
      </td>
    </tr>

    ${!isWelcome ? `
    <!-- FALLBACK LINK: last, for mail apps that block buttons -->
    <tr>
      <td style="padding:22px 24px 4px;" class="section-td">
        <p style="margin:0;font-size:12px;color:#8a94a6;font-family:${F};line-height:1.6;">
          Button not working? Paste this link into your browser:
        </p>
        <p style="margin:4px 0 0;font-size:11px;font-family:${F};line-height:1.5;word-break:break-all;">
          <a href="${url}" style="color:#8a94a6;text-decoration:underline;">${url}</a>
        </p>
        <p style="margin:12px 0 0;font-size:12px;color:#8a94a6;font-family:${F};line-height:1.6;">
          Did not sign up? Ignore this email and nothing happens.
        </p>
      </td>
    </tr>` : ''}

    ${spacerRow(12)}`;

  const previewText = isWelcome
    ? 'Your account is ready. Pick your teams and Maximus does the rest.'
    : 'One tap to confirm and your Maximus Sports account is ready.';

  return EmailShell({
    content,
    previewText,
    campaign: isWelcome ? 'welcome' : 'confirm_signup',
    ctaUrl: isWelcome ? `${SITE}/nfl/insights?utm_source=email&utm_medium=email&utm_campaign=welcome&utm_content=footer_button` : confirmUrl,
    ctaLabel: isWelcome ? 'See this week&rsquo;s NFL picks &rarr;' : 'Confirm email &rarr;',
  });
}

export function renderText({ confirmUrl = '', code = '', isWelcome = false } = {}) {
  const otp = isWelcome ? '' : cleanCode(code);
  const year = new Date().getFullYear();
  const lines = [isWelcome ? 'Welcome to Maximus Sports' : 'Confirm your email for Maximus Sports', '='.repeat(40), ''];

  if (isWelcome) {
    lines.push('Your account is ready. Start by picking your teams.', '', followPromptText({ campaign: 'welcome' }));
  } else {
    if (otp) lines.push(`Your code: ${groupCode(otp)}`, '', `Type all ${otp.length} digits on the page where you signed up. Asked for more than one email? Use the newest code.`, '', 'Or confirm with one tap:', '', confirmUrl);
    else lines.push('One tap and your account is ready. Confirm here:', '', confirmUrl);
  }

  lines.push(
    '',
    '-'.repeat(40),
    'What you get:',
    '',
    ...BENEFITS.map(([title, text]) => `+ ${title} ${text}`),
    '',
    '-'.repeat(40),
    'Free: every pick, price and reason; the full card for 3 teams; 10 Ask Maximus questions a day',
    `Pro (${PRO_PRICE_TEXT}): pick alerts the moment a pick locks; unlimited teams; every sportsbook's price; 150 questions a day`,
    '',
    `See what Pro adds: ${SITE}/settings?openBilling=1`,
    '',
    '='.repeat(40),
    isWelcome
      ? "You're receiving this because you created an account at maximussports.ai."
      : "You're receiving this because you started signing up at maximussports.ai. Did not sign up? Ignore this email.",
    'Not betting advice. For informational purposes only.',
    `© ${year} Maximus Sports · winning@maximussports.ai`,
  );
  return lines.join('\n');
}
