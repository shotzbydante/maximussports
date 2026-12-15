/**
 * Headlines for one game: what has been written about these two teams in the
 * last few days, injury and lineup news first. Google News RSS, the same
 * source the sport news pages use, searched for this matchup.
 */

import { createCache, coalesce } from '../_cache.js';

const cache = createCache(10 * 60 * 1000);
const MAX_ITEMS = 6;
const FETCH_TIMEOUT_MS = 6000;

const LEAGUE_WORD = { nfl: 'NFL', nba: 'NBA', ncaam: 'basketball' };
const INJURY = /\b(injur(y|ies|ed)|questionable|doubtful|ruled out|out (for|vs|against|tonight|sunday|monday|thursday|saturday)|sidelined|return(s|ing)?|status|lineup|starting|game.?time decision|suspend(ed|sion)|concussion|inactive[s]?|load management|rest(ing|ed)?)\b/i;
const PREVIEW = /\b(preview|prediction|how to watch|odds|spread|matchup|keys to|what to know|picks?)\b/i;
const LOW_SIGNAL = /\b(promo code|bonus code|sportsbook promo|stream free|free live stream|parlay|same.?game|prop bets?|best bets|fantasy|dfs|tickets)\b/i;
const PREMIUM = /espn|nba\.com|nfl\.com|ncaa\.com|the athletic|associated press|ap news|reuters|yahoo sports|cbs sports|fox sports|nbc sports|sports illustrated|usa today|bleacher report|sb nation|rotowire|hoopshype|action network|sporting news|new york times|washington post|los angeles times|boston globe|masslive|the ringer|247sports|on3|field level media/i;
/** Trade talk and reaction pieces are not news about this game. */
const OFF_TOPIC = /\b(trade (rumors?|talks?|target|deadline|buzz)|rumors?|fans react|mock(s|ed)?|power rankings|mock draft)\b/i;
const OTHER_SPORT = {
  nba: /\b(nfl|mlb|nhl|wnba|football|baseball|hockey)\b/i,
  nfl: /\b(nba|mlb|nhl|basketball|baseball|hockey)\b/i,
  ncaam: /\b(nfl|mlb|nhl|football|baseball|hockey|women'?s|volleyball|softball)\b/i,
};

const decode = (s) => String(s || '')
  .replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

/** RSS text → items. The title's trailing " - Source" is dropped. */
export function parseRss(text) {
  const items = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/g;
  let match;
  while ((match = itemRegex.exec(String(text || ''))) !== null) {
    const block = match[1];
    let title = decode((block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/) || [])[1]).trim();
    const link = decode((block.match(/<link>([\s\S]*?)<\/link>/) || [])[1]).trim();
    const pubDate = (block.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || '';
    const source = decode((block.match(/<source[^>]*>([\s\S]*?)<\/source>/) || [])[1]).trim();
    if (!title || !/^https?:\/\//.test(link)) continue;
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3)).trim();
    const at = Date.parse(pubDate);
    items.push({ title, link, source: source || 'News', publishedAt: Number.isFinite(at) ? new Date(at).toISOString() : null });
  }
  return items;
}

const mentions = (title, words) => words.some((w) => w && new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(title));

/**
 * Rank one headline for a game. Null when it is not about either team.
 * @param {object} item
 * @param {{ sport:string, away:{words:string[]}, home:{words:string[]} }} ctx
 */
export function scoreHeadline(item, ctx, now = Date.now()) {
  const t = item.title;
  const a = mentions(t, ctx.away.words);
  const h = mentions(t, ctx.home.words);
  if (!a && !h) return null;
  if (OTHER_SPORT[ctx.sport]?.test(t) || LOW_SIGNAL.test(t)) return null;
  const premium = PREMIUM.test(item.source);
  // A source we do not know has to be about both teams to make the list.
  if (!premium && !(a && h)) return null;
  if (OFF_TOPIC.test(t)) return null;
  let s = a && h ? 8 : 3;
  const injury = INJURY.test(t);
  if (injury) s += 5;
  else if (PREVIEW.test(t)) s += 1;
  if (premium) s += 2;
  const ageH = item.publishedAt ? (now - Date.parse(item.publishedAt)) / 3_600_000 : 96;
  if (ageH <= 12) s += 6; else if (ageH <= 24) s += 4; else if (ageH <= 48) s += 2; else if (ageH > 96) s -= 6;
  return { score: s, topic: injury ? 'injury' : PREVIEW.test(t) ? 'preview' : null, team: a && h ? 'both' : a ? 'away' : 'home' };
}

function dedup(items) {
  const seen = new Set();
  return items.filter((it) => {
    const key = it.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 56);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const STOP = new Set(['with', 'from', 'that', 'this', 'will', 'have', 'over', 'into', 'about', 'after', 'against', 'their', 'there', 'which', 'while', 'would', 'could', 'during', 'history', 'injury']);
const keyWords = (title) => new Set(title.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 3 && !STOP.has(w)));
/** Two headlines on the same story share most of their longer words. */
function sameStory(a, b) {
  const x = keyWords(a); const y = keyWords(b);
  let shared = 0;
  for (const w of x) if (y.has(w)) shared += 1;
  return shared >= 3 && shared >= Math.min(x.size, y.size) * 0.5;
}

/** Score, filter, order and trim, keeping one headline per story. */
export function rankHeadlines(items, ctx, now = Date.now()) {
  const ranked = dedup(items)
    .map((it) => ({ it, r: scoreHeadline(it, ctx, now) }))
    .filter((x) => x.r && x.r.score > 4)
    .sort((x, y) => y.r.score - x.r.score || String(y.it.publishedAt).localeCompare(String(x.it.publishedAt)));
  const kept = [];
  for (const x of ranked) {
    if (kept.length >= MAX_ITEMS) break;
    if (kept.some((k) => sameStory(k.it.title, x.it.title))) continue;
    kept.push(x);
  }
  return kept.map(({ it, r }, i) => ({ id: `gn-${i}`, title: it.title, link: it.link, source: it.source, publishedAt: it.publishedAt, topic: r.topic, team: r.team }));
}

async function searchNews(query, window) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(`${query} when:${window}`)}&hl=en-US&gl=US&ceid=US:en`;
  const r = await fetch(url, { headers: { 'User-Agent': 'MaximusSports/1.0' }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!r.ok) return [];
  return parseRss(await r.text());
}

/**
 * @param {object} args
 * @param {'nfl'|'nba'|'ncaam'} args.sport
 * @param {{ slug:string, search:string, words:string[] }} args.away  `search` is what goes in the query, `words` what a headline must mention
 * @param {{ slug:string, search:string, words:string[] }} args.home
 * @returns {Promise<{ headlines: Array<object>, ok: boolean }>}
 */
export async function getGameNews({ sport, away, home }) {
  if (!away?.search || !home?.search) return { headlines: [], ok: false };
  const key = `gamenews:${sport}:${away.slug}:${home.slug}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const league = LEAGUE_WORD[sport] || '';
  try {
    const result = await coalesce(key, async () => {
      const settled = await Promise.allSettled([
        searchNews(`"${away.search}" "${home.search}" ${league}`, '4d'),
        searchNews(`"${away.search}" ${league} injury`, '3d'),
        searchNews(`"${home.search}" ${league} injury`, '3d'),
      ]);
      const all = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
      const ok = settled.some((r) => r.status === 'fulfilled');
      return { headlines: rankHeadlines(all, { sport, away, home }), ok };
    });
    if (result.ok) cache.set(key, result);
    return result;
  } catch {
    return { headlines: [], ok: false };
  }
}
