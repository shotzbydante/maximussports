/**
 * Holiday Special: the short page for an edition with layout 'holiday'
 * (Maximus Claus, Christmas Day 2026, at /claus).
 *
 * The Christmas ad's visitors had already seen the picks in the reel, so
 * nothing here is locked. The page is: the results so far (a candy cane for
 * each hit), one ask to create a free account with what it opens, then every
 * pick as a compact card with its result. Finals in the edition are shown as
 * written; the rest are read from the live feeds and graded here
 * (src/features/boxOffice/grade.js), misses included.
 *
 * Events keep the edition's prefix: <p>_viewed, <p>_dwell, <p>_email_shown
 * {variant: 'holiday'}, <p>_board_opened, <p>_cta_click {from}, and
 * <p>_results_viewed {hits, misses}. Sign-ups carry the edition's placement.
 */

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import SEOHead from '../components/seo/SEOHead';
import ConfirmEmailBar from '../components/common/ConfirmEmailBar';
import { useAuth } from '../context/AuthContext';
import { track } from '../analytics/index';
import useEmailSignup from '../features/account/useEmailSignup';
import { grantGuestPass, readGuestPass } from '../features/account/guestPass';
import { ROLE_LABEL } from '../features/boxOffice/editions';
import { standingOf, tally } from '../features/boxOffice/grade';
import usePageMeasure from '../features/boxOffice/usePageMeasure';
import s from './HolidaySpecial.module.css';

const FEEDS = { nfl: '/api/nfl/live/games', nba: '/api/nba/live/games' };
const REFRESH_MS = 60000;

const signed = (n) => (n > 0 ? `+${n}` : `${n}`);

/** Live games for the edition's sports, by game id. Stops asking once every pick has a final. */
function useGames(ed, settled) {
  const [games, setGames] = useState({});
  useEffect(() => {
    if (settled) return undefined;
    let off = false;
    const sports = [...new Set(ed.picks.filter((p) => !p.final).map((p) => p.sport))].filter((sp) => FEEDS[sp]);
    const load = () => Promise.all(sports.map((sp) => fetch(FEEDS[sp]).then((r) => (r.ok ? r.json() : null)).catch(() => null)))
      .then((all) => {
        if (off) return;
        const next = {};
        for (const body of all) for (const g of body?.games || []) if (g?.gameId) next[String(g.gameId)] = g;
        if (Object.keys(next).length) setGames((prev) => ({ ...prev, ...next }));
      });
    load();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') load(); }, REFRESH_MS);
    return () => { off = true; clearInterval(timer); };
  }, [ed, settled]);
  return games;
}

/* A lump of coal for the misses, to sit beside the candy canes on the hits. */
function Coal({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 4.5 14.5 3l6 4.5 1 7-5 6-9 .5-5.5-5L3 9z" fill="#1f2733" stroke="#0b1018" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M7 4.5 11 10l3.5-7M11 10l9.5-2.5M11 10l-8-1M11 10l1.5 7 4-3.5M12.5 17 7.5 21M12.5 17l4 3.5" fill="none" stroke="#5b6778" strokeWidth="0.9" strokeLinejoin="round" />
      <path d="M11 10 14.5 3l6 4.5z" fill="#3a4556" />
    </svg>
  );
}

function CandyCane({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d="M8.5 21.5V8.5a4.5 4.5 0 0 1 9 0V11" fill="none" stroke="#b01a29" strokeWidth="5.4" strokeLinecap="round" />
      <path d="M8.5 21.5V8.5a4.5 4.5 0 0 1 9 0V11" fill="none" stroke="#fff" strokeWidth="3.8" strokeLinecap="round" />
      <path d="M8.5 20V8.5a4.5 4.5 0 0 1 9 0v1.5" fill="none" stroke="#d62839" strokeWidth="3.8" strokeDasharray="2.4 2.8" />
    </svg>
  );
}

function tipText(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

const scoreText = (pick, score) => {
  const rows = [[pick.home.name, score.home], [pick.away.name, score.away]].sort((a, b) => b[1] - a[1]);
  return `${rows[0][0]} ${rows[0][1]}, ${rows[1][0]} ${rows[1][1]}`;
};

function Standing({ pick, st }) {
  if (st.result === 'hit') return <span className={`${s.chip} ${s.chip_hit}`}><CandyCane className={s.cane} /> Hit</span>;
  if (st.result === 'miss') return <span className={`${s.chip} ${s.chip_miss} ${s.chip_coal}`}><Coal className={s.cane} /> Miss</span>;
  if (st.result === 'push') return <span className={`${s.chip} ${s.chip_miss}`}>Push</span>;
  if (st.state === 'live') return <span className={`${s.chip} ${s.chip_live}`}><i /> Live</span>;
  if (st.state === 'final') return <Link className={s.chipLink} to="/record">Result →</Link>;
  return <span className={s.when}>{tipText(pick.startTime)}</span>;
}

function PickCard({ pick, st }) {
  return (
    <li className={`${s.pick} ${st.result ? s[`pick_${st.result}`] : ''}`}>
      <span className={s.logos} aria-hidden="true">
        <img src={pick.away.logo} alt="" width="32" height="32" loading="lazy" />
        <img src={pick.home.logo} alt="" width="32" height="32" loading="lazy" />
      </span>
      <div className={s.pickText}>
        <h3 className={s.label}>{pick.label}</h3>
        <p className={s.meta}>
          {pick.away.name} at {pick.home.name} · {signed(pick.price)}{pick.book ? ` ${pick.book}` : ''}
        </p>
      </div>
      <div className={s.side}>
        <Standing pick={pick} st={st} />
        <span className={`${s.role} ${s[`role_${pick.role}`]}`}>{ROLE_LABEL[pick.role]}</span>
      </div>
      <p className={s.line}>
        {st.score
          ? <><b>{st.state === 'final' ? 'Final' : (st.period || 'In play')}:</b> {scoreText(pick, st.score)}{pick.bet?.market === 'total' ? ` (${st.score.away + st.score.home} points)` : ''}. </>
          : null}
        {st.state === 'final' && st.score ? null : pick.why[0]}
      </p>
    </li>
  );
}

function JoinCard({ ed, here }) {
  const [sentTo, setSentTo] = useState('');
  const { email, setEmail, sending, error, submit } = useEmailSignup({
    placement: ed.placement, sport: ed.email.sport, next: here,
    onSent: (value) => { grantGuestPass(value); setSentTo(value); },
  });
  const ref = useRef(null);

  useEffect(() => {
    if (sentTo || !ref.current || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { track(`${ed.events}_email_shown`, { edition: ed.slug, variant: 'holiday' }); io.disconnect(); }
    }, { threshold: 0.5 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [sentTo, ed]);

  if (sentTo) {
    return (
      <section className={s.join} role="status" id="get-the-picks" data-launcher-clear="">
        <h2 className={s.joinTitle}>You’re in. Every board is open.</h2>
        <p className={s.joinText}>Every {ed.boards} game, with the call and the reasons. Confirm your email from your inbox to keep your account.</p>
        <Link className={s.submit} to={ed.email.board.to} onClick={() => track(`${ed.events}_board_opened`, { edition: ed.slug, sport: ed.email.board.sport })}>{ed.email.board.label}</Link>
        <ConfirmEmailBar email={sentTo} next={here} placement={ed.placement} />
      </section>
    );
  }
  return (
    <section className={s.join} ref={ref} id="get-the-picks" data-launcher-clear="" aria-labelledby="holiday-join">
      <p className={s.joinKicker}>{ed.join.kicker}</p>
      <h2 className={s.joinTitle} id="holiday-join">{ed.join.title}</h2>
      <ul className={s.props}>
        {ed.join.props.map((p) => <li key={p}>{p}</li>)}
      </ul>
      <form className={s.form} onSubmit={submit} noValidate>
        <label className={s.srOnly} htmlFor="holiday-email">Email address</label>
        <input
          id="holiday-email" className={s.input} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
          placeholder="you@example.com" value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={error ? 'true' : undefined} aria-describedby={error ? 'holiday-email-error' : undefined}
          data-email-capture={ed.placement}
        />
        <button className={s.submit} type="submit" disabled={sending}>{sending ? 'Sending…' : ed.join.button}</button>
        {error && <p className={s.error} id="holiday-email-error" role="alert">{error}</p>}
      </form>
      <p className={s.fine}>We email a code to confirm. Unsubscribe any time. By continuing you agree to the <Link to="/terms">Terms</Link> and <Link to="/privacy">Privacy Policy</Link>.</p>
    </section>
  );
}

export default function HolidaySpecial({ ed, path }) {
  usePageMeasure(ed);
  const here = path || `/boxofficespecial/${ed.slug}`;
  const { user, loading: authLoading } = useAuth();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(t); }, []);
  const games = useGames(ed, ed.picks.every((p) => p.final));
  // A guest who already gave an email here keeps the page without the ask. Read once.
  const [arrivedWithPass] = useState(() => Boolean(readGuestPass()));
  const guest = !authLoading && !user && !arrivedWithPass;

  const standing = new Map(ed.picks.map((p) => [p.id, standingOf(p, games[p.gameId], now)]));
  const groups = ed.sports.map((sp) => ({ ...sp, picks: ed.picks.filter((p) => p.sport === sp.sport) })).filter((g) => g.picks.length);
  const hits = ed.picks.filter((p) => standing.get(p.id).result === 'hit');
  const card = tally([...standing.values()]);
  const graded = card.hit + card.miss + card.push;

  const sawResults = useRef(false);
  useEffect(() => {
    if (sawResults.current || !graded) return;
    sawResults.current = true;
    track(`${ed.events}_results_viewed`, { edition: ed.slug, hits: card.hit, misses: card.miss });
  }, [graded, card.hit, card.miss, ed]);

  return (
    <div className={s.page}>
      <SEOHead title={ed.seoTitle} description={ed.seoDescription} />
      <div className={s.inner}>
        <header className={s.hero}>
          <img className={s.mascot} src={ed.mascot.src} alt="" width={ed.mascot.width} height={ed.mascot.height} />
          <div className={s.heroText}>
            <p className={s.tag}><span aria-hidden="true">{ed.tag.icon}</span> {ed.tag.name} · {ed.window}</p>
            <h1 className={s.h1}>
              <span className={s.h1Top}>{ed.h1}</span>
              <span className={s.h1Sub}>{ed.h1Sub}</span>
            </h1>
            <p className={s.lede}>{ed.lede}</p>
          </div>
        </header>

        {hits.length > 0 && (
          <section className={s.brag} aria-labelledby="holiday-brag">
            <div className={s.bragHead}>
              <h2 className={s.bragTitle} id="holiday-brag">
                <CandyCane className={s.caneBig} /> {hits.length === 1 ? 'Called it' : `Called it ${hits.length} times`}
              </h2>
              <span className={s.bragCard}>{card.hit}-{card.miss}{card.push ? `-${card.push}` : ''} {graded === ed.picks.length ? 'final' : 'so far today'}</span>
            </div>
            <ul className={s.bragList}>
              {hits.map((p) => {
                const st = standing.get(p.id);
                return (
                  <li key={p.id}>
                    <span className={s.bragLogos} aria-hidden="true">
                      <img src={p.away.logo} alt="" width="26" height="26" />
                      <img src={p.home.logo} alt="" width="26" height="26" />
                    </span>
                    <span className={s.bragPick}>
                      <b>{p.label}</b>
                      <small>{ROLE_LABEL[p.role]} · {scoreText(p, st.score)}</small>
                    </span>
                    <span className={`${s.chip} ${s.chip_hit}`}><CandyCane className={s.cane} /> Hit</span>
                  </li>
                );
              })}
            </ul>
            <p className={s.bragNote}>Every result is below, lumps of coal included.</p>
          </section>
        )}

        {guest && <JoinCard ed={ed} here={here} />}

        {groups.map((sp) => (
          <section key={sp.sport} className={s.group} aria-labelledby={`holiday-${sp.sport}`}>
            <div className={s.groupHead}>
              <img src={sp.logo} alt="" width="26" height="26" />
              <h2 className={s.groupTitle} id={`holiday-${sp.sport}`}>{sp.short} picks</h2>
              <Link className={s.boardLink} to={sp.board} onClick={() => track(`${ed.events}_pick_click`, { edition: ed.slug, sport: sp.sport, target: 'board' })}>Full board →</Link>
            </div>
            <ol className={s.list}>
              {sp.picks.map((p) => <PickCard key={p.id} pick={p} st={standing.get(p.id)} />)}
            </ol>
          </section>
        ))}

        <section className={s.close}>
          {ed.strip && <img className={s.strip} src={ed.strip.src} alt="" width={ed.strip.width} height={ed.strip.height} loading="lazy" />}
          <p className={s.closeText}>
            <b>Top Play</b> and <b>Recommended</b> are the picks we stand behind. A <b>Lean</b> is a side we track and grade but don’t recommend betting.
          </p>
          {guest && (
            <a className={s.submit} href="#get-the-picks" onClick={() => track(`${ed.events}_cta_click`, { edition: ed.slug, from: 'bottom' })}>{ed.join.button}</a>
          )}
          <Link className={s.recordLink} to="/record">Every pick and every result, losses too →</Link>
        </section>

        <footer className={s.foot}>
          <p>Prices are as locked. Lines move, so check before you bet. {ed.sign}</p>
          <p>21+. For entertainment only. Picks are not guarantees. Gambling problem? Call 1-800-GAMBLER.</p>
        </footer>
      </div>
    </div>
  );
}
