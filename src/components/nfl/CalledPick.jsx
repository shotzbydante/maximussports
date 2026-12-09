/**
 * CalledPick — one graded pick, shown at the top of /nfl/insights when a
 * link names it: /nfl/insights?called=<gameId>-<market>, e.g.
 * ?called=401873097-runline for Browns +7 on Dec 6, 2026.
 *
 * Made for the Instagram posts that celebrate a pick that hit. The post
 * promises "we called it", so the page it opens shows that pick first, as
 * it was locked and as it was graded, then this week's picks below. A
 * signed-out reader gets the email ask right under the pick: on Dec 8, 2026
 * the Called It ad's visitors all saw this card and almost none scrolled
 * past the first pick below it to the page's other asks. One line under the
 * ask opens the full tour (PlatformTour, #whats-inside) at the bottom.
 *
 * Reads /api/nfl/picks/scorecard over its longest window (21 days), so a
 * link keeps working for about three weeks after the game. A link that
 * names no pick in that window shows nothing.
 *
 * Events: called_pick_viewed { pick, status, signed_in } once it renders;
 * called_pick_clicked { pick, item }; the ask's are EmailCapture's, with
 * placement "called_pick".
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchNflScorecard } from '../../api/nfl';
import { track } from '../../analytics/index';
import { useAuth } from '../../context/AuthContext';
import EmailCapture from '../common/EmailCapture';
import useGuestPass from '../../hooks/useGuestPass';
import { parseCalled, pickName, lockedText, dayText, fmtPrice } from './calledPick';
import NflLogo from './NflLogo';
import c from './CalledPick.module.css';

const RESULT = { won: 'Hit', lost: 'Missed', push: 'Push' };

export default function CalledPick() {
  const [params] = useSearchParams();
  const called = useMemo(() => parseCalled(params.get('called')), [params]);
  const { user, loading: authLoading } = useAuth();
  const pass = useGuestPass();
  const [data, setData] = useState(undefined);
  const seen = useRef(false);

  useEffect(() => {
    if (!called) return undefined;
    let cancelled = false;
    fetchNflScorecard({ days: 21 }).then((d) => { if (!cancelled) setData(d || null); });
    return () => { cancelled = true; };
  }, [called]);

  const { pick, alsoHit } = useMemo(() => {
    if (!called || !data) return { pick: null, alsoHit: [] };
    const all = (data.slates || []).flatMap((s) => s.picks || []);
    const game = all.filter((p) => String(p.gameId) === called.gameId);
    // A recommended ticket on the market wins over the lean, if both exist.
    const found = game.filter((p) => p.market === called.market)
      .sort((a, b) => (a.pickRole === b.pickRole ? 0 : a.pickRole === 'hero' ? -1 : 1))[0] || null;
    const others = found
      ? game.filter((p) => p !== found && p.status === 'won' && p.market !== 'moneyline' && p.market !== found.market)
      : [];
    return { pick: found, alsoHit: others };
  }, [called, data]);

  const key = called ? `${called.gameId}-${called.market}` : '';
  useEffect(() => {
    if (!pick || seen.current) return;
    seen.current = true;
    track('called_pick_viewed', { pick: key, status: pick.status, signed_in: !!user });
  }, [pick, key, user]);

  if (!called) return null;
  // Hold the sign-up wall until the pick is in, so a guest sees the pick above it (GatedContent).
  if (data === undefined) return <div data-gate-loading="" className={c.loading} aria-busy="true" />;
  if (!pick) return null;

  const clicked = (item) => () => track('called_pick_clicked', { pick: key, item });
  const won = pick.status === 'won';
  const pending = !RESULT[pick.status];
  const pickedTeam = pick.market === 'total' ? null : (pick.side === 'home' ? pick.homeTeam : pick.awayTeam);
  const locked = lockedText(pick.lockedAt);
  const price = fmtPrice(pick.price);
  // A guest pass (an email given already) opens the page, so only a reader with neither gets the ask.
  const ask = !user && !authLoading && !pass;

  return (
    <section className={`${c.card} ${won ? c.won : ''}`} aria-labelledby="called-pick-title" id="called-pick">
      <p className={c.kicker}>{won ? 'We called it' : 'Our call'} · {dayText(pick)}</p>

      <div className={c.ticket}>
        <div className={c.logos} aria-hidden="true">
          {pickedTeam
            ? <NflLogo slug={pickedTeam} size={56} />
            : (<><NflLogo slug={pick.awayTeam} size={40} /><NflLogo slug={pick.homeTeam} size={40} /></>)}
        </div>
        <div className={c.main}>
          <h2 className={c.name} id="called-pick-title">{pickName(pick)}</h2>
          <p className={c.sub}>
            {pick.awayAbbrev} at {pick.homeAbbrev}
            {pick.finalScore ? <> · Final: <strong>{pick.finalScore}</strong></> : null}
          </p>
        </div>
        {pending ? null : (
          <span className={`${c.result} ${won ? c.resultWon : pick.status === 'lost' ? c.resultLost : ''}`}>
            {won && (
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 12.5l5 5L20 6.5" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
            {RESULT[pick.status]}
          </span>
        )}
      </div>

      {pick.why && <p className={c.why}>{/[.!?]$/.test(pick.why) ? pick.why : `${pick.why}.`}</p>}
      <p className={c.fine}>
        {locked ? `Locked ${locked}` : 'Locked before kickoff'}
        {price ? ` at ${price}` : ''}{pick.book ? ` (${pick.book})` : ''}
        {pick.pickRole === 'hero' ? ', a recommended pick' : ', a model lean'}. Graded in public, win or lose.
      </p>
      {alsoHit.length > 0 && (
        <p className={c.also}>
          Same game, also hit: {alsoHit.map((p) => <strong key={p.id}>{pickName(p)}</strong>)
            .reduce((acc, el, i) => (i ? [...acc, ', ', el] : [el]), [])}
        </p>
      )}

      {ask && (
        <div className={c.ask} data-launcher-clear="">
          <p className={c.askTitle}>Get the next call before kickoff</p>
          <p className={c.askBody}>Enter your email and every call this week opens now, with the reasons. The picks also reach your inbox Thursday and Sunday.</p>
          <EmailCapture sport="nfl" next="/nfl/insights" placement="called_pick" label="Unlock this week’s picks" note="Free. No password, no card." />
        </div>
      )}

      <div className={c.ctas}>
        <a href="#this-week" className={ask ? c.ghost : c.primary} onClick={clicked('this_week')}>See this week’s picks</a>
        <Link to="/record" className={c.ghost} onClick={clicked('record')}>Full record</Link>
      </div>

      {!user && (
        <a href="#whats-inside" className={c.moreLink} onClick={clicked('whats_inside')}>There’s more inside Maximus Sports: take the tour</a>
      )}
    </section>
  );
}
