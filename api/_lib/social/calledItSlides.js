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
import { normalizeStyle, palette, pickXSlides } from '../../../src/features/social/calledItStyle.js';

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
.s { position: relative; width: 1080px; height: 1350px; padding: 64px 68px; overflow: hidden;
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
.card { border-radius: 30px; background: #fff; color: #0b1b33; box-shadow: 0 24px 60px -24px rgba(0,0,0,${p.light ? '.35' : '.75'});${p.light ? ' border: 2px solid rgba(11,27,51,.08);' : ''} }
.lab { font-size: 20px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: #6b7b93; }
.foot { position:absolute; left:68px; right:68px; bottom:48px; display:flex; align-items:center; justify-content:space-between; font-size: 22px; color:var(--soft); }
.foot img { height: 50px; }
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
  <div class="m" style="font-size:54px;line-height:1;letter-spacing:-.02em">${esc(lead)} <span class="ht">${esc(accent)}</span></div>
  <span class="chip">${esc(right)}</span></div><div class="line" style="width:300px;margin-top:14px"></div>`;
}

// Manrope's Latin subset has no arrow glyph, so the arrow is drawn.
const arrow = '<svg width="26" height="18" viewBox="0 0 26 18" style="margin-left:10px;vertical-align:-2px"><path d="M1 9h22M15 2l8 7-8 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
export const foot = (a, right, withArrow = false) => `<div class="foot"><span class="row" style="gap:18px"><img src="${a.logo}">${a.league ? `<span style="width:2px;height:40px;background:var(--soft);opacity:.5"></span><img src="${a.league}" style="height:52px">` : ''}</span><span>${esc(right)}${withArrow ? arrow : ''}</span></div>`;

export function page(a, fieldKind, body) {
  const p = a.palette;
  return `<!doctype html><html><head><meta charset="utf-8"><style>${css(a, p)}</style></head><body><div class="s">${field(fieldKind, p.lines)}<div class="grain"></div>${body}</div></body></html>`;
}

function fitHero(rec) {
  const n = rec.length;
  return n <= 3 ? 240 : n <= 4 ? 210 : n <= 5 ? 180 : 150;
}

function gameRow(r, i, logos, compact) {
  const h = compact ? 104 : 116;
  const right = r.market === 'total'
    ? `<span style="font-size:19px;color:#6b7b93;text-align:right;line-height:1.15">Final total<br><b class="m" style="font-size:30px;color:#0b1b33">${r.total ?? ''}</b></span>`
    : `<span style="font-size:19px;color:#6b7b93;text-align:right;line-height:1.15">Final<br><b class="m" style="font-size:28px;color:#0b1b33">${r.awayScore ?? ''}-${r.homeScore ?? ''}</b></span>`;
  return `<div class="row" style="gap:14px;height:${h}px;${i ? 'border-top:2px solid #eef2f7;' : ''}${r.won ? '' : 'opacity:.5'}">
  ${badge(r.away, 54, logos)}<span style="font-size:18px;color:#94a3b8;font-weight:800">@</span>${badge(r.home, 54, logos)}
  <div style="flex:1;margin-left:8px;min-width:0"><div class="m" style="font-size:30px;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.pick)}</div>
    <div style="font-size:19px;color:#6b7b93;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.away.name)} ${r.awayScore ?? ''}, ${esc(r.home.name)} ${r.homeScore ?? ''}</div></div>
  ${right}
  ${r.won ? check(46) : r.push ? push(46) : cross(46)}</div>`;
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
function bestBadges(deck, logos) {
  const best = (deck.rows ?? []).find((r) => r.won && r.pick && String(deck.subtitle ?? '').includes(r.pick));
  const teams = namedTeams(best);
  if (!teams.length) return '';
  return `<div class="row" style="gap:${teams.length > 1 ? -14 : 0}px;flex-shrink:0">${teams.map((t, i) => `<span style="${i ? 'margin-left:-16px' : ''}">${badge(t, 76, logos)}</span>`).join('')}</div>`;
}

function coverSlide(deck, a, cfg) {
  const [lead, accent] = deck.headline ?? ['Called', 'it.'];
  const others = deck.stats.slice(1, 4);
  const heroSub = deck.hero.id === 'top' ? 'our highest-confidence tier' : `${deck.hero.units > 0 ? '+' : ''}${deck.hero.units.toFixed(1)} units`;
  const heroLine2 = deck.hero.id === 'top' ? `${deck.hero.units > 0 ? '+' : ''}${deck.hero.units.toFixed(1)} units · ${heroSub}` : heroSub;
  return page(a, cfg.field, `
  <div style="position:absolute;inset:0;background:radial-gradient(60% 40% at 72% 40%, rgba(255,120,31,.22), transparent 70%)"></div>
  <div style="position:relative">
    <div class="kick row" style="gap:16px">${a.league ? `<img src="${a.league}" style="height:58px;width:58px;filter:drop-shadow(0 4px 10px rgba(0,0,0,.25))">` : ''}<span><span class="cold">${esc(deck.sportLabel)} · ${esc(deck.day)}</span> <span class="hot">· ${deck.variant === 'night' ? 'Final tonight' : deck.days === 7 ? "The week's receipts" : deck.days > 1 ? `${deck.days} days of receipts` : 'The receipts'}</span></span></div>
    <div class="m" style="margin-top:18px;font-size:${fitTitle(lead, accent)}px;line-height:.9;letter-spacing:-.04em;transform:skewX(-8deg);white-space:nowrap">${esc(lead)} <span class="ht" style="filter:drop-shadow(0 8px 22px ${a.palette.itGlow})">${esc(accent)}</span></div>
    <div class="line" style="width:460px;margin-top:22px"></div>
    ${deck.subtitle ? `<div class="row" style="margin-top:22px;width:${a.mascot ? 600 : 944}px;gap:18px;align-items:center">${bestBadges(deck, a.logos)}<div class="m" style="flex:1;min-width:0;font-size:30px;line-height:1.3;color:var(--muted)">${esc(deck.subtitle)}</div></div>` : ''}
  </div>
  ${a.mascot ? `<img src="${a.mascot}" style="position:absolute;right:${a.flat ? 40 : 10}px;top:${a.flat ? 330 : 300}px;height:${a.flat ? 440 : 500}px;transform:rotate(6deg);filter:drop-shadow(0 24px 40px rgba(0,0,0,${a.palette.light ? '.25' : '.6'}))">` : ''}
  <div style="position:absolute;left:68px;top:${deck.subtitle ? 470 : 380}px;width:600px">
    <div class="m gt" style="font-size:${fitHero(deck.hero.record)}px;line-height:.82;letter-spacing:-.05em;filter:drop-shadow(0 14px 40px ${a.palette.winGlow})">${esc(deck.hero.record)}</div>
    <div class="m" style="font-size:46px;line-height:1.05;margin-top:20px">on ${esc(deck.sportLabel)} ${esc(deck.hero.label)}</div>
    <div class="m" style="font-size:30px;color:var(--green);margin-top:10px">${esc(heroLine2)}</div>
  </div>
  ${others.length ? `<div style="position:absolute;left:68px;right:68px;top:850px;display:grid;grid-template-columns:repeat(${others.length},1fr);gap:18px">
    ${others.map((st) => `
      <div class="card" style="padding:26px 22px;text-align:center">
        <div class="m hc" style="font-size:72px;line-height:1;letter-spacing:-.03em">${esc(st.record)}</div>
        <div class="m" style="font-size:24px;margin-top:12px;text-transform:capitalize">${esc(st.label)}</div>
        <div style="font-size:19px;color:#6b7b93;margin-top:6px">${st.units > 0 ? '+' : ''}${st.units.toFixed(1)} units</div></div>`).join('')}
  </div>` : ''}
  <div style="position:absolute;left:68px;right:68px;top:1140px;font-size:24px;color:var(--muted);line-height:1.45">${deck.days === 7 ? 'Seven days of picks. ' : deck.days > 1 ? `${deck.days} days of picks. ` : ''}Every pick posted before ${esc(cfg.start)} and graded after the ${esc(cfg.end)}.</div>
  ${foot(a, 'Swipe for every result', true)}`);
}

function listSlide(deck, a, cfg, rows, idx, pages, extra) {
  const wins = deck.rows.filter((r) => r.won).length;
  const decided = deck.rows.filter((r) => !r.push).length;
  const title = deck.misses ? `${wins} of ${decided}<br>cashed` : `${wins} for ${wins}`;
  return page(a, cfg.field, `${header(pages > 1 ? `Results ${idx + 1}/${pages}` : 'Every result')}
  <div class="row" style="margin-top:34px;justify-content:space-between;align-items:flex-end">
    <div class="h1"><span class="gt">${title}</span></div>
    <div style="text-align:right;font-size:22px;color:var(--soft);line-height:1.4">${esc(deck.day)}<br>${deck.misses ? 'Misses shown too' : 'Clean sweep'}</div>
  </div>
  <div class="card" style="margin-top:28px;padding:4px 26px">
    ${rows.map((r, i) => gameRow(r, i, a.logos, rows.length > 7)).join('')}
  </div>
  ${foot(a, extra || `${deck.totalUnits > 0 ? '+' : ''}${deck.totalUnits.toFixed(1)} units · one unit per pick`)}`);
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
  <div class="card" style="margin-top:46px;padding:40px 44px;border:4px solid ${a.palette.frame};box-shadow:0 0 0 8px ${a.palette.frame}2e, 0 24px 60px -24px rgba(0,0,0,.75)">
    <div class="row" style="gap:22px">
      ${badge(r.away, 112, a.logos)}<span class="m" style="font-size:30px;color:#94a3b8">@</span>${badge(r.home, 112, a.logos)}
      <div style="flex:1"></div>${check(78)}
    </div>
    <div class="lab" style="margin-top:34px">Our pick</div>
    <div class="m" style="font-size:78px;line-height:1;letter-spacing:-.02em;margin-top:10px">${esc(r.pick)}</div>
    <div style="height:2px;background:#eef2f7;margin:30px 0"></div>
    <div class="row" style="justify-content:space-between;align-items:flex-end">
      <div>
        <div class="lab">${esc(r.away.name)}</div><div class="m" style="font-size:96px;line-height:1">${r.awayScore}</div>
      </div>
      <div class="m" style="font-size:40px;color:#94a3b8;padding-bottom:18px">–</div>
      <div style="text-align:right">
        <div class="lab">${esc(r.home.name)}</div><div class="m" style="font-size:96px;line-height:1">${r.homeScore}</div>
      </div>
    </div>
  </div>
  <div class="m" style="margin-top:44px;font-size:52px;line-height:1.1"><span class="gt">${esc(r.reason)}</span></div>
  <div style="position:absolute;left:68px;right:68px;top:1000px;display:grid;grid-template-columns:repeat(3,1fr);gap:18px">
    ${facts.map(([n, t]) => `<div class="card" style="padding:24px 20px;text-align:center">
      <div class="m hc" style="font-size:60px;line-height:1;letter-spacing:-.03em">${esc(n)}</div>
      <div class="lab" style="margin-top:12px">${esc(t)}</div></div>`).join('')}
  </div>
  ${foot(a, `${deck.sportLabel} · ${deck.day}`)}`);
}

function teamsSlide(deck, a, cfg) {
  const sheet = deck.teamSheet ?? [];
  const many = sheet.length > 3;
  const h = many ? 212 : 250;
  const fact = (label, value) => value ? `<div style="min-width:0"><div class="lab">${esc(label)}</div><div class="m" style="font-size:30px;margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(value)}</div></div>` : '';
  return page(a, cfg.field, `${header('Where they stand')}
  <div class="m" style="font-size:${many ? 44 : 58}px;line-height:1.02;letter-spacing:-.02em;margin-top:${many ? 26 : 34}px">The teams${many ? ' ' : '<br>'}behind the calls</div>
  <div style="margin-top:${many ? 22 : 30}px;display:grid;gap:${many ? 14 : 18}px">
    ${sheet.map((t) => `
    <div class="card" style="height:${h}px;padding:${many ? '18px 30px' : '26px 34px'};display:flex;flex-direction:column;justify-content:center;gap:${many ? 12 : 18}px">
      <div class="row" style="gap:22px">${badge(t, many ? 70 : 84, a.logos)}
        <div style="flex:1;min-width:0"><div class="m" style="font-size:40px;line-height:1.05;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(t.name)}</div>
        ${t.standing ? `<div style="font-size:23px;color:#6b7b93;margin-top:4px">${esc(t.standing)}</div>` : ''}</div>
        ${t.record ? `<div style="text-align:right"><div class="lab">Record</div><div class="m hc" style="font-size:56px;line-height:1">${esc(t.record)}</div></div>` : ''}
      </div>
      ${t.seed || t.ats || cfg.key === 'ncaam' ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;border-top:2px solid #eef2f7;padding-top:${many ? 12 : 16}px">
        ${fact(cfg.key === 'ncaam' ? 'AP poll' : 'Playoff seed', t.seed || (cfg.key === 'ncaam' ? 'Unranked' : null))}
        ${fact('Against the spread', t.ats)}
      </div>` : ''}
    </div>`).join('')}
  </div>
  ${foot(a, 'ATS vs closing line · DraftKings')}`);
}

function ctaSlide(deck, a, cfg) {
  const host = deck.link.replace(/^https?:\/\//, '');
  return page(a, cfg.field, `
  <div style="position:absolute;inset:0;background:radial-gradient(70% 45% at 50% 35%, rgba(255,120,31,.22), transparent 70%)"></div>
  ${a.mascot ? `<img src="${a.mascot}" style="position:absolute;left:50%;top:110px;height:470px;transform:translateX(-50%);filter:drop-shadow(0 24px 40px rgba(0,0,0,${a.palette.light ? '.25' : '.6'}))">` : ''}
  <div style="position:absolute;left:68px;right:68px;top:620px;text-align:center">
    <div class="kick hot">${deck.variant === 'night' ? 'Tomorrow\'s board is next' : 'Today\'s board is up'}</div>
    <div class="m" style="font-size:88px;line-height:.98;letter-spacing:-.03em;margin-top:20px">Next slate.<br><span class="ht">Same receipts.</span></div>
    <div style="font-size:30px;color:var(--muted);line-height:1.4;margin-top:28px">Every ${esc(deck.sportLabel)} pick posted before ${esc(cfg.start)},<br>graded in public, win or lose.</div>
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
  const out = [{ name: 'cover', html: coverSlide(deck, assets, cfg) }];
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
