/**
 * NcaamGameTile — one game in the home page rail.
 *
 * Before tip-off: each team with its spread and moneyline, then the total.
 * Live and final: the score, with the pregame line underneath. The tile
 * opens the game's matchup page.
 */

import { Link } from 'react-router-dom';
import { NcaamLogo } from './NcaamTeamTag';
import { fmtLine, fmtOdds, statusText, tipShort } from './ncaamFormat';
import h from '../nfl/home/home.module.css';

function Status({ game }) {
  const gs = game.gameState || {};
  if (gs.isLive) return <span className={`${h.chip} ${h.chipLive}`}><span className={h.dot} aria-hidden="true" />{statusText(game)}</span>;
  if (gs.isFinal) return <span>{statusText(game)}</span>;
  return <span>{tipShort(game.startTime) || 'Scheduled'}</span>;
}

function Team({ team }) {
  return (
    <span className={h.team}>
      <NcaamLogo src={team?.logo} size={24} />
      <span className={h.teamName}>{team?.rank ? <span className={h.small}>{team.rank} </span> : null}{team?.name || 'TBD'}</span>
      {team?.record && <span className={h.teamRecord}>{team.record}</span>}
    </span>
  );
}

export default function NcaamGameTile({ game, call }) {
  const { teams, gameState: gs = {}, market = {}, broadcast } = game;
  const { away, home } = teams;
  const showScore = gs.isLive || gs.isFinal;
  const spread = market.pregameSpread;
  const ml = market.moneyline || {};
  const total = market.pregameTotal;
  // Books post no moneyline on a very large spread: the column shows the total instead of two dashes.
  const noMl = ml.away == null && ml.home == null && total != null;
  return (
    <Link to={`/ncaam/games/${game.gameId}`} className={h.tile} role="listitem" style={{ textDecoration: 'none', color: 'inherit' }}>
      <div className={h.gameTop}>
        <Status game={game} />
        {call
          ? <span className={`${h.chip} ${call.pickRole === 'hero' ? h.chipUp : ''}`}>{call.pickRole === 'hero' ? 'Pick' : 'Lean'}: {call.selection?.label}</span>
          : broadcast?.network && <span>{broadcast.network}</span>}
      </div>

      {showScore ? (
        <div className={`${h.gameGrid} ${h.gameGridScore}`}>
          <Team team={away} />
          <span className={`${h.score} ${gs.isFinal && (away.score ?? 0) < (home.score ?? 0) ? h.scoreLose : ''}`}>{away.score ?? ''}</span>
          <Team team={home} />
          <span className={`${h.score} ${gs.isFinal && (home.score ?? 0) < (away.score ?? 0) ? h.scoreLose : ''}`}>{home.score ?? ''}</span>
        </div>
      ) : (
        <div className={h.gameGrid}>
          <span />
          <span className={h.colHead}>Spread</span>
          <span className={h.colHead}>{noMl ? 'Total' : 'To win'}</span>
          <Team team={away} />
          <span className={`${h.cellNum} ${h.cellBox}`}>{spread != null ? fmtLine(-spread) : '–'}</span>
          <span className={`${h.cellNum} ${h.cellBox}`}>{noMl ? `O ${total}` : fmtOdds(ml.away) || '–'}</span>
          <Team team={home} />
          <span className={`${h.cellNum} ${h.cellBox}`}>{spread != null ? fmtLine(spread) : '–'}</span>
          <span className={`${h.cellNum} ${h.cellBox}`}>{noMl ? `U ${total}` : fmtOdds(ml.home) || '–'}</span>
        </div>
      )}

      <div className={h.gameFoot}>
        <span>{total != null ? (noMl && !showScore ? '' : <>Total <b>{total}</b></>) : (showScore ? '' : 'No total posted')}</span>
        {showScore
          ? spread != null && <span>Line <b>{home.name} {fmtLine(spread)}</b></span>
          : market.booksCount > 0 ? <span>{market.booksCount} books</span> : game.venue?.neutralSite ? <span>Neutral site</span> : null}
      </div>
    </Link>
  );
}
