/**
 * FollowedTeamCard — everything worth knowing about a team you follow, on one
 * card: record, record against the spread with the last five, this week's game
 * and line, Maximus's call on it, who is hurt, where the matchup is lopsided
 * and the latest headlines.
 *
 * `team` is one entry from /api/nfl/team/hub. A part with no data is left out,
 * so the card is never padded with dashes.
 */
import { Link } from 'react-router-dom';
import NflLogo from '../nfl/NflLogo';
import { trackOutboundClick } from '../../analytics/sportEvents';
import c from './FollowedTeamCard.module.css';

const fmtLine = (v) => (v == null ? null : v > 0 ? `+${v}` : v === 0 ? 'PK' : `${v}`);
const fmtOdds = (v) => (v == null ? '' : v > 0 ? `+${v}` : `${v}`);
const ORDINAL = ['', '1st', '2nd', '3rd', '4th'];
const RESULT_WORD = { W: 'covered', L: 'did not cover', P: 'push' };

function kickoff(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).replace(',', '');
}

function gamePath(team) {
  const g = team.game;
  if (!g?.opponent?.slug) return null;
  return g.isHome ? `/nfl/games/${g.opponent.slug}-at-${team.slug}` : `/nfl/games/${team.slug}-at-${g.opponent.slug}`;
}

function GameLine({ team }) {
  const g = team.game;
  if (!g) return team.bye ? <p className={c.game}>On bye this week</p> : null;
  const versus = g.isHome ? 'vs' : 'at';
  const opp = (
    <span className={c.opp}><NflLogo slug={g.opponent.slug} size={16} />{g.opponent.name}</span>
  );
  let body;
  if (g.status === 'final' && g.score) {
    const word = g.score.us === g.score.them ? 'Tied' : g.score.us > g.score.them ? 'Won' : 'Lost';
    body = <><b>{word} {g.score.us}–{g.score.them}</b> {versus} {opp}</>;
  } else if (g.status === 'live' && g.score) {
    body = <><b className={c.live}>Live {g.score.us}–{g.score.them}</b> {versus} {opp}{g.clock ? `, ${g.clock}` : ''}</>;
  } else {
    const line = fmtLine(g.spread);
    body = (
      <>
        {versus} {opp}{g.startTime ? `, ${kickoff(g.startTime)}` : ''}
        {line && <>, <b>{team.abbrev} {line}</b></>}
        {g.total != null && `, total ${g.total}`}
      </>
    );
  }
  const to = gamePath(team);
  return (
    <p className={c.game}>
      <span>{body}</span>
      {to && <Link to={to} className={c.link}>Matchup</Link>}
    </p>
  );
}

function PickLine({ team }) {
  const p = team.pick;
  if (!p) {
    if (!team.pickLocked) return null;
    return (
      <p className={c.locked}>
        Maximus has a call on this game. <Link to="/nfl/picks" className={c.link}>See the picks</Link>
      </p>
    );
  }
  const price = p.market === 'moneyline' ? '' : fmtOdds(p.price);
  return (
    <div className={c.pick}>
      <span className={c.pickKind}>{p.recommended ? 'Maximus’s pick' : 'Maximus leans'}</span>
      <span className={c.pickCall}>
        <b>{p.label}</b>
        {[price, p.book ? `at ${p.book}` : ''].filter(Boolean).join(' ')}
      </span>
      {p.why && <span className={c.pickWhy}>{p.why}</span>}
    </div>
  );
}

function Ats({ ats }) {
  if (!ats) return null;
  return (
    <div className={c.stat}>
      <span className={c.label}>Against the spread</span>
      <span className={c.statMain}>
        <b>{ats.record}</b>
        {ats.last5.length > 0 && (
          <span className={c.form} role="img" aria-label={`Last ${ats.last5.length}: ${ats.last5.map((r) => RESULT_WORD[r]).join(', ')}`}>
            {ats.last5.map((r, i) => <i key={i} className={c[`form${r}`]}>{r}</i>)}
          </span>
        )}
      </span>
      {ats.note && <span className={c.sub}>{ats.note}</span>}
    </div>
  );
}

function Injuries({ injuries }) {
  if (!injuries) return null;
  const counts = [
    injuries.out ? `${injuries.out} out` : null,
    injuries.doubtful ? `${injuries.doubtful} doubtful` : null,
    injuries.questionable ? `${injuries.questionable} questionable` : null,
  ].filter(Boolean);
  return (
    <div className={c.stat}>
      <span className={c.label}>Injuries</span>
      <span className={c.statMain}><b>{counts.length ? counts.join(', ') : 'None listed'}</b></span>
      {injuries.players.length > 0 && (
        <span className={c.sub}>
          {injuries.players.map((p) => `${p.name}${p.position ? ` (${p.position})` : ''}`).join(', ')}
        </span>
      )}
    </div>
  );
}

export default function FollowedTeamCard({ team, surface, onRemove, fallbackRecord = null }) {
  const st = team.standing;
  const place = st?.division
    ? [st.rank ? `${ORDINAL[st.rank] || `${st.rank}th`} in ${st.division}` : st.division, st.seed ? `seed ${st.seed}` : null].filter(Boolean).join(', ')
    : null;
  return (
    <article className={c.card} role="listitem">
      <header className={c.head}>
        <Link to={`/nfl/teams/${team.slug}`} className={c.team}>
          <NflLogo slug={team.slug} size={36} />
          <span className={c.teamText}>
            <span className={c.name}>{team.name}</span>
            <span className={c.sub}>{[team.record || fallbackRecord, place].filter(Boolean).join(', ')}</span>
          </span>
        </Link>
        {onRemove && (
          <button type="button" className={c.remove} onClick={() => onRemove(team.slug)} aria-label={`Stop following ${team.name}`}>
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
          </button>
        )}
      </header>

      <GameLine team={team} />
      <PickLine team={team} />

      {(team.ats || team.injuries) && (
        <div className={c.stats}>
          <Ats ats={team.ats} />
          <Injuries injuries={team.injuries} />
        </div>
      )}

      {team.edges?.length > 0 && (
        <div className={c.block}>
          <span className={c.label}>Where the matchup tilts</span>
          <ul className={c.edges}>
            {team.edges.map((e) => (
              <li key={e.text} className={e.favours === 'us' ? c.edgeUp : c.edgeDown}>
                <span>{e.text}</span>
                <b>{e.favours === 'us' ? 'Edge' : 'Concern'}</b>
              </li>
            ))}
          </ul>
        </div>
      )}

      {team.news?.length > 0 && (
        <div className={c.block}>
          <span className={c.label}>Latest</span>
          {team.news.map((n) => (
            <a
              key={n.url}
              href={n.url}
              target="_blank"
              rel="noopener noreferrer"
              className={c.story}
              onClick={() => trackOutboundClick({ sport: 'nfl', surface, destination: 'team_news' })}
            >
              {n.title}
              {n.source && <span className={c.sub}> {n.source}</span>}
            </a>
          ))}
        </div>
      )}
    </article>
  );
}
