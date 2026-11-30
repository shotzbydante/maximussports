/**
 * NcaamGameCard — one game on the games page: status, score, the market's
 * three numbers, and our call on the game with its reason. The same card
 * the NFL and NBA games pages use.
 */

import { Link } from 'react-router-dom';
import { NcaamLogo, TeamText } from './NcaamTeamTag';
import { fmtLine, fmtOdds, statusText, tipLong, teamsOf } from './ncaamFormat';
import { isRecommended, whyOf } from '../../features/ncaam/picks/pickHelpers';
import { trackOutboundClick } from '../../analytics/sportEvents';
import s from '../nfl/nfl.module.css';

function StatusPill({ game }) {
  const gs = game.gameState || {};
  if (gs.isLive) return <span className={`${s.pill} ${s.pillLive}`}><span className={s.liveDot} aria-hidden />{statusText(game)}</span>;
  if (gs.isFinal) return <span className={`${s.pill} ${s.pillFinal}`}>{statusText(game)}</span>;
  return <span className={s.pill}>{tipLong(game.startTime) || 'Scheduled'}</span>;
}

function TeamRow({ team, isLoser, showScore }) {
  const name = <>{team?.rank ? <span className={s.gameRecord}>{team.rank} </span> : null}{team?.fullName || team?.name || 'TBD'}</>;
  return (
    <div className={s.gameTeam}>
      <span className={s.gameLogo}><NcaamLogo src={team?.logo} size={28} /></span>
      <span className={s.gameTeamName}>
        {team?.hasPage ? <Link to={`/ncaam/teams/${team.slug}`}>{name}</Link> : <span>{name}</span>}
        {team?.record && <span className={s.gameRecord}>{team.record}</span>}
      </span>
      {showScore && <span className={`${s.gameScore} ${isLoser ? s.gameLoser : ''}`}>{team?.score ?? ''}</span>}
    </div>
  );
}

/** `call` is the strongest pick or lean on this game from the picks board, if any. */
export default function NcaamGameCard({ game, call, showMatchupLink = true }) {
  if (!game) return null;
  const { teams, gameState: gs = {}, market = {}, links, broadcast, venue } = game;
  const { home, away } = teams;
  const showScore = gs.isLive || gs.isFinal;
  const homeWon = gs.isFinal && (home.score ?? 0) > (away.score ?? 0);
  const awayWon = gs.isFinal && (away.score ?? 0) > (home.score ?? 0);
  const hasSpread = market.pregameSpread != null;
  const hasTotal = market.pregameTotal != null;
  const ml = market.moneyline;
  const why = call ? whyOf(call) : '';
  const fav = hasSpread ? (market.pregameSpread <= 0 ? home : away) : null;

  return (
    <article className={`${s.gameCard} ${gs.isLive ? s.gameCardLive : ''}`}>
      <div className={s.gameTop}>
        <StatusPill game={game} />
        <span className={s.gameTopRight}>
          {venue?.neutralSite && <span>Neutral site</span>}
          {broadcast?.network && <span>{broadcast.network}</span>}
        </span>
      </div>

      <div className={s.gameTeams}>
        <TeamRow team={away} showScore={showScore} isLoser={homeWon} />
        <TeamRow team={home} showScore={showScore} isLoser={awayWon} />
      </div>

      {(hasSpread || hasTotal || ml) && (
        <div className={s.gameLines}>
          <div className={s.lineCell}>
            <span className={s.lineLabel}>Spread</span>
            <span className={s.lineValue}>{hasSpread ? (market.pregameSpread === 0 ? 'Pick’em' : `${fav.name} ${fmtLine(-Math.abs(market.pregameSpread))}`) : '—'}</span>
          </div>
          <div className={s.lineCell}>
            <span className={s.lineLabel}>Total</span>
            <span className={s.lineValue}>{hasTotal ? market.pregameTotal : '—'}</span>
          </div>
          <div className={s.lineCell}>
            <span className={s.lineLabel}>Moneyline</span>
            <span className={s.lineValue}>{ml?.away != null && ml?.home != null ? `${fmtOdds(ml.away)} / ${fmtOdds(ml.home)}` : '—'}</span>
          </div>
        </div>
      )}

      {call && !gs.isFinal && (
        <p className={s.gameInsight}>
          <b>{isRecommended(call) ? 'Maximus’s pick' : 'Lean'}: {call.selection?.label}{isRecommended(call) && call.book?.title ? ` at ${call.book.title}` : ''}.</b>{' '}
          {why && <TeamText text={why} teams={teamsOf(game)} />}
        </p>
      )}

      <div className={s.gameFoot}>
        <span className={s.muted}>
          {[venue?.name, !showScore && market.booksCount ? `${market.booksCount} books` : null].filter(Boolean).join(' · ')}
        </span>
        <span className={s.gameFootLinks}>
          {showMatchupLink && <Link to={`/ncaam/games/${game.gameId}`}>Matchup and prices</Link>}
          {links?.gamecastUrl && (
            <a
              href={links.gamecastUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackOutboundClick({ sport: 'ncaam', surface: 'ncaam_game_card', destination: 'espn_gamecast' })}
            >
              ESPN Gamecast ↗
            </a>
          )}
        </span>
      </div>
    </article>
  );
}
