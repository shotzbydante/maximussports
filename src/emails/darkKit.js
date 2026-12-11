/**
 * The dark email kit: the navy look of the logged-out landing page (and of
 * the internal "From the desk of the CMGO" report), for emails that are
 * meant to read like the app at night. The Daily Brief is the first.
 *
 * Built for inboxes, not browsers:
 *   - Every style that matters is inline, and every coloured surface also
 *     carries a bgcolor attribute, so Gmail (which can drop <style>) keeps it.
 *   - No gradients, no background images: a client that recolours an email
 *     for dark or light mode recolours the surface and its text together.
 *   - The page declares itself dark (color-scheme), so Apple Mail and
 *     Outlook leave the colours alone instead of inverting them.
 *   - Team logos come from ESPN's dark-background set (500-dark), which
 *     redraws navy and black marks (Cowboys, Raiders) so they show on navy.
 *
 * Links are tagged with the kit's tagged(); copy and data come from the
 * same blocks as the light emails, so only the look differs.
 */
import { SITE, esc, tagged } from './kit.js';

export const DARK = Object.freeze({
  page: '#040a1a', // behind everything
  hero: '#000b2a', // the opening panel
  card: '#0a1830', // section cards
  tile: '#0d2040', // tiles and rows inside a card
  line: '#1b3157', // card borders
  line2: '#12264a', // rules inside a card
  text: '#f3f7ff',
  text2: '#b4c4de',
  text3: '#8296b6',
  blue: '#1d8bff', // the one button colour, accent bars
  cyan: '#38bdf8', // kickers
  sky: '#7dd3fc', // links
  up: '#34d399',
  upBg: '#0c2f33',
  down: '#f87171',
  downBg: '#33182a',
  flatBg: '#14294d',
  pro: '#0b2250', // the Pro card
});

export const DFONT = "'DM Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,Helvetica,sans-serif";
const T = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';
export { T as TABLE_ATTRS };

/** ESPN's logo drawn for dark backgrounds. */
export const nflLogoDarkUrl = (abbrev) => (abbrev ? `https://a.espncdn.com/i/teamlogos/nfl/500-dark/${String(abbrev).toLowerCase()}.png` : '');
export const nflLogoDark = (abbrev, size = 24) => (abbrev
  ? `<img src="${nflLogoDarkUrl(abbrev)}" alt="" width="${size}" height="${size}" style="display:inline-block;width:${size}px;height:${size}px;vertical-align:middle;border:0;" />`
  : '');

/** A full-width row of the email, padded to the card gutter. */
export const drow = (inner, pad = '0 16px 14px') => `
<tr><td style="padding:${pad};font-family:${DFONT};" class="dk-row">${inner}</td></tr>`;

/** Small uppercase label in the kicker colour. */
export const kicker = (text, color = DARK.cyan) => `<p style="margin:0;font-size:11px;line-height:14px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;color:${color};font-family:${DFONT};">${esc(text)}</p>`;

/** Small uppercase label in the meta colour, to split a card into parts. */
export const label = (text, top = 0) => `<p style="margin:${top}px 0 8px;font-size:11px;line-height:14px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:${DARK.text3};font-family:${DFONT};">${esc(text)}</p>`;

/**
 * A section: a navy card with a cyan kicker, a title, an optional note on
 * the right, and the body. Returns an email row.
 */
export function section({ kick, title, aside = '', body }) {
  if (!body) return '';
  return drow(`
  <table ${T} width="100%" bgcolor="${DARK.card}" style="border-collapse:separate;background-color:${DARK.card};border:1px solid ${DARK.line};border-radius:16px;">
    <tr><td style="padding:20px 20px 6px;font-family:${DFONT};" class="dk-card-head">
      <table ${T} width="100%" style="border-collapse:collapse;"><tr>
        <td valign="bottom" style="font-family:${DFONT};">
          ${kick ? kicker(kick) : ''}
          <p style="margin:${kick ? '5px' : '0'} 0 0;font-size:22px;line-height:27px;font-weight:800;letter-spacing:-0.02em;color:${DARK.text};font-family:${DFONT};">${esc(title)}</p>
        </td>
        ${aside ? `<td valign="bottom" align="right" style="padding-left:8px;font-size:12px;line-height:16px;font-weight:600;color:${DARK.text3};white-space:nowrap;font-family:${DFONT};">${esc(aside)}</td>` : ''}
      </tr></table>
    </td></tr>
    <tr><td style="padding:12px 20px 20px;font-family:${DFONT};" class="dk-card-body">${body}</td></tr>
  </table>`);
}

/** An inner tile: a darker panel inside a card. */
export const tile = (inner, { pad = '14px 14px', bg = DARK.tile, border = DARK.line, mt = 0, accent = '' } = {}) => `
<table ${T} width="100%" bgcolor="${bg}" style="border-collapse:separate;background-color:${bg};border:1px solid ${border};border-radius:12px;${mt ? `margin-top:${mt}px;` : ''}">
  <tr>${accent ? `<td width="3" bgcolor="${accent}" style="width:3px;background-color:${accent};border-radius:12px 0 0 12px;font-size:0;line-height:0;">&nbsp;</td>` : ''}<td style="padding:${pad};font-family:${DFONT};">${inner}</td></tr>
</table>`;

const TONES = {
  won: [DARK.up, DARK.upBg, 'Won'],
  lost: [DARK.down, DARK.downBg, 'Lost'],
  push: [DARK.text2, DARK.flatBg, 'Push'],
  pick: [DARK.up, DARK.upBg, 'Our pick'],
  lean: [DARK.sky, DARK.flatBg, 'Lean'],
  pass: [DARK.text2, DARK.flatBg, 'Pass'],
};

/** A rounded status chip: won, lost, push, or a call's kind (pick, lean, pass). */
export function chip(kind, text) {
  const [fg, bg, word] = TONES[kind] || TONES.push;
  return `<span style="display:inline-block;padding:2px 9px;border-radius:999px;background-color:${bg};color:${fg};font-size:11px;line-height:16px;font-weight:800;letter-spacing:0.02em;white-space:nowrap;font-family:${DFONT};">${esc(text || word)}</span>`;
}

/** The colour a record is set in: green when it won more than it lost, red when the reverse. */
export const recordColor = (r) => (!r ? DARK.text : r.won > r.lost ? DARK.up : r.lost > r.won ? DARK.down : DARK.text);

/**
 * A row of stat tiles: { label, value, sub, color }. Up to three a row, so
 * they still fit side by side on a phone.
 */
export function statTiles(list, { cols = 3 } = {}) {
  const shown = list.filter(Boolean);
  if (!shown.length) return '';
  const n = Math.min(cols, shown.length);
  const rows = [];
  for (let i = 0; i < shown.length; i += n) rows.push(shown.slice(i, i + n));
  return `<table ${T} width="100%" style="border-collapse:collapse;">${rows.map((r) => `<tr>${r.map((t, i) => `
    <td width="${Math.floor(100 / n)}%" valign="top" style="padding:0 ${i < r.length - 1 ? '4px' : '0'} 8px ${i ? '4px' : '0'};">
      <table ${T} width="100%" bgcolor="${DARK.tile}" style="border-collapse:separate;background-color:${DARK.tile};border:1px solid ${DARK.line};border-radius:12px;">
        <tr><td style="padding:12px 12px 11px;font-family:${DFONT};" class="dk-stat">
          <p style="margin:0;font-size:10px;line-height:13px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:${DARK.text3};font-family:${DFONT};">${esc(t.label)}</p>
          <p style="margin:4px 0 0;font-size:26px;line-height:29px;font-weight:800;letter-spacing:-0.03em;color:${t.color || DARK.text};font-family:${DFONT};" class="dk-stat-num">${esc(t.value)}</p>
          ${t.sub ? `<p style="margin:3px 0 0;font-size:12px;line-height:16px;color:${DARK.text3};font-family:${DFONT};">${esc(t.sub)}</p>` : ''}
        </td></tr>
      </table>
    </td>`).join('')}${'<td></td>'.repeat(n - r.length)}</tr>`).join('')}</table>`;
}

/** "Maximus says": the take, set off by a blue bar like the CMGO report's notes. */
export function says(text, who = 'Maximus says') {
  if (!text) return '';
  return `
<table ${T} width="100%" style="border-collapse:separate;margin-top:14px;"><tr>
  <td width="3" bgcolor="${DARK.blue}" style="width:3px;background-color:${DARK.blue};border-radius:3px;font-size:0;line-height:0;">&nbsp;</td>
  <td bgcolor="${DARK.tile}" style="background-color:${DARK.tile};padding:12px 14px;border-radius:0 10px 10px 0;font-size:14px;line-height:21px;color:${DARK.text};font-family:${DFONT};"><span style="color:${DARK.sky};font-weight:800;">${esc(who)}:</span> ${esc(text)}</td>
</tr></table>`;
}

/** The primary button. */
export function dbutton(labelHtml, url, { mt = 16 } = {}) {
  return `
<table ${T} width="100%" style="border-collapse:separate;margin-top:${mt}px;">
  <tr><td align="center" bgcolor="${DARK.blue}" style="background-color:${DARK.blue};border-radius:10px;">
    <a href="${esc(url)}" class="cta-link" style="display:block;padding:14px 20px;font-size:15px;line-height:20px;font-weight:800;color:#ffffff;text-decoration:none;text-align:center;border-radius:10px;font-family:${DFONT};">${labelHtml}</a>
  </td></tr>
</table>`;
}

/** A quiet "see all" link with an arrow. */
export const dlink = (text, url, { mt = 14 } = {}) => `<p style="margin:${mt}px 0 0;font-family:${DFONT};"><a href="${esc(url)}" style="font-size:14px;line-height:20px;font-weight:800;color:${DARK.sky};text-decoration:none;font-family:${DFONT};">${esc(text)}&nbsp;&rarr;</a></p>`;

/**
 * The frame: dark page, a 600px column, the content rows, then the closing
 * button and the footer (responsible-gaming line, manage and unsubscribe).
 */
export function DarkEmailShell({ content, previewText = '', userId = '', campaign = '', unsubscribeUrl = '', emailName = '', ctaUrl = '', ctaLabel = 'Open Maximus Sports &rarr;', fineprint = '' }) {
  const manageUrl = tagged(`/settings${userId ? `?uid=${userId}` : ''}`, campaign, 'footer_manage');
  const finalCta = ctaUrl || tagged('/', campaign, 'footer_button');
  const year = new Date().getFullYear();
  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <meta name="format-detection" content="telephone=no, date=no, address=no, email=no" />
  <meta name="color-scheme" content="dark" />
  <meta name="supported-color-schemes" content="dark" />
  <title>Maximus Sports</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,600;9..40,700;9..40,800&display=swap');
    :root { color-scheme: dark; supported-color-schemes: dark; }
    body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
    img { -ms-interpolation-mode: bicubic; border: 0; outline: none; text-decoration: none; }
    body { margin: 0 !important; padding: 0 !important; background-color: ${DARK.page} !important; width: 100% !important; }
    a { color: ${DARK.sky}; }
    @media only screen and (max-width: 480px) {
      .dk-outer { padding: 8px 0 20px !important; }
      .dk-row { padding-left: 10px !important; padding-right: 10px !important; }
      .dk-card-head { padding: 18px 16px 4px !important; }
      .dk-card-body { padding: 12px 16px 18px !important; }
      .dk-hero-td { padding: 20px 18px 18px !important; }
      .dk-h1 { font-size: 25px !important; line-height: 29px !important; }
      .dk-mascot { width: 92px !important; }
      .dk-mascot img { width: 92px !important; }
      .dk-stat { padding: 10px 10px 9px !important; }
      .dk-stat-num { font-size: 22px !important; line-height: 25px !important; }
      .dk-big { font-size: 34px !important; line-height: 36px !important; }
    }
  </style>
</head>
<body bgcolor="${DARK.page}" style="margin:0;padding:0;background-color:${DARK.page};font-family:${DFONT};width:100%;min-width:100%;">
${previewText ? `<div style="display:none;font-size:1px;color:${DARK.page};line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;" aria-hidden="true">${esc(previewText)}&nbsp;&zwnj;&hairsp;&zwnj;&hairsp;&zwnj;&hairsp;&zwnj;&hairsp;&zwnj;&hairsp;&zwnj;&hairsp;&zwnj;</div>` : ''}
<table ${T} width="100%" bgcolor="${DARK.page}" style="background-color:${DARK.page};width:100%;border-collapse:collapse;">
  <tr><td align="center" valign="top" bgcolor="${DARK.page}" style="background-color:${DARK.page};padding:16px 0 28px;" class="dk-outer">
    <table ${T} width="600" style="width:100%;max-width:600px;border-collapse:collapse;" class="dk-container">
      ${content}
      <tr><td style="padding:4px 16px 0;" class="dk-row">${dbutton(ctaLabel, finalCta, { mt: 0 })}</td></tr>
      <tr><td style="padding:24px 24px 0;font-family:${DFONT};text-align:center;" class="dk-row">
        <a href="${tagged('/', campaign, 'footer_logo')}" style="text-decoration:none;"><img src="${SITE}/logo-wordmark.png" alt="Maximus Sports" width="96" style="display:inline-block;width:96px;height:auto;border:0;" /></a>
        ${fineprint ? `<p style="margin:12px 0 0;font-size:11px;line-height:17px;color:${DARK.text3};font-family:${DFONT};">${fineprint}</p>` : ''}
        <p style="margin:6px 0 0;font-size:11px;line-height:17px;color:${DARK.text3};font-family:${DFONT};">Not betting advice. Sports intelligence for informational purposes only.</p>
        <p style="margin:10px 0 0;font-size:12px;line-height:18px;color:${DARK.text3};font-family:${DFONT};">
          <a href="${manageUrl}" style="color:${DARK.sky};text-decoration:underline;">Manage emails</a>${unsubscribeUrl ? `&nbsp;&middot;&nbsp;<a href="${unsubscribeUrl}" style="color:${DARK.sky};text-decoration:underline;">Unsubscribe${emailName ? ` from ${esc(emailName)}` : ''}</a>` : ''}
        </p>
        <p style="margin:8px 0 0;font-size:11px;line-height:17px;color:${DARK.text3};font-family:${DFONT};">&copy; ${year} Maximus Sports</p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}
