/**
 * HTML for the "Called It" slides (1080 x 1350), in the look of the hand-made
 * recaps (Dec 2026): navy field, Manrope, "Called it." in the heat gradient,
 * records in green, team badges, misses dimmed. Rendered to JPEG by
 * htmlRenderer.js. Every asset arrives as a data URI, so the page makes no
 * network requests.
 *
 *   slidesFor(deck, assets) -> [{ name, html }]
 *
 * The look comes from deck.style (theme colour and mascot, see
 * src/features/social/calledItStyle.js): CSS variables carry the theme, so a
 * pale theme gets navy text and the navy wordmark.
 */
import { SPORT_MARKS, normalizeStyle, palette, pickXSlides } from '../../../src/features/social/calledItStyle.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ROWS = 8;

function css(a, p) {
  return `
:root { --fg:${p.fg}; --green:${p.units}; --muted:${p.muted}; --soft:${p.soft}; --cold:${p.cold}; }
@font-face { font-family: M; font-weight: 500; src: url(${a.font500}) format('woff2'); }
@font-face { font-family: M; font-weight: 700; src: url(${a.font700}) format('woff2'); }
@font-face { font-family: M; font-weight: 800; src: url(${a.font800}) format('woff2'); }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { width: 1080px; height: 1350px; overflow: hidden; font-family: M, sans-serif; font-weight: 500; color: var(--fg); }
.s { position: relative; width: 1080px; height: 1350px; padding: 84px 68px 64px; overflow: hidden;
  background: radial-gradient(90% 50% at 90% 0%, ${p.glowA}, transparent 70%),
              radial-gradient(70% 45% at 0% 100%, ${p.glowB}, transparent 70%),
              linear-gradient(180deg, ${p.top}, ${p.bottom} 58%); }
.grain { position:absolute; inset:0; background: repeating-linear-gradient(115deg, ${p.grain} 0 2px, transparent 2px 9px); }
.field { position:absolute; inset:0; opacity:${p.light ? '.06' : '.07'}; }
.m { font-weight: 800; }
.b { font-weight: 700; }
.kick { font-size: 26px; font-weight: 800; letter-spacing: .16em; text-transform: uppercase; }
.cold { color: var(--cold); } .hot { color: ${p.hot}; }
.hc { background: linear-gradient(180deg, #ffc24a 8%, #ff781f 52%, #ef3321 96%); -webkit-background-clip: text; background-clip: text; color: transparent; }
.ht { background: ${p.it}; -webkit-background-clip: text; background-clip: text; color: transparent; }
.gt { background: ${p.win}; -webkit-background-clip: text; background-clip: text; color: transparent; }
.line { height: 6px; border-radius: 9px; background: linear-gradient(90deg,#ff781f,rgba(255,120,31,0)); }
.h1 { font-weight: 800; font-size: 72px; line-height: 1; letter-spacing: -.02em; }
.chip { display:inline-block; padding: 8px 18px; border-radius: 99px; border: 2px solid rgba(255,154,61,.6); color:${p.chip}; background: rgba(255,120,31,.1);
  font-size: 22px; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; }
.card { border-radius: 30px; background: linear-gradient(180deg,#ffffff,#f7f9fc); color: #0b1b33;
  box-shadow: 0 1px 0 rgba(255,255,255,.9) inset, 0 2px 6px rgba(11,27,51,${p.light ? '.06' : '.18'}), 0 28px 60px -28px rgba(${p.light ? '60,40,10,.45' : '0,0,0,.8'});${p.light ? ' border: 1.5px solid rgba(11,27,51,.07);' : ''} }
.glass { border-radius: 26px; background: ${p.light ? 'rgba(255,255,255,.42)' : 'rgba(255,255,255,.07)'}; border: 1.5px solid ${p.light ? 'rgba(255,255,255,.7)' : 'rgba(255,255,255,.12)'};
  box-shadow: 0 18px 40px -24px rgba(0,0,0,${p.light ? '.25' : '.6'}); backdrop-filter: blur(10px); }
.pill { display:inline-flex; align-items:center; gap:10px; padding: 8px 18px; border-radius: 99px; font-weight: 800; }
.frame { position:absolute; inset:22px; border-radius: 34px; border: 1.5px solid ${p.light ? 'rgba(11,27,51,.10)' : 'rgba(255,255,255,.10)'}; pointer-events:none; }
.vig { position:absolute; inset:0; background: radial-gradient(120% 90% at 50% 45%, transparent 60%, rgba(${p.light ? '60,40,10,.16' : '0,0,0,.35'}) 100%); }
.num { font-variant-numeric: tabular-nums; }
.lab { font-size: 20px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: #6b7b93; }
.foot { position:absolute; left:68px; right:68px; bottom:54px; display:flex; align-items:center; justify-content:space-between; font-size: 22px; color:var(--soft); }
.foot img { height: 44px; }
.badge { display:inline-flex; align-items:center; justify-content:center; border-radius:50%; flex-shrink:0; overflow:hidden;
  background: radial-gradient(circle at 35% 30%,#ffffff 0%,#eef3fa 70%,#dbe4f0 100%); }
.mono { font-weight: 800; color: #fff; }
.row { display:flex; align-items:center; }
.hit { display:inline-flex; align-items:center; justify-content:center; border-radius:50%; background:${p.hit}; flex-shrink:0; }
.miss { display:inline-flex; align-items:center; justify-content:center; border-radius:50%; background:#e2e8f0; flex-shrink:0; }
`;
}

function field(kind, color = '#fff') {
  if (kind === 'yards') {
    const lines = Array.from({ length: 11 }, (_, i) => `<line x1="0" y1="${100 + i * 115}" x2="1080" y2="${100 + i * 115}"/>`).join('');
    return `<svg class="field" viewBox="0 0 1080 1350"><g fill="none" stroke="${color}" stroke-width="5">${lines}</g></svg>`;
  }
  return `<svg class="field" viewBox="0 0 1080 1350"><g fill="none" stroke="${color}" stroke-width="6">
  <circle cx="540" cy="1350" r="160"/><rect x="380" y="0" width="320" height="380"/><circle cx="540" cy="380" r="160"/>
  <path d="M90 0 V300 A450 450 0 0 0 990 300 V0"/></g></svg>`;
}

export function badge(team, size, logos) {
  const ring = `box-shadow:0 0 0 ${Math.max(3, Math.round(size / 28))}px ${esc(team.color)}, 0 10px 26px rgba(0,0,0,.4)`;
  const src = team.logo && logos[team.logo];
  if (src) return `<span class="badge" style="width:${size}px;height:${size}px;${ring}"><img src="${src}" style="width:${Math.round(size * 0.8)}px;height:${Math.round(size * 0.8)}px;object-fit:contain"></span>`;
  return `<span class="badge" style="width:${size}px;height:${size}px;${ring};background:${esc(team.color)}"><span class="mono" style="font-size:${Math.round(size * 0.3)}px">${esc(team.abbr || team.name.slice(0, 3))}</span></span>`;
}

export const check = (size) => `<span class="hit" style="width:${size}px;height:${size}px;box-shadow:0 8px 20px -6px rgba(0,0,0,.45)"><svg width="${size * 0.6}" height="${size * 0.6}" viewBox="0 0 24 24"><path d="M4 12.5l5 5L20 6.5" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;
const cross = (size) => `<span class="miss" style="width:${size}px;height:${size}px"><svg width="${size * 0.46}" height="${size * 0.46}" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="#94a3b8" stroke-width="3.4" stroke-linecap="round"/></svg></span>`;
const push = (size) => `<span class="miss" style="width:${size}px;height:${size}px;font-weight:800;font-size:${Math.round(size * 0.32)}px;color:#64748b">P</span>`;

export function header(right, [lead, accent] = ['Called', 'it.']) {
  return `<div class="row" style="justify-content:space-between">
  <div class="m" style="font-size:46px;line-height:1;letter-spacing:-.025em">${esc(lead)} <span class="ht">${esc(accent)}</span></div>
  <span class="chip">${esc(right)}</span></div><div class="line" style="width:220px;height:5px;margin-top:16px"></div>`;
}

// Manrope's Latin subset has no arrow glyph, so the arrow is drawn.
const arrow = '<svg width="26" height="18" viewBox="0 0 26 18" style="margin-left:10px;vertical-align:-2px"><path d="M1 9h22M15 2l8 7-8 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
export const foot = (a, right, withArrow = false) => `<div class="foot"><span class="row" style="gap:18px">${a.logo ? `<img src="${a.logo}">` : ''}${a.league ? `${a.logo ? '<span style="width:2px;height:40px;background:var(--soft);opacity:.5"></span>' : ''}<img src="${a.league}" style="height:46px">` : ''}</span><span>${esc(right)}${withArrow ? arrow : ''}</span></div>`;

export function page(a, fieldKind, body) {
  const p = a.palette;
  return `<!doctype html><html><head><meta charset="utf-8"><style>${css(a, p)}</style></head><body><div class="s">${field(fieldKind, p.lines)}<div class="grain"></div><div class="vig"></div><div class="frame"></div>${body}</div></body></html>`;
}

const signed = (u) => `${u > 0 ? '+' : ''}${u.toFixed(1)}`;

function gameRow(r, i, logos, compact, dimMisses = true) {
  const h = compact ? 108 : 118;
  const right = r.market === 'total'
    ? `<span class="num" style="font-size:16px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#8a99ae;text-align:right;line-height:1.25">Total<br><b class="m" style="font-size:30px;letter-spacing:-.01em;color:#0b1b33">${r.total ?? ''}</b></span>`
    : `<span class="num" style="font-size:16px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#8a99ae;text-align:right;line-height:1.25">Final<br><b class="m" style="font-size:28px;letter-spacing:-.01em;color:#0b1b33">${r.awayScore ?? ''}-${r.homeScore ?? ''}</b></span>`;
  return `<div class="row" style="gap:12px;height:${h}px;${i ? 'border-top:1.5px solid #edf1f6;' : ''}${r.won || !dimMisses ? '' : 'opacity:.45'}">
  ${badge(r.away, 50, logos)}<span style="font-size:16px;color:#a3b0c2;font-weight:800">@</span>${badge(r.home, 50, logos)}
  <div style="flex:1;margin-left:10px;min-width:0"><div class="m" style="font-size:29px;line-height:1.1;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.pick)}</div>
    <div style="font-size:18px;color:#7a8aa1;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${r.sportLabel ? `<b style="color:#52637d">${esc(r.sportLabel)}</b> · ` : ''}${esc(r.away.name)} ${r.awayScore ?? ''}, ${esc(r.home.name)} ${r.homeScore ?? ''}</div></div>
  ${right}
  <span style="margin-left:10px">${r.won ? check(42) : r.push ? push(42) : cross(42)}</span></div>`;
}

export function fitTitle(lead, accent) {
  // Width at Manrope 800 is about 0.6em a character; keep inside 944px.
  const n = `${lead} ${accent}`.length;
  return Math.max(72, Math.min(124, Math.floor(944 / (n * 0.6))));
}

/** The teams a row names: the side we took, or both teams for a total. */
export function namedTeams(row) {
  if (!row) return [];
  if (row.market === 'total') return [row.away, row.home].filter(Boolean);
  return [row.side === 'home' ? row.home : row.away].filter(Boolean);
}

/** The cover's "best call" names a team, so its logo sits beside the line. */
function bestBadges(deck, logos, size = 64) {
  const best = (deck.rows ?? []).find((r) => r.won && r.pick && String(deck.subtitle ?? '').includes(r.pick));
  const teams = namedTeams(best);
  if (!teams.length) return '';
  return `<div class="row" style="flex-shrink:0">${teams.map((t, i) => `<span style="${i ? 'margin-left:-14px' : ''}">${badge(t, size, logos)}</span>`).join('')}</div>`;
}

/**
 * The cover, on a fixed grid so nothing crowds: kicker, headline, the best
 * call in a glass strip, then the hero record beside the mascot, then the
 * other records, then the promise and the footer. Every band keeps 40px+
 * clear of the next, and the mascot stays right of the hero column.
 */
/**
 * The sport tag that opens every grid cover: one solid colour per sport, so
 * NBA, college hoops and NFL read apart at thumbnail size.
 */
export function sportTag(deck, a, extra = '') {
  const m = SPORT_MARKS[deck.sport] ?? { label: deck.sportLabel, color: '#1668e3', ink: '#fff' };
  const disc = a.league ? `<span style="display:inline-flex;width:50px;height:50px;border-radius:50%;background:#fff;align-items:center;justify-content:center;margin:-4px 4px -4px -10px"><img src="${a.league}" style="width:40px;height:40px"></span>` : '';
  return `<div class="row" style="gap:22px;max-width:880px">
    ${a.logo ? `${brandMark(a)}<span style="width:2px;height:46px;background:currentColor;opacity:.25"></span>` : ''}
    <span class="row" style="gap:12px;padding:12px 26px;border-radius:14px;background:${m.color};color:${m.ink};font-size:27px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;box-shadow:0 10px 24px -12px ${m.color};white-space:nowrap">${disc}${esc(m.label)}</span>
    ${extra ? `<span style="font-size:25px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:var(--soft);white-space:nowrap">${extra}</span>` : ''}</div>`;
}
export const sportColor = (deck) => SPORT_MARKS[deck.sport]?.color ?? '#1668e3';

/**
 * A Public Proof mark (seal, receipt or avatar) for this deck's sport and
 * ground, loaded by loadBrandAssets into a.proof. `tilt` in degrees.
 */
export function proofMark(a, role, size, tilt = 0) {
  const src = a.proof?.[role];
  if (!src) return '';
  return `<img src="${src}" style="display:block;width:${size}px;height:${size}px;${tilt ? `transform:rotate(${tilt}deg);` : ''}filter:drop-shadow(0 16px 26px rgba(0,0,0,${a.palette.light ? '.16' : '.45'}))">`;
}

/** The wordmark that opens every grid cover, ahead of the sport tag. */
/** The end card's mark: the detailed seal, unrotated; the full mascot when there is no seal. */
export const endMark = (a, top = 110, size = 460) => (a.proof?.seal
  ? `<div style="position:absolute;left:50%;top:${top}px;transform:translateX(-50%)">${proofMark(a, 'seal', size)}</div>`
  : a.mascot ? `<img src="${a.mascot}" style="position:absolute;left:50%;top:${top}px;height:${size + 10}px;transform:translateX(-50%);filter:drop-shadow(0 24px 40px rgba(0,0,0,${a.palette.light ? '.25' : '.6'}))">` : '');
export const brandMark = (a) => `<img src="${a.logo}" style="height:62px;display:block">`;

/** The record as big as the column allows: about 0.6em a digit, 0.4em a dash. */
function fitRecord(rec, width = 944, max = 520) {
  const s = String(rec);
  const digits = (s.match(/\d/g) || []).length;
  const dashes = s.length - digits;
  return Math.floor(Math.min(max, width / (digits * 0.6 + dashes * 0.4 - s.length * 0.04)));
}

const cap = (t) => String(t ?? '').replace(/^./, (c) => c.toUpperCase());

/**
 * The "Scoreboard" cover (grid system, Dec 2026). One hero (the record, as big
 * as it fits), then what it was on, then up to three other records as a
 * ticker, then the best call. No mascot: the mascot lives on the last slide,
 * on MAX HEAT and in the reels, so the grid stops repeating one figure.
 */
function coverSlide(deck, a, cfg) {
  const [lead, accent] = deck.headline ?? ['Called', 'it.'];
  const others = deck.stats.slice(1, 4);
  const light = a.palette.light;
  const kicker = deck.variant === 'night' ? 'Final tonight' : deck.days >= 7 ? `Last ${deck.days} days` : deck.days > 1 ? `${esc(deck.day)} · ${deck.days} days` : esc(deck.day);
  const fs = fitRecord(deck.hero.record);
  const best = (deck.rows ?? []).find((r) => r.won && r.pick && String(deck.subtitle ?? '').includes(r.pick));
  const bestText = best ? String(deck.subtitle).slice(String(deck.subtitle).indexOf('Best call')) : deck.subtitle;
  const rule = light ? 'rgba(11,27,51,.14)' : 'rgba(255,255,255,.14)';
  return page(a, cfg.field, `
  <div style="position:absolute;inset:0;background:radial-gradient(70% 40% at 20% 46%, ${light ? 'rgba(22,163,74,.10)' : 'rgba(34,197,94,.14)'}, transparent 70%)"></div>
  <div style="position:relative">
    ${sportTag(deck, a, kicker)}
    <div class="m" style="margin-top:44px;font-size:${Math.min(112, fitTitle(lead, accent))}px;line-height:.92;letter-spacing:-.045em;transform:skewX(-8deg);transform-origin:left bottom;white-space:nowrap">${esc(lead)} <span class="ht" style="filter:drop-shadow(0 8px 22px ${a.palette.itGlow})">${esc(accent)}</span></div>
    <div style="width:180px;height:8px;border-radius:9px;margin-top:26px;background:${sportColor(deck)}"></div>
    <div style="position:absolute;right:-6px;top:668px">${proofMark(a, 'receipt', 226, -7)}</div>
    <div class="m gt num" style="margin-top:${fs > 440 ? 0 : 30}px;margin-left:-12px;font-size:${fs}px;line-height:.9;letter-spacing:-.06em;white-space:nowrap;filter:drop-shadow(0 16px 40px ${a.palette.winGlow})">${esc(deck.hero.record)}</div>
    <div class="row" style="gap:12px 20px;margin-top:6px;flex-wrap:wrap;max-width:680px">
      <span class="m" style="font-size:52px;line-height:1.1;letter-spacing:-.02em">${esc(cap(deck.hero.label))}</span>
      <span class="pill num" style="font-size:26px;color:var(--green);background:${light ? 'rgba(20,83,45,.08)' : 'rgba(74,222,128,.10)'};border:1.5px solid ${light ? 'rgba(20,83,45,.2)' : 'rgba(74,222,128,.3)'}">${signed(deck.hero.units)} units</span>
    </div>
  </div>
  ${others.length ? `<div style="position:absolute;left:68px;right:68px;top:965px;border-top:2px solid ${rule};padding-top:30px;display:grid;grid-template-columns:repeat(3,1fr)">
    ${others.map((st, i) => `<div style="${i ? `border-left:2px solid ${rule};padding-left:30px;` : ''}">
      <div class="m num" style="font-size:76px;line-height:1;letter-spacing:-.04em">${esc(st.record)}</div>
      <div class="lab" style="margin-top:12px;font-size:19px;color:var(--soft)">${esc(st.label.replace(/^recommended /, ''))}</div></div>`).join('')}
  </div>` : ''}
  ${bestText ? `<div class="row" style="position:absolute;left:68px;right:68px;top:${others.length ? 1150 : 1060}px;gap:18px">${best ? bestBadges(deck, a.logos, 54) : ''}<div class="b" style="font-size:27px;line-height:1.35;color:var(--muted)">${esc(bestText)}</div></div>` : ''}
  ${foot({ ...a, logo: null }, 'Swipe for every result', true)}`);
}

function listSlide(deck, a, cfg, rows, idx, pages, extra) {
  const wins = deck.rows.filter((r) => r.won).length;
  const decided = deck.rows.filter((r) => !r.push).length;
  const title = deck.misses ? `${wins} of ${decided} cashed` : `${wins} for ${wins}`;
  return page(a, cfg.field, `${header(pages > 1 ? `Results ${idx + 1}/${pages}` : 'Every result')}
  <div class="row" style="margin-top:40px;justify-content:space-between;align-items:flex-end">
    <div class="m num" style="font-size:66px;line-height:1;letter-spacing:-.035em"><span class="gt">${title}</span></div>
    <div style="text-align:right;font-size:20px;font-weight:700;color:var(--soft);line-height:1.45">${esc(deck.day)}<br>${deck.misses ? 'Misses shown too' : 'Clean sweep'}</div>
  </div>
  <div class="card" style="margin-top:30px;padding:6px 28px">
    ${rows.map((r, i) => gameRow(r, i, a.logos, rows.length > 7)).join('')}
  </div>
  ${foot(a, extra || `${signed(deck.totalUnits)} units · one unit per pick`)}`);
}

/**
 * Slide 2, always (content plan, Dec 14 2026): the misses, before any
 * highlight. Shown at full strength, not dimmed. A clean sweep says so.
 */
function missesSlide(deck, a, cfg) {
  const missed = deck.rows.filter((r) => !r.won);
  const losses = missed.filter((r) => !r.push).length;
  const pushes = missed.length - losses;
  // Seven rows at most: the title and the note above take the room of the eighth.
  const shown = missed.slice(0, ROWS - 1);
  const more = missed.length - shown.length;
  const title = losses ? `${losses} miss${losses > 1 ? 'es' : ''}${pushes ? `, ${pushes} push${pushes > 1 ? 'es' : ''}` : ''}.` : pushes ? `No misses. ${pushes} push${pushes > 1 ? 'es' : ''}.` : 'No misses.';
  return page(a, cfg.field, `${header('The misses')}
  <div class="m" style="font-size:84px;line-height:1;letter-spacing:-.035em;margin-top:44px">${esc(title)}</div>
  <div style="font-size:30px;line-height:1.4;color:var(--muted);margin-top:22px;max-width:900px">${missed.length
    ? 'Before the highlights, the ones that did not cash. They count in every record we post, at one unit a pick.'
    : 'Every pick in these markets cashed. The full record, every market and every miss, is on the site.'}</div>
  ${shown.length ? `<div class="card" style="margin-top:36px;padding:6px 28px">${shown.map((r, i) => gameRow(r, i, a.logos, shown.length > 5, false)).join('')}</div>` : `
  <div class="card row" style="margin-top:44px;padding:40px 44px;gap:30px">${check(84)}
    <div><div class="m num" style="font-size:72px;line-height:1;letter-spacing:-.03em">${esc(deck.hero.record)}</div>
    <div class="lab" style="margin-top:10px">${esc(deck.hero.label)}</div></div></div>`}
  ${foot(a, more > 0 ? `+${more} more on the record page` : 'Swipe for every result', more <= 0)}`);
}

function spotlightSlide(deck, a, cfg, r) {
  const num = (v) => (Math.abs(v) % 1 ? Math.abs(v).toFixed(1) : String(Math.abs(v)));
  const line = (r.pick.match(/[+-]?\d+(\.\d+)?$|PK$/) || [''])[0];
  const facts = r.market === 'total'
    ? [[line, 'The line'], [String(r.total), 'Final total'], [num(r.margin), 'Points to spare']]
    : r.market === 'runline'
      ? [[line, 'The spread'], [`${r.awayScore}-${r.homeScore}`, 'Final'], [num(r.margin), 'Points to spare']]
      : [[line || 'ML', 'The price'], [`${r.awayScore}-${r.homeScore}`, 'Final'], ['W', 'Outright']];
  return page(a, cfg.field, `${header('Spotlight')}
  <div class="card" style="margin-top:44px;padding:48px 50px 46px;border:3px solid ${a.palette.frame};box-shadow:0 0 0 9px ${a.palette.frame}22, 0 30px 64px -26px rgba(0,0,0,.6)">
    <div class="row" style="gap:20px">
      ${badge(r.away, 120, a.logos)}<span class="m" style="font-size:28px;color:#a3b0c2">@</span>${badge(r.home, 120, a.logos)}
      <div style="flex:1"></div>${check(74)}
    </div>
    <div class="lab" style="margin-top:36px">Our pick</div>
    <div class="m num" style="font-size:96px;line-height:1;letter-spacing:-.035em;margin-top:12px">${esc(r.pick)}</div>
    <div style="height:1.5px;background:#edf1f6;margin:38px 0 30px"></div>
    <div class="row num" style="justify-content:space-between;align-items:flex-end">
      <div><div class="lab">${esc(r.away.name)}</div><div class="m" style="font-size:116px;line-height:1;letter-spacing:-.04em;margin-top:6px">${r.awayScore}</div></div>
      <div class="lab" style="padding-bottom:22px">Final</div>
      <div style="text-align:right"><div class="lab">${esc(r.home.name)}</div><div class="m" style="font-size:116px;line-height:1;letter-spacing:-.04em;margin-top:6px">${r.homeScore}</div></div>
    </div>
  </div>
  <div class="m" style="margin-top:50px;font-size:58px;line-height:1.08;letter-spacing:-.025em"><span class="gt">${esc(r.reason)}</span></div>
  <div style="position:absolute;left:68px;right:68px;top:1046px;display:grid;grid-template-columns:repeat(3,1fr);gap:20px">
    ${facts.map(([n, t]) => `<div class="card" style="padding:24px 20px 22px;text-align:center">
      <div class="m hc num" style="font-size:58px;line-height:1;letter-spacing:-.035em">${esc(n)}</div>
      <div class="lab" style="margin-top:12px;font-size:16px">${esc(t)}</div></div>`).join('')}
  </div>
  ${foot(a, `${r.sportLabel ?? deck.sportLabel} · ${deck.day}`)}`);
}

/**
 * One row per team: name and conference, record, then ATS (and an AP rank
 * or playoff seed only when there is one: "Unranked" four times is noise).
 */
function teamsSlide(deck, a, cfg) {
  const sheet = deck.teamSheet ?? [];
  const many = sheet.length > 3;
  const stat = (label, value, hot) => value ? `<div style="text-align:right;min-width:${hot ? 120 : 110}px"><div class="lab" style="font-size:15px">${esc(label)}</div><div class="m num${hot ? ' hc' : ''}" style="font-size:${hot ? 50 : 36}px;line-height:1;letter-spacing:-.03em;margin-top:8px">${esc(value)}</div></div>` : '';
  return page(a, cfg.field, `${header('Where they stand')}
  <div class="m" style="font-size:${many ? 54 : 60}px;line-height:1.02;letter-spacing:-.03em;margin-top:40px">The teams<br>behind the calls</div>
  <div style="margin-top:40px;display:grid;gap:20px">
    ${sheet.map((t) => `
    <div class="card row" style="height:${many ? 172 : 196}px;padding:0 36px;gap:24px">
      ${badge(t, many ? 84 : 96, a.logos)}
      <div style="flex:1;min-width:0">
        <div class="m" style="font-size:40px;line-height:1.05;letter-spacing:-.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(t.name)}</div>
        <div style="font-size:21px;color:#7a8aa1;margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc([t.standing, t.seed].filter(Boolean).join(' · '))}</div>
      </div>
      ${stat('ATS', t.ats)}
      ${t.ats && t.record ? '<div style="width:1.5px;height:64px;background:#edf1f6"></div>' : ''}
      ${stat('Record', t.record, true)}
    </div>`).join('')}
  </div>
  ${foot(a, 'ATS vs closing line · DraftKings')}`);
}

function ctaSlide(deck, a, cfg) {
  const host = deck.link.replace(/^https?:\/\//, '');
  return page(a, cfg.field, `
  <div style="position:absolute;inset:0;background:radial-gradient(70% 45% at 50% 35%, rgba(255,120,31,.22), transparent 70%)"></div>
  ${endMark(a)}
  <div style="position:absolute;left:68px;right:68px;top:620px;text-align:center">
    <div class="kick hot">${deck.variant === 'night' ? 'Tomorrow\'s board is next' : 'Today\'s board is up'}</div>
    <div class="m" style="font-size:88px;line-height:.98;letter-spacing:-.03em;margin-top:20px">Next slate.<br><span class="ht">Same receipts.</span></div>
    <div style="font-size:30px;color:var(--muted);line-height:1.4;margin-top:28px">Every ${deck.sport === 'all' ? '' : `${esc(deck.sportLabel)} `}pick posted before ${esc(cfg.start)},<br>graded in public, win or lose.</div>
    <div class="card m" style="display:inline-block;margin-top:40px;padding:24px 40px;font-size:34px">${esc(host)}</div>
    <div style="font-size:24px;color:var(--soft);margin-top:22px">Link in bio · 21+ · Please bet responsibly</div>
  </div>
  ${foot(a, 'Send this to your group chat')}`);
}

/** The slides in order, each with a name (cover, list1, spotlight1, ..., cta). */
export function slidesFor(deck, rawAssets, cfg) {
  const style = normalizeStyle(deck.style);
  const pal = palette(style.theme, style.ink);
  // A pale theme takes the navy wordmark; "none" drops the mascot from the cover and the last slide.
  const assets = { ...rawAssets, palette: pal, logo: pal.light && rawAssets.logoNavy ? rawAssets.logoNavy : rawAssets.logo, mascot: style.mascot === 'none' ? null : rawAssets.mascot, flat: style.mascot === '2d' };
  const out = [{ name: 'cover', html: coverSlide(deck, assets, cfg) }, { name: 'misses', html: missesSlide(deck, assets, cfg) }];
  const pages = Math.min(deck.variant === 'night' ? 1 : 2, Math.ceil(deck.rows.length / ROWS));
  for (let i = 0; i < pages; i++) {
    const rows = deck.rows.slice(i * ROWS, (i + 1) * ROWS);
    const left = deck.rows.length - (i + 1) * ROWS;
    const extra = i === pages - 1 && left > 0 ? `+${left} more on the record page` : null;
    out.push({ name: `list${i + 1}`, html: listSlide(deck, assets, cfg, rows, i, pages, extra) });
  }
  // The same-night post is the short version: one spotlight, no team sheet.
  deck.spotlights.slice(0, deck.variant === 'night' ? 1 : 2).forEach((r, i) => out.push({ name: `spotlight${i + 1}`, html: spotlightSlide(deck, assets, cfg, r) }));
  if ((deck.teamSheet ?? []).length && deck.variant !== 'night') out.push({ name: 'teams', html: teamsSlide(deck, assets, cfg) });
  out.push({ name: 'cta', html: ctaSlide(deck, assets, cfg) });
  return out;
}

export { pickXSlides };
