/**
 * NcaamInPlay — today's calls whose games have tipped off.
 *
 * A call leaves the board at tip-off. Each row here is one of those calls
 * with the score and where it stands: on track, needs help, won or lost.
 * The standing is worked out from the live score.
 */

import { NcaamLogo } from './NcaamTeamTag';
import { fmtOdds, statusText } from './ncaamFormat';
import { ncaamLiveStatus } from '../../features/ncaam/picks/pickHelpers';
import h from '../nfl/home/home.module.css';

const VERDICT = {
  won: { label: 'Won', tone: 'chipUp' },
  lost: { label: 'Lost', tone: 'chipDown' },
  push: { label: 'Push', tone: '' },
  ahead: { label: 'On track', tone: 'chipUp' },
  behind: { label: 'Needs help', tone: 'chipWarn' },
  level: { label: 'On the number', tone: '' },
};

function Row({ pick, game }) {
  const live = game.status === 'live';
  const status = ncaamLiveStatus(pick, game);
  const v = VERDICT[status.verdict] || null;
  const settled = ['won', 'lost', 'push'].includes(status.verdict);
  const { away, home } = game.teams;
  const at = pick.book && pick.price != null && pick.market !== 'moneyline' ? ` ${fmtOdds(pick.price)} at ${pick.book}` : pick.book ? ` at ${pick.book}` : '';
  return (
    <li className={h.ipRow}>
      <div className={h.ipTop}>
        <span className={h.ipPick}>
          {pick.label}<span className={h.small}>{at}</span>
          {pick.role === 'lean' && <span className={h.chip} style={{ marginLeft: 6 }}>Lean</span>}
        </span>
        {v && <span className={`${h.chip} ${v.tone ? h[v.tone] : ''} ${h.ipVerdict}`}>{v.label}</span>}
      </div>
      <div className={h.ipGame}>
        <span className={h.ipScore}>
          <NcaamLogo src={away.logo} size={18} />
          <span>{away.name}</span><b>{away.score ?? ''}</b>
          <NcaamLogo src={home.logo} size={18} />
          <span>{home.name}</span><b>{home.score ?? ''}</b>
        </span>
        {live
          ? <span className={`${h.chip} ${h.chipLive}`}><span className={h.dot} aria-hidden="true" />{statusText(game)}</span>
          : <span className={h.small}>{statusText(game)}</span>}
      </div>
      {status.text && <p className={h.ipText}>{status.text}{live && settled ? ' Decided, whatever happens from here.' : ''}</p>}
    </li>
  );
}

/** `rows` is [{ pick, game }] for calls whose game is live or final. */
export default function NcaamInPlay({ rows }) {
  if (!rows || rows.length === 0) return null;
  const live = rows.filter((r) => r.game.status === 'live').length;
  return (
    <div className={`${h.card} ${h.cardFlush}`}>
      <div className={h.ipHead}>
        <span>{live > 0 ? 'In play' : 'Earlier today'}</span>
        <span className={h.small}>{live > 0 ? `${live} live` : `${rows.length} final`}</span>
      </div>
      <ul className={h.ipList}>
        {rows.map(({ pick, game }) => <Row key={pick.id} pick={pick} game={game} />)}
      </ul>
    </div>
  );
}
