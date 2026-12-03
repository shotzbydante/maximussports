/**
 * NflPinnedTeamSection — "Teams you follow" on the NFL briefing.
 *
 * Each team gets the full followed-team card (record against the spread, this
 * week's game and Maximus's call, injuries, unit mismatches, headlines).
 * Under the cards, a row of every team's logo leads to the team pages.
 *
 * Same behaviour as the MLB and NBA sections: optimistic local update,
 * then the server-validated /api/teams/pin call, reverting if the server
 * rejects. Uses the unified usePinnedTeams({ sport: 'nfl' }) store.
 */
import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import useFollowTeam, { FREE_FOLLOW_LIMIT as FREE_PIN_LIMIT } from '../../hooks/useFollowTeam';
import { useWorkspace } from '../../workspaces/WorkspaceContext';
import { getNflTeamBySlug } from '../../sports/nfl/teams';
import { fetchNflChampionshipOdds, fetchNflTeamBoard, fetchNflGames } from '../../api/nfl';
import useNflTeamHub from '../../hooks/useNflTeamHub';
import FollowedTeamCard from '../follow/FollowedTeamCard';
import NflTeamPickerModal from './NflTeamPickerModal';
import NflLogo from './NflLogo';
import NflTeamStrip from './NflTeamStrip';
import { SectionHead } from './home/HomeParts';
import { TeamTag } from './home/NflTeamTag';
import s from './nfl.module.css';
import h from './home/home.module.css';
import { trackTeamPickerOpened } from '../../analytics/sportEvents';

const SUGGESTED = ['chiefs', 'eagles', 'bills', 'lions', '49ers'];

function fmtOdds(v) { return v == null ? '—' : v > 0 ? `+${v}` : `${v}`; }

/** The team's game this week as parts: plain strings and { slug } for a team to tag. */
function nextGameLine(slug, games, byeTeams) {
  if (byeTeams.includes(slug)) return ['On bye this week'];
  const g = games.find((x) => x.teams?.home?.slug === slug || x.teams?.away?.slug === slug);
  if (!g) return null;
  const isHome = g.teams.home.slug === slug;
  const opp = isHome ? g.teams.away : g.teams.home;
  const us = isHome ? g.teams.home : g.teams.away;
  const versus = isHome ? 'vs' : 'at';
  if (g.status === 'final') {
    const won = (us.score ?? 0) > (opp.score ?? 0);
    const tied = us.score === opp.score;
    return [`${tied ? 'Tied' : won ? 'Won' : 'Lost'} ${us.score}–${opp.score} ${versus} `, { slug: opp.slug }];
  }
  if (g.status === 'live') return [`Live: ${us.score}–${opp.score} ${versus} `, { slug: opp.slug }, `, ${g.gameState?.periodLabel || ''}`];
  const spread = g.market?.pregameSpread;
  const parts = [`${versus} `, { slug: opp.slug }, `, ${kickoffLabel(g.startTime)}`];
  if (spread != null) parts.push(', ', { slug: us.slug }, ` ${isHome ? fmt(spread) : fmt(-spread)}`);
  return parts;
}
function fmt(v) { return v > 0 ? `+${v}` : v === 0 ? 'PK' : `${v}`; }
/** Kickoff in the viewer's own time zone. */
function kickoffLabel(iso) {
  try {
    return new Date(iso).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).replace(',', '');
  } catch { return ''; }
}

function PinnedCard({ slug, board, odds, nextLine, onRemove, buildPath }) {
  const team = getNflTeamBySlug(slug);
  if (!team) return null;
  const rating = board?.rating != null ? (board.rating > 0 ? `+${board.rating}` : `${board.rating}`) : null;
  const facts = [
    board?.playoffSeed != null ? `Seed ${board.playoffSeed}` : null,
    rating ? `Rating ${rating}` : null,
    odds?.bestChanceAmerican != null ? `Title ${fmtOdds(odds.bestChanceAmerican)}` : null,
  ].filter(Boolean);
  return (
    <article className={h.tile} role="listitem">
      <div className={h.pickTop}>
        <span className={h.team}>
          <NflLogo slug={slug} size={32} />
          <span>
            <Link to={buildPath(`/teams/${slug}`)} className={h.teamName}>{team.name}</Link>
            <span className={h.small} style={{ display: 'block' }}>{[board?.record, board?.standing || team.division].filter(Boolean).join(', ')}</span>
          </span>
        </span>
        <button type="button" className={h.iconBtn} onClick={() => onRemove(slug)} aria-label={`Stop following ${team.name}`}>
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
        </button>
      </div>
      {facts.length > 0 && (
        <div className={h.chipRow}>{facts.map((f) => <span key={f} className={h.chip}>{f}</span>)}</div>
      )}
      {nextLine && (
        <div className={h.gameFoot}>
          <span>
            {nextLine.map((part, i) => (
              typeof part === 'string' ? part : <TeamTag key={i} slug={part.slug} label="abbrev" size={14} />
            ))}
          </span>
        </div>
      )}
    </article>
  );
}

export default function NflPinnedTeamSection() {
  const { buildPath } = useWorkspace();
  const {
    followed: pinned, follow, unfollow, notice, isPro, totalFollowed: totalPinned, atLimit,
  } = useFollowTeam('nfl', 'nfl_home');
  const [odds, setOdds] = useState({});
  const [boardMap, setBoardMap] = useState({});
  const [slate, setSlate] = useState({ games: [], byeTeams: [] });
  const [pickerOpen, setPickerOpen] = useState(false);
  const { bySlug: hub } = useNflTeamHub(pinned);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchNflChampionshipOdds(), fetchNflTeamBoard(), fetchNflGames()]).then(([o, b, g]) => {
      if (cancelled) return;
      setOdds(o.odds || {});
      setBoardMap(Object.fromEntries((b.board || []).map((t) => [t.slug, t])));
      setSlate({ games: g.games || [], byeTeams: g.byeTeams || [] });
    });
    return () => { cancelled = true; };
  }, []);

  const handlePin = (slug) => follow(slug);
  const handleRemove = (slug) => unfollow(slug);

  // Signed-out visitors can browse the list too: a tap is kept through sign-up.
  const openPicker = () => {
    trackTeamPickerOpened({ sport: 'nfl', surface: 'nfl_home' });
    setPickerOpen(true);
  };

  return (
    <section className={h.section} aria-label="Your teams">
      <SectionHead title="Your teams">
        {pinned.length > 0 && (
          <button type="button" className={h.more} style={{ border: 0, background: 'none', cursor: 'pointer', font: 'inherit', fontSize: '0.875rem', fontWeight: 600 }} onClick={openPicker}>
            Add a team
          </button>
        )}
      </SectionHead>

      {notice && (
        <div className={s.notice} role="status">
          <span>{notice.message}</span>
          {notice.kind === 'limit' && <Link to="/settings">Upgrade to Pro</Link>}
        </div>
      )}

      {pinned.length === 0 ? (
        <div className={h.empty}>
          <b>Follow a team to keep it here</b>
          <div className={h.chipRow} style={{ marginTop: 10 }}>
            {SUGGESTED.map((slug) => {
              const t = getNflTeamBySlug(slug);
              return (
                <button key={slug} type="button" className={s.chipBtn} onClick={() => handlePin(slug)}>
                  {t.nickname}
                </button>
              );
            })}
            <button type="button" className={s.chipBtn} onClick={openPicker}>All teams</button>
          </div>
        </div>
      ) : (
        <div className={h.stackOne} role="list" aria-label="Teams you follow">
          {pinned.map((slug) => (hub[slug] ? (
            <FollowedTeamCard
              key={slug}
              team={hub[slug]}
              surface="nfl_home"
              fallbackRecord={boardMap[slug]?.record}
              onRemove={handleRemove}
            />
          ) : (
            // Until the full card arrives, or if it cannot load: the short one.
            <PinnedCard
              key={slug}
              slug={slug}
              board={boardMap[slug]}
              odds={odds[slug]}
              nextLine={nextGameLine(slug, slate.games, slate.byeTeams)}
              onRemove={handleRemove}
              buildPath={buildPath}
            />
          )))}
        </div>
      )}

      {/* Every team page, one tap from the briefing. */}
      <div className={h.teamBrowse}>
        <div className={h.teamBrowseHead}>
          <span>Every team’s intel</span>
          <Link to={buildPath('/teams')}>All 32 teams</Link>
        </div>
        <NflTeamStrip surface="nfl_home" />
      </div>

      <NflTeamPickerModal
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        isPinned={(slug) => pinned.includes(slug)}
        onPin={handlePin}
        onUnpin={handleRemove}
        atLimit={atLimit}
        limit={FREE_PIN_LIMIT}
        totalPinned={totalPinned}
        isPro={isPro}
      />
    </section>
  );
}
