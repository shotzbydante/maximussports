/**
 * Slides (1080 x 1350) for the tease and the explainers, in the same look as
 * the "Called It" recaps (calledItSlides.js): theme colours from deck.style,
 * Manrope, white cards, the wordmark footer. Built for Instagram first: one
 * idea a slide, large type, a reason to swipe on the cover.
 */
import { normalizeStyle, palette } from '../../../src/features/social/calledItStyle.js';
import { badge, brandSeal, check, esc, fitTitle, foot, header, page, sportTag, slidesFor as calledItSlides } from './calledItSlides.js';

const pct = (v) => `${(Number(v) * 100).toFixed(1)}%`;
const american = (n) => (Number(n) > 0 ? `+${Number(n)}` : `${Number(n)}`);

function assetsFor(deck, raw) {
  const style = normalizeStyle(deck.style);
  const pal = palette(style.theme, style.ink);
  return { ...raw, palette: pal, logo: pal.light && raw.logoNavy ? raw.logoNavy : raw.logo, mascot: style.mascot === 'none' ? null : raw.mascot, flat: style.mascot === '2d', logoWhite: raw.logo };
}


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
  <div style="position:absolute;right:76px;top:980px">${brandSeal(deck, a, 190)}</div>
  <div style="position:absolute;left:110px;top:236px">${disc(deck.away, 280, a.logos)}</div>
  <div style="position:absolute;right:110px;top:236px">${disc(deck.home, 280, a.logos)}</div>
  <div class="m" style="position:absolute;left:490px;top:326px;width:100px;height:100px;border-radius:50%;background:#0b1b33;color:#fff;display:flex;align-items:center;justify-content:center;font-size:30px;letter-spacing:.06em;box-shadow:0 0 0 6px rgba(255,255,255,.85)">AT</div>
  <div style="position:absolute;left:68px;right:68px;top:690px">
    <div class="row" style="justify-content:space-between;align-items:flex-end;gap:20px">
      <div class="m" style="font-size:96px;line-height:.92;letter-spacing:-.045em;transform:skewX(-8deg);transform-origin:left bottom;white-space:nowrap">Locked <span class="ht" style="filter:drop-shadow(0 8px 22px ${a.palette.itGlow})">in.</span></div>
    </div>
    <div class="b" style="font-size:31px;margin-top:22px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(deck.away.name)} at ${esc(deck.home.name)}</div>
    <div class="lab" style="margin-top:44px;color:var(--soft)">Our call · ${esc(deck.marketWord)}${deck.topPlay ? ' · Top Play' : ''}</div>
    <div class="m ${light ? 'ht' : 'hc'} num" style="font-size:${fitCall(call, 150, a.seal ? 690 : 944)}px;line-height:1;letter-spacing:-.035em;margin-top:10px;white-space:nowrap">${esc(call)}</div>
    ${c ? `<div class="row" style="gap:18px;margin-top:26px">
      <div class="row" style="gap:6px;align-items:flex-end">${[0, 1, 2].map((i) => `<span style="display:inline-block;width:16px;height:${20 + i * 11}px;border-radius:4px;background:${i < c.bars ? 'linear-gradient(180deg,#ffc24a,#ff781f 55%,#ef3321)' : light ? 'rgba(11,27,51,.14)' : 'rgba(255,255,255,.18)'}"></span>`).join('')}</div>
      <span class="m" style="font-size:30px">${esc(c.label)}</span>
      ${deck.winChance ? `<span style="font-size:28px;color:var(--muted)">· ${(deck.winChance * 100).toFixed(1)}% win chance</span>` : ''}</div>`
    : deck.second ? `<div class="m" style="font-size:40px;margin-top:22px;color:var(--muted)">+ ${esc(deck.second)}</div>` : ''}
  </div>
  ${foot({ ...a, logo: null }, 'Swipe for our read on both markets', true)}`);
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
    <div style="font-size:23px;color:var(--muted);margin-top:4px">${esc(deck.tipEt)}${deck.conviction ? ` · ${esc(deck.conviction.label)}` : ''}</div></div>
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
