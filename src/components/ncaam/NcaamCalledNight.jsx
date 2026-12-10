/**
 * NcaamCalledNight — one graded night of college basketball picks, shown at
 * the top of /ncaam/insights when a link names it: /ncaam/insights?called=2026-12-09.
 *
 * Made for the "Called that" Instagram recaps. The post promises receipts
 * ("3-1 on Top Plays"), so the page it opens shows that night first, the
 * same record counted the same way (tier1 + tier2, as calledIt.js counts),
 * the hits with their final scores, then the ask for today's board right
 * under it. A guest from the Dec 8 NCAAM Called It ad landed on the bare
 * picks page and few stayed 15 seconds; the NFL version (CalledPick) put
 * the ask near the top and was the first ad ask that got emails.
 *
 * Reads /api/ncaam/picks/scorecard over 21 days, so a link keeps working
 * for three weeks. A night with nothing graded shows nothing.
 *
 * Events: called_night_viewed { night, top_record, record, signed_in } once;
 * called_night_clicked { night, item }; the ask's are EmailCapture's, with
 * placement "called_night".
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { fetchNcaamScorecard21 } from '../../api/ncaam';
import { track } from '../../analytics/index';
import { useAuth } from '../../context/AuthContext';
import EmailCapture from '../common/EmailCapture';
import useGuestPass from '../../hooks/useGuestPass';
import { NcaamLogo } from './NcaamTeamTag';
import { parseNight, summarizeNight, recordText, unitsText, marginText, nightText } from './calledNight';
import c from './NcaamCalledNight.module.css';

// A guest gets three rows, so the ask sits within a phone and a half of the top.
const MAX_ROWS = 5;
const GUEST_ROWS = 3;

function score(p) {
  if (p.awayScore == null || p.homeScore == null) return null;
  return `${p.awayScore}-${p.homeScore}`;
}

export default function NcaamCalledNight() {
  const [params] = useSearchParams();
  const night = useMemo(() => parseNight(params.get('called')), [params]);
  const { user, loading: authLoading } = useAuth();
  const pass = useGuestPass();
  const [data, setData] = useState(undefined);
  const seen = useRef(false);

  useEffect(() => {
    if (!night) return undefined;
    let cancelled = false;
    fetchNcaamScorecard21().then((d) => { if (!cancelled) setData(d || null); });
    return () => { cancelled = true; };
  }, [night]);

  const sum = useMemo(() => (night && data ? summarizeNight(data, night) : null), [night, data]);

  useEffect(() => {
    if (!sum || seen.current) return;
    seen.current = true;
    track('called_night_viewed', { night, top_record: recordText(sum.top), record: `${sum.all.won} of ${sum.graded}`, signed_in: !!user });
  }, [sum, night, user]);

  if (!night) return null;
  // Hold the sign-up wall until the night is in, so a guest sees the receipts above it (GatedContent).
  if (data === undefined) return <div data-gate-loading="" className={c.loading} aria-busy="true" />;
  if (!sum) return null;

  const clicked = (item) => () => track('called_night_clicked', { night, item });
  const ask = !user && !authLoading && !pass;
  const rows = sum.hits.slice(0, ask ? GUEST_ROWS : MAX_ROWS);
  const more = sum.hits.length - rows.length;

  return (
    <section className={c.card} aria-labelledby="called-night-title" id="called-night">
      <p className={c.kicker}>We called it · {nightText(night)}</p>

      {sum.topLeads ? (
        <>
          <h2 className={c.big} id="called-night-title"><span className={c.green}>{recordText(sum.top)}</span> on Top Plays</h2>
          <p className={c.sub}>{unitsText(sum.top.units)} · our highest-confidence tier. {sum.all.won} of {sum.graded} recommended picks cashed.</p>
        </>
      ) : (
        <>
          <h2 className={c.big} id="called-night-title"><span className={c.green}>{sum.all.won} of {sum.graded}</span> cashed</h2>
          <p className={c.sub}>{sum.all.units > 0 ? `${unitsText(sum.all.units)} on ` : 'On '}our recommended picks.</p>
        </>
      )}
      {sum.best && <p className={c.best}>Best call: <strong>{sum.best.label}</strong>, {marginText(sum.best)}.</p>}

      <ul className={c.rows}>
        {rows.map((p) => {
          const picked = p.market === 'total' ? null : (p.side === 'home' ? p.home : p.away);
          const final = score(p);
          return (
            <li key={p.id} className={c.row}>
              <span className={c.logos} aria-hidden="true">
                {picked
                  ? <NcaamLogo src={picked.logo} size={32} />
                  : (<><NcaamLogo src={p.away?.logo} size={24} /><NcaamLogo src={p.home?.logo} size={24} /></>)}
              </span>
              <span className={c.rowMain}>
                <b>{p.label}</b>
                <small>{p.away?.name || p.awayAbbrev} at {p.home?.name || p.homeAbbrev}{final ? ` · Final ${final}` : ''}</small>
              </span>
              {p.tier === 'tier1' && <span className={c.top}>Top Play</span>}
              <span className={c.hit}>Hit</span>
            </li>
          );
        })}
      </ul>
      {more > 0 && <p className={c.more}>+{more} more {more === 1 ? 'hit' : 'hits'} that night.</p>}
      <p className={c.fine}>Every pick locked before tip-off at a real sportsbook price, and graded in public, win or lose.</p>

      {ask && (
        <div className={c.ask} data-launcher-clear="">
          <p className={c.askTitle}>Tonight’s calls are up</p>
          <p className={c.askBody}>Enter your email and today’s full board opens now: every spread and total, the reasons, and the record. Free, every day.</p>
          <EmailCapture sport="ncaam" next="/ncaam/insights" placement="called_night" label="Unlock today’s picks" note="Free. No password, no card." />
        </div>
      )}

      <div className={c.ctas}>
        <a href="#today" className={ask ? c.ghost : c.primary} onClick={clicked('today')}>See today’s picks</a>
        <a href="#record" className={c.ghost} onClick={clicked('record')}>Full record</a>
      </div>
    </section>
  );
}
