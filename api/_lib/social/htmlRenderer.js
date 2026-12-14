/**
 * Renders self-contained slide HTML (1080 x 1350) to JPEG with headless
 * Chromium (@sparticuz/chromium on Vercel, a local Chrome in development).
 * Pages carry their own fonts and images as data URIs, so nothing is fetched.
 * Drawn at 2x and scaled down with sharp for crisp text; JPEG because
 * Instagram's API takes JPEG only.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteerCore from 'puppeteer-core';
import sharp from 'sharp';

export const SLIDE_W = 1080;
export const SLIDE_H = 1350;

async function launchConfig() {
  try {
    const chromium = await import('@sparticuz/chromium');
    const mod = chromium.default || chromium;
    return { executablePath: await mod.executablePath(), args: mod.args, headless: mod.headless ?? 'new' };
  } catch {
    for (const p of [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean)) {
      if (existsSync(p)) return { executablePath: p, args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'], headless: 'new' };
    }
    return null;
  }
}

/** @param {{name: string, html: string}[]} slides  @returns {Promise<{name: string, jpeg: Buffer}[]>} */
export async function renderHtmlSlides(slides) {
  const config = await launchConfig();
  if (!config) throw new Error('headless Chromium is not available');
  const browser = await puppeteerCore.launch({ ...config, defaultViewport: { width: SLIDE_W, height: SLIDE_H, deviceScaleFactor: 2 } });
  try {
    const page = await browser.newPage();
    // The pages are self-contained; refuse anything that would leave the machine.
    await page.setRequestInterception(true);
    page.on('request', (r) => (r.url().startsWith('data:') || r.url() === 'about:blank' ? r.continue() : r.abort()));
    const out = [];
    for (const s of slides) {
      await page.setContent(s.html, { waitUntil: 'load', timeout: 30_000 });
      await page.evaluate(() => document.fonts.ready);
      const png = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: SLIDE_W, height: SLIDE_H } });
      const jpeg = await sharp(png).resize(SLIDE_W, SLIDE_H).jpeg({ quality: 90, chromaSubsampling: '4:4:4', mozjpeg: true }).toBuffer();
      out.push({ name: s.name, jpeg });
    }
    return out;
  } finally {
    await browser.close().catch(() => {});
  }
}

// ── Assets ─────────────────────────────────────────────────────────────────

const here = dirname(fileURLToPath(import.meta.url));

function readFirst(paths) {
  for (const p of paths) {
    try {
      if (existsSync(p)) return readFileSync(p);
    } catch { /* next */ }
  }
  return null;
}

const dataUri = (buf, type) => (buf ? `data:${type};base64,${Buffer.from(buf).toString('base64')}` : null);

async function fetchBytes(url, fetcher = fetch) {
  try {
    const res = await fetcher(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length && buf.length < 2_000_000 ? buf : null;
  } catch {
    return null;
  }
}

/** Fonts, the white and navy wordmarks and a mascot: from the deployment's files, else from the live site. */
export async function loadBrandAssets(mascot, site = 'https://maximussports.ai', fetcher = fetch, leagueLogo = null, sealAvatar = null) {
  const font = (w) => dataUri(readFirst([join(here, 'assets', `manrope-latin-${w}-normal.woff2`)]), 'font/woff2');
  const local = (rel) => readFirst([join(process.cwd(), 'public', rel), join(here, '../../../public', rel)]);
  const logo = local('brand/logo-white.png') ?? (await fetchBytes(`${site}/brand/logo-white.png`, fetcher));
  const logoNavy = local('brand/logo-navy.png') ?? (await fetchBytes(`${site}/brand/logo-navy.png`, fetcher));
  const m = mascot ? local(`brand/mascots/${mascot}`) ?? (await fetchBytes(`${site}/brand/mascots/${mascot}`, fetcher)) : null;
  // A league mark (the NCAA disc for college hoops), shrunk so it does not bloat every page.
  const leagueRaw = leagueLogo ? local(leagueLogo) ?? (await fetchBytes(`${site}/${leagueLogo}`, fetcher)) : null;
  const league = leagueRaw ? await sharp(leagueRaw).resize(200, 200, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer().catch(() => null) : null;
  // The seal's head, shrunk: it is drawn about 140px wide.
  const sealRaw = sealAvatar ? local(`brand/${sealAvatar}`) ?? (await fetchBytes(`${site}/brand/${sealAvatar}`, fetcher)) : null;
  const seal = sealRaw ? await sharp(sealRaw).resize({ width: 320 }).webp({ quality: 88 }).toBuffer().catch(() => null) : null;
  return { font500: font(500), font700: font(700), font800: font(800), logo: dataUri(logo, 'image/png'), logoNavy: dataUri(logoNavy, 'image/png'), mascot: dataUri(m, 'image/webp'), league: dataUri(league, 'image/png'), seal: dataUri(seal, 'image/webp') };
}

/** Team logos as data URIs, keyed by their URL. Only ESPN's CDN is fetched. */
export async function loadLogos(urls, fetcher = fetch) {
  const out = {};
  await Promise.all([...new Set(urls.filter(Boolean))].map(async (u) => {
    if (!/^https:\/\/a\.espncdn\.com\//.test(u)) return;
    const buf = await fetchBytes(u, fetcher);
    if (!buf) return;
    // Shrink to 200px: big ESPN PNGs would bloat every page.
    const small = await sharp(buf).resize(200, 200, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer().catch(() => null);
    if (small) out[u] = dataUri(small, 'image/png');
  }));
  return out;
}
