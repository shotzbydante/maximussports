/**
 * NBA game matchup — one game: the score or the line, our calls on it, and
 * the injury report and headlines for both teams.
 *
 * Reached as /nba/games/<away>-at-<home> from the game cards and from the
 * injury note on a pick.
 */

import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import SEOHead from '../../components/seo/SEOHead';
import NbaGameCard from '../../components/nba/NbaGameCard';
import NbaPickCard from '../../components/nba/home/NbaPickCard';
import { NbaLogo } from '../../components/nba/home/NbaTeamTag';
import GameReport from '../../components/game/GameReport';
import FollowButton from '../../components/follow/FollowButton';
import AskChips from '../../components/ask/AskChips';
import { fetchNbaGames, fetchNbaPicks } from '../../api/nba';
import { byConviction, isMaximusPick } from '../../components/nba/home/nbaPickHelpers';
import { getNbaTeamBySlug, nbaNickname } from '../../sports/nba/teams';
import s from '../../components/nfl/nfl.module.css';
import h from '../../components/nfl/home/home.module.css';

export default function NbaGameMatchup() {
  const { matchup = '' } = useParams();
  const [awaySlug, homeSlug] = matchup.toLowerCase().split('-at-');
  const away = getNbaTeamBySlug(awaySlug);
  const home = getNbaTeamBySlug(homeSlug);
  const [state, setState] = useState(undefined);

  useEffect(() => {
    if (!away || !home) return undefined;
    let cancelled = false;
    Promise.all([fetchNbaGames(), fetchNbaPicks()]).then(([slate, board]) => {
      if (cancelled) return;
      const game = (slate?.games || []).find((g) => g.teams?.away?.slug === away.slug && g.teams?.home?.slug === home.slug) || null;
      const calls = (board?.fullSlatePicks || [])
        .filter((p) => (game ? String(p.gameId) === String(game.gameId)
          : p.matchup?.awayTeam?.slug === away.slug && p.matchup?.homeTeam?.slug === home.slug))
        .sort(byConviction);
      setState({ game, calls, asOf: board?.generatedAt || null });
    });
    return () => { cancelled = true; };
  }, [away, home]);

  if (!away || !home) {
    return (
      <div className={s.page}>
        <div className={s.empty}>
          <span className={s.emptyTitle}>Game not found</span>
          <Link to="/nba/games">Back to games</Link>
        </div>
      </div>
    );
  }

  const awayNick = nbaNickname(away.slug);
  const homeNick = nbaNickname(home.slug);
  const title = `${awayNick} at ${homeNick}`;
  const game = state?.game;
  const calls = state?.calls || [];
  const status = game?.status || 'upcoming';
  const questions = status === 'live'
    ? [`How is ${title} going?`, `How are your picks on ${title} doing?`]
    : status === 'final'
      ? [`How did your picks on ${title} do?`]
      : [`Who do you like in ${title}?`, `Which way do you lean on the total in ${title}?`];

  return (
    <div className={s.page}>
      <SEOHead
        title={`${away.name} at ${home.name}: Injury Report, Odds & Prediction`}
        description={`${title}: who is out, doubtful or questionable for both teams, the latest headlines, the consensus spread and total, and the Maximus call on the game.`}
        canonicalPath={`/nba/games/${away.slug}-at-${home.slug}`}
      />
      <header className={s.pageHeader}>
        <span className={s.breadcrumb}><Link to="/nba/games">Games</Link> / Matchup</span>
        <div className={s.teamHero}>
          <div className={s.teamIdentity}>
            <NbaLogo slug={away.slug} size={48} />
            <NbaLogo slug={home.slug} size={48} />
            <div>
              <h1 className={s.pageTitle}>{title}</h1>
              <div className={s.metaLine}>
                <Link to={`/nba/teams/${away.slug}`}>{away.name}</Link>
                <span className={s.metaDot}><Link to={`/nba/teams/${home.slug}`}>{home.name}</Link></span>
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <FollowButton compact sport="nba" slug={away.slug} name={away.name} label={awayNick} surface="nba_game" />
            <FollowButton compact sport="nba" slug={home.slug} name={home.name} label={homeNick} surface="nba_game" />
          </div>
        </div>
        <div className={s.askRow}>
          <AskChips sport="nba" items={questions} source="nba_game_page" detail={{ game_status: status }} />
        </div>
      </header>

      <section className={s.section}>
        {state === undefined ? <div className={s.skeleton} aria-busy="true" />
          : game ? <div className={s.gridGames}><NbaGameCard game={game} call={null} showMatchupLink={false} /></div>
            : <div className={s.empty}>This game is not on today’s board. The injury report below is still current.</div>}
      </section>

      {calls.length > 0 && status === 'upcoming' && (
        <section className={s.section} aria-label="Our calls on this game">
          <div className={s.sectionHead}>
            <div>
              <h2 className={s.sectionTitle}>Our {calls.length === 1 ? 'call' : 'calls'} on this game</h2>
              <p className={s.sectionSub}>
                {calls.some(isMaximusPick)
                  ? 'A pick is a call whose kind has earned it on the record. A lean is tracked and graded, at lower conviction.'
                  : 'Nothing here is likely enough to win to call a pick. These are leans: tracked and graded, at lower conviction.'}
              </p>
            </div>
          </div>
          <div className={`${h.page} ${h.picks} ${calls.length === 1 ? h.picksOne : calls.length === 2 ? h.picksTwo : ''}`} style={{ padding: 0, gap: 12, maxWidth: 'none' }} role="list">
            {calls.map((p) => (
              <NbaPickCard key={p.id} pick={p} game={game} asOf={state?.asOf} lean={!isMaximusPick(p)} reasoning injuryNote={false} />
            ))}
          </div>
        </section>
      )}

      <GameReport
        sport="nba"
        surface="nba_game_page"
        away={{ slug: away.slug, name: awayNick, logo: <NbaLogo slug={away.slug} size={22} /> }}
        home={{ slug: home.slug, name: homeNick, logo: <NbaLogo slug={home.slug} size={22} /> }}
      />

      <p className={s.note}>For entertainment only. Please bet responsibly. 21+.</p>
    </div>
  );
}
