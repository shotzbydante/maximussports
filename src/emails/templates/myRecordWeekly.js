/**
 * My Record weekly: Sunday morning, a person's own week on Maximus.
 *
 * Built from buildMyRecord() over the last 7 days: the picks they saved to
 * their slip (record, units at their prices, how their numbers did against
 * the close) and the recommended picks they opened. Losses are shown like
 * wins. Sent only when something was graded that week.
 */
import { esc, tagged } from '../kit.js';
import { DARK, DFONT, DarkEmailShell, drow, kicker, tile, chip, dlink, statTiles, recordColor } from '../darkKit.js';
import { SPORT_LABEL, fmtPrice } from '../../features/slip/slipFormat.js';

const CAMPAIGN = 'my_record_weekly';
const MAX_ROWS = 6;
const SETTLED = new Set(['won', 'lost', 'push']);

export const recordText = (t = {}) => `${t.won || 0}-${t.lost || 0}${t.push ? `-${t.push}` : ''}`;
const graded = (t = {}) => (t.won || 0) + (t.lost || 0) + (t.push || 0);
export function unitsText(u) {
  if (u == null) return '—';
  const r = Math.round(u * 10) / 10;
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r).toFixed(1)}u`;
}

const p = (html, { size = 14, color = DARK.text2, mt = 8, weight = 400 } = {}) =>
  `<p style="margin:${mt}px 0 0;font-size:${size}px;line-height:${Math.round(size * 1.5)}px;font-weight:${weight};color:${color};font-family:${DFONT};">${html}</p>`;

/** The one-line verdict on the week. */
export function headline(record) {
  const s = record.slip.tally; const l = record.looked.tally;
  if (graded(s)) return `Your slip went ${recordText(s)} this week`;
  if (graded(l)) return `The picks you opened went ${recordText(l)}`;
  return 'Your week on Maximus';
}

export function getSubject(record) {
  const u = record.slip.units;
  const h = headline(record);
  return u != null && graded(record.slip.tally) ? `${h} (${unitsText(u)})` : h;
}

function rowHtml(it, slip) {
  const price = slip ? fmtPrice(it.price) : null;
  const logo = (src) => (src ? `<img src="${esc(src)}" width="14" height="14" alt="" style="display:inline-block;width:14px;height:14px;vertical-align:-2px;margin-right:3px;border:0;">` : '');
  const teams = it.away && it.home ? `${logo(it.awayLogo)}${esc(it.away)} at ${logo(it.homeLogo)}${esc(it.home)}` : '';
  const score = it.score ? ` · Final ${it.score.away}-${it.score.home}` : '';
  const side = slip && it.units != null ? `<span style="font-weight:800;color:${it.units > 0 ? DARK.up : it.units < 0 ? DARK.down : DARK.text2};">${esc(unitsText(it.units))}</span>` : '';
  return `
    <tr><td style="padding:9px 0;border-top:1px solid ${DARK.line};font-family:${DFONT};" valign="top">
      ${chip(it.status, it.status === 'won' ? 'Won' : it.status === 'lost' ? 'Lost' : 'Push')}
      <span style="font-size:15px;font-weight:800;color:${DARK.text};font-family:${DFONT};">&nbsp;${esc(it.label || '')}</span>${price ? `<span style="font-size:13px;color:${DARK.text3};">&nbsp;${esc(price)}</span>` : ''}
      <br/><span style="font-size:12px;line-height:18px;color:${DARK.text3};font-family:${DFONT};">${esc(SPORT_LABEL[it.sport] || it.sport)}${teams ? ` · ${teams}` : ''}${esc(score)}</span>
    </td><td style="padding:9px 0;border-top:1px solid ${DARK.line};font-size:14px;font-family:${DFONT};" align="right" valign="top">${side}</td></tr>`;
}

function listBlock(title, items, slip) {
  const done = items.filter((i) => SETTLED.has(i.status));
  if (!done.length) return '';
  const shown = done.slice(0, MAX_ROWS);
  const more = done.length - shown.length;
  return drow(tile(`
    <p style="margin:0 0 4px;font-size:11px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:${DARK.text3};font-family:${DFONT};">${esc(title)}</p>
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;">${shown.map((i) => rowHtml(i, slip)).join('')}</table>
    ${more > 0 ? p(`And ${more} more.`, { size: 12, color: DARK.text3, mt: 6 }) : ''}`, { pad: '14px 16px' }), '0 16px 12px');
}

export function renderHTML({ record, userId = '', unsubscribeUrl = '' }) {
  const { slip, looked } = record;
  const tiles = statTiles([
    graded(slip.tally) ? { label: 'Your slip', value: recordText(slip.tally), sub: slip.tally.pending ? `${slip.tally.pending} pending` : 'Won-lost', color: recordColor(slip.tally) } : null,
    slip.units != null ? { label: 'Units', value: unitsText(slip.units), sub: 'At your prices', color: slip.units > 0 ? DARK.up : slip.units < 0 ? DARK.down : DARK.text } : null,
    slip.beatClose ? { label: 'Beat the close', value: `${slip.beatClose.beat} of ${slip.beatClose.of}`, sub: 'Your number vs the close' } : null,
    graded(looked.tally) ? { label: 'Picks you opened', value: recordText(looked.tally), sub: 'Recommended picks', color: recordColor(looked.tally) } : null,
  ], { cols: 2 });
  const content = `
    ${drow(`
      ${kicker('My Record · this week')}
      <p style="margin:6px 0 0;font-size:28px;line-height:32px;font-weight:800;letter-spacing:-0.02em;color:${DARK.text};font-family:${DFONT};" class="dk-h1">${esc(headline(record))}</p>
      ${p('Every pick you saved or opened on Maximus in the last 7 days, graded at the line you had. Wins and losses.', { mt: 6 })}
    `, '8px 16px 14px')}
    ${drow(tiles, '0 16px 6px')}
    ${listBlock('Your slip', slip.items, true)}
    ${listBlock('Picks you opened', looked.items, false)}
    ${drow(`${p('These are picks you saved or opened, not bets you placed. Units are one unit at your saved price.', { size: 12, color: DARK.text3, mt: 0 })}${dlink('See your full record', tagged('/my-record', CAMPAIGN, 'my_record'), { mt: 8 })}`, '0 16px 16px')}`;
  return DarkEmailShell({
    content,
    previewText: headline(record),
    userId,
    campaign: CAMPAIGN,
    unsubscribeUrl,
    emailName: 'My Record weekly',
    ctaUrl: tagged('/my-record', CAMPAIGN, 'cta'),
    ctaLabel: 'Open My Record &rarr;',
  });
}

export function renderText({ record }) {
  const { slip, looked } = record;
  const lines = [headline(record), ''];
  if (graded(slip.tally)) lines.push(`Your slip: ${recordText(slip.tally)}${slip.units != null ? `, ${unitsText(slip.units)} at your prices` : ''}${slip.beatClose ? `, beat the close ${slip.beatClose.beat} of ${slip.beatClose.of}` : ''}`);
  if (graded(looked.tally)) lines.push(`Picks you opened: ${recordText(looked.tally)}`);
  lines.push('');
  for (const it of [...slip.items, ...looked.items].filter((i) => SETTLED.has(i.status)).slice(0, 10)) {
    lines.push(`${it.status.toUpperCase()}: ${it.label} (${SPORT_LABEL[it.sport] || it.sport}${it.away && it.home ? `, ${it.away} at ${it.home}` : ''})`);
  }
  lines.push('', 'These are picks you saved or opened, not bets you placed.', 'Your full record: https://maximussports.ai/my-record');
  return lines.join('\n');
}
