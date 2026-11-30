/**
 * MAX HEAT 5 — the week's five picks on one public page.
 *
 * This is where the MAX HEAT 5 post sends people. It shows what the slides
 * cannot: the score as the games are played, where each line is now and
 * whether each pick is winning. Every pick links on to its game page and to
 * Ask Maximus with the question already written, and there is one email ask.
 *
 * Data: GET /api/max-heat/card (api/_lib/maxHeat.js). Refreshed while games are on.
 */

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import SEOHead from '../components/seo/SEOHead';
import ConfirmEmailBar from '../components/common/ConfirmEmailBar';
import AskChips from '../components/ask/AskChips';
import { useAuth } from '../context/AuthContext';
import { track } from '../analytics/index';
import { requestSignupEmail } from '../features/account/signupFlow';
import { grantGuestPass, readGuestPass, isEmail } from '../features/account/guestPass';
import { trackEmailCaptureSubmitted, trackSignupEmailSent, trackSignupEmailFailed, trackSignupEmailInvalid } from '../analytics/onboarding';
import { trackSignupStarted } from '../lib/analytics/posthog';
import s from './MaxHeat.module.css';

const CARD_URL = '/api/max-heat/card';
const REFRESH_MS = 45000;
const DWELL_MARKS = [5, 15, 30, 60];
const HERE = '/max-heat';

const signed = (n) => (n > 0 ? `+${n}` : `${n}`);

function useCard() {
  const [card, setCard] = useState(undefined); // undefined: loading, null: failed
  useEffect(() => {
    let off = false;
    let timer = null;
    async function load() {
      try {
        const res = await fetch(CARD_URL);
        const body = await res.json();
        if (off) return;
        setCard(body?.ok ? body : (prev) => prev || null);
        const live = body?.summary?.live > 0 || body?.phase === 'live';
        if (live) timer = setTimeout(() => { if (document.visibilityState === 'visible') load(); else timer = setTimeout(load, REFRESH_MS); }, REFRESH_MS);
      } catch {
        if (!off) setCard((prev) => prev || null);
      }
    }
    load();
    return () => { off = true; clearTimeout(timer); };
  }, []);
  return card;
}

/** One view event, then time on screen at 5, 15, 30 and 60 seconds (only while the tab is showing). */
function usePageMeasure(card) {
  const ready = card !== undefined;
  const sent = useRef(false);
  useEffect(() => {
    if (!ready || sent.current) return undefined;
    sent.current = true;
    track('max_heat_viewed', {
      sport: 'nfl', week: card?.week ?? null, published: Boolean(card?.published), picks: card?.picks?.length || 0,
      live: card?.summary?.live || 0, settled: (card?.summary?.won || 0) + (card?.summary?.lost || 0) + (card?.summary?.push || 0),
    });
    let seen = 0;
    let next = 0;
    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      seen += 1;
      if (seen >= DWELL_MARKS[next]) {
        track('max_heat_dwell', { sport: 'nfl', seconds: DWELL_MARKS[next] });
        next += 1;
        if (next >= DWELL_MARKS.length) clearInterval(timer);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [ready, card]);
}

function Lockup({ small = false }) {
  return (
    <div className={`${s.lockup} ${small ? s.lockupSmall : ''}`} role="img" aria-label="MAX HEAT 5 by Maximus Sports">
      <div className={s.lockWord} aria-hidden="true">
        <span className={s.lkMax}>MAX</span> <span className={s.lkHeat}>HEAT</span><span className={s.lk5}>5</span>
      </div>
      <div className={s.lockLine} aria-hidden="true" />
      <div className={s.lockBy} aria-hidden="true">by Maximus Sports</div>
    </div>
  );
}

function Meter({ heat, label }) {
  return (
    <span className={s.meterWrap}>
      <span className={s.meter} role="img" aria-label={`Heat: ${label}`}>
        <span className={s.meterCold} style={{ width: `${100 - heat}%` }} />
        <i style={{ left: `${heat}%` }} />
      </span>
      <span className={s.heatLabel}>🔥 {label}</span>
    </span>
  );
}

function Mark({ pick }) {
  if (pick.team?.logo) return <span className={s.mark}><img src={pick.team.logo} alt="" width="52" height="52" loading="lazy" /></span>;
  if (pick.arrow) {
    return (
      <span className={`${s.mark} ${s.arrow} ${pick.arrow === 'up' ? s.up : s.down}`} aria-hidden="true">
        <svg viewBox="0 0 48 48"><path d={pick.arrow === 'up' ? 'M24 6 L42 26 H31 V42 H17 V26 H6 Z' : 'M24 42 L42 22 H31 V6 H17 V22 H6 Z'} fill="currentColor" /></svg>
      </span>
    );
  }
  return <span className={s.mark} />;
}

const VERDICT = {
  won: ['Won', 'good'], lost: ['Lost', 'bad'], push: ['Push', 'flat'],
  ahead: ['Winning', 'goodSoft'], behind: ['Losing', 'badSoft'], level: ['Level', 'flat'],
};

function kickoff(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

function Status({ pick }) {
  const { state, verdict } = pick.result || {};
  const live = pick.game.status === 'live';
  const chip = verdict && VERDICT[verdict];
  return (
    <span className={s.status}>
      {live && <span className={s.live}><i /><b>Live</b></span>}
      {chip && <span className={`${s.chip} ${s[chip[1]]}`}>{chip[0]}</span>}
      {state === 'upcoming' && <span className={s.when}>{kickoff(pick.game.startTime)}</span>}
      {state === 'final' && !chip && <span className={`${s.chip} ${s.flat}`}>Final</span>}
    </span>
  );
}

function GameLine({ game }) {
  const started = game.status === 'live' || game.status === 'final';
  return (
    <p className={s.gameLine}>
      {game.away.logo && <img src={game.away.logo} alt="" width="26" height="26" loading="lazy" />}
      {game.home.logo && <img src={game.home.logo} alt="" width="26" height="26" loading="lazy" />}
      {started && game.away.score != null && game.home.score != null
        ? <span><b>{game.away.abbrev} {game.away.score}</b>, <b>{game.home.abbrev} {game.home.score}</b>{game.stateLabel ? <em> · {game.stateLabel}</em> : null}</span>
        : <span><b>{game.matchup}</b></span>}
    </p>
  );
}

function PickCard({ pick }) {
  const click = (target) => track('max_heat_pick_click', { sport: 'nfl', n: pick.n, target, market: pick.market, state: pick.result?.state || 'upcoming' });
  const now = pick.current;
  return (
    <li className={s.pick}>
      <div className={s.pickTop}>
        <span className={s.num}>{pick.n}</span>
        <Meter heat={pick.heat} label={pick.heatLabel} />
        <Status pick={pick} />
      </div>
      <div className={s.pickMain}>
        <Mark pick={pick} />
        <div className={s.pickText}>
          <h3 className={s.label}>{pick.label}</h3>
          <p className={s.price}>
            {pick.price != null ? signed(pick.price) : ''}{pick.book ? ` at ${pick.book}` : ''}
            {pick.role === 'lean' && <span className={s.lean}>Lean</span>}
            {now?.moved && <span className={s.moved}>{now.closed ? 'Closed' : 'Now'} {now.text}</span>}
          </p>
        </div>
      </div>
      <GameLine game={pick.game} />
      {pick.result?.text && <p className={`${s.result} ${s[(VERDICT[pick.result.verdict] || [])[1]] || ''}`}>{pick.result.text}</p>}
      {pick.why && <p className={s.why}><b>Why:</b> {pick.why}</p>}
      <div className={s.ask}>
        <AskChips items={pick.asks} source="max_heat_pick" detail={{ n: pick.n, state: pick.result?.state || 'upcoming' }} />
      </div>
      <Link className={s.btnGame} to={pick.game.path} onClick={() => click('game')}>Game breakdown →</Link>
    </li>
  );
}

function summaryLine(sum) {
  const parts = [];
  const settled = sum.won + sum.lost + sum.push;
  const done = sum.live === 0 && sum.upcoming === 0;
  if (settled > 0) parts.push(`${done ? 'Final: ' : ''}${sum.won}-${sum.lost}${sum.push ? `-${sum.push}` : ''}${done ? '' : ' so far'}`);
  if (sum.live > 0) parts.push(`${sum.live} live`);
  if (sum.upcoming > 0) parts.push(`${sum.upcoming} to play`);
  return parts.join(' · ');
}

function EmailCard() {
  const { user } = useAuth();
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [hadPass] = useState(() => Boolean(readGuestPass()));
  const ref = useRef(null);
  const show = !user && (sentTo || !hadPass);

  useEffect(() => {
    if (!show || sentTo || !ref.current || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { track('max_heat_email_shown', { sport: 'nfl' }); io.disconnect(); }
    }, { threshold: 0.5 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [show, sentTo]);

  if (!show) return null;

  async function onSubmit(e) {
    e.preventDefault();
    if (sending) return;
    const value = email.trim();
    if (!isEmail(value)) { setError('That does not look like an email address.'); trackSignupEmailInvalid(); return; }
    setError('');
    setSending(true);
    trackEmailCaptureSubmitted({ placement: 'max_heat', sport: 'nfl' });
    trackSignupStarted({ method: 'email' });
    const result = await requestSignupEmail({ email: value, next: HERE });
    setSending(false);
    if (!result.ok) {
      trackSignupEmailFailed({ reason: result.reason });
      setError(result.reason === 'network' ? 'Could not reach the server. Check your connection and try again.' : 'That did not go through. Try again in a moment.');
      return;
    }
    trackSignupEmailSent();
    grantGuestPass(value);
    setSentTo(value);
  }

  if (sentTo) {
    return (
      <section className={s.email} role="status" id="get-the-picks">
        <h2 className={s.emailTitle}>Check your inbox.</h2>
        <p className={s.emailText}>Confirm your email and the NFL picks arrive every Thursday and Sunday.</p>
        <ConfirmEmailBar email={sentTo} next={HERE} />
      </section>
    );
  }
  return (
    <section className={s.email} ref={ref} id="get-the-picks">
      <p className={s.emailKicker}>Free · No password</p>
      <h2 className={s.emailTitle}>Get the picks every week.</h2>
      <p className={s.emailText}>The NFL picks by email every Thursday and Sunday, with the price, the sportsbook and the reason. The daily brief tells you how they did.</p>
      <form className={s.form} onSubmit={onSubmit} noValidate>
        <label className={s.srOnly} htmlFor="max-heat-email">Email address</label>
        <input
          id="max-heat-email" className={s.input} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
          placeholder="you@example.com" value={email}
          onChange={(e) => { setEmail(e.target.value); if (error) setError(''); }}
          aria-invalid={error ? 'true' : undefined} aria-describedby={error ? 'max-heat-email-error' : undefined}
        />
        <button className={s.submit} type="submit" disabled={sending}>{sending ? 'Sending…' : 'Send me the picks'}</button>
        {error && <p className={s.error} id="max-heat-email-error" role="alert">{error}</p>}
      </form>
      <p className={s.emailFoot}>One field. Unsubscribe any time. By continuing you agree to the <Link to="/terms">Terms</Link> and <Link to="/privacy">Privacy Policy</Link>.</p>
    </section>
  );
}

export default function MaxHeat() {
  const card = useCard();
  usePageMeasure(card);
  const picks = card?.picks || [];
  const hasLean = picks.some((p) => p.role === 'lean');

  return (
    <div className={s.page}>
      <SEOHead
        title="MAX HEAT 5: This Week's Five NFL Picks, Live | Maximus Sports"
        description="The MAX HEAT 5: five NFL picks a week from Maximus Sports, each with its price, sportsbook and reason, tracked live and graded in public."
      />
      <div className={s.inner}>
        <header className={s.hero}>
          <img className={s.mascot} src="/brand/max-heat/maximus-heat.webp" alt="" width="704" height="720" />
          <div className={s.heroText}>
            <p className={s.kicker}><span className={s.cold}>Cold data.</span> <span className={s.hot}>Hot takes.</span></p>
            <h1 className={s.h1}><Lockup /></h1>
            <p className={s.sub}>
              {card?.label ? `NFL ${card.label}. ` : ''}Five picks, each locked at a real price and graded in public.
            </p>
            {card?.published && <p className={s.tally}>{summaryLine(card.summary)}</p>}
          </div>
        </header>

        {card && <div className={s.heroAsk}><AskChips items={card.asks} source="max_heat_top" tone="dark" /></div>}

        {card === undefined && <div className={s.skeleton} aria-busy="true" aria-label="Loading this week's picks" />}

        {card === null && (
          <div className={s.note}><b>The picks did not load.</b> Check your connection and refresh. They are also on the <Link to="/nfl/insights">NFL picks page</Link>.</div>
        )}

        {card && !card.published && (
          <div className={s.note}><b>This week’s MAX HEAT 5 is not out yet.</b> The five go up once the week’s picks are locked. Get them by email below, or see the <Link to="/nfl/insights">NFL board</Link> now.</div>
        )}

        {picks.length > 0 && (
          <>
            <p className={s.legend}>
              🌡️ The <b>heat-o-meter</b> shows how strongly we like each pick against this week’s top pick. It is not a win probability.
              {hasLean && <> Picks marked <b>Lean</b> are lower conviction: our ratings like the side, but no sportsbook price beats the market.</>}
            </p>
            {/* One column on a phone; on a wide screen the lists dissolve into a two-column board. */}
            <div className={s.board}>
              <ol className={s.list}>
                {picks.slice(0, 3).map((p) => <PickCard key={p.id} pick={p} />)}
              </ol>
              <EmailCard />
              <ol className={s.list} start={4}>
                {picks.slice(3).map((p) => <PickCard key={p.id} pick={p} />)}
              </ol>
            </div>
          </>
        )}

        {card && !card.published && <EmailCard />}

        {card && (
          <section className={s.more}>
            <h2 className={s.moreTitle}>Ask about anything else on the board.</h2>
            <p className={s.moreText}>Maximus has every game this week: the lines, the matchups, the injuries and the weather.</p>
            <AskChips
              tone="dark"
              source="max_heat_more"
              label=""
              items={['Which game has the biggest mismatch?', 'Who is out this week?', 'Any weather games this week?', 'What is your record this season?']}
            />
          </section>
        )}

        <footer className={s.foot}>
          <p>Prices are as locked. Lines move, so check before you bet. Every pick and every result is on <Link to="/record">the record</Link>.</p>
          <p>21+. For entertainment only. Picks are not guarantees. Gambling problem? Call 1-800-GAMBLER.</p>
        </footer>
      </div>
    </div>
  );
}
