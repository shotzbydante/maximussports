/**
 * Slides (1080 x 1350) for the tease and the explainers, in the same look as
 * the "Called It" recaps (calledItSlides.js): theme colours from deck.style,
 * Manrope, white cards, the wordmark footer. Built for Instagram first: one
 * idea a slide, large type, a reason to swipe on the cover.
 */
import { normalizeStyle, palette } from '../../../src/features/social/calledItStyle.js';
import { badge, check, esc, fitTitle, foot, header, page, slidesFor as calledItSlides } from './calledItSlides.js';

const pct = (v) => `${(Number(v) * 100).toFixed(1)}%`;
const american = (n) => (Number(n) > 0 ? `+${Number(n)}` : `${Number(n)}`);

function assetsFor(deck, raw) {
  const style = normalizeStyle(deck.style);
  const pal = palette(style.theme, style.ink);
  return { ...raw, palette: pal, logo: pal.light && raw.logoNavy ? raw.logoNavy : raw.logo, mascot: style.mascot === 'none' ? null : raw.mascot, flat: style.mascot === '2d' };
}

const lock = (size, color) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10.5" width="16" height="10.5" rx="2.6"/><path d="M7.5 10.5V7.5a4.5 4.5 0 0 1 9 0v3"/></svg>`;

// ── Tease ──────────────────────────────────────────────────────────────────

/** Font size that keeps a call like "William & Mary +1.5" on one line in its card. */
const fitCall = (text, max, width = 560) => Math.max(36, Math.min(max, Math.floor(width / (String(text).length * 0.56))));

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
          ${c.winChance ? `<div style="font-size:26px;color:#6b7b93;margin-top:12px">Win chance ${(c.winChance * 100).toFixed(1)}%${c.edgePts != null ? ` · edge ${c.edgePts > 0 ? '+' : ''}${c.edgePts.toFixed(1)} pts` : ''}</div>` : ''}
        </div>
        ${meter(c, 1.15)}
      </div>
    </div>` : `
    <div class="card" style="padding:32px 38px;opacity:.85">
      <div class="lab">${esc(c.marketName)}</div>
      <div class="m" style="font-size:52px;line-height:1.05;margin-top:12px;color:#94a3b8">No call</div>
      <div style="font-size:26px;color:#6b7b93;margin-top:10px">The price does not clear our bar, so we pass.</div>
    </div>`;
  return page(a, cfg.field, `${header('Our read', ['Locked', 'in.'])}
  <div class="m" style="font-size:64px;line-height:1.02;letter-spacing:-.02em;margin-top:40px">Our call on<br><span class="gt">both markets.</span></div>
  <div class="row" style="gap:16px;margin-top:26px">
    ${badge(deck.away, 68, a.logos)}<span class="m" style="font-size:22px;color:var(--soft)">@</span>${badge(deck.home, 68, a.logos)}
    <div style="min-width:0;margin-left:8px"><div class="m" style="font-size:32px;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(deck.away.name)} at ${esc(deck.home.name)}</div>
    <div style="font-size:23px;color:var(--muted);margin-top:4px">${esc(deck.tipEt)}</div></div>
  </div>
  <div style="margin-top:30px;display:grid;gap:20px">${deck.calls.map(card).join('')}</div>
  <div style="position:absolute;left:68px;right:68px;top:1160px;font-size:24px;color:var(--muted);line-height:1.45">Conviction: Top Play is our highest, then Recommended, then Lean. A lean is a small edge, not a strong call.</div>
  ${foot(a, 'Swipe for why it made the cut', true)}`);
}

function teaseCover(deck, a, cfg) {
  return page(a, cfg.field, `
  <div style="position:absolute;inset:0;background:radial-gradient(60% 40% at 70% 34%, rgba(255,120,31,.22), transparent 70%)"></div>
  <div style="position:relative">
    <div class="kick row" style="gap:16px">${a.league ? `<img src="${a.league}" style="height:58px;width:58px">` : ''}<span><span class="cold">${esc(deck.sportLabel)} · ${esc(deck.day)}</span> <span class="hot">· ${esc(deck.when)}</span></span></div>
    <div class="m" style="margin-top:18px;font-size:${fitTitle('Locked', 'in.')}px;line-height:.9;letter-spacing:-.04em;transform:skewX(-8deg);white-space:nowrap">Locked <span class="ht" style="filter:drop-shadow(0 8px 22px ${a.palette.itGlow})">in.</span></div>
    <div class="line" style="width:460px;margin-top:22px"></div>
    <div class="m" style="margin-top:22px;width:${a.mascot ? 600 : 944}px;font-size:34px;line-height:1.3;color:var(--muted)">${esc(deck.when)}'s ${deck.topPlay ? 'Top Play' : 'top recommended play'} is on the board.</div>
  </div>
  ${a.mascot ? `<img src="${a.mascot}" style="position:absolute;right:${a.flat ? 40 : 10}px;top:${a.flat ? 250 : 220}px;height:${a.flat ? 380 : 430}px;transform:rotate(6deg);filter:drop-shadow(0 24px 40px rgba(0,0,0,${a.palette.light ? '.25' : '.6'}))">` : ''}
  <div class="card" style="position:absolute;left:68px;right:68px;top:560px;padding:40px 44px;border:4px solid ${a.palette.frame};box-shadow:0 0 0 8px ${a.palette.frame}2e, 0 24px 60px -24px rgba(0,0,0,.75)">
    <div class="row" style="gap:22px">
      ${badge(deck.away, 112, a.logos)}<span class="m" style="font-size:30px;color:#94a3b8">@</span>${badge(deck.home, 112, a.logos)}
      <div style="flex:1"></div>
      <span class="hit" style="width:78px;height:78px">${lock(44, '#fff')}</span>
    </div>
    <div class="m" style="font-size:52px;line-height:1.05;letter-spacing:-.02em;margin-top:28px">${esc(deck.away.name)} at ${esc(deck.home.name)}</div>
    <div style="font-size:26px;color:#6b7b93;margin-top:8px">${esc(deck.tipEt)}</div>
    <div style="height:2px;background:#eef2f7;margin:28px 0"></div>
    <div class="lab">Our call · ${esc(deck.marketWord)}</div>
    <div class="row" style="justify-content:space-between;align-items:center;gap:24px;margin-top:10px">
      <div class="m hc" style="font-size:${fitCall(deck.call, 66)}px;line-height:1;letter-spacing:-.02em;white-space:nowrap">${esc(deck.call)}</div>
      ${meter(deck.conviction, 1)}
    </div>
  </div>
  <div style="position:absolute;left:68px;right:68px;top:1160px;font-size:24px;color:var(--muted);line-height:1.45">Locked at ${esc(deck.lockedPt)}, before ${esc(cfg.start)}. Graded in public after the ${esc(cfg.end)}.</div>
  ${foot(a, 'Swipe for our read on both markets', true)}`);
}

function teaseWhy(deck, a, cfg) {
  const facts = [
    [pct(deck.winChance), 'Win chance at our number'],
    [pct(deck.breakEven), 'Needed to break even'],
    [`+${deck.edgePts.toFixed(1)}`, 'Edge, in percentage points'],
  ];
  const price = deck.fairPrice != null && deck.price != null;
  return page(a, cfg.field, `${header('Why it made the cut', ['Locked', 'in.'])}
  <div class="m" style="font-size:64px;line-height:1.02;letter-spacing:-.02em;margin-top:40px">${esc(deck.call)}:<br><span class="gt">the price beats fair value.</span></div>
  <div class="row" style="gap:16px;margin-top:26px">
    ${badge(deck.away, 68, a.logos)}<span class="m" style="font-size:22px;color:var(--soft)">@</span>${badge(deck.home, 68, a.logos)}
    <div style="min-width:0;margin-left:8px"><div class="m" style="font-size:32px;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(deck.away.name)} at ${esc(deck.home.name)}</div>
    <div style="font-size:23px;color:var(--muted);margin-top:4px">${esc(deck.tipEt)} · ${esc(deck.conviction.label)}</div></div>
  </div>
  <div style="margin-top:26px;display:grid;gap:16px">
    ${facts.map(([n, t], i) => `<div class="card row" style="padding:30px 36px;justify-content:space-between">
      <div class="m" style="font-size:34px;line-height:1.15;max-width:520px">${esc(t)}</div>
      <div class="m ${i === 0 ? 'hc' : ''}" style="font-size:84px;line-height:1;letter-spacing:-.03em;${i === 0 ? '' : 'color:#0b1b33'}">${esc(n)}</div></div>`).join('')}
    ${price ? `<div class="card row" style="padding:26px 36px;justify-content:space-between">
      <div><div class="lab">Fair price</div><div class="m" style="font-size:56px;line-height:1.1">${esc(american(deck.fairPrice))}</div></div>
      <div class="m" style="font-size:30px;color:#94a3b8">vs</div>
      <div style="text-align:right"><div class="lab">We got</div><div class="m hc" style="font-size:56px;line-height:1.1">${esc(american(deck.price))}</div></div></div>` : ''}
  </div>
  <div style="position:absolute;left:68px;right:68px;top:1160px;font-size:24px;color:var(--muted);line-height:1.45">${deck.books ? `Win chance from ${deck.books} books with the vig removed. ` : ''}A win chance is not a promise: this one loses ${esc(pct(1 - deck.winChance))} of the time.</div>
  ${foot(a, 'Swipe for where to find it', true)}`);
}

function teaseCta(deck, a, cfg) {
  const host = deck.link.replace(/^https?:\/\//, '');
  const p = deck.proof;
  return page(a, cfg.field, `
  <div style="position:absolute;inset:0;background:radial-gradient(70% 45% at 50% 35%, rgba(255,120,31,.22), transparent 70%)"></div>
  ${a.mascot ? `<img src="${a.mascot}" style="position:absolute;left:50%;top:90px;height:${p ? 380 : 470}px;transform:translateX(-50%);filter:drop-shadow(0 24px 40px rgba(0,0,0,${a.palette.light ? '.25' : '.6'}))">` : ''}
  <div style="position:absolute;left:68px;right:68px;top:${p ? 500 : 620}px;text-align:center">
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
  ${a.mascot ? `<img src="${a.mascot}" style="position:absolute;left:50%;top:110px;height:470px;transform:translateX(-50%);filter:drop-shadow(0 24px 40px rgba(0,0,0,${a.palette.light ? '.25' : '.6'}))">` : ''}
  <div style="position:absolute;left:68px;right:68px;top:620px;text-align:center">
    <div class="kick hot">See it for yourself</div>
    <div class="m" style="font-size:88px;line-height:.98;letter-spacing:-.03em;margin-top:20px">Every pick.<br><span class="ht">Every result.</span></div>
    <div style="font-size:30px;color:var(--muted);line-height:1.4;margin-top:28px">Locked before the start,<br>graded in public, win or lose.</div>
    <div class="card m" style="display:inline-block;margin-top:40px;padding:24px 40px;font-size:34px">${esc(host)}</div>
    <div style="font-size:24px;color:var(--soft);margin-top:22px">Link in bio · 21+ · Please bet responsibly</div>
  </div>
  ${foot(a, 'Save this one for later')}`);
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
