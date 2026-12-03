/**
 * MemberHome — the signed-in home hub at "/".
 *
 * One screen that answers "what is on right now": every sport with its
 * live slate status, the model's top play in each in-season sport, the
 * teams the user follows, and the latest headlines.
 *
 * Sport status is read from each sport's live slate, never hardcoded, so
 * the page cannot keep saying "Playoffs Live" in November.
 */

import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { WorkspaceId, WORKSPACES, SeasonState, orderWorkspacesForDisplay } from '../../workspaces/config';
import { getVisibleWorkspaces } from '../../workspaces/access';
import { useAuth } from '../../context/AuthContext';
import { useUserProfile } from '../../hooks/useUserProfile';
import usePinnedTeams from '../../hooks/usePinnedTeams';
import WorkspaceLogo from '../../components/layout/WorkspaceLogo';
import { resolveTeamLogo } from '../../utils/teamLogo';
import { resolveConviction } from '../../features/picks/conviction';
import { fetchNflGames, fetchNflHeadlines } from '../../api/nfl';
import { fetchNbaHeadlines } from '../../api/nbaNews';
import { fetchMlbHeadlines } from '../../api/mlbNews';
import { getNflTeamBySlug } from '../../sports/nfl/teams';
import { getNbaTeamBySlug } from '../../sports/nba/teams';
import { MLB_TEAMS } from '../../sports/mlb/teams';
import { getTeamBySlug as getNcaamTeamBySlug } from '../../data/teams';
import { mascotFor } from '../../brand/mascots';
import SeasonCountdown from '../../components/season/SeasonCountdown';
import useNflTeamHub from '../../hooks/useNflTeamHub';
import FollowedTeamCard from '../../components/follow/FollowedTeamCard';
import NflTeamStrip from '../../components/nfl/NflTeamStrip';
import styles from './MemberHome.module.css';

const META = {
  title: 'Maximus Sports — AI-Powered Sports Intelligence',
  description: 'Maximus Sports is an AI-powered sports intelligence platform for the NFL, NBA, MLB and college basketball. Team intel, odds insights, picks, season outlooks, and editorial briefings.',
  url: 'https://maximussports.ai',
  image: 'https://maximussports.ai/og.png',
};

/** Pages each sport card links to, beyond its briefing. */
const QUICK_LINKS = {
  [WorkspaceId.NFL]: [['Games', '/games'], ['Picks', '/insights'], ['Teams', '/teams'], ['Season', '/season-model']],
  // The bracket link comes back with the playoffs (see the NBA workspace's capabilities).
  [WorkspaceId.NBA]: [['Games', '/games'], ['Picks', '/insights'], ['Teams', '/teams'], WORKSPACES[WorkspaceId.NBA].capabilities.bracketology ? ['Bracket', '/bracketology'] : ['News', '/news']],
  [WorkspaceId.MLB]: [['Games', '/games'], ['Picks', '/insights'], ['Teams', '/teams'], ['Season', '/season-model']],
  [WorkspaceId.CBB]: [['Games', '/games'], ['Insights', '/insights'], ['Teams', '/teams'], ['Bracket', '/bracketology']],
};

/** A completed season has no slate or new picks; link to what is still useful. */
const OFFSEASON_LINKS = [['Recap', ''], ['Teams', '/teams'], ['News', '/news'], ['Season', '/season-model']];

const PICKS_ENDPOINT = {
  [WorkspaceId.NFL]: '/api/nfl/picks/built',
  [WorkspaceId.NBA]: '/api/nba/picks/built',
  [WorkspaceId.MLB]: '/api/mlb/picks/built',
};

function getJson(url) {
  return fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
}

function isToday(iso) {
  if (!iso) return false;
  const d = new Date(iso);
  const now = new Date();
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
}

function plural(n, word) { return `${n} ${word}${n === 1 ? '' : 's'}`; }

/** News feeds append " - Source" to titles; the source has its own line. */
function cleanTitle(title, source) {
  const t = String(title || '').trim();
  if (source && t.endsWith(` - ${source}`)) return t.slice(0, -(source.length + 3));
  return t;
}

/** Team logo that removes itself if the image fails, so no broken icon shows. */
function Logo({ src }) {
  if (!src) return null;
  return <img src={src} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />;
}

/** Slate status for a daily sport (MLB, NBA): games on today's date. */
function dailyStatus(games) {
  const today = (games || []).filter((g) => isToday(g.startTime) || g.status === 'live');
  const live = today.filter((g) => g.status === 'live').length;
  const upcoming = today.filter((g) => g.status === 'upcoming').length;
  const final = today.filter((g) => g.status === 'final').length;
  if (today.length === 0) return { tone: 'idle', pill: 'No games today', line: 'Nothing on the schedule today.', live: 0, count: 0 };
  const bits = [];
  if (upcoming) bits.push(`${upcoming} to play`);
  if (final) bits.push(`${final} final`);
  return {
    tone: live ? 'live' : 'active',
    pill: live ? `${live} live` : plural(today.length, 'game') + ' today',
    line: live ? [`${plural(live, 'game')} in progress`, ...bits].join(' · ') : bits.join(' · '),
    live,
    count: today.length,
  };
}

/** Slate status for the NFL: the whole week. */
function weeklyStatus(slate) {
  const { games = [], counts = {}, week, seasonType } = slate || {};
  if (games.length === 0) return { tone: 'idle', pill: 'No games this week', line: 'The next slate appears once the schedule posts.', live: 0, count: 0 };
  const label = seasonType === 3 ? 'Playoffs' : week != null ? `Week ${week}` : 'This week';
  const bits = [];
  if (counts.upcoming) bits.push(`${counts.upcoming} to play`);
  if (counts.final) bits.push(`${counts.final} final`);
  return {
    tone: counts.live ? 'live' : 'active',
    pill: counts.live ? `${label} · ${counts.live} live` : label,
    line: counts.live ? [`${plural(counts.live, 'game')} in progress`, ...bits].join(' · ') : `${plural(games.length, 'game')} · ${bits.join(' · ')}`,
    live: counts.live || 0,
    count: games.length,
  };
}

/** Slate status for NCAAM, whose scores come from the legacy home feed. */
function ncaamStatus(scores) {
  const games = Array.isArray(scores) ? scores : [];
  if (games.length === 0) return { tone: 'idle', pill: 'No games today', line: 'Nothing on the schedule today.', live: 0, count: 0 };
  const state = (g) => String(g.gameStatus || g.status || '').toLowerCase();
  const final = games.filter((g) => g.isFinal || state(g).includes('final')).length;
  // In-progress games read "1st 8:32", "2nd 0:41", "Q3 4:10" or "Halftime".
  const live = games.filter((g) => !g.isFinal && /^(1st|2nd|q\d)\b|halftime|in progress|end of/.test(state(g))).length;
  const upcoming = Math.max(0, games.length - final - live);
  const bits = [];
  if (upcoming) bits.push(`${upcoming} to play`);
  if (final) bits.push(`${final} final`);
  return {
    tone: live ? 'live' : 'active',
    pill: live ? `${live} live` : plural(games.length, 'game') + ' today',
    line: live ? [`${plural(live, 'game')} in progress`, ...bits].join(' · ') : bits.join(' · '),
    live,
    count: games.length,
  };
}

function completedStatus(ws) {
  const ch = ws.championship;
  return {
    tone: 'idle',
    pill: 'Offseason',
    line: ch ? `${ch.champion} won the ${ch.eventName || 'title'}, ${ch.score} over the ${ch.runnerUp}.` : 'Recap, team intel and picks history.',
    live: 0,
    count: 0,
    completed: true,
  };
}

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'Good evening';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

function pinnedTeamInfo(sport, slug) {
  if (sport === 'nfl') {
    const t = getNflTeamBySlug(slug);
    return t && { name: t.name, to: `/nfl/teams/${slug}`, logo: resolveTeamLogo({ sport: 'nfl', slug }) };
  }
  if (sport === 'nba') {
    const t = getNbaTeamBySlug(slug);
    return t && { name: t.name, to: `/nba/teams/${slug}`, logo: resolveTeamLogo({ sport: 'nba', slug }) };
  }
  if (sport === 'mlb') {
    const t = MLB_TEAMS.find((x) => x.slug === slug);
    return t && { name: t.name, to: `/mlb/teams/${slug}`, logo: resolveTeamLogo({ sport: 'mlb', slug }) };
  }
  const t = getNcaamTeamBySlug(slug);
  return t && { name: t.name, to: `/ncaam/teams/${slug}`, logo: null };
}

function SportCard({ ws, status }) {
  const completed = ws.seasonState === SeasonState.COMPLETED;
  const links = completed ? OFFSEASON_LINKS : (QUICK_LINKS[ws.id] || []);
  const bracketPath = ws.id === WorkspaceId.CBB ? '/bracketology' : `${ws.routeBase}/bracketology`;
  return (
    <article className={styles.sportCard} style={{ '--accent': ws.theme?.accent, '--accent-rgb': ws.theme?.accentRgb }}>
      <Link to={ws.routeBase} className={styles.sportMain} aria-label={`Open ${ws.label}`}>
        <span className={styles.sportTop}>
          <span className={styles.sportLogo}><WorkspaceLogo workspace={ws} size={26} /></span>
          <span className={styles.sportId}>
            <span className={styles.sportName}>{ws.shortLabel}</span>
            <span className={styles.sportLabel}>{ws.label}</span>
          </span>
          {status ? (
            <span className={`${styles.status} ${styles[`status_${status.tone}`]}`}>
              {status.tone === 'live' && <span className={styles.liveDot} aria-hidden />}
              {status.pill}
            </span>
          ) : (
            <span className={`${styles.status} ${styles.statusLoading}`} aria-hidden />
          )}
        </span>
        <span className={styles.sportLine}>{status ? status.line : ' '}</span>
        {completed && ws.nextSeason && (
          <SeasonCountdown nextSeason={ws.nextSeason} variant="inline" className={styles.sportCountdown} />
        )}
        <span className={styles.sportCta}>{completed ? 'Open recap' : 'Open briefing'} <span aria-hidden>→</span></span>
        <img
          src={mascotFor(ws.id).render}
          alt=""
          aria-hidden="true"
          className={styles.sportMascot}
          loading="lazy"
          decoding="async"
        />
      </Link>
      <nav className={styles.sportLinks} aria-label={`${ws.shortLabel} pages`}>
        {links.map(([label, path]) => (
          <Link key={label} to={path === '/bracketology' ? bracketPath : `${ws.routeBase}${path}`}>{label}</Link>
        ))}
      </nav>
    </article>
  );
}

function TopPlayRow({ ws, pick }) {
  const away = pick.matchup?.awayTeam;
  const home = pick.matchup?.homeTeam;
  const conviction = resolveConviction(pick);
  const logo = (team) => resolveTeamLogo({ sport: ws.id, slug: team?.slug, team });
  let when = '';
  try {
    when = new Date(pick.matchup?.startTime).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  } catch { /* leave blank */ }
  return (
    <Link to={`${ws.routeBase}/insights`} className={styles.playRow}>
      <span className={styles.playSport}>{ws.shortLabel}</span>
      <span className={styles.playMatchup}>
        <Logo src={logo(away)} />
        <span>{away?.shortName}</span>
        <span className={styles.at}>at</span>
        <Logo src={logo(home)} />
        <span>{home?.shortName}</span>
        {when && <span className={styles.playWhen}>{when}</span>}
      </span>
      <span className={styles.playPick}>{pick.selection?.label || pick.pick?.label}</span>
      {conviction != null && (
        <span className={styles.playScore} title="Conviction, 0 to 100">
          <span className={styles.playScoreNum}>{conviction}</span>
          <span className={styles.playMeter} aria-hidden="true">
            <span style={{ width: `${Math.max(4, Math.min(100, conviction))}%` }} />
          </span>
        </span>
      )}
    </Link>
  );
}

export default function MemberHome() {
  const { user } = useAuth();
  const { profile } = useUserProfile();
  const { pinnedTeams: nflPins } = usePinnedTeams({ sport: 'nfl' });
  const { pinnedTeams: nbaPins } = usePinnedTeams({ sport: 'nba' });
  const { pinnedTeams: mlbPins } = usePinnedTeams({ sport: 'mlb' });
  const { pinnedTeams: ncaamPins } = usePinnedTeams({ sport: 'ncaam' });
  const { bySlug: nflHub } = useNflTeamHub(nflPins);

  const sports = useMemo(() => orderWorkspacesForDisplay(getVisibleWorkspaces(user)), [user]);

  const [status, setStatus] = useState({});
  const [topPlays, setTopPlays] = useState(null);
  const [news, setNews] = useState({});

  useEffect(() => {
    let cancelled = false;
    const put = (id, value) => { if (!cancelled) setStatus((prev) => ({ ...prev, [id]: value })); };

    for (const ws of sports) {
      if (ws.seasonState === SeasonState.COMPLETED) { put(ws.id, completedStatus(ws)); continue; }
      if (ws.id === WorkspaceId.NFL) fetchNflGames().then((d) => put(ws.id, weeklyStatus(d)));
      else if (ws.id === WorkspaceId.NBA || ws.id === WorkspaceId.MLB) {
        getJson(`/api/${ws.id}/live/games?status=all`).then((d) => put(ws.id, dailyStatus(d?.games)));
      } else {
        getJson('/api/home/fast').then((d) => put(ws.id, d
          ? ncaamStatus(d.scoresToday)
          : { tone: 'active', pill: 'In season', line: 'Briefing, games and picks.', live: 0, count: 0 }));
      }
    }

    const active = sports.filter((ws) => ws.seasonState === SeasonState.ACTIVE && PICKS_ENDPOINT[ws.id]);
    Promise.all(active.map((ws) => getJson(PICKS_ENDPOINT[ws.id]))).then((boards) => {
      if (cancelled) return;
      setTopPlays(active
        .map((ws, i) => ({ ws, pick: boards[i]?.topPick || boards[i]?.tiers?.tier1?.[0] || boards[i]?.tiers?.tier2?.[0] || null }))
        .filter((x) => x.pick));
    });

    const feeds = {
      [WorkspaceId.NFL]: fetchNflHeadlines,
      [WorkspaceId.NBA]: fetchNbaHeadlines,
      [WorkspaceId.MLB]: fetchMlbHeadlines,
    };
    for (const ws of sports) {
      const load = feeds[ws.id];
      if (!load || ws.seasonState !== SeasonState.ACTIVE) continue;
      load().then((d) => {
        if (!cancelled) setNews((prev) => ({ ...prev, [ws.id]: (d?.headlines || []).slice(0, 4) }));
      });
    }
    return () => { cancelled = true; };
  }, [sports]);

  // Live first, then sports with games on, then the rest in default order.
  const ordered = useMemo(() => {
    const weight = (ws) => {
      const s = status[ws.id];
      if (!s) return 1;
      return s.live > 0 ? 3 : s.count > 0 ? 2 : s.tone === 'idle' ? 0 : 1;
    };
    return [...sports].sort((a, b) => weight(b) - weight(a) || sports.indexOf(a) - sports.indexOf(b));
  }, [sports, status]);

  const pinned = useMemo(() => [
    ...nflPins.map((slug) => pinnedTeamInfo('nfl', slug)),
    ...nbaPins.map((slug) => pinnedTeamInfo('nba', slug)),
    ...mlbPins.map((slug) => pinnedTeamInfo('mlb', slug)),
    ...ncaamPins.map((slug) => pinnedTeamInfo('ncaam', slug)),
  ].filter(Boolean), [nflPins, nbaPins, mlbPins, ncaamPins]);

  // NFL follows get the full card once it loads; everything else is a link.
  const hubCards = nflPins.map((slug) => nflHub[slug]).filter(Boolean);
  const chips = pinned.filter((t) => !hubCards.some((c) => t.to === `/nfl/teams/${c.slug}`));

  const newsColumns = sports.filter((ws) => news[ws.id]?.length > 0);
  const firstName = (profile?.displayName || '').trim().split(/\s+/)[0];
  const liveTotal = Object.values(status).reduce((a, s) => a + (s?.live || 0), 0);
  const statusReady = sports.every((ws) => status[ws.id]);
  const gamesTotal = Object.values(status).reduce((a, s) => a + (s?.count || 0), 0);
  const inSeason = sports.filter((ws) => ws.seasonState === SeasonState.ACTIVE).length;
  const heroStats = [
    ['Live now', statusReady ? liveTotal : null, liveTotal > 0],
    ['Games on the slate', statusReady ? gamesTotal : null, false],
    ['Sports in season', inSeason, false],
  ];

  return (
    <>
      <Helmet>
        <title>{META.title}</title>
        <meta name="description" content={META.description} />
        <link rel="canonical" href={META.url} />
        <meta property="og:title" content={META.title} />
        <meta property="og:description" content={META.description} />
        <meta property="og:url" content={META.url} />
        <meta property="og:image" content={META.image} />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="Maximus Sports" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={META.title} />
        <meta name="twitter:description" content={META.description} />
        <meta name="twitter:image" content={META.image} />
      </Helmet>

      <div className={styles.page}>
        <header className={styles.hero}>
          <div className={styles.heroCopy}>
            <span className={styles.date}>
              {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
            </span>
            <h1 className={styles.title}>
              {greeting()}{firstName ? <>, <span className={styles.titleName}>{firstName}</span></> : ''}
            </h1>
            <p className={styles.subtitle}>
              {liveTotal > 0
                ? `${plural(liveTotal, 'game')} live right now across your sports.`
                : 'Here is what is on across your sports.'}
            </p>
            <dl className={styles.heroStats}>
              {heroStats.map(([label, value, live]) => (
                <div key={label} className={live ? styles.heroStatLive : undefined}>
                  <dd>{value == null ? '–' : value}</dd>
                  <dt>{label}</dt>
                </div>
              ))}
            </dl>
          </div>
          <img
            src={mascotFor('football').render}
            alt=""
            aria-hidden="true"
            className={styles.heroMascot}
            width={487}
            height={900}
            decoding="async"
          />
        </header>

        <section aria-label="Sports">
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>Your sports</h2>
          </div>
          <div className={styles.sportGrid} style={{ '--cols': Math.min(4, Math.max(1, ordered.length)) }}>
            {ordered.map((ws) => <SportCard key={ws.id} ws={ws} status={status[ws.id]} />)}
          </div>
        </section>

        <div className={`${styles.split} ${topPlays !== null && topPlays.length === 0 ? styles.splitSingle : ''}`}>
            {(topPlays === null || topPlays.length > 0) && (
              <section className={`${styles.panel} ${styles.panelDark}`} aria-label="Top plays">
                <div className={styles.panelHead}>
                  <h2 className={styles.panelTitle}>Top plays</h2>
                  <span className={styles.panelSub}>The model’s highest-conviction pick in each sport</span>
                </div>
                {topPlays === null ? (
                  <div className={styles.skeleton} aria-busy="true" />
                ) : (
                  <div className={styles.playList}>
                    {topPlays.map(({ ws, pick }) => <TopPlayRow key={ws.id} ws={ws} pick={pick} />)}
                  </div>
                )}
              </section>
            )}

            <section className={styles.panel} aria-label="Your teams">
              <div className={styles.panelHead}>
                <h2 className={styles.panelTitle}>Your teams</h2>
                <Link to="/settings" className={styles.panelLink}>{pinned.length > 0 ? 'Manage' : 'Choose teams'}</Link>
              </div>
              {pinned.length === 0 ? (
                <div className={styles.followPrompt}>
                  <p>
                    Follow a team and it lives here: its record against the spread, this week’s line and
                    Maximus’s pick, injuries and news.
                  </p>
                  <div className={styles.teamList}>
                    <Link to="/nfl/teams" className={styles.teamChip} style={{ paddingLeft: 16 }}>NFL teams</Link>
                    <Link to="/nba/teams" className={styles.teamChip} style={{ paddingLeft: 16 }}>NBA teams</Link>
                    <Link to="/settings" className={styles.teamChip} style={{ paddingLeft: 16 }}>All sports</Link>
                  </div>
                </div>
              ) : (
                <>
                  {hubCards.length > 0 && (
                    <div className={styles.teamCards} role="list" aria-label="NFL teams you follow">
                      {hubCards.map((t) => <FollowedTeamCard key={t.slug} team={t} surface="member_home" />)}
                    </div>
                  )}
                  {chips.length > 0 && (
                    <div className={styles.teamList}>
                      {chips.map((t) => (
                        <Link key={t.to} to={t.to} className={styles.teamChip}>
                          {t.logo
                            ? <Logo src={t.logo} />
                            : <span className={styles.teamInitial} aria-hidden>{t.name.charAt(0)}</span>}
                          <span>{t.name}</span>
                        </Link>
                      ))}
                    </div>
                  )}
                </>
              )}
            </section>
        </div>

        {/* Team pages are a lead feature: every NFL team, one tap away. */}
        <section className={styles.panel} aria-label="Team Intel">
          <div className={styles.panelHead}>
            <h2 className={styles.panelTitle}>Team Intel</h2>
            <Link to="/nfl/teams" className={styles.panelLink}>All 32 NFL teams</Link>
          </div>
          <p className={`${styles.panelSub} ${styles.teamIntelSub}`}>
            Every team on one page: power rating, roster talent by position group, playoff odds and this week’s line.
          </p>
          <NflTeamStrip surface="member_home" />
        </section>

        {newsColumns.length > 0 && (
          <section aria-label="Headlines">
            <div className={styles.sectionHead}>
              <h2 className={styles.sectionTitle}>Headlines</h2>
            </div>
            <div className={styles.newsGrid}>
              {newsColumns.map((ws) => (
                <div key={ws.id} className={styles.panel}>
                  <div className={styles.newsHead}>
                    <span className={styles.newsSport}><WorkspaceLogo workspace={ws} size={20} /> {ws.shortLabel}</span>
                    <Link to={`${ws.routeBase}/news`} className={styles.panelLink}>All news</Link>
                  </div>
                  <ul className={styles.newsList}>
                    {news[ws.id].map((h, i) => (
                      <li key={h.id || h.link || i}>
                        <a href={h.link || h.url} target="_blank" rel="noopener noreferrer">
                          <span className={styles.newsTitle}>{cleanTitle(h.title || h.headline, h.source)}</span>
                          <span className={styles.newsMeta}>{[h.source, h.time].filter(Boolean).join(' · ')}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  );
}
