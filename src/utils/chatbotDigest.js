/**
 * chatbotDigest.js
 *
 * Parses and structures the AI-generated home chatbot summary (from /api/chat/homeSummary)
 * into a canonical Daily Briefing Digest consumed by all five Daily Briefing slides,
 * the caption builder, and any future content surface.
 *
 * The AI summary follows a 5-paragraph format:
 *   ¶1  Yesterday recap   — completed games, scores, winners
 *   ¶2  Odds pulse        — championship odds, implied probability
 *   ¶3  Today + Tomorrow  — upcoming matchups, spreads
 *   ¶4  ATS Spotlight     — ATS leaders, cover %, bettor language
 *   ¶5  News Pulse+Closer — headlines, "what to watch" hook
 *
 * Exports:
 *   parseChatbotSummary(text)           → { paragraphs, recap, oddsPulse, todayTomorrow, atsSpotlight, newsPulse }
 *   buildDailyBriefingDigest(opts)      → DailyBriefingDigest
 *   stripMarkdown(text)                 → clean string
 *   extractBoldPhrases(text)            → string[]
 */

import { getTeamSlug } from './teamSlug.js';

// ─── Section-label stripper ───────────────────────────────────────────────────

/**
 * The model sometimes outputs section labels ("YESTERDAY RECAP:", "ODDS PULSE:", etc.)
 * at the start of paragraphs despite instructions to omit them.
 * Strip these so downstream parsers work on clean prose.
 */
const SECTION_LABEL_RE = /^(?:YESTERDAY\s+RECAP|ODDS?\s+PULSE|TODAY(?:'S)?\s+GAMES?|ATS\s+SPOTLIGHT|NEWS\s+PULSE(?:\s*\+\s*CLOSER)?|SCORES?|TITLE\s+MARKET|BRIEFING)\s*[:\-–]\s*/i;

function stripSectionLabel(text) {
  if (!text) return '';
  return text.replace(SECTION_LABEL_RE, '').trim();
}

// ─── Markdown helpers ─────────────────────────────────────────────────────────

/**
 * Strip **bold** and *italic* markdown markers, returning plain text.
 * @param {string} text
 * @returns {string}
 */
export function stripMarkdown(text) {
  if (!text) return '';
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\*(.+?)\*/g, '$1');
}

/**
 * Extract all **bold** phrases from a paragraph.
 * @param {string} text
 * @returns {string[]}
 */
export function extractBoldPhrases(text) {
  if (!text) return [];
  return (text.match(/\*\*(.+?)\*\*/g) ?? []).map(m => m.replace(/\*\*/g, ''));
}

// ─── Text helpers ─────────────────────────────────────────────────────────────

/**
 * Truncate text to maxChars at a word boundary, appending "…".
 */
function truncateAtWord(text, maxChars) {
  if (!text || text.length <= maxChars) return text || '';
  const cut = text.slice(0, maxChars);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 0 ? cut.slice(0, lastSpace) : cut) + '…';
}

/**
 * Split a paragraph into sentences. Handles .!? followed by whitespace.
 * Filters out very short fragments.
 * @param {string} text
 * @param {number} minLen
 * @returns {string[]}
 */
function toSentences(text, minLen = 20) {
  if (!text) return [];
  return text
    // Mark each break, then split on the mark. A lookbehind would do this in
    // one step, but Safari before 16.4 cannot parse one.
    .replace(/([.!?])\s+/g, '$1\u0001')
    .split('\u0001')
    .map(s => s.trim())
    .filter(s => s.length >= minLen);
}

/**
 * Find the closing/punchline sentence of a paragraph.
 * Returns last sentence under 140 chars, or second-to-last as fallback.
 */
function closingSentence(text) {
  if (!text) return '';
  const sentences = toSentences(stripMarkdown(text));
  for (let i = sentences.length - 1; i >= Math.max(0, sentences.length - 3); i--) {
    const s = sentences[i];
    if (s.length >= 20 && s.length <= 140) return s;
  }
  return '';
}

// ─── Core parser ──────────────────────────────────────────────────────────────

/**
 * Parse an AI home summary text into named paragraph sections.
 *
 * @param {string} text
 * @returns {{
 *   paragraphs: string[],
 *   recap:         string,
 *   oddsPulse:     string,
 *   todayTomorrow: string,
 *   atsSpotlight:  string,
 *   newsPulse:     string,
 * }}
 */
export function parseChatbotSummary(text) {
  const empty = {
    paragraphs: [], recap: '', oddsPulse: '',
    todayTomorrow: '', atsSpotlight: '', newsPulse: '',
  };
  if (!text || typeof text !== 'string') return empty;

  const paragraphs = text
    .split(/\n{2,}/)
    .map(p => p.trim())
    .filter(Boolean);

  return {
    paragraphs,
    recap:         stripSectionLabel(paragraphs[0] ?? ''),
    oddsPulse:     stripSectionLabel(paragraphs[1] ?? ''),
    todayTomorrow: stripSectionLabel(paragraphs[2] ?? ''),
    atsSpotlight:  stripSectionLabel(paragraphs[3] ?? ''),
    newsPulse:     stripSectionLabel(paragraphs[4] ?? ''),
  };
}

// ─── Content builders ─────────────────────────────────────────────────────────

/**
 * Build 3–5 storyline bullets combining chatbot narrative sentences + raw headlines.
 * Prefers chatbot-derived sentences (they carry editorial voice); fills with headlines.
 *
 * @param {string} recapText
 * @param {string} newsPulseText
 * @param {Array}  headlines
 * @returns {Array<{ text: string, source: string|null }>}
 */
function buildStorylines(recapText, newsPulseText, headlines) {
  const bullets = [];
  const used = new Set();

  // Extract short punchy sentences from recap (scores, winners)
  const recapSentences = toSentences(stripMarkdown(recapText))
    .sort((a, b) => {
      // Prefer sentences with numbers (scores) or team name signals
      const aScore = (a.match(/\d/g)?.length ?? 0);
      const bScore = (b.match(/\d/g)?.length ?? 0);
      return bScore - aScore;
    });

  for (const s of recapSentences) {
    if (bullets.length >= 2) break;
    const shortened = truncateAtWord(s, 88);
    if (!used.has(shortened)) {
      bullets.push({ text: shortened, source: 'briefing' });
      used.add(shortened);
    }
  }

  // Add 1–2 sentences from news pulse / closer
  const newsSentences = toSentences(stripMarkdown(newsPulseText));
  for (const s of newsSentences) {
    if (bullets.length >= 4) break;
    const shortened = truncateAtWord(s, 85);
    if (!used.has(shortened) && shortened.length > 25) {
      bullets.push({ text: shortened, source: 'briefing' });
      used.add(shortened);
    }
  }

  // Fill remaining slots with raw headlines
  for (const h of headlines) {
    if (bullets.length >= 5) break;
    const title = truncateAtWord((h.title || h.headline || '').trim(), 85);
    if (title.length > 20 && !used.has(title)) {
      bullets.push({ text: title, source: h.source || null });
      used.add(title);
    }
  }

  return bullets.slice(0, 5);
}

/**
 * Extract the primary ATS/betting angle sentence from the ATS spotlight paragraph.
 * Looks for sentences mentioning cover%, ATS, spread, or bettor language.
 */
function extractBettingAngle(atsText) {
  if (!atsText) return '';
  const clean = stripMarkdown(atsText);
  const sentences = toSentences(clean);
  const atsSentence = sentences.find(s =>
    /cover|ats|spread|number|pct|%|sharp|market/.test(s.toLowerCase())
  );
  return atsSentence ? truncateAtWord(atsSentence.trim(), 130) : '';
}

/**
 * Build watch framings: game matchups enriched with chatbot narrative "why it matters".
 * Matches team name fragments from chatbot text to produce contextual framing.
 *
 * @param {string} todayText
 * @param {string} newsPulseText
 * @param {Array}  games
 * @returns {Array<{ away: string, home: string, spread: number|null, time: string|null, why: string|null }>}
 */
function buildWatchFramings(todayText, newsPulseText, games) {
  const allText = todayText + ' ' + newsPulseText;
  const allSentences = toSentences(allText);

  const framings = [];
  for (const g of games.slice(0, 5)) {
    const away = g.awayTeam || '';
    const home = g.homeTeam || '';
    if (!away && !home) continue;

    // Use last word of each team name as a reliable fragment to match
    const awayFragment = away.toLowerCase().split(/\s+/).slice(-1)[0] ?? '';
    const homeFragment = home.toLowerCase().split(/\s+/).slice(-1)[0] ?? '';

    let why = null;
    if (awayFragment || homeFragment) {
      const match = allSentences.find(s => {
        const sl = s.toLowerCase();
        return (awayFragment && sl.includes(awayFragment)) ||
               (homeFragment && sl.includes(homeFragment));
      });
      if (match) {
        why = truncateAtWord(stripMarkdown(match.trim()), 82);
      }
    }

    framings.push({
      away,
      home,
      spread:  g.spread ?? g.homeSpread ?? null,
      time:    g.time || formatTimePST(g.commenceTime) || formatTimePST(g.startTime) || null,
      network: g.network || g.broadcastName || g.broadcast || null,
      why,
    });
    if (framings.length >= 3) break;
  }
  return framings;
}

/**
 * Build 3–4 "Maximus Says" editorial bullets for Slide 1.
 * Pulls the highest-signal sentence from each section so Slide 1 reads
 * like a cross-section morning briefing — not just a recap.
 *
 * Priority order:
 *   1. Betting/ATS angle (¶4) — most actionable
 *   2. Top game to watch framing (¶3 → gamesToWatch[0])
 *   3. Title race leader sentence (¶2)
 *   4. Editorial closer (¶5 / voiceLine)
 *   5. Fill from ¶1 recap sentences if still under 3 bullets
 */
function buildMaximusSays(parsed, { gamesToWatch, titleRace, bettingAngle, voiceLine }) {
  const bullets = [];
  const used = new Set();

  function addBullet(text) {
    if (!text || text.length < 20) return false;
    const clean = truncateAtWord(text, 102);
    if (used.has(clean)) return false;
    bullets.push(clean);
    used.add(clean);
    return true;
  }

  // 1. ATS angle — most actionable edge
  if (bettingAngle) addBullet(bettingAngle);

  // 2. Top game storyline
  const topGameStory = gamesToWatch?.[0]?.storyline;
  if (topGameStory) addBullet(topGameStory);

  // 3. Title race leader
  if (titleRace?.length > 0 && bullets.length < 3) {
    const leader = titleRace[0];
    const sentence = `${leader.team} leads the title race at ${leader.americanOdds}.`;
    addBullet(sentence);
  }

  // 4. Voice closer from ¶5
  if (voiceLine && bullets.length < 4) addBullet(voiceLine);

  // 5. Fill from ¶3 today/tomorrow narrative
  if (parsed.todayTomorrow && bullets.length < 3) {
    const sentences = toSentences(stripMarkdown(parsed.todayTomorrow));
    for (const s of sentences) {
      if (bullets.length >= 4) break;
      addBullet(s);
    }
  }

  // 6. Fill from ¶1 recap if still light
  if (parsed.recap && bullets.length < 3) {
    const sentences = toSentences(stripMarkdown(parsed.recap));
    for (const s of sentences) {
      if (bullets.length >= 4) break;
      addBullet(s);
    }
  }

  return bullets.slice(0, 4);
}

/**
 * Build a social-ready caption narrative string from parsed chatbot sections + picks.
 * Anchors on ¶4 (ATS spotlight — most actionable) and ¶5 closer (editorial hook).
 */
function buildCaptionNarrative(parsed, picks) {
  const parts = [];

  // ATS spotlight — lead with the edge
  if (parsed.atsSpotlight) {
    const atsClean = truncateAtWord(stripMarkdown(parsed.atsSpotlight), 220);
    parts.push(atsClean);
  }

  // ¶2 odds pulse — title market framing
  if (parsed.oddsPulse && parts.length < 2) {
    const oddsFirstSentence = toSentences(stripMarkdown(parsed.oddsPulse))[0] || '';
    if (oddsFirstSentence.length > 25) {
      parts.push(truncateAtWord(oddsFirstSentence, 110));
    }
  }

  // News pulse closing sentence — punchy editorial voice
  const closer = closingSentence(parsed.newsPulse);
  if (closer && closer.length > 20) {
    parts.push(closer);
  }

  // Top algorithmic pick as concrete call-to-action
  if (picks?.length > 0 && picks[0]?.pickLine) {
    parts.push(`Top lean: ${picks[0].pickLine}.`);
  }

  return parts.filter(Boolean).join(' ');
}

// ─── Editorial section parsers ────────────────────────────────────────────────

/**
 * Parse last-night score highlights from the recap paragraph (¶1).
 * Looks for basketball score patterns (NN-NN) with surrounding team names.
 *
 * @param {string} recapText
 * @returns {Array<{ teamA: string, teamB: string, score: string, summaryLine: string }>}
 */
function parseLastNightHighlights(recapText) {
  if (!recapText) return [];
  const clean = stripMarkdown(recapText);
  const sentences = toSentences(clean);
  const highlights = [];

  for (const sentence of sentences) {
    const scoreMatch = sentence.match(/\b(\d{2,3})\s*[-–]\s*(\d{2,3})\b/);
    if (!scoreMatch) continue;
    const s1 = parseInt(scoreMatch[1], 10);
    const s2 = parseInt(scoreMatch[2], 10);
    // Basketball scores sit in this range
    if (s1 < 40 || s1 > 165 || s2 < 40 || s2 > 165) continue;

    let teamA = '';
    let teamB = '';
    const before = sentence.slice(0, scoreMatch.index).trim();

    // "TeamA verb TeamB"
    const verbMatch = before.match(
      /^(.+?)\s+(?:defeated|beat|edged|topped|downed|outlasted|handled|rolled\s+past|routed|crushed|bested|upended|upset|knocked\s+off|blew\s+out|escaped|survived|overcame|held\s+off)\s+(.+?)[\s,]*$/i,
    );
    if (verbMatch) {
      teamA = verbMatch[1].replace(/^(?:No\.\s*\d+\s+|#\d+\s+)/, '').trim();
      teamB = verbMatch[2].replace(/^(?:No\.\s*\d+\s+|#\d+\s+)/, '').trim();
    } else {
      const overMatch = before.match(/^(.+?)\s+over\s+(.+?)[\s,]*$/i);
      if (overMatch) {
        teamA = overMatch[1].replace(/^(?:No\.\s*\d+\s+|#\d+\s+)/, '').trim();
        teamB = overMatch[2].replace(/^(?:No\.\s*\d+\s+|#\d+\s+)/, '').trim();
      } else if (before.length > 3) {
        teamA = before.replace(/^(?:No\.\s*\d+\s+|#\d+\s+)/, '').trim();
      }
    }

    if (!teamA) continue;

    highlights.push({
      teamA,
      teamB,
      score: `${scoreMatch[1]}-${scoreMatch[2]}`,
      summaryLine: truncateAtWord(sentence, 98),
    });
    if (highlights.length >= 4) break;
  }
  return highlights;
}

/**
 * Parse championship title race from the odds-pulse paragraph (¶2).
 * Looks for American odds patterns (+XXX / -XXX) near team names.
 *
 * @param {string} oddsPulseText
 * @returns {Array<{ team: string, americanOdds: string, impliedProbability: number, commentary: string }>}
 */
function parseTitleRace(oddsPulseText) {
  if (!oddsPulseText) return [];
  const clean = stripMarkdown(oddsPulseText);
  const titleRace = [];
  const used = new Set();

  // IMPORTANT: Do NOT use the 'i' flag here.
  // With 'gi', [A-Z] becomes case-insensitive and sentence fragments like
  // "sitting pretty at +300" get captured as team names. Case-sensitive only.
  const patterns = [
    // "Duke (-200)" or "Duke Blue Devils (+350)" — parenthetical odds
    /([A-Z][A-Za-z'&.]+(?:\s+[A-Z][A-Za-z'&.]+){0,3})\s*\(([-+]\d{3,4})\)/g,
    // "Duke at +350" or "Duke Blue Devils sits at +350" — inline odds
    /([A-Z][A-Za-z'&.]+(?:\s+[A-Z][A-Za-z'&.]+){0,3})\s+(?:at|sits?\s+at|has|is\s+at)\s+([-+]\d{3,4})/g,
  ];

  // Words that can't be team names even if capitalized at sentence start
  const SKIP_WORDS = new Set([
    'The', 'This', 'That', 'Their', 'These', 'Those', 'With', 'From', 'When', 'Then', 'They',
    'Looking', 'Based', 'Currently', 'Given', 'Being', 'Having', 'Sitting', 'Taking',
    'Perhaps', 'Meanwhile', 'However', 'Despite', 'Early', 'Still', 'Also', 'Even',
    'Over', 'Under', 'Into', 'Onto', 'Upon', 'About', 'Among', 'Between',
  ]);

  function pushEntry(team, oddsRaw, matchIndex, matchLen) {
    if (!team || team.length < 3 || SKIP_WORDS.has(team)) return false;
    if (used.has(team.toLowerCase())) return false;
    if (!/^[A-Z]/.test(team)) return false;
    const teamWords = team.split(/\s+/);
    if (!teamWords.every(w => /^[A-Z]/.test(w))) return false;

    const impliedProbability = oddsRaw < 0
      ? Math.round((-oddsRaw / (-oddsRaw + 100)) * 100)
      : Math.round((100 / (oddsRaw + 100)) * 100);

    const start = Math.max(0, matchIndex - 20);
    const end   = Math.min(clean.length, matchIndex + matchLen + 110);
    const commentary = truncateAtWord(clean.slice(start, end).trim(), 82);

    titleRace.push({
      team,
      americanOdds: oddsRaw > 0 ? `+${oddsRaw}` : String(oddsRaw),
      impliedProbability,
      commentary,
    });
    used.add(team.toLowerCase());
    return true;
  }

  // Pass 1: strict patterns (team immediately followed by odds verb)
  for (const re of patterns) {
    re.lastIndex = 0;
    let match;
    while ((match = re.exec(clean)) !== null) {
      pushEntry(match[1].trim(), parseInt(match[2], 10), match.index, match[0].length);
      if (titleRace.length >= 6) break;
    }
    if (titleRace.length >= 6) break;
  }

  // Pass 2: loose pattern — handles "Michigan Wolverines are sitting pretty ... at +300"
  // Only runs when strict patterns found too few entries.
  // Requires ≥2 all-cap-first words (multi-word proper noun), bounded prose gap.
  if (titleRace.length < 3) {
    const looseRe = /([A-Z][A-Za-z'&.]+\s+[A-Z][A-Za-z'&.]+(?:\s+[A-Z][A-Za-z'&.]+){0,2})\b[^.!?\n]{1,90}?([-+]\d{3,4})\b/g;
    looseRe.lastIndex = 0;
    let m;
    while ((m = looseRe.exec(clean)) !== null && titleRace.length < 6) {
      pushEntry(m[1].trim(), parseInt(m[2], 10), m.index, m[0].length);
    }
  }

  return titleRace
    .sort((a, b) => b.impliedProbability - a.impliedProbability)
    .slice(0, 5);
}

/** Format an ISO timestamp to "7:30 PM PT" style, or return null. */
function formatTimePST(iso) {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleTimeString('en-US', {
      hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles',
    }) + ' PT';
  } catch { return null; }
}

/**
 * Build enriched games-to-watch entries from chatbot today/tomorrow paragraph (¶3) + games data.
 *
 * @param {string} todayText
 * @param {string} newsPulseText
 * @param {Array}  games
 * @returns {Array<{ matchup: string, away: string, home: string, spread: string|null, time: string|null, network: string|null, storyline: string|null }>}
 */
function parseGamesToWatch(todayText, newsPulseText, games) {
  const allText = `${todayText || ''} ${newsPulseText || ''}`;
  const sentences = toSentences(allText);
  const result = [];

  for (const g of games) {
    if (result.length >= 4) break;
    const away = g.awayTeam || '';
    const home = g.homeTeam || '';
    if (!away && !home) continue;

    const awayFrag = away.toLowerCase().split(/\s+/).pop() ?? '';
    const homeFrag = home.toLowerCase().split(/\s+/).pop() ?? '';

    const matchSentence = sentences.find(s => {
      const sl = s.toLowerCase();
      return (awayFrag && sl.includes(awayFrag)) || (homeFrag && sl.includes(homeFrag));
    });

    const spread = g.spread ?? g.homeSpread ?? null;
    const spreadNum = spread != null ? parseFloat(spread) : null;
    const spreadStr = spreadNum != null
      ? (spreadNum > 0 ? `+${spreadNum}` : String(spreadNum))
      : null;

    // Resolve game time: prefer pre-formatted, then parse ISO timestamps
    const gameTime = g.time
      || formatTimePST(g.commenceTime)
      || formatTimePST(g.startTime)
      || null;

    // Resolve network: odds API games don't have it; ESPN games may have 'network' or 'broadcastName'
    const gameNetwork = g.network || g.broadcastName || g.broadcast || null;

    result.push({
      matchup:   `${away} @ ${home}`,
      away,
      home,
      spread:    spreadStr,
      time:      gameTime,
      network:   gameNetwork,
      storyline: matchSentence ? truncateAtWord(stripMarkdown(matchSentence), 92) : null,
    });
  }
  return result;
}

/**
 * Extract ATS edges from the ATS spotlight paragraph (¶4) and structured atsLeaders data.
 *
 * @param {string} atsText
 * @param {object|null} atsLeaders
 * @returns {Array<{ team: string, atsRate: number, timeframe: string, insight: string }>}
 */
function parseAtsEdges(atsText, atsLeaders) {
  const edges = [];
  const used = new Set();

  if (atsText) {
    const clean = stripMarkdown(atsText);
    const sentences = toSentences(clean);

    const coverPatterns = [
      /([A-Z][A-Za-z'&.]+(?:\s+[A-Z][A-Za-z'&.]+){0,2})\s+(?:is\s+)?covering\s+at\s+(\d+)%/gi,
      /([A-Z][A-Za-z'&.]+(?:\s+[A-Z][A-Za-z'&.]+){0,2})\s+(?:has\s+)?covers?\s+(\d+)%/gi,
      /([A-Z][A-Za-z'&.]+(?:\s+[A-Z][A-Za-z'&.]+){0,2})\s+at\s+(\d+)%\s+ATS/gi,
      /([A-Z][A-Za-z'&.]+(?:\s+[A-Z][A-Za-z'&.]+){0,2})\s+(\d+)%\s+(?:ATS|cover)/gi,
    ];

    for (const re of coverPatterns) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(clean)) !== null) {
        const team = m[1].trim();
        const rate = parseInt(m[2], 10);
        if (used.has(team.toLowerCase())) continue;
        if (rate < 30 || rate > 95) continue;

        const insight = sentences.find(s =>
          s.toLowerCase().includes(team.toLowerCase())
        );

        edges.push({
          team,
          atsRate:   rate,
          timeframe: 'season',
          wl:        null,
          insight:   insight ? truncateAtWord(insight, 88) : '',
        });
        used.add(team.toLowerCase());
        if (edges.length >= 4) break;
      }
      if (edges.length >= 4) break;
    }
  }

  // Fill remaining slots from structured atsLeaders data
  if (atsLeaders?.best) {
    for (const leader of atsLeaders.best) {
      if (edges.length >= 4) break;
      const name = leader.team || leader.name || '';
      if (!name || used.has(name.toLowerCase())) continue;
      const raw = leader.coverPct ?? leader.atsPercent ?? null;
      if (raw == null) continue;
      const rate = raw > 1 ? Math.round(raw) : Math.round(raw * 100);
      if (rate < 30 || rate > 99) continue;

      // Extract W-L record from sub-window objects (last30 / season / rec)
      const rec = leader.rec || leader.last30 || leader.season || null;
      const wl = rec && (rec.w != null) ? `${rec.w}-${rec.l ?? 0}` : null;
      const gameCount = rec ? ((rec.w ?? 0) + (rec.l ?? 0)) : (leader.games || 0);

      edges.push({
        team:      name,
        atsRate:   rate,
        timeframe: gameCount ? `last ${gameCount}` : 'season',
        wl,
        insight:   '',
      });
      used.add(name.toLowerCase());
    }
  }

  return edges.sort((a, b) => b.atsRate - a.atsRate).slice(0, 4);
}

/**
 * Classify a news headline into a short category tag.
 * @param {string} text
 * @returns {string|null}
 */
function classifyNewsTag(text) {
  if (!text) return null;
  const t = text.toLowerCase();
  if (/upsets?|shocked?|stunning/.test(t)) return 'UPSET';
  if (/injur|out for|day-to-day|doubtful|questionable/.test(t)) return 'INJURY';
  if (/transfer|portal|decommit/.test(t)) return 'TRANSFER';
  if (/tournament|bracket|ncaa|march madness|selection/.test(t)) return 'TOURNEY';
  if (/ranked|top 25|poll|ap /.test(t)) return 'RANKINGS';
  if (/coach|fired|hired|resign/.test(t)) return 'COACHING';
  return null;
}

/**
 * Build news intel bullets from the news-pulse paragraph (¶5) and raw headlines.
 *
 * @param {string} newsPulseText
 * @param {Array}  headlines
 * @returns {Array<{ headline: string, editorialContext: string|null, tag: string|null }>}
 */
function parseNewsIntel(newsPulseText, headlines) {
  const intel = [];
  const used = new Set();

  if (newsPulseText) {
    const clean = stripMarkdown(newsPulseText);
    const rawSentences = toSentences(clean);

    // Re-merge fragments caused by abbreviation splits (Jr., Dr., No., etc.)
    // If a sentence ends with a common abbreviation, merge it with the next sentence.
    const ABBREV_END = /\b(?:Jr|Sr|Dr|Mr|Mrs|Ms|Prof|St|No|vs|etc)\.$/ ;
    const mergedSentences = [];
    let carry = '';
    for (const s of rawSentences) {
      if (carry) {
        if (ABBREV_END.test(carry)) {
          carry = `${carry} ${s}`;
          continue;
        }
        mergedSentences.push(carry);
      }
      carry = s;
    }
    if (carry) mergedSentences.push(carry);

    for (const sentence of mergedSentences) {
      if (intel.length >= 3) break;
      const headline = truncateAtWord(sentence, 100);
      if (headline.length < 20 || used.has(headline)) continue;
      intel.push({ headline, editorialContext: null, tag: classifyNewsTag(headline) });
      used.add(headline);
    }
  }

  for (const h of (headlines || [])) {
    if (intel.length >= 5) break;
    const title = truncateAtWord((h.title || h.headline || '').trim(), 82);
    if (title.length < 15 || used.has(title)) continue;
    intel.push({ headline: title, editorialContext: h.source || null, tag: classifyNewsTag(title) });
    used.add(title);
  }

  return intel.slice(0, 5);
}

// ─── Championship odds fallback for Slide 2 ──────────────────────────────────

/**
 * Build a titleRace array from the structured championship odds map (slug-keyed).
 * Used when chatbot ¶2 parsing returns fewer than 3 entries.
 *
 * @param {Record<string, { bestChanceAmerican?: number }>} oddsMap  - from /api/odds/championship
 * @param {Array}  rankingsTop25 - AP Top 25 (provides display names for slugs)
 * @returns {Array<{ team: string, slug: string, americanOdds: string, impliedProbability: number, commentary: string }>}
 */
function buildTitleRaceFromOdds(oddsMap, rankingsTop25) {
  if (!oddsMap || !Object.keys(oddsMap).length) return [];

  // Build a slug → display name map from AP rankings (most trusted source for display names)
  const nameBySlug = {};
  for (const r of (rankingsTop25 || [])) {
    const rawName = r.teamName || r.name || r.team || '';
    if (!rawName) continue;
    const slug = getTeamSlug(rawName);
    if (slug) nameBySlug[slug] = rawName.replace(/^(?:No\.\s*\d+\s+|#\d+\s+)/, '').trim();
  }

  return Object.entries(oddsMap)
    .filter(([, entry]) => entry?.bestChanceAmerican != null)
    .map(([slug, entry]) => {
      const american = entry.bestChanceAmerican;
      const impliedProbability = american < 0
        ? Math.round((-american / (-american + 100)) * 100)
        : Math.round((100 / (american + 100)) * 100);
      // Use AP rankings name if available, otherwise clean up the slug
      const team = nameBySlug[slug]
        || slug.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
      return {
        team,
        slug,
        americanOdds: american > 0 ? `+${american}` : String(american),
        impliedProbability,
        commentary: '',
      };
    })
    .filter(e => e.impliedProbability > 0)
    .sort((a, b) => b.impliedProbability - a.impliedProbability)
    .slice(0, 8);
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * @typedef {Object} DailyBriefingDigest
 * @property {boolean}     hasChatContent        - Whether AI narrative was available
 * @property {string|null} chatStatus            - 'fresh'|'stale'|'missing'|null
 *
 * — Slide 1: LAST NIGHT'S SHOCKWAVES (¶1) —
 * @property {string}      recapLeadLine         - First energetic sentence of ¶1
 * @property {Array<{teamA:string,teamB:string,score:string,summaryLine:string}>} lastNightHighlights
 * @property {string}      leadNarrative         - Full recap paragraph fallback
 * @property {Array<{text:string,source:string|null}>} topStorylines
 * @property {string[]}    maximusSays           - Cross-section editorial bullets (for caption/alt use)
 *
 * — Slide 2: TITLE MARKET (¶2) —
 * @property {string}      titleMarketLead       - First punchy sentence of ¶2
 * @property {Array<{team:string,americanOdds:string,impliedProbability:number,commentary:string}>} titleRace
 *
 * — Slide 3: WHAT TO WATCH TODAY (¶3) —
 * @property {Array<{matchup:string,away:string,home:string,spread:string|null,time:string|null,network:string|null,storyline:string|null}>} gamesToWatch
 * @property {string}      watchNarrative
 * @property {Array<{away:string,home:string,spread:number|null,time:string|null,why:string|null}>} watchGameFramings
 *
 * — Slide 4: ATS SPOTLIGHT (¶4) —
 * @property {Array<{team:string,atsRate:number,timeframe:string,wl:string|null,insight:string}>} atsEdges
 * @property {string}      atsContextText
 * @property {string}      bettingAngle
 *
 * — Slide 5: IN THE NEWS / MARCH CHAOS (¶5) —
 * @property {string}      newsLead              - First sentence of ¶5 (March framing hook)
 * @property {Array<{headline:string,editorialContext:string|null,tag:string|null}>} newsIntel
 *
 * — Caption —
 * @property {string}      voiceLine             - Punchy editorial closer (last sentence of ¶5)
 * @property {string}      captionNarrative
 *
 * @property {object|null} _parsed               - Raw parsed paragraphs (debug only)
 */

/**
 * Build a structured Daily Briefing Digest from the AI chatbot home summary
 * and structured fallback data.
 *
 * This is the single canonical content source for all five Daily Briefing slides
 * and the caption builder.
 *
 * @param {{
 *   chatSummary?:  string|null,   // Full AI narrative text from /api/chat/homeSummary
 *   chatStatus?:   string|null,   // 'fresh'|'stale'|'missing'
 *   games?:        Array,         // odds.games (structural fallback for watch framings)
 *   headlines?:    Array,         // raw headline objects { title, source, ... }
 *   picks?:        Array,         // Maximus algorithmic picks
 *   atsLeaders?:   object|null,   // { best: [], worst: [] } from ATS data
 * }} opts
 * @returns {DailyBriefingDigest}
 */
export function buildDailyBriefingDigest({
  chatSummary    = null,
  chatStatus     = null,
  games          = [],        // odds.games (upcoming with spreads)
  headlines      = [],
  picks          = [],
  atsLeaders     = null,
  scoresYesterday = [],       // yesterday's completed games (for Slide 1 fallback)
  scores         = [],        // today's all-games from ESPN (for Slide 3 expanded pool)
  rankingsTop25  = [],        // AP Top 25 (for Slide 2 primary entity source)
  upcomingGamesWithSpreads = [], // tomorrow's ESPN games merged with odds (has startTime + network)
  championshipOdds = {},     // slug-keyed odds map — used as Slide 2 fallback when chatbot parse is sparse
} = {}) {
  const parsed = parseChatbotSummary(chatSummary);
  const hasChatContent = !!chatSummary && parsed.paragraphs.length >= 3;

  // ── Structured recap fallback helper ────────────────────────────────────
  // Build recap highlights from ESPN completed-game data when chatbot parse fails.
  function buildHighlightsFromScores(completedGames) {
    return completedGames
      .filter(g => {
        const s = (g.gameStatus || '').toLowerCase();
        return s.includes('final');
      })
      .slice(0, 3)
      .map(g => {
        const hs = parseInt(g.homeScore, 10);
        const as = parseInt(g.awayScore, 10);
        if (isNaN(hs) || isNaN(as)) return null;
        const homeWon = hs > as;
        const winner   = homeWon ? (g.homeTeam || '') : (g.awayTeam || '');
        const loser    = homeWon ? (g.awayTeam || '') : (g.homeTeam || '');
        const winScore = homeWon ? hs : as;
        const lossScore = homeWon ? as : hs;
        if (!winner || !loser) return null;
        return {
          teamA:       winner,
          teamB:       loser,
          score:       `${winScore}-${lossScore}`,
          summaryLine: null,
        };
      })
      .filter(Boolean);
  }

  // ── Slide 1: LAST NIGHT'S SHOCKWAVES ────────────────────────────────────
  let lastNightHighlights = hasChatContent
    ? parseLastNightHighlights(parsed.recap)
    : [];

  // Fallback to structured scoresYesterday when chatbot parse returns empty
  if (!lastNightHighlights.length && scoresYesterday.length > 0) {
    lastNightHighlights = buildHighlightsFromScores(scoresYesterday);
  }
  // Final fallback: today's completed games
  if (!lastNightHighlights.length && scores.length > 0) {
    lastNightHighlights = buildHighlightsFromScores(scores);
  }

  const leadNarrative = hasChatContent
    ? truncateAtWord(stripMarkdown(parsed.recap), 200)
    : '';

  // First energetic sentence of ¶1 for the card hook ("What a night in…")
  const recapLeadLine = hasChatContent && parsed.recap
    ? truncateAtWord(toSentences(stripMarkdown(parsed.recap))[0] || '', 130)
    : '';

  const topStorylines = hasChatContent
    ? buildStorylines(parsed.recap, parsed.newsPulse, headlines)
    : headlines.slice(0, 5).map(h => ({
        text: truncateAtWord((h.title || h.headline || '').trim(), 85),
        source: h.source || null,
      })).filter(b => b.text.length > 10);

  // ── Slide 2: TITLE MARKET ────────────────────────────────────────────────
  // Source-of-truth hierarchy:
  //   1. Chatbot ¶2 parsing (when available and produces ≥ 3 entries)
  //   2. Structured championship odds map (from /api/odds/championship — most reliable)
  //   3. Empty (Slide 2 falls back to AP rankings-only mode)
  const chatbotTitleRace = hasChatContent ? parseTitleRace(parsed.oddsPulse) : [];
  const structuredTitleRace = buildTitleRaceFromOdds(championshipOdds, rankingsTop25);

  // Merge: use chatbot entries, supplement gaps with structured odds
  let titleRace = chatbotTitleRace;
  if (structuredTitleRace.length > 0) {
    if (chatbotTitleRace.length < 3) {
      // Not enough chatbot entries — prefer structured source
      titleRace = structuredTitleRace;
    } else {
      // Chatbot has entries — supplement any teams that are missing odds
      const existingTeams = new Set(chatbotTitleRace.map(e => getTeamSlug(e.team) || e.team.toLowerCase()));
      const extra = structuredTitleRace.filter(e => e.slug && !existingTeams.has(e.slug));
      titleRace = [...chatbotTitleRace, ...extra].slice(0, 8);
    }
  }

  // First punchy sentence of ¶2 for the card framing ("Duke sits comfortably…")
  const titleMarketLead = hasChatContent && parsed.oddsPulse
    ? truncateAtWord(toSentences(stripMarkdown(parsed.oddsPulse))[0] || '', 140)
    : '';

  // ── Slide 3: TODAY'S GAMES TO WATCH ─────────────────────────────────────
  // Expand game pool: odds games first, then all ESPN schedule games (deduplicated).
  // Use slug-based keys for reliable de-duplication across different team name formats.
  function makeGameKey(g) {
    const a = getTeamSlug(g.awayTeam || '') || (g.awayTeam || '').toLowerCase().trim().slice(0, 8);
    const h = getTeamSlug(g.homeTeam || '') || (g.homeTeam || '').toLowerCase().trim().slice(0, 8);
    return `${a}|${h}`;
  }

  const upcomingScores = scores.filter(g => {
    const s = (g.gameStatus || '').toLowerCase();
    return !s.includes('final');
  });
  const seenGameKeys = new Set(games.map(makeGameKey));
  const extraGames = [...upcomingScores, ...upcomingGamesWithSpreads].filter(g => {
    const key = makeGameKey(g);
    if (seenGameKeys.has(key)) return false;
    seenGameKeys.add(key);
    return true;
  });
  const expandedGamePool = [...games, ...extraGames];

  const gamesToWatch = hasChatContent
    ? parseGamesToWatch(parsed.todayTomorrow, parsed.newsPulse, expandedGamePool)
    : expandedGamePool.slice(0, 4).map(g => ({
        matchup:   `${g.awayTeam || ''} @ ${g.homeTeam || ''}`,
        away:      g.awayTeam || '',
        home:      g.homeTeam || '',
        spread:    null,
        time:      g.time || null,
        network:   g.network || g.broadcast || null,
        storyline: null,
      }));

  // Preserved for backward-compat (Slide 3 legacy path)
  const watchNarrative = hasChatContent && parsed.todayTomorrow
    ? truncateAtWord(stripMarkdown(parsed.todayTomorrow), 170)
    : '';

  const watchGameFramings = hasChatContent
    ? buildWatchFramings(parsed.todayTomorrow, parsed.newsPulse, expandedGamePool)
    : expandedGamePool.slice(0, 3).map(g => ({
        away:    g.awayTeam || '',
        home:    g.homeTeam || '',
        spread:  g.spread ?? g.homeSpread ?? null,
        time:    g.time || null,
        network: g.network || g.broadcast || null,
        why:     null,
      }));

  // ── Slide 4: MARKET EDGE — ATS TRENDS ───────────────────────────────────
  const atsEdges = parseAtsEdges(
    hasChatContent ? parsed.atsSpotlight : '',
    atsLeaders,
  );

  // Prefer structured ATS data for the context sentence so the framing matches the cards.
  // If structured leaders are available, build from them directly; otherwise fall back to chatbot ¶4.
  function buildAtsContextFromEdges(edges) {
    if (!edges.length) return '';
    const leader = edges[0];
    const pct    = leader.atsRate != null ? Math.round(leader.atsRate) : null;
    const tf     = leader.timeframe || 'last 30';
    const wl     = leader.wl ? ` (${leader.wl})` : '';
    if (pct != null) {
      return `ATS SPOTLIGHT: ${leader.team} is covering ${pct}%${wl} ${tf} — one of the strongest persistent edges in NCAAM right now.`;
    }
    return `ATS SPOTLIGHT: ${leader.team} leads the conference in ATS performance ${tf}.`;
  }

  const atsContextText = atsEdges.length > 0
    ? buildAtsContextFromEdges(atsEdges)
    : (hasChatContent && parsed.atsSpotlight
      ? truncateAtWord(stripMarkdown(parsed.atsSpotlight), 190)
      : '');

  const bettingAngle = hasChatContent
    ? extractBettingAngle(parsed.atsSpotlight)
    : '';

  // ── Slide 5: IN THE NEWS / MARCH CHAOS ───────────────────────────────────
  const newsIntel = parseNewsIntel(
    hasChatContent ? parsed.newsPulse : '',
    headlines,
  );

  // Opening framing sentence from ¶5 ("This is where March Madness begins…")
  const newsLead = hasChatContent && parsed.newsPulse
    ? truncateAtWord(toSentences(stripMarkdown(parsed.newsPulse))[0] || '', 130)
    : '';

  // ── Caption voice line — prefers short punchy sentence ──────────────────
  const voiceLine = hasChatContent
    ? (closingSentence(parsed.newsPulse) || closingSentence(parsed.atsSpotlight))
    : '';

  const captionNarrative = hasChatContent
    ? buildCaptionNarrative(parsed, picks)
    : '';

  // ── Slide 1 — HERE'S YOUR EDGE TODAY (Maximus Says) ─────────────────────
  const maximusSays = hasChatContent
    ? buildMaximusSays(parsed, { gamesToWatch, titleRace, bettingAngle, voiceLine })
    : [];

  return {
    hasChatContent,
    chatStatus,
    // Slide 1 — LAST NIGHT'S SHOCKWAVES (¶1)
    recapLeadLine,
    lastNightHighlights,
    leadNarrative,
    topStorylines,
    maximusSays,
    // Slide 2 — TITLE MARKET (¶2)
    titleMarketLead,
    titleRace,
    // Slide 3 — WHAT TO WATCH TODAY (¶3)
    gamesToWatch,
    watchNarrative,
    watchGameFramings,
    // Slide 4 — ATS SPOTLIGHT (¶4)
    atsEdges,
    atsContextText,
    bettingAngle,
    // Slide 5 — IN THE NEWS / MARCH CHAOS (¶5)
    newsLead,
    newsIntel,
    // Caption
    voiceLine,
    captionNarrative,
    // Structured reference data (passed through for slide use)
    rankingsTop25,  // AP Top 25 array — used by Slide 2 as canonical entity source
    // Raw paragraphs (debug only)
    _parsed: hasChatContent ? parsed : null,
  };
}
