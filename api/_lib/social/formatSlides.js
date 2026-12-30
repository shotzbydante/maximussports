/**
 * Slides (1080 x 1350) for the tease and the explainers, in the same look as
 * the "Called It" recaps (calledItSlides.js): theme colours from deck.style,
 * Manrope, white cards, the wordmark footer. Built for Instagram first: one
 * idea a slide, large type, a reason to swipe on the cover.
 */
import { normalizeStyle, palette } from '../../../src/features/social/calledItStyle.js';
import { SPORT_MARKS } from '../../../src/features/social/calledItStyle.js';
import { badge, check, endMark, proofMark, esc, fitTitle, foot, header, page, sportTag, slidesFor as calledItSlides } from './calledItSlides.js';

const pct = (v) => `${(Number(v) * 100).toFixed(1)}%`;
const american = (n) => (Number(n) > 0 ? `+${Number(n)}` : `${Number(n)}`);

function assetsFor(deck, raw) {
  const style = normalizeStyle(deck.style);
  const pal = palette(style.theme, style.ink);
  return { ...raw, palette: pal, logo: pal.light && raw.logoNavy ? raw.logoNavy : raw.logo, mascot: style.mascot === 'none' ? null : raw.mascot, flat: style.mascot === '2d', logoWhite: raw.logo };
}


// ── Tease ──────────────────────────────────────────────────────────────────

/** Font size that keeps a call like "William & Mary +1.5" on one line in its card. */
const fitCall = (text, max, width = 560, min = 36) => Math.max(min, Math.min(max, Math.floor(width / (String(text).length * 0.56))));

/** Conviction as three bars and its label: Top Play fills all three, Lean one. */
function meter(c, scale = 1) {
  const bar = (on, i) => `<span style="display:inline-block;width:${Math.round(18 * scale)}px;height:${Math.round((22 + i * 12) * scale)}px;border-radius:5px;background:${on ? 'linear-gradient(180deg, #ffc24a, #ff781f 55%, #ef3321)' : '#e2e8f0'}"></span>`;
  return `<div style="text-align:right;flex-shrink:0">
    <div class="row" style="gap:${Math.round(6 * scale)}px;justify-content:flex-end;align-items:flex-end">${[0, 1, 2].map((i) => bar(i < c.bars, i)).join('')}</div>
    <div class="m" style="font-size:${Math.round(28 * scale)}px;margin-top:8px;color:#0b1b33">${esc(c.label)}</div>
    <div style="font-size:${Math.round(19 * scale)}px;color:#6b7b93;margin-top:2px">${esc(c.word)}</div></div>`;
}

function teaseCalls(deck, a, cfg) {
  const card = (c) => c.call ? `
    <div class="card" style="padding:32px 38px;${c.teased ? `border:4px solid ${a.palette.frame};box-shadow:0 0 0 8px ${a.palette.frame}2e` : ''}">
      <div class="row" style="justify-content:space-between"><div class="lab">${esc(c.marketName)}</div>${c.teased ? '<div class="lab hc">The locked play</div>' : ''}</div>
      <div class="row" style="justify-content:space-between;align-items:center;gap:24px;margin-top:12px">
        <div style="min-width:0">
          <div class="m ${c.teased ? 'hc' : ''}" style="font-size:${fitCall(c.call, 72, 600)}px;line-height:1.02;letter-spacing:-.02em;white-space:nowrap;${c.teased ? '' : 'color:#0b1b33'}">${esc(c.call)}</div>
          ${c.winChance ? `<div style="font-size:26px;color:#6b7b93;margin-top:12px">Win chance ${(c.winChance * 100).toFixed(1)}%${c.implied ? ` · price implies ${(c.implied * 100).toFixed(1)}%` : ''}</div>` : ''}
        </div>
        ${meter(c, 1.15)}
      </div>
    </div>` : `
    <div class="card" style="padding:32px 38px;opacity:.85">
      <div class="lab">${esc(c.marketName)}</div>
      <div class="m" style="font-size:52px;line-height:1.05;margin-top:12px;color:#94a3b8">No call</div>
      <div style="font-size:26px;color:#6b7b93;margin-top:10px">Nothing here clears our bar today, so we pass.</div>
    </div>`;
  return page(a, cfg.field, `${header('Our read', ['Locked', 'in.'])}
  <div class="m" style="font-size:64px;line-height:1.02;letter-spacing:-.02em;margin-top:40px">Our call on<br><span class="gt">both markets.</span></div>
  <div class="row" style="gap:16px;margin-top:26px">
    ${badge(deck.away, 68, a.logos)}<span class="m" style="font-size:22px;color:var(--soft)">@</span>${badge(deck.home, 68, a.logos)}
    <div style="min-width:0;margin-left:8px"><div class="m" style="font-size:32px;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(deck.away.name)} at ${esc(deck.home.name)}</div>
    <div style="font-size:23px;color:var(--muted);margin-top:4px">${esc(deck.tipEt)}</div></div>
  </div>
  <div style="margin-top:30px;display:grid;gap:20px">${deck.calls.map(card).join('')}</div>
  <div style="position:absolute;left:68px;right:68px;top:1160px;font-size:24px;color:var(--muted);line-height:1.45">Conviction: Top Play is our highest, then Recommended, then Lean. A lean is tracked and graded, but it is not a recommendation.</div>
  ${foot(a, 'Swipe for why it made the cut', true)}`);
}

/** A team logo on a white disc, large, for the face-off panels. */
function disc(team, size, logos) {
  const src = team.logo && logos[team.logo];
  const inner = src
    ? `<img src="${src}" style="width:${Math.round(size * 0.72)}px;height:${Math.round(size * 0.72)}px;object-fit:contain">`
    : `<span class="m" style="font-size:${Math.round(size * 0.26)}px;color:${esc(team.color)}">${esc(team.abbr || team.name.slice(0, 3))}</span>`;
  return `<span class="badge" style="width:${size}px;height:${size}px;background:#fff;box-shadow:0 0 0 10px rgba(255,255,255,.22), 0 30px 60px -20px rgba(0,0,0,.55)">${inner}</span>`;
}

/**
 * The "Face-off" cover (grid system, Dec 2026): the two teams' colours split
 * the top of the tile, their logos face each other, and the call sits below
 * in the biggest type on the slide. Team colours change every day, so two
 * teases never look alike, while the layout says "tonight's play" at a glance.
 */
function teaseCover(deck, a, cfg) {
  const light = a.palette.light;
  const c = deck.conviction;
  const kick = `${esc(deck.when)} · ${esc(deck.tipEt)}`;
  const call = deck.call ?? 'On the board';
  return page(a, cfg.field, `
  <div style="position:absolute;left:0;top:0;width:1080px;height:760px;-webkit-mask-image:linear-gradient(180deg,#000 58%,transparent 100%);mask-image:linear-gradient(180deg,#000 58%,transparent 100%)">
    <div style="position:absolute;inset:0;background:${esc(deck.away.color)};clip-path:polygon(0 0,620px 0,460px 760px,0 760px)"></div>
    <div style="position:absolute;inset:0;background:${esc(deck.home.color)};clip-path:polygon(620px 0,1080px 0,1080px 760px,460px 760px)"></div>
    <div style="position:absolute;inset:0;background:linear-gradient(180deg, rgba(5,12,26,.55) 0%, rgba(5,12,26,.06) 32%, rgba(5,12,26,0) 100%)"></div>
    <div style="position:absolute;inset:0;background:repeating-linear-gradient(115deg, rgba(255,255,255,.05) 0 2px, transparent 2px 12px)"></div>
  </div>
  <div style="position:relative;color:#fff">${sportTag(deck, { ...a, logo: a.logoWhite ?? a.logo }, `<span style="color:#fff;opacity:.92">${kick}</span>`)}</div>
  <div style="position:absolute;right:74px;top:1000px">${proofMark(a, 'avatar', 150)}</div>
  <div style="position:absolute;left:110px;top:236px">${disc(deck.away, 280, a.logos)}</div>
  <div style="position:absolute;right:110px;top:236px">${disc(deck.home, 280, a.logos)}</div>
  <div class="m" style="position:absolute;left:490px;top:326px;width:100px;height:100px;border-radius:50%;background:#0b1b33;color:#fff;display:flex;align-items:center;justify-content:center;font-size:30px;letter-spacing:.06em;box-shadow:0 0 0 6px rgba(255,255,255,.85)">AT</div>
  <div style="position:absolute;left:68px;right:68px;top:690px">
    <div class="row" style="justify-content:space-between;align-items:flex-end;gap:20px">
      <div class="m" style="font-size:96px;line-height:.92;letter-spacing:-.045em;transform:skewX(-8deg);transform-origin:left bottom;white-space:nowrap">Locked <span class="ht" style="filter:drop-shadow(0 8px 22px ${a.palette.itGlow})">in.</span></div>
    </div>
    <div class="b" style="font-size:31px;margin-top:22px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(deck.away.name)} at ${esc(deck.home.name)}</div>
    <div class="lab" style="margin-top:44px;color:var(--soft)">Our call · ${esc(deck.marketWord)}${deck.topPlay ? ' · Top Play' : ''}</div>
    <div class="m ${light ? 'ht' : 'hc'} num" style="font-size:${fitCall(call, 150, a.proof?.avatar ? 740 : 944)}px;line-height:1;letter-spacing:-.035em;margin-top:10px;white-space:nowrap">${esc(call)}</div>
    ${c ? `<div class="row" style="gap:18px;margin-top:26px">
      <div class="row" style="gap:6px;align-items:flex-end">${[0, 1, 2].map((i) => `<span style="display:inline-block;width:16px;height:${20 + i * 11}px;border-radius:4px;background:${i < c.bars ? 'linear-gradient(180deg,#ffc24a,#ff781f 55%,#ef3321)' : light ? 'rgba(11,27,51,.14)' : 'rgba(255,255,255,.18)'}"></span>`).join('')}</div>
      <span class="m" style="font-size:30px">${esc(c.label)}</span>
      ${deck.winChance ? `<span style="font-size:28px;color:var(--muted)">· ${(deck.winChance * 100).toFixed(1)}% win chance</span>` : ''}</div>`
    : deck.second ? `<div class="m" style="font-size:40px;margin-top:22px;color:var(--muted)">+ ${esc(deck.second)}</div>` : ''}
  </div>
  ${foot({ ...a, logo: null }, 'Swipe for our read on both markets', true)}`);
}

/**
 * Our win chance beside what the price implies, and the time and price it
 * locked at (content plan, Dec 14 2026). No "beats fair value": the engines
 * pick the most likely outcome, so the fair price is close to the market's.
 */
function teaseWhy(deck, a, cfg) {
  // The tested record when the engine gave one, else its read: why this spot is a pick at all.
  const rs = deck.reasons ?? [];
  const why = rs[rs.length - 1] ?? null;
  const facts = [
    [pct(deck.winChance), 'Our win chance'],
    [pct(deck.breakEven), deck.price != null ? `What ${american(deck.price)} implies` : 'What the price implies'],
  ];
  return page(a, cfg.field, `${header('Win chance vs price', ['Locked', 'in.'])}
  <div class="m" style="font-size:64px;line-height:1.02;letter-spacing:-.02em;margin-top:40px">${esc(deck.call)}:<br><span class="gt">our number vs the market's.</span></div>
  <div class="row" style="gap:16px;margin-top:26px">
    ${badge(deck.away, 68, a.logos)}<span class="m" style="font-size:22px;color:var(--soft)">@</span>${badge(deck.home, 68, a.logos)}
    <div style="min-width:0;margin-left:8px"><div class="m" style="font-size:32px;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(deck.away.name)} at ${esc(deck.home.name)}</div>
    <div style="font-size:23px;color:var(--muted);margin-top:4px">${esc(deck.tipEt)}${deck.conviction ? ` · ${esc(deck.conviction.label)}` : ''}</div></div>
  </div>
  <div style="margin-top:26px;display:grid;gap:16px">
    ${facts.map(([n, t], i) => `<div class="card row" style="padding:${why ? 20 : 30}px 36px;justify-content:space-between">
      <div class="m" style="font-size:34px;line-height:1.15;max-width:520px">${esc(t)}</div>
      <div class="m ${i === 0 ? 'hc' : ''}" style="font-size:84px;line-height:1;letter-spacing:-.03em;${i === 0 ? '' : 'color:#0b1b33'}">${esc(n)}</div></div>`).join('')}
    <div class="card row" style="padding:26px 36px;justify-content:space-between">
      <div><div class="lab">Locked at</div><div class="m" style="font-size:56px;line-height:1.1">${esc(deck.lockedPt)}</div></div>
      ${deck.price != null ? `<div style="text-align:right"><div class="lab">Price</div><div class="m hc" style="font-size:56px;line-height:1.1">${esc(american(deck.price))}</div></div>` : ''}</div>
    ${why ? `<div class="glass row" style="padding:18px 26px;gap:16px;align-items:flex-start"><span class="m hot" style="font-size:26px;line-height:1.3">→</span><span style="font-size:${why.length > 120 ? 21 : 24}px;line-height:1.36">${esc(why)}</span></div>` : ''}
  </div>
  <div style="position:absolute;left:68px;right:68px;top:1160px;font-size:24px;color:var(--muted);line-height:1.45">A win chance is not a promise: this one loses ${esc(pct(1 - deck.winChance))} of the time. Graded in public either way.</div>
  ${foot(a, 'Swipe for the board', true)}`);
}

function teaseCta(deck, a, cfg) {
  const host = deck.link.replace(/^https?:\/\//, '');
  const p = deck.proof;
  return page(a, cfg.field, `
  <div style="position:absolute;inset:0;background:radial-gradient(70% 45% at 50% 35%, rgba(255,120,31,.22), transparent 70%)"></div>
  ${endMark(a, p ? 70 : 90, p ? 320 : 460)}
  <div style="position:absolute;left:68px;right:68px;top:${p ? 440 : 620}px;text-align:center">
    <div class="kick hot">The best price and the book</div>
    <div class="m" style="font-size:88px;line-height:.98;letter-spacing:-.03em;margin-top:20px">On the<br><span class="ht">board.</span></div>
    ${p ? `<div class="card" style="display:inline-block;margin-top:34px;padding:22px 38px;text-align:center">
      <div class="lab">${esc(p.label)} · ${esc(p.span)}</div>
      <div class="m hc" style="font-size:84px;line-height:1.05;letter-spacing:-.03em">${esc(p.record)}</div>
      <div style="font-size:22px;color:#6b7b93">${p.units > 0 ? '+' : ''}${p.units.toFixed(1)} units · graded in public</div></div>` : ''}
    <div style="font-size:30px;color:var(--muted);line-height:1.4;margin-top:30px">Locked before ${esc(cfg.start)}.<br>Graded tomorrow, win or lose.</div>
    <div class="card m" style="display:inline-block;margin-top:32px;padding:24px 40px;font-size:34px">${esc(host)}</div>
    <div style="font-size:24px;color:var(--soft);margin-top:22px">Link in bio · 21+ · Please bet responsibly</div>
  </div>
  ${foot(a, 'Send this to your group chat')}`);
}

// ── Explainer ──────────────────────────────────────────────────────────────

function explainerCover(deck, a, cfg) {
  const [lead, accent] = deck.headline;
  return page(a, cfg.field, `
  <div style="position:absolute;inset:0;background:radial-gradient(60% 40% at 72% 40%, rgba(255,120,31,.22), transparent 70%)"></div>
  <div style="position:relative">
    <div class="kick"><span class="cold">Maximus Sports</span> <span class="hot">· ${esc(deck.kicker)}</span></div>
    <div class="m" style="margin-top:22px;font-size:${Math.min(150, fitTitle(lead, '') + 30)}px;line-height:.95;letter-spacing:-.04em;transform:skewX(-8deg)">${esc(lead)}<br><span class="ht" style="filter:drop-shadow(0 8px 22px ${a.palette.itGlow})">${esc(accent)}</span></div>
    <div class="line" style="width:460px;margin-top:30px"></div>
    <div class="m" style="margin-top:28px;width:${a.mascot ? 620 : 944}px;font-size:44px;line-height:1.2">${esc(deck.subtitle)}</div>
  </div>
  ${a.mascot ? `<img src="${a.mascot}" style="position:absolute;right:${a.flat ? 40 : 10}px;top:560px;height:${a.flat ? 560 : 640}px;transform:rotate(6deg);filter:drop-shadow(0 24px 40px rgba(0,0,0,${a.palette.light ? '.25' : '.6'}))">` : ''}
  <div class="card" style="position:absolute;left:68px;top:800px;width:430px;padding:30px 34px">
    <div class="m hc" style="font-size:120px;line-height:1;letter-spacing:-.04em">${deck.pages.length}</div>
    <div class="m" style="font-size:32px;line-height:1.2;margin-top:8px">things to know,<br>in under a minute</div></div>
  ${foot(a, 'Swipe to read', true)}`);
}

function explainerPage(deck, a, cfg, p, i) {
  const [n, label] = p.stat ?? [];
  return page(a, cfg.field, `${header(`${i + 1} of ${deck.pages.length}`, deck.headline)}
  <div class="m hc" style="font-size:190px;line-height:1;letter-spacing:-.04em;margin-top:90px">${String(i + 1).padStart(2, '0')}</div>
  <div class="m" style="font-size:88px;line-height:1.02;letter-spacing:-.03em;margin-top:22px">${esc(p.h)}</div>
  <div style="font-size:46px;line-height:1.4;color:var(--muted);margin-top:38px">${esc(p.body)}</div>
  ${n ? `<div class="card row" style="margin-top:64px;padding:34px 40px;gap:30px">
    <div class="m hc" style="font-size:96px;line-height:1;letter-spacing:-.03em;white-space:nowrap">${esc(n)}</div>
    <div class="m" style="font-size:36px;line-height:1.2">${esc(label)}</div></div>` : ''}
  ${foot(a, i + 1 < deck.pages.length ? 'Keep swiping' : 'One more', true)}`);
}

function explainerCta(deck, a, cfg) {
  const host = deck.link.replace(/^https?:\/\//, '');
  return page(a, cfg.field, `
  <div style="position:absolute;inset:0;background:radial-gradient(70% 45% at 50% 35%, rgba(255,120,31,.22), transparent 70%)"></div>
  ${endMark(a)}
  <div style="position:absolute;left:68px;right:68px;top:620px;text-align:center">
    <div class="kick hot">See it for yourself</div>
    <div class="m" style="font-size:88px;line-height:.98;letter-spacing:-.03em;margin-top:20px">Every pick.<br><span class="ht">Every result.</span></div>
    <div style="font-size:30px;color:var(--muted);line-height:1.4;margin-top:28px">Locked before the start,<br>graded in public, win or lose.</div>
    <div class="card m" style="display:inline-block;margin-top:40px;padding:24px 40px;font-size:34px">${esc(host)}</div>
    <div style="font-size:24px;color:var(--soft);margin-top:22px">Link in bio · 21+ · Please bet responsibly</div>
  </div>
  ${foot(a, 'Save this one for later')}`);
}

// ── Beat the Close ─────────────────────────────────────────────────────────

const ptsText = (v) => { const a = Math.abs(v); return `${v > 0 ? '+' : v < 0 ? '-' : ''}${a % 1 ? a.toFixed(1) : a}`; };
const tagFor = (sport) => SPORT_MARKS[sport] ?? { label: sport, color: '#1668e3', ink: '#fff' };
const miniTag = (sport) => {
  const m = tagFor(sport);
  return `<span style="display:inline-block;padding:4px 12px;border-radius:8px;background:${m.color};color:${m.ink};font-size:16px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;white-space:nowrap">${esc(m.label)}</span>`;
};

function closeCover(deck, a, cfg) {
  const { all, bySport } = deck.stats;
  const light = a.palette.light;
  const rule = light ? 'rgba(11,27,51,.14)' : 'rgba(255,255,255,.14)';
  const big = `${all.beat} of ${all.n}`;
  const fs = Math.min(250, Math.floor(944 / (big.length * 0.58)));
  return page(a, cfg.field, `
  <div style="position:absolute;inset:0;background:radial-gradient(70% 40% at 20% 46%, ${light ? 'rgba(22,163,74,.10)' : 'rgba(34,197,94,.14)'}, transparent 70%)"></div>
  <div style="position:relative">
    <div class="row" style="gap:22px">${a.logo ? `<img src="${a.logo}" style="height:62px;display:block"><span style="width:2px;height:46px;background:currentColor;opacity:.25"></span>` : ''}
      <span style="font-size:25px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:var(--soft);white-space:nowrap">Weekly · ${esc(deck.day)}</span></div>
    <div class="m" style="margin-top:44px;font-size:112px;line-height:.92;letter-spacing:-.045em;transform:skewX(-8deg);transform-origin:left bottom;white-space:nowrap">Beat the <span class="ht" style="filter:drop-shadow(0 8px 22px ${a.palette.itGlow})">close.</span></div>
    <div style="width:180px;height:8px;border-radius:9px;margin-top:26px;background:linear-gradient(90deg,#ff781f,#ef3321)"></div>
    <div class="m gt num" style="margin-top:30px;margin-left:-8px;font-size:${fs}px;line-height:.9;letter-spacing:-.05em;white-space:nowrap;filter:drop-shadow(0 16px 40px ${a.palette.winGlow})">${esc(big)}</div>
    <div class="m" style="font-size:46px;line-height:1.15;letter-spacing:-.02em;margin-top:14px;max-width:900px">recommended picks beat the closing line</div>
    <div class="row" style="gap:16px;margin-top:22px">
      <span class="pill num" style="font-size:28px;color:var(--green);background:${light ? 'rgba(20,83,45,.08)' : 'rgba(74,222,128,.10)'};border:1.5px solid ${light ? 'rgba(20,83,45,.2)' : 'rgba(74,222,128,.3)'}">${esc(ptsText(all.avg))} pts a pick, on average</span>
    </div>
  </div>
  ${deck.stats.byMarket.length ? `<div class="row" style="position:absolute;left:68px;right:68px;top:770px;gap:18px">
    ${deck.stats.byMarket.map((x) => `<div class="glass" style="flex:1;padding:22px 28px">
      <div class="lab" style="color:var(--soft)">${esc(x.label)}</div>
      <div class="row" style="justify-content:space-between;align-items:baseline;margin-top:8px"><span class="m num" style="font-size:52px;letter-spacing:-.03em">${x.beat} of ${x.n}</span><span class="m num" style="font-size:28px;color:var(--green)">${esc(ptsText(x.avg))} pts</span></div></div>`).join('')}
  </div>` : ''}
  ${bySport.length > 1 ? `<div style="position:absolute;left:68px;right:68px;top:1010px;border-top:2px solid ${rule};padding-top:30px;display:grid;grid-template-columns:repeat(${Math.min(3, bySport.length)},1fr)">
    ${bySport.slice(0, 3).map((x, i) => `<div style="${i ? `border-left:2px solid ${rule};padding-left:30px;` : ''}">
      <div class="m num" style="font-size:72px;line-height:1;letter-spacing:-.04em">${x.beat}/${x.n}</div>
      <div style="margin-top:14px">${miniTag(x.sport)}</div></div>`).join('')}
  </div>` : ''}
  ${foot({ ...a, logo: null }, 'Swipe: what it means', true)}`);
}

function closeWhat(deck, a, cfg) {
  const ex = deck.best[0];
  const steps = [
    ['01', 'We lock early.', 'Every pick is saved with its line, price and time, before the game starts.'],
    ['02', 'The market closes.', 'By tip-off or kickoff the line has moved. Where it ends up is the closing line, the market\'s final word.'],
    ['03', 'Better number = ahead.', 'If our locked number is better than the close, we got the price before the market did.'],
  ];
  return page(a, cfg.field, `${header('In plain English', deck.headline)}
  <div class="m" style="font-size:66px;line-height:1.02;letter-spacing:-.025em;margin-top:40px">What beating<br><span class="gt">the close means.</span></div>
  <div style="margin-top:34px;display:grid;gap:16px">
    ${steps.map(([n, h, b]) => `<div class="card row" style="padding:26px 34px;gap:28px;align-items:flex-start">
      <div class="m hc" style="font-size:56px;line-height:1;letter-spacing:-.03em">${n}</div>
      <div><div class="m" style="font-size:36px;line-height:1.1">${esc(h)}</div><div style="font-size:25px;line-height:1.4;color:#6b7b93;margin-top:8px">${esc(b)}</div></div></div>`).join('')}
  </div>
  ${ex ? `<div class="glass" style="margin-top:22px;padding:24px 32px;font-size:28px;line-height:1.4"><b class="m">This week:</b> we locked ${esc(ex.pick)}. It closed ${esc(ex.closed)}, <span class="m" style="color:var(--green)">${esc(ptsText(ex.clv))} pts</span> better.</div>` : ''}
  ${foot(a, 'Swipe for the best of the week', true)}`);
}

function closeRow(r, i) {
  const good = r.clv > 0;
  return `<div class="row" style="gap:18px;height:118px;${i ? 'border-top:1.5px solid #edf1f6;' : ''}">
    <div style="flex:1;min-width:0">
      <div class="row" style="gap:12px">${miniTag(r.sport)}<span class="m" style="font-size:30px;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.pick)}</span></div>
      <div style="font-size:20px;color:#7a8aa1;margin-top:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.away.name)} at ${esc(r.home.name)} · locked ${esc(r.locked)}, closed ${esc(r.closed)}</div>
    </div>
    <div class="m num" style="font-size:50px;line-height:1;letter-spacing:-.03em;color:${good ? '#15803d' : '#94a3b8'};min-width:120px;text-align:right">${esc(ptsText(r.clv))}</div></div>`;
}

function closeList(deck, a, cfg, rows, kind) {
  const { all } = deck.stats;
  const best = kind === 'beat';
  const title = best ? 'Best of the week' : all.worse ? `${all.worse} closed worse` : 'None closed worse';
  const sub = best ? 'Points better than the closing line, recommended spreads and totals.'
    : all.worse ? `The ones where the market closed on a better number than ours${all.same ? `. ${all.same} more closed right where we locked` : ''}.`
      : `Every recommended pick beat the close or matched it${all.same ? ` (${all.same} closed right where we locked)` : ''}.`;
  return page(a, cfg.field, `${header(best ? 'Beat the close' : 'Shown too', deck.headline)}
  <div class="m" style="font-size:72px;line-height:1;letter-spacing:-.03em;margin-top:44px">${best ? `<span class="gt">${esc(title)}</span>` : esc(title)}</div>
  <div style="font-size:27px;line-height:1.4;color:var(--muted);margin-top:18px;max-width:900px">${esc(sub)}</div>
  ${rows.length ? `<div class="card" style="margin-top:32px;padding:6px 30px">${rows.map(closeRow).join('')}</div>` : ''}
  ${foot(a, best ? 'Swipe for the ones that closed worse' : 'Points vs the closing consensus', true)}`);
}

function closeCta(deck, a, cfg) {
  const host = deck.link.replace(/^https?:\/\//, '');
  return page(a, cfg.field, `
  <div style="position:absolute;inset:0;background:radial-gradient(70% 45% at 50% 35%, rgba(255,120,31,.22), transparent 70%)"></div>
  ${endMark(a)}
  <div style="position:absolute;left:68px;right:68px;top:620px;text-align:center">
    <div class="kick hot">Every pick, every close</div>
    <div class="m" style="font-size:88px;line-height:.98;letter-spacing:-.03em;margin-top:20px">Locked early.<br><span class="ht">Graded in public.</span></div>
    <div style="font-size:30px;color:var(--muted);line-height:1.4;margin-top:28px">Beating the close is not a win by itself.<br>Every result is on the record, win or lose.</div>
    <div class="card m" style="display:inline-block;margin-top:40px;padding:24px 40px;font-size:34px">${esc(host)}</div>
    <div style="font-size:24px;color:var(--soft);margin-top:22px">Link in bio · 21+ · Please bet responsibly</div>
  </div>
  ${foot(a, 'Save this for next week')}`);
}


// ── The Top 5 (daily board) ────────────────────────────────────────────────

/** Three small bars for a row's conviction, in the heat gradient. */
const bars = (c, light, onCard = true) => `<span class="row" style="gap:5px;align-items:flex-end">${[0, 1, 2].map((i) => `<span style="display:inline-block;width:12px;height:${16 + i * 9}px;border-radius:3px;background:${i < c.bars ? 'linear-gradient(180deg,#ffc24a,#ff781f 55%,#ef3321)' : onCard ? '#e2e8f0' : light ? 'rgba(11,27,51,.14)' : 'rgba(255,255,255,.18)'}"></span>`).join('')}</span>`;

/**
 * The cover, readable at thumbnail size: the name of the board, the No. 1
 * call as the biggest type, the record line, then the other calls as a
 * short ranked list so the slide works alone in the feed.
 */
function boardCover(deck, a, cfg) {
  const light = a.palette.light;
  const t = deck.top;
  const rule = light ? 'rgba(11,27,51,.14)' : 'rgba(255,255,255,.14)';
  const p = deck.proof;
  const rest = deck.rows.slice(1);
  return page(a, cfg.field, `
  <div style="position:absolute;inset:0;background:radial-gradient(70% 40% at 80% 30%, rgba(255,120,31,.20), transparent 70%)"></div>
  <div style="position:relative">
    <div class="row" style="gap:22px">${a.logo ? `<img src="${a.logo}" style="height:62px;display:block"><span style="width:2px;height:46px;background:currentColor;opacity:.25"></span>` : ''}
      <span style="font-size:25px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:var(--soft);white-space:nowrap">Today's board · ${esc(deck.day)}</span></div>
    <div class="m" style="margin-top:40px;font-size:128px;line-height:.92;letter-spacing:-.045em;transform:skewX(-8deg);transform-origin:left bottom;white-space:nowrap">${esc(deck.headline[0])} <span class="ht" style="filter:drop-shadow(0 8px 22px ${a.palette.itGlow})">${esc(deck.headline[1])}</span></div>
    <div style="width:180px;height:8px;border-radius:9px;margin-top:24px;background:linear-gradient(90deg,#ff781f,#ef3321)"></div>
  </div>
  <div class="card" style="position:absolute;left:68px;right:68px;top:400px;padding:30px 36px 32px;border:4px solid ${a.palette.frame};box-shadow:0 0 0 8px ${a.palette.frame}2e, 0 30px 64px -26px rgba(0,0,0,.6)">
    <div class="row" style="justify-content:space-between">
      <div class="row" style="gap:14px"><span class="m hc" style="font-size:40px;line-height:1;letter-spacing:-.02em">No. 1</span>${miniTag(t.sport)}<span class="lab">${esc(t.conviction.label)}</span></div>
      ${bars(t.conviction, light)}
    </div>
    <div class="row" style="gap:22px;margin-top:22px">
      <div class="row" style="flex-shrink:0">${badge(t.away, 104, a.logos)}<span style="margin-left:-18px">${badge(t.home, 104, a.logos)}</span></div>
      <div style="min-width:0;flex:1">
        <div class="m hc num" style="font-size:${fitCall(t.call, 96, 640)}px;line-height:1;letter-spacing:-.035em;white-space:nowrap">${esc(t.call)}</div>
        <div style="font-size:25px;color:#6b7b93;margin-top:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(t.away.name)} at ${esc(t.home.name)} · ${esc(t.tipEt)}</div>
      </div>
    </div>
    ${t.winChance ? `<div class="row" style="gap:14px;margin-top:20px;padding-top:18px;border-top:1.5px solid #edf1f6"><span class="m num" style="font-size:34px;color:#0b1b33">${(t.winChance * 100).toFixed(1)}%</span><span style="font-size:24px;color:#6b7b93">our win chance · locked before the start</span></div>` : ''}
  </div>
  <div style="position:absolute;left:68px;right:68px;top:${t.winChance ? 790 : 720}px">
    ${rest.map((r, i) => `<div class="row" style="gap:18px;height:${rest.length > 3 ? 76 : 86}px;${i ? `border-top:2px solid ${rule};` : ''}">
      <span class="m num" style="font-size:38px;width:44px;color:var(--soft)">${r.rank}</span>
      <span class="m" style="flex:1;min-width:0;font-size:${fitCall(r.call, 42, 560)}px;letter-spacing:-.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.call)}${r.market === 'total' && r.away.abbr && r.home.abbr ? ` <span style="font-size:24px;font-weight:700;letter-spacing:.02em;color:var(--soft)">${esc(r.away.abbr)} @ ${esc(r.home.abbr)}</span>` : ''}</span>
      ${miniTag(r.sport)}</div>`).join('')}
  </div>
  ${p ? `<div class="row" style="position:absolute;left:68px;right:68px;top:1140px;gap:16px">
    <span class="pill num" style="font-size:28px;color:var(--green);background:${light ? 'rgba(20,83,45,.08)' : 'rgba(74,222,128,.10)'};border:1.5px solid ${light ? 'rgba(20,83,45,.2)' : 'rgba(74,222,128,.3)'}">${esc(p.record)} on ${esc(p.label)} · ${esc(p.span)}</span></div>` : ''}
  ${foot({ ...a, logo: null, league: null }, 'Swipe for the full board', true)}`);
}

function boardRow(r, i, n) {
  const h = n > 4 ? 158 : n > 3 ? 190 : 230;
  return `<div class="row" style="gap:20px;height:${h}px;${i ? 'border-top:1.5px solid #edf1f6;' : ''}">
    <div class="m ${i ? '' : 'hc'} num" style="font-size:64px;line-height:1;letter-spacing:-.04em;width:62px;${i ? 'color:#c3cddb' : ''}">${r.rank}</div>
    <div class="row" style="flex-shrink:0">${badge(r.away, 68, r.logos)}<span style="margin-left:-12px">${badge(r.home, 68, r.logos)}</span></div>
    <div style="flex:1;min-width:0">
      <div class="m num" style="font-size:${fitCall(r.call, 44, 430)}px;line-height:1.05;letter-spacing:-.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.call)}</div>
      <div style="font-size:20px;color:#7a8aa1;margin-top:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.away.name)} at ${esc(r.home.name)}</div>
      <div class="row" style="gap:10px;margin-top:10px">${miniTag(r.sport)}<span style="font-size:19px;font-weight:700;color:#6b7b93">${esc(r.tipEt)}</span></div>
    </div>
    <div style="text-align:right;flex-shrink:0;min-width:150px">
      <div class="row" style="justify-content:flex-end">${bars(r.conviction, false)}</div>
      <div class="m" style="font-size:21px;margin-top:8px;color:#0b1b33">${esc(r.conviction.label)}</div>
      ${r.winChance ? `<div class="num" style="font-size:19px;color:#6b7b93;margin-top:2px">${(r.winChance * 100).toFixed(1)}% win chance</div>` : ''}
    </div></div>`;
}

function boardList(deck, a, cfg) {
  const n = deck.rows.length;
  return page(a, cfg.field, `${header('Ranked', deck.headline)}
  <div class="m" style="font-size:66px;line-height:1.02;letter-spacing:-.025em;margin-top:40px">Today's board,<br><span class="gt">best first.</span></div>
  <div class="card" style="margin-top:30px;padding:6px 30px">${deck.rows.map((r, i) => boardRow({ ...r, logos: a.logos }, i, n)).join('')}</div>
  <div style="position:absolute;left:68px;right:68px;top:1172px;font-size:22px;color:var(--muted);line-height:1.4">Ranked by conviction, then by our win chance. Recommended picks only.</div>
  ${foot(a, 'Swipe for why No. 1 is No. 1', true)}`);
}

function boardTop(deck, a, cfg) {
  const t = deck.top;
  const why = (t.reasons ?? []).slice(0, 3);
  return page(a, cfg.field, `${header('No. 1', deck.headline)}
  <div class="m" style="font-size:64px;line-height:1.02;letter-spacing:-.02em;margin-top:40px">Why it leads<br><span class="gt">the board.</span></div>
  <div class="card" style="margin-top:28px;padding:32px 38px;border:4px solid ${a.palette.frame};box-shadow:0 0 0 8px ${a.palette.frame}2e">
    <div class="row" style="gap:18px">
      ${badge(t.away, 84, a.logos)}<span class="m" style="font-size:22px;color:#a3b0c2">@</span>${badge(t.home, 84, a.logos)}
      <div style="min-width:0;margin-left:6px"><div class="m" style="font-size:30px;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(t.away.name)} at ${esc(t.home.name)}</div>
      <div style="font-size:22px;color:#6b7b93;margin-top:4px">${esc(t.tipEt)} · ${esc(t.sportLabel)}</div></div>
    </div>
    <div class="row" style="justify-content:space-between;align-items:center;gap:24px;margin-top:22px">
      <div class="m hc num" style="font-size:${fitCall(t.call, 84, 560)}px;line-height:1;letter-spacing:-.03em;white-space:nowrap">${esc(t.call)}</div>
      ${meter(t.conviction, 1.05)}
    </div>
  </div>
  <div style="margin-top:20px;display:grid;gap:14px">
    ${why.map((w) => `<div class="glass row" style="padding:20px 28px;gap:18px;align-items:flex-start"><span class="m hot" style="font-size:28px;line-height:1.3">→</span><span style="font-size:${w.length > 110 ? 23 : 26}px;line-height:1.38">${esc(w)}</span></div>`).join('')}
    ${t.winChance || t.lockedPt ? `<div class="card row" style="padding:22px 34px;justify-content:space-between">
      ${t.winChance ? `<div><div class="lab">Our win chance</div><div class="m hc num" style="font-size:54px;line-height:1.1">${(t.winChance * 100).toFixed(1)}%</div></div>` : ''}
      ${t.lockedPt ? `<div style="text-align:right"><div class="lab">Locked</div><div class="m" style="font-size:40px;line-height:1.2">${esc(t.lockedPt)}</div></div>` : ''}</div>` : ''}
  </div>
  ${foot(a, t.winChance ? `It loses ${(100 - t.winChance * 100).toFixed(1)}% of the time. Graded either way.` : 'Graded in public either way', true)}`);
}

function boardCta(deck, a, cfg) {
  const host = deck.link.replace(/^https?:\/\//, '');
  const p = deck.proof;
  return page(a, cfg.field, `
  <div style="position:absolute;inset:0;background:radial-gradient(70% 45% at 50% 35%, rgba(255,120,31,.22), transparent 70%)"></div>
  ${endMark(a, p ? 70 : 90, p ? 320 : 460)}
  <div style="position:absolute;left:68px;right:68px;top:${p ? 440 : 620}px;text-align:center">
    <div class="kick hot">Every game, every market</div>
    <div class="m" style="font-size:88px;line-height:.98;letter-spacing:-.03em;margin-top:20px">The full<br><span class="ht">board.</span></div>
    ${p ? `<div class="card" style="display:inline-block;margin-top:34px;padding:22px 38px;text-align:center">
      <div class="lab">${esc(p.label)} · ${esc(p.span)}</div>
      <div class="m hc" style="font-size:84px;line-height:1.05;letter-spacing:-.03em">${esc(p.record)}</div>
      <div style="font-size:22px;color:#6b7b93">${p.units > 0 ? '+' : ''}${p.units.toFixed(1)} units · graded in public</div></div>` : ''}
    <div style="font-size:30px;color:var(--muted);line-height:1.4;margin-top:30px">Locked before the start.<br>Graded tomorrow, win or lose.</div>
    <div class="card m" style="display:inline-block;margin-top:32px;padding:24px 40px;font-size:34px">${esc(host)}</div>
    <div style="font-size:24px;color:var(--soft);margin-top:22px">Link in bio · 21+ · Please bet responsibly</div>
  </div>
  ${foot(a, 'Send this to your group chat')}`);
}

// ── Game preview (marquee game) ────────────────────────────────────────────

const rule = (a) => (a.palette.light ? 'rgba(11,27,51,.14)' : 'rgba(255,255,255,.14)');
const callTag = (c) => (c.lean ? 'Lean' : c.conviction.label);
const matchupLine = (deck, a, size = 68) => `<div class="row" style="gap:16px;margin-top:26px">
    ${badge(deck.away, size, a.logos)}<span class="m" style="font-size:22px;color:var(--soft)">@</span>${badge(deck.home, size, a.logos)}
    <div style="min-width:0;margin-left:8px"><div class="m" style="font-size:32px;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(deck.away.name)} at ${esc(deck.home.name)}</div>
    <div style="font-size:23px;color:var(--muted);margin-top:4px">${esc(deck.slot)} · ${esc(deck.tipEt)}${deck.network ? ` · ${esc(deck.network)}` : ''}</div></div>
  </div>`;

/**
 * The Face-off cover, as on the tease: team colours split the top, logos
 * face each other, and our calls on the spread and the total are the
 * biggest type on the slide, each with its conviction beside it.
 */
function previewCover(deck, a, cfg) {
  const light = a.palette.light;
  const kick = `${esc(deck.when)} · ${esc(deck.tipEt)}`;
  const two = deck.calls.length > 1;
  const row = (c, i) => `<div class="row" style="justify-content:space-between;align-items:flex-end;gap:20px;${i ? `margin-top:18px;padding-top:18px;border-top:2px solid ${rule(a)}` : ''}">
      <div style="min-width:0">
        <div class="lab" style="color:var(--soft)">${esc(c.marketName)}</div>
        <div class="m ${light ? 'ht' : 'hc'} num" style="font-size:${fitCall(c.call, two ? 104 : 140, 640)}px;line-height:1;letter-spacing:-.035em;margin-top:6px;white-space:nowrap">${esc(c.call)}</div>
      </div>
      <div style="text-align:right;flex-shrink:0;padding-bottom:6px">${bars(c.conviction, light, false)}<div class="m" style="font-size:26px;margin-top:8px">${esc(callTag(c))}</div></div>
    </div>`;
  return page(a, cfg.field, `
  <div style="position:absolute;left:0;top:0;width:1080px;height:700px;-webkit-mask-image:linear-gradient(180deg,#000 58%,transparent 100%);mask-image:linear-gradient(180deg,#000 58%,transparent 100%)">
    <div style="position:absolute;inset:0;background:${esc(deck.away.color)};clip-path:polygon(0 0,620px 0,460px 700px,0 700px)"></div>
    <div style="position:absolute;inset:0;background:${esc(deck.home.color)};clip-path:polygon(620px 0,1080px 0,1080px 700px,460px 700px)"></div>
    <div style="position:absolute;inset:0;background:linear-gradient(180deg, rgba(5,12,26,.55) 0%, rgba(5,12,26,.06) 32%, rgba(5,12,26,0) 100%)"></div>
    <div style="position:absolute;inset:0;background:repeating-linear-gradient(115deg, rgba(255,255,255,.05) 0 2px, transparent 2px 12px)"></div>
  </div>
  <div style="position:relative;color:#fff">${sportTag(deck, { ...a, logo: a.logoWhite ?? a.logo }, `<span style="color:#fff;opacity:.92">${kick}</span>`)}</div>
  <div style="position:absolute;left:120px;top:214px;text-align:center;width:260px">${disc(deck.away, 260, a.logos)}${deck.away.record ? `<div class="m num" style="font-size:30px;color:#fff;margin-top:22px;text-shadow:0 2px 10px rgba(0,0,0,.5)">${esc(deck.away.record)}</div>` : ''}</div>
  <div style="position:absolute;right:120px;top:214px;text-align:center;width:260px">${disc(deck.home, 260, a.logos)}${deck.home.record ? `<div class="m num" style="font-size:30px;color:#fff;margin-top:22px;text-shadow:0 2px 10px rgba(0,0,0,.5)">${esc(deck.home.record)}</div>` : ''}</div>
  <div class="m" style="position:absolute;left:490px;top:294px;width:100px;height:100px;border-radius:50%;background:#0b1b33;color:#fff;display:flex;align-items:center;justify-content:center;font-size:30px;letter-spacing:.06em;box-shadow:0 0 0 6px rgba(255,255,255,.85)">AT</div>
  <div style="position:absolute;left:68px;right:68px;top:640px">
    <div class="m" style="font-size:${Math.min(96, fitCall(`${deck.away.name} at ${deck.home.name}`, 96, 1000))}px;line-height:.95;letter-spacing:-.04em;transform:skewX(-8deg);transform-origin:left bottom;white-space:nowrap">${esc(deck.away.name)} <span style="opacity:.55">at</span> <span class="ht" style="filter:drop-shadow(0 8px 22px ${a.palette.itGlow})">${esc(deck.home.name)}.</span></div>
    <div class="b" style="font-size:29px;margin-top:20px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(deck.slot)}${deck.network ? ` · ${esc(deck.network)}` : ''} · the full breakdown</div>
    <div style="width:180px;height:8px;border-radius:9px;margin-top:24px;background:linear-gradient(90deg,#ff781f,#ef3321)"></div>
    <div style="margin-top:30px">${deck.calls.map(row).join('')}</div>
  </div>
  ${foot({ ...a, logo: null }, 'Swipe for the numbers behind it', true)}`);
}

/** Our projection beside the market: the score we expect, then each market's number against the line. */
function previewNumbers(deck, a, cfg) {
  const p = deck.projection;
  const side = (t, pts) => `<div style="flex:1;text-align:center"><div class="row" style="justify-content:center;gap:14px">${badge(t, 60, a.logos)}<span class="m" style="font-size:30px">${esc(t.name)}</span></div>
      <div class="m hc num" style="font-size:112px;line-height:1;letter-spacing:-.04em;margin-top:10px">${esc(pts)}</div></div>`;
  const card = (c) => `<div class="card" style="padding:24px 34px">
      <div class="row" style="justify-content:space-between"><div class="lab">${esc(c.marketName)}</div><div class="row" style="gap:12px">${bars(c.conviction, false)}<span class="lab" style="color:#0b1b33">${esc(callTag(c))}</span></div></div>
      <div class="row" style="justify-content:space-between;align-items:flex-end;gap:20px;margin-top:10px">
        <div class="m ${c.lean ? '' : 'hc'} num" style="font-size:${fitCall(c.call, 64, 430)}px;line-height:1;letter-spacing:-.03em;white-space:nowrap">${esc(c.call)}</div>
        <div style="text-align:right;font-size:24px;line-height:1.35;color:#6b7b93;white-space:nowrap">${c.ours ? `We make it <b style="color:#0b1b33">${esc(c.ours)}</b><br>` : ''}${c.line ? `The line is <b style="color:#0b1b33">${esc(c.line)}</b>` : ''}</div>
      </div>${c.recommended && c.why ? `<div style="font-size:22px;line-height:1.35;color:#6b7b93;margin-top:12px;padding-top:12px;border-top:1.5px solid #edf1f6">Why: <b style="color:#0b1b33">${esc(c.why)}</b></div>` : ''}</div>`;
  const e = (deck.early ?? [])[0];
  const early = e ? `<div class="glass row" style="margin-top:16px;padding:16px 26px;gap:14px;justify-content:space-between"><span style="font-size:23px;line-height:1.3"><b>Early pick</b> at the opening number: <b>${esc(e.call)}</b></span><span class="lab" style="flex-shrink:0">${esc(e.state === 'gone' ? 'Number gone' : e.state === 'better' ? 'Better now' : 'Still open')}</span></div>` : '';
  return page(a, cfg.field, `${header('Our numbers', deck.headline)}
  <div class="m" style="font-size:64px;line-height:1.02;letter-spacing:-.02em;margin-top:40px">Our projection<br><span class="gt">against the market.</span></div>
  ${p ? `<div class="card" style="margin-top:28px;padding:26px 30px 28px">
    <div class="lab" style="text-align:center">The score we project</div>
    <div class="row" style="margin-top:14px">${side(deck.away, p.away)}<span class="m" style="font-size:40px;color:#a3b0c2">–</span>${side(deck.home, p.home)}</div>
    ${deck.winner ? `<div style="text-align:center;font-size:24px;color:#6b7b93;margin-top:14px;padding-top:14px;border-top:1.5px solid #edf1f6">Most likely winner: <b style="color:#0b1b33">${esc(deck.winner.team.name)}, ${pct(deck.winner.prob)}</b></div>` : ''}
  </div>` : matchupLine(deck, a)}
  <div style="margin-top:18px;display:grid;gap:16px">${deck.calls.map(card).join('')}</div>${early}
  <div style="position:absolute;left:68px;right:68px;top:1150px;font-size:23px;color:var(--muted);line-height:1.42">${deck.calls.some((c) => c.lean) ? 'A lean is the side our projection points to. Against the closing line that has been a coin flip, so it is tracked and graded, not a recommended pick.' : 'Top Play is our highest conviction, then Recommended. Every call is locked before kickoff and graded in public.'}</div>
  ${foot(a, 'Swipe: winning vs covering', true)}`);
}

/** Straight-up record beside the record against the spread, team by team. */
function previewRecords(deck, a, cfg) {
  const dot = (ch) => `<span class="m" style="display:inline-flex;width:44px;height:44px;border-radius:50%;align-items:center;justify-content:center;font-size:20px;background:${ch === 'W' ? '#15803d' : ch === 'P' ? '#94a3b8' : '#e2e8f0'};color:${ch === 'L' ? '#64748b' : '#fff'}">${esc(ch)}</span>`;
  const card = (r) => `<div class="card" style="padding:28px 36px">
      <div class="row" style="gap:16px">${badge(r.team, 72, a.logos)}<div class="m" style="font-size:38px;letter-spacing:-.02em">${esc(r.team.full ?? r.team.name)}</div></div>
      <div class="row" style="margin-top:20px;gap:24px">
        <div style="flex:1"><div class="lab">Wins and losses</div><div class="m num" style="font-size:84px;line-height:1.05;letter-spacing:-.04em">${esc(r.su ?? '')}</div></div>
        <div style="flex:1;border-left:1.5px solid #edf1f6;padding-left:24px"><div class="lab">Against the spread</div><div class="m hc num" style="font-size:84px;line-height:1.05;letter-spacing:-.04em">${esc(r.ats ?? '')}</div></div>
      </div>
      <div class="row" style="justify-content:space-between;margin-top:16px;padding-top:16px;border-top:1.5px solid #edf1f6">
        ${r.last5 ? `<div class="row" style="gap:10px"><span style="font-size:22px;color:#6b7b93;margin-right:6px">Last 5 vs spread</span>${[...r.last5].map(dot).join('')}</div>` : '<span></span>'}
        ${r.avgCover != null ? `<div style="font-size:22px;color:#6b7b93">Beats the line by <b class="num" style="color:#0b1b33">${r.avgCover > 0 ? '+' : ''}${r.avgCover.toFixed(1)}</b> a game</div>` : ''}
      </div></div>`;
  return page(a, cfg.field, `${header('Records', deck.headline)}
  <div class="m" style="font-size:64px;line-height:1.02;letter-spacing:-.02em;margin-top:40px">Winning games<br><span class="gt">vs covering spreads.</span></div>
  <div style="font-size:26px;line-height:1.4;color:var(--muted);margin-top:16px">A team can win and still not cover. Both records, this season.</div>
  <div style="margin-top:26px;display:grid;gap:20px">${deck.records.map(card).join('')}</div>
  ${foot(a, 'Swipe for the matchups', true)}`);
}

/** Unit grades: offense against the defense it meets, each way. */
function previewUnits(deck, a, cfg) {
  const rank = (n) => (n ? `<span style="font-size:19px;color:#7a8aa1;font-weight:700"> #${n}</span>` : '');
  const bar = (grade, right) => `<div style="height:12px;border-radius:9px;background:#e8edf4;overflow:hidden;margin-top:8px"><div style="height:100%;width:${Math.max(4, Math.min(100, grade))}%;border-radius:9px;${right ? 'margin-left:auto;' : ''}background:${grade >= 65 ? 'linear-gradient(90deg,#ffc24a,#ff781f)' : grade >= 45 ? '#94a3b8' : '#cbd5e1'}"></div></div>`;
  const line = (r, i) => `<div class="row" style="gap:22px;padding:12px 0;${i ? 'border-top:1.5px solid #edf1f6;' : ''}">
      <div style="flex:1"><div class="row" style="justify-content:space-between"><span style="font-size:23px;color:#52637d">${esc(r.offLabel)}</span><span class="m num" style="font-size:32px">${r.offGrade}${rank(r.offRank)}</span></div>${bar(r.offGrade, false)}</div>
      <span class="m" style="font-size:18px;color:#a3b0c2">VS</span>
      <div style="flex:1"><div class="row" style="justify-content:space-between"><span class="m num" style="font-size:32px">${r.defGrade}${rank(r.defRank)}</span><span style="font-size:23px;color:#52637d">${esc(r.defLabel)}</span></div>${bar(r.defGrade, true)}</div>
    </div>`;
  const card = (d) => `<div class="card" style="padding:22px 34px 12px">
      <div class="row" style="justify-content:space-between"><div class="row" style="gap:12px">${badge(d.off, 46, a.logos)}<span class="m" style="font-size:27px">${esc(d.off.name)} offense</span></div><div class="row" style="gap:12px"><span class="m" style="font-size:27px">${esc(d.def.name)} defense</span>${badge(d.def, 46, a.logos)}</div></div>
      <div style="margin-top:6px">${d.rows.map(line).join('')}</div></div>`;
  const m = deck.mismatch;
  return page(a, cfg.field, `${header('Unit grades', deck.headline)}
  <div class="m" style="font-size:64px;line-height:1.02;letter-spacing:-.02em;margin-top:40px">Where it <span class="gt">gets decided.</span></div>
  <div style="font-size:24px;line-height:1.4;color:var(--muted);margin-top:14px">Grades out of 100 from this season's play-by-play, with league rank.</div>
  <div style="margin-top:22px;display:grid;gap:16px">${deck.drives.map(card).join('')}</div>
  ${m ? `<div class="glass" style="margin-top:16px;padding:20px 28px;font-size:25px;line-height:1.4"><b class="m hot">Biggest mismatch:</b> ${esc(m.def)} ${esc(m.defLabel.toLowerCase())} (${m.defGrade}) against ${esc(m.off)} ${esc(m.offLabel.toLowerCase())} (${m.offGrade}).</div>` : ''}
  ${foot(a, 'Swipe for position groups', true)}`);
}

/** Roster talent by position group, the biggest edges first, and the quarterbacks. */
function previewTalent(deck, a, cfg) {
  const t = deck.talent;
  const q = deck.context.quarterbacks;
  const row = (r, i) => `<div class="row" style="gap:18px;height:104px;${i ? 'border-top:1.5px solid #edf1f6;' : ''}">
      <div style="flex:1;min-width:0">
        <div class="m" style="font-size:28px;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.off)} ${esc(r.offense)} <span style="color:#a3b0c2;font-size:20px">vs</span> ${esc(r.def)} ${esc(r.defense)}</div>
        <div class="num" style="font-size:20px;color:#7a8aa1;margin-top:6px">${esc(r.offGrade)} against ${esc(r.defGrade)}</div>
      </div>
      <div style="text-align:right;flex-shrink:0">${r.favours ? `<div class="m" style="font-size:26px;color:#c2410c">${esc(r.favours)}</div><div class="num" style="font-size:19px;color:#7a8aa1">by ${Math.abs(r.edge).toFixed(1)}</div>` : '<div class="m" style="font-size:24px;color:#94a3b8">Even</div>'}</div>
    </div>`;
  return page(a, cfg.field, `${header('Position groups', deck.headline)}
  <div class="m" style="font-size:64px;line-height:1.02;letter-spacing:-.02em;margin-top:40px">Position groups,<br><span class="gt">head to head.</span></div>
  ${q.away && q.home ? `<div class="glass row" style="margin-top:24px;padding:20px 28px;justify-content:space-between;gap:20px">
    <div class="row" style="gap:14px;min-width:0">${badge(deck.away, 54, a.logos)}<div style="min-width:0"><div class="lab" style="color:var(--soft)">Quarterback</div><div class="m" style="font-size:30px;white-space:nowrap">${esc(q.away.name)}</div>${q.away.inFor ? `<div style="font-size:19px;color:var(--muted)">in for ${esc(q.away.inFor)}</div>` : ''}</div></div>
    <div class="row" style="gap:14px;min-width:0;text-align:right"><div style="min-width:0"><div class="lab" style="color:var(--soft)">Quarterback</div><div class="m" style="font-size:30px;white-space:nowrap">${esc(q.home.name)}</div>${q.home.inFor ? `<div style="font-size:19px;color:var(--muted)">in for ${esc(q.home.inFor)}</div>` : ''}</div>${badge(deck.home, 54, a.logos)}</div></div>` : ''}
  ${t ? `<div class="card" style="margin-top:18px;padding:6px 32px">${t.rows.slice(0, q.away && q.home ? 5 : 6).map(row).join('')}</div>
  <div style="position:absolute;left:68px;right:68px;top:1150px;font-size:23px;color:var(--muted);line-height:1.42">${t.overall ? `Roster talent overall: ${esc(deck.away.name)} ${esc(t.overall.away)}, ${esc(deck.home.name)} ${esc(t.overall.home)}, out of 100. ` : ''}Talent is context: it has not been tested against the line.</div>` : ''}
  ${foot(a, 'Swipe for conditions', true)}`);
}

/** Where it is played, who is out, and the situations worth knowing. */
function previewContext(deck, a, cfg) {
  const c = deck.context;
  const inj = (t, i) => (i ? `<div style="flex:1"><div class="row" style="gap:12px">${badge(t, 46, a.logos)}<span class="m" style="font-size:26px">${esc(t.name)}</span></div>
      <div class="row" style="gap:26px;margin-top:12px"><div><span class="m num" style="font-size:52px;letter-spacing:-.03em">${i.out}</span><div class="lab" style="font-size:17px">Out</div></div><div><span class="m num" style="font-size:52px;letter-spacing:-.03em;color:#94a3b8">${i.questionable}</span><div class="lab" style="font-size:17px">In doubt</div></div><div><span class="m num" style="font-size:52px;letter-spacing:-.03em;color:#cbd5e1">${i.ir}</span><div class="lab" style="font-size:17px">On IR</div></div></div></div>` : '');
  const notes = c.notes.slice(0, c.injuries.away && c.injuries.home ? 2 : 3).map((n) => (n.length > 230 ? `${n.slice(0, n.lastIndexOf('. ', 230) + 1 || 227)}` : n));
  return page(a, cfg.field, `${header('Conditions', deck.headline)}
  <div class="m" style="font-size:64px;line-height:1.02;letter-spacing:-.02em;margin-top:40px">Conditions<br><span class="gt">and context.</span></div>
  <div style="margin-top:28px;display:grid;gap:16px">
    ${c.indoor ? `<div class="card row" style="padding:26px 34px;justify-content:space-between;gap:24px">
      <div style="min-width:0"><div class="lab">Indoors</div><div class="m" style="font-size:${fitCall(c.venue ?? c.label ?? '', 44, 560)}px;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.venue ?? c.label ?? 'Venue to be confirmed')}</div></div>
      <div style="text-align:right;flex-shrink:0"><div class="lab">Weather</div><div class="m" style="font-size:36px;line-height:1.2;color:#94a3b8">No factor</div></div>
    </div>` : `<div class="card" style="padding:26px 34px">
      <div class="row" style="justify-content:space-between"><div class="lab">Outdoors</div><div class="lab">Forecast at kickoff</div></div>
      <div class="row" style="justify-content:space-between;gap:24px;margin-top:6px;align-items:baseline">
        <div class="m" style="min-width:0;font-size:${fitCall(c.venue ?? c.label ?? '', 40, 500, 28)}px;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.venue ?? c.label ?? 'Venue to be confirmed')}</div>
        <div class="m hc" style="flex-shrink:0;font-size:36px;line-height:1.2;white-space:nowrap">${esc(c.weather ?? 'Pending')}</div></div>
    </div>`}
    ${c.injuries.away && c.injuries.home ? `<div class="card" style="padding:24px 34px"><div class="lab">Injury report</div><div class="row" style="gap:30px;margin-top:14px;align-items:flex-start">${inj(deck.away, c.injuries.away)}${inj(deck.home, c.injuries.home)}</div></div>` : ''}
    ${notes.map((n) => `<div class="glass row" style="padding:20px 28px;gap:18px;align-items:flex-start"><span class="m hot" style="font-size:26px;line-height:1.35">+</span><span style="font-size:${n.length > 130 ? 22 : 25}px;line-height:1.4">${esc(n)}</span></div>`).join('')}
    ${deck.locked || deck.books ? `<div class="card row" style="padding:24px 34px;justify-content:space-between;gap:24px">
      ${deck.locked ? `<div><div class="lab">Our calls locked</div><div class="m" style="font-size:40px;line-height:1.2">${esc(deck.locked)}</div></div>` : '<span></span>'}
      ${deck.books ? `<div style="text-align:right"><div class="lab">The line</div><div class="m" style="font-size:40px;line-height:1.2">Consensus of ${deck.books} books</div></div>` : ''}</div>` : ''}
    ${c.coaches?.away && c.coaches?.home ? `<div style="font-size:23px;color:var(--muted);padding:0 6px">Head coaches: ${esc(c.coaches.away)} (${esc(deck.away.name)}) and ${esc(c.coaches.home)} (${esc(deck.home.name)}).</div>` : ''}
  </div>
  ${foot(a, 'One more', true)}`);
}

function previewCta(deck, a, cfg) {
  const host = deck.link.replace(/^https?:\/\//, '').split('/')[0];
  return page(a, cfg.field, `
  <div style="position:absolute;inset:0;background:radial-gradient(70% 45% at 50% 35%, rgba(255,120,31,.22), transparent 70%)"></div>
  ${endMark(a, 70, 380)}
  <div style="position:absolute;left:68px;right:68px;top:500px;text-align:center">
    <div class="kick hot">Every game gets this breakdown</div>
    <div class="m" style="font-size:88px;line-height:.98;letter-spacing:-.03em;margin-top:20px">Follow for<br><span class="ht">the next one.</span></div>
    <div class="card" style="display:inline-block;margin-top:32px;padding:22px 40px;text-align:center">
      <div class="lab">${esc(deck.away.name)} at ${esc(deck.home.name)}</div>
      <div class="m num" style="font-size:44px;line-height:1.2;letter-spacing:-.02em;margin-top:6px">${deck.calls.map((c) => esc(c.call)).join(' <span style="color:#a3b0c2">·</span> ')}</div>
      <div style="font-size:22px;color:#6b7b93;margin-top:4px">${esc(deck.allLeans ? (deck.calls.length > 1 ? 'Leans' : 'Lean') : deck.calls.map(callTag).join(' · '))}${deck.locked ? ` · locked ${esc(deck.locked)}` : ''}</div></div>
    <div style="font-size:30px;color:var(--muted);line-height:1.4;margin-top:28px">Locked before kickoff.<br>Graded in public, win or lose.</div>
    <div class="card m" style="display:inline-block;margin-top:28px;padding:22px 40px;font-size:34px">${esc(host)}</div>
    <div style="font-size:24px;color:var(--soft);margin-top:20px">Link in bio · 21+ · Please bet responsibly</div>
  </div>
  ${foot(a, 'Send this to your group chat')}`);
}

/** Every format's slides in order, each with a name. */
export function slidesFor(deck, rawAssets, cfg) {
  if (deck.kind === 'tease') {
    const a = assetsFor(deck, rawAssets);
    return [
      { name: 'cover', html: teaseCover(deck, a, cfg) },
      ...(deck.calls ? [{ name: 'calls', html: teaseCalls(deck, a, cfg) }] : []),
      { name: 'why', html: teaseWhy(deck, a, cfg) },
      { name: 'cta', html: teaseCta(deck, a, cfg) },
    ];
  }
  if (deck.kind === 'board') {
    const a = assetsFor(deck, rawAssets);
    return [
      { name: 'cover', html: boardCover(deck, a, cfg) },
      { name: 'board', html: boardList(deck, a, cfg) },
      { name: 'top', html: boardTop(deck, a, cfg) },
      { name: 'cta', html: boardCta(deck, a, cfg) },
    ];
  }
  if (deck.kind === 'preview') {
    const a = assetsFor(deck, rawAssets);
    return [
      { name: 'cover', html: previewCover(deck, a, cfg) },
      { name: 'numbers', html: previewNumbers(deck, a, cfg) },
      ...(deck.records.length ? [{ name: 'records', html: previewRecords(deck, a, cfg) }] : []),
      ...(deck.drives.length ? [{ name: 'units', html: previewUnits(deck, a, cfg) }] : []),
      ...(deck.talent ? [{ name: 'talent', html: previewTalent(deck, a, cfg) }] : []),
      { name: 'context', html: previewContext(deck, a, cfg) },
      { name: 'cta', html: previewCta(deck, a, cfg) },
    ];
  }
  if (deck.kind === 'beat_close') {
    const a = assetsFor(deck, rawAssets);
    return [
      { name: 'cover', html: closeCover(deck, a, cfg) },
      { name: 'clv', html: closeWhat(deck, a, cfg) },
      { name: 'beat', html: closeList(deck, a, cfg, deck.best, 'beat') },
      { name: 'short', html: closeList(deck, a, cfg, deck.short, 'short') },
      { name: 'cta', html: closeCta(deck, a, cfg) },
    ];
  }
  if (deck.kind === 'explainer') {
    const a = assetsFor(deck, rawAssets);
    return [
      { name: 'cover', html: explainerCover(deck, a, cfg) },
      ...deck.pages.map((p, i) => ({ name: `p${i + 1}`, html: explainerPage(deck, a, cfg, p, i) })),
      { name: 'cta', html: explainerCta(deck, a, cfg) },
    ];
  }
  return calledItSlides(deck, rawAssets, cfg);
}

// `check` is re-exported for callers that build their own rows.
export { check };
