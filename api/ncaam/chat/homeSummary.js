/**
 * GET /api/ncaam/chat/homeSummary?force=0|1
 *
 * The NCAAM brief on the home page. Returns { brief, summary, status, generatedAt }.
 * Same freshness rules as the NFL and NBA briefs: a cached brief is served
 * only while the slate looks the way it did when the brief was written;
 * otherwise this request writes a new one before answering. Built from
 * facts first (api/_lib/ncaamBrief.js); Claude rewrites it in Maximus's
 * voice, and the factual brief is served if that call fails or its reply
 * does not check out against the data.
 *
 * The older /api/chat/homeSummary (free text, used by the emails) is untouched.
 */

import { getJson, setJson, tryAcquireLock } from '../../_globalCache.js';
import { getQueryParam } from '../../_requestUrl.js';
import { claudeComplete, isClaudeConfigured } from '../../_lib/claude.js';
import { getNcaamSlate } from '../../_lib/ncaamSlate.js';
import { buildNcaamPicksBoard } from '../../_lib/ncaamPicksBuilder.js';
import { loadNcaamChampionshipOdds } from '../../odds/championship/index.js';
import { fetchRankingsSource, fetchNewsAggregateSource } from '../../_sources.js';
import { TEAMS } from '../../../data/teams.js';
import { schoolName } from '../../../src/features/ncaam/schoolName.js';
import {
  buildNcaamBriefData, buildNcaamEngineBrief, ncaamBriefPrompt, parseNcaamBrief, ncaamBriefToText, ncaamBriefSignature,
} from '../../_lib/ncaamBrief.js';

const FRESH_KEY = 'chat:ncaam:home:brief:v2';
const GEN_LOCK_KEY = 'chat:ncaam:home:briefLock';
const FORCE_LOCK_KEY = 'chat:ncaam:home:forceLock';
const TTL_LIVE_SEC = 6 * 60;
const TTL_QUIET_SEC = 20 * 60;
const TTL_FALLBACK_SEC = 2 * 60;
const KEEP_SEC = 6 * 3600;
const LOCK_TTL_SEC = 45;
const MAX_TOKENS = 1500;
const LLM_BUDGET = 24000;

const TEAM_NAMES = Object.fromEntries(TEAMS.map((t) => [t.slug, schoolName(t.name)]));

async function gather(games, board) {
  const [champR, ranksR, newsR] = await Promise.allSettled([
    loadNcaamChampionshipOdds(), fetchRankingsSource(), fetchNewsAggregateSource({ includeNational: true }),
  ]);
  return buildNcaamBriefData({
    games, board,
    champOdds: champR.status === 'fulfilled' ? champR.value || {} : {},
    rankings: ranksR.status === 'fulfilled' ? ranksR.value?.rankings || [] : [],
    headlines: newsR.status === 'fulfilled' ? newsR.value?.items || [] : [],
    teamNames: TEAM_NAMES,
  });
}

async function writeWithClaude(data, base) {
  if (!isClaudeConfigured()) return null;
  const { system, user } = ncaamBriefPrompt(data, base);
  const started = Date.now();
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const left = LLM_BUDGET - (Date.now() - started);
    if (left < 8000) break;
    try {
      const raw = await claudeComplete({ system, user, maxTokens: MAX_TOKENS, timeoutMs: left });
      const brief = parseNcaamBrief(raw, data);
      if (brief) return brief;
      console.warn('[ncaam/chat/homeSummary] model reply did not check out against the data, attempt', attempt);
    } catch (err) {
      console[err?.code === 'timeout' ? 'warn' : 'error']('[ncaam/chat/homeSummary] Claude', err?.message);
      return null;
    }
  }
  return null;
}

function ttlFor(record, liveNow) {
  if (record.brief?.source !== 'claude' && isClaudeConfigured()) return TTL_FALLBACK_SEC;
  return liveNow ? TTL_LIVE_SEC : TTL_QUIET_SEC;
}
function isFresh(record, sig, liveNow) {
  if (!record?.brief || !record.generatedAt || record.sig !== sig) return false;
  return Date.now() - new Date(record.generatedAt).getTime() < ttlFor(record, liveNow) * 1000;
}

async function generate(games, board, sig) {
  const data = await gather(games, board);
  const base = buildNcaamEngineBrief(data);
  const brief = (await writeWithClaude(data, base)) || base;
  const record = { brief, summary: ncaamBriefToText(brief, data), generatedAt: new Date().toISOString(), sig };
  await setJson(FRESH_KEY, record, { exSeconds: KEEP_SEC }).catch((e) => console.warn('[ncaam/chat/homeSummary] KV write error', e?.message));
  return record;
}

const reply = (res, record, status, extra = {}) => res.status(200).json({
  brief: record?.brief ?? null, summary: record?.summary ?? null, status: record ? status : 'missing', generatedAt: record?.generatedAt ?? null, ...extra,
});

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const force = getQueryParam(req, 'force') === '1';
  let games = [];
  let board = null;
  const [slateR, boardR] = await Promise.allSettled([getNcaamSlate(), buildNcaamPicksBoard()]);
  if (slateR.status === 'fulfilled') games = slateR.value?.games || [];
  if (boardR.status === 'fulfilled') board = boardR.value?.board || null;

  const sig = ncaamBriefSignature(games, board);
  const liveNow = games.some((g) => g.featured && g.status === 'live');
  const cached = await getJson(FRESH_KEY).catch(() => null);

  if (force) {
    const got = await tryAcquireLock(FORCE_LOCK_KEY, LOCK_TTL_SEC).catch(() => false);
    if (!got) return reply(res, cached, isFresh(cached, sig, liveNow) ? 'fresh' : 'stale', { rateLimited: true });
  } else if (isFresh(cached, sig, liveNow)) {
    return reply(res, cached, 'fresh');
  }

  const gotLock = force || await tryAcquireLock(GEN_LOCK_KEY, LOCK_TTL_SEC).catch(() => false);
  if (gotLock) {
    try {
      const record = await generate(games, board, sig);
      if (record) return reply(res, record, 'fresh');
    } catch (err) { console.error('[ncaam/chat/homeSummary] generate error', err?.message); }
  }
  if (cached?.sig === sig) return reply(res, cached, 'stale');
  try {
    const data = await gather(games, board);
    const brief = buildNcaamEngineBrief(data);
    return reply(res, { brief, summary: ncaamBriefToText(brief, data), generatedAt: new Date().toISOString() }, 'engine');
  } catch (err) {
    console.error('[ncaam/chat/homeSummary] engine brief error', err?.message);
    return reply(res, null, 'missing');
  }
}
