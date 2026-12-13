/**
 * "We called it" — a pick this person looked at went on to win.
 *
 * Sent the morning after, at most once a day, only when there is a new
 * winner to report. It also says how the rest of the picks they viewed did,
 * losses included: the record is public, so the email is too.
 */

import { esc, tagged } from '../kit.js';
import { DARK, DFONT, DarkEmailShell, drow, kicker, tile, chip, dlink } from '../darkKit.js';
import { SPORT_LABEL, matchupText, priceText } from '../../features/slip/slipFormat.js';

const CAMPAIGN = 'called_it';
const PICKS_PATH = { nfl: '/nfl/insights', nba: '/nba/insights', ncaam: '/ncaam/insights', mlb: '/mlb/insights' };

const p = (html, { size = 14, color = DARK.text2, mt = 8, weight = 400 } = {}) =>
  `<p style="margin:${mt}px 0 0;font-size:${size}px;line-height:${Math.round(size * 1.5)}px;font-weight:${weight};color:${color};font-family:${DFONT};">${html}</p>`;

export function scoreText(hit) {
  if (!hit.score) return null;
  const a = hit.away?.short || hit.away?.name || 'Away';
  const h = hit.home?.short || hit.home?.name || 'Home';
  return `Final: ${a} ${hit.score.away}, ${h} ${hit.score.home}`;
}

/** "You looked at 5 picks that have been graded: 3 won and 2 lost." */
export function tallyText(tally = {}) {
  const won = tally.won || 0; const lost = tally.lost || 0; const push = tally.push || 0;
  const total = won + lost + push;
  if (total <= 1) return null;
  const parts = [`${won} won`, `${lost} lost`];
  if (push) parts.push(`${push} pushed`);
  const joined = parts.length === 3 ? `${parts[0]}, ${parts[1]} and ${parts[2]}` : parts.join(' and ');
  return `You looked at ${total} picks that have been graded: ${joined}.`;
}

export function getSubject({ hits = [], more = 0 } = {}) {
  const n = hits.length + more;
  const first = hits[0]?.label || 'Your pick';
  return n > 1 ? `Called it: ${first} hit, and ${n - 1} more you looked at` : `Called it: ${first} hit`;
}

function hitBlock(hit) {
  const price = priceText(hit);
  const score = scoreText(hit);
  const inner = `
    <p style="margin:0;font-family:${DFONT};">${chip('won', 'Won')}&nbsp;${chip('push', SPORT_LABEL[hit.sport] || hit.sport)}</p>
    <p style="margin:12px 0 0;font-size:22px;line-height:27px;font-weight:800;letter-spacing:-0.02em;color:${DARK.up};font-family:${DFONT};">${esc(hit.label || '')}</p>
    ${p(esc(matchupText(hit)), { size: 15, color: DARK.text, weight: 700, mt: 6 })}
    ${score ? p(esc(score), { size: 13, mt: 2 }) : ''}
    ${price ? p(`Our price: ${esc(price)}`, { size: 12, color: DARK.text3, mt: 6 }) : ''}`;
  return drow(tile(inner, { pad: '16px 16px' }), '0 16px 12px');
}

export function renderHTML({ hits = [], more = 0, tally = {}, userId = '', unsubscribeUrl = '' } = {}) {
  const n = hits.length + more;
  const sport = hits[0]?.sport;
  const tallyLine = tallyText(tally);
  const content = `
    ${drow(`
      ${kicker('We called it')}
      <p style="margin:6px 0 0;font-size:28px;line-height:32px;font-weight:800;letter-spacing:-0.02em;color:${DARK.text};font-family:${DFONT};" class="dk-h1">${n > 1 ? `${n} picks you looked at hit` : 'A pick you looked at hit'}</p>
      ${p('You opened these on Maximus Sports before the game. Here is how they finished.', { mt: 6 })}
    `, '8px 16px 16px')}
    ${hits.map(hitBlock).join('')}
    ${more > 0 ? drow(p(`And ${more} more that won.`, { mt: 0 }), '0 16px 12px') : ''}
    ${tallyLine ? drow(tile(`${p(esc(tallyLine), { mt: 0, color: DARK.text })}${p('Every pick is graded in public, wins and losses.', { size: 12, color: DARK.text3, mt: 4 })}${dlink('See the full record', tagged('/record', CAMPAIGN, 'record'), { mt: 8 })}`, { pad: '14px 16px' }), '0 16px 16px') : ''}`;
  return DarkEmailShell({
    content,
    previewText: hits.map((h) => h.label).filter(Boolean).join(', '),
    userId,
    campaign: CAMPAIGN,
    unsubscribeUrl,
    emailName: 'Called it alerts',
    ctaUrl: tagged(PICKS_PATH[sport] || '/', CAMPAIGN, 'todays_picks'),
    ctaLabel: 'See today&rsquo;s picks &rarr;',
  });
}

export function renderText({ hits = [], more = 0, tally = {} } = {}) {
  const lines = ['We called it', ''];
  for (const h of hits) {
    lines.push(`WON: ${h.label} (${SPORT_LABEL[h.sport] || h.sport}, ${matchupText(h)})`);
    const score = scoreText(h);
    if (score) lines.push(score);
    lines.push('');
  }
  if (more > 0) lines.push(`And ${more} more that won.`, '');
  const t = tallyText(tally);
  if (t) lines.push(t, 'Every pick is graded in public, wins and losses.', '');
  lines.push('Today\'s picks: https://maximussports.ai/');
  lines.push('Not betting advice. Sports intelligence for informational purposes only.');
  return lines.join('\n');
}
