/**
 * "Your bet slip" — sent only when a signed-in person taps "Email it to me"
 * on /slip, and only to their own account address. One list across sports,
 * each pick with the call, the price it was added at and its full reasoning.
 */

import { esc, tagged } from '../kit.js';
import { DARK, DFONT, DarkEmailShell, drow, kicker, tile, chip } from '../darkKit.js';
import { SPORT_LABEL, matchupText, priceText, startText, winChanceText, slipSummary, nowNote } from '../../features/slip/slipFormat.js';

const CAMPAIGN = 'bet_slip';

const p = (html, { size = 14, color = DARK.text2, mt = 8, weight = 400 } = {}) =>
  `<p style="margin:${mt}px 0 0;font-size:${size}px;line-height:${Math.round(size * 1.5)}px;font-weight:${weight};color:${color};font-family:${DFONT};">${html}</p>`;

function itemBlock(item, timeZone) {
  const price = priceText(item);
  const chance = winChanceText(item.win_chance);
  const start = startText(item.start_time, timeZone);
  const reasoning = (item.reasoning || []).filter((r) => r?.text && r.text !== item.why);
  const facts = [chance && `${chance} win chance`, item.conviction != null && `${item.conviction} conviction`].filter(Boolean).join(' &middot; ');
  const inner = `
    <p style="margin:0;font-family:${DFONT};">${chip('neutral', SPORT_LABEL[item.sport] || item.sport)}${item.recommended ? '' : `&nbsp;${chip('neutral', 'Lean, not a pick')}`}</p>
    ${p(esc(matchupText(item)), { size: 15, color: DARK.text, weight: 700, mt: 10 })}
    ${start ? p(esc(start), { size: 12, color: DARK.text3, mt: 2 }) : ''}
    <p style="margin:12px 0 0;font-size:22px;line-height:27px;font-weight:800;letter-spacing:-0.02em;color:${DARK.up};font-family:${DFONT};">${esc(item.label || '')}</p>
    ${price ? p(esc(price), { size: 13, color: DARK.text, weight: 600, mt: 2 }) : ''}
    ${facts ? p(facts, { size: 12, color: DARK.text3, mt: 6 }) : ''}
    ${nowNote(item) ? p(esc(nowNote(item)), { mt: 12, color: DARK.text }) : ''}
    ${item.why ? p(esc(item.why), { mt: 12, color: DARK.text }) : ''}
    ${reasoning.map((r) => p(`&bull;&nbsp;${esc(r.text)}`, { size: 13, mt: 8 })).join('')}`;
  return drow(tile(inner, { pad: '16px 16px' }), '0 16px 12px');
}

export function getSubject({ items = [] } = {}) {
  return `Your bet slip: ${slipSummary(items).toLowerCase()}`;
}

export function renderHTML({ items = [], userId = '', timeZone } = {}) {
  const content = `
    ${drow(`
      ${kicker('Maximus Sports')}
      <p style="margin:6px 0 0;font-size:28px;line-height:32px;font-weight:800;letter-spacing:-0.02em;color:${DARK.text};font-family:${DFONT};" class="dk-h1">Your bet slip</p>
      ${p(esc(slipSummary(items)), { color: DARK.text3, mt: 4 })}
    `, '8px 16px 16px')}
    ${items.map((it) => itemBlock(it, timeZone)).join('')}
    ${drow(p('Prices and lines are as they were when each pick was added. Check your sportsbook before you bet.', { size: 12, color: DARK.text3, mt: 0 }), '0 16px 16px')}`;
  return DarkEmailShell({
    content,
    previewText: items.slice(0, 3).map((i) => i.label).filter(Boolean).join(', '),
    userId,
    campaign: CAMPAIGN,
    ctaUrl: tagged('/slip', CAMPAIGN, 'open_slip'),
    ctaLabel: 'Open your slip &rarr;',
    fineprint: 'You asked for this email from your bet slip. It is sent once, each time you ask.',
  });
}

export function renderText({ items = [], timeZone } = {}) {
  const lines = [`Your bet slip (${slipSummary(items)})`, ''];
  for (const it of items) {
    lines.push(`${SPORT_LABEL[it.sport] || it.sport}: ${matchupText(it)}`);
    const start = startText(it.start_time, timeZone);
    if (start) lines.push(start);
    lines.push(`${it.label}${priceText(it) ? `, ${priceText(it)}` : ''}`);
    if (nowNote(it)) lines.push(nowNote(it));
    if (it.why) lines.push(it.why);
    for (const r of it.reasoning || []) if (r?.text && r.text !== it.why) lines.push(`- ${r.text}`);
    lines.push('');
  }
  lines.push('Prices and lines are as they were when each pick was added. Check your sportsbook before you bet.');
  lines.push('Not betting advice. Sports intelligence for informational purposes only.');
  return lines.join('\n');
}
