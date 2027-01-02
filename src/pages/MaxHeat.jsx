/**
 * MAX HEAT 5 — the week's five picks on one public page.
 *
 * This is where the MAX HEAT 5 post sends people. It shows what the slides
 * cannot: the score as the games are played, where each line is now and
 * whether each pick is winning. Every pick links on to its game page and to
 * Ask Maximus with the question already written, and there is one email ask.
 *
 * A signed-out reader gets the top pick and the email box on the first screen
 * of a phone: most ad visitors never scrolled as far as either.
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
import useEmailSignup from '../features/account/useEmailSignup';
import { lockedGames } from '../components/nfl/home/pickHelpers';
import { Matchup } from '../components/nfl/home/NflTeamTag';
import { kickoffShort } from '../components/nfl/home/format';
import { grantGuestPass, readGuestPass } from '../features/account/guestPass';
import PlatformTour from '../components/marketing/PlatformTour';
import JoinProof from '../components/marketing/JoinProof';
import WelcomeProCard from '../components/account/WelcomeProCard';
import { usePlan } from '../hooks/usePlan';
import s from './MaxHeat.module.css';

const CARD_URL = '/api/max-heat/card';
const BOARD_URL = '/api/nfl/picks/built';
const LOCKED_MAX = 4;
const REFRESH_MS = 45000;
const DWELL_MARKS = [5, 15, 30, 60];
const HERE = '/max-heat';

const signed = (n) => (n > 0 ? `+${n}` : `${n}`);

/** Take a signed-out reader to the email box on this page and put the cursor in it. */
function goToSignup(where) {
  track('max_heat_cta_click', { sport: 'nfl', where });
  const input = typeof document !== 'undefined' ? document.getElementById('max-heat-email') : null;
  if (!input) return;
  try { input.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch { input.scrollIntoView(); }
  try { input.focus({ preventScroll: true }); } catch { input.focus(); }
}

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

/**
 * The rest of the week, for a signed-out reader: the NFL board's other games,
 * so the email ask can show what it opens. Only fetched when it will be shown.
 */
function useRestOfWeek(card, wanted) {
  const [slate, setSlate] = useState(null);
  useEffect(() => {
    if (!wanted) return undefined;
    let off = false;
    fetch(BOARD_URL)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!off) setSlate(d?.fullSlatePicks || null); })
      .catch(() => {});
    return () => { off = true; };
  }, [wanted]);
  const shown = (card?.picks || []).map((p) => ({ gameId: p.game?.gameId }));
  const locked = slate ? lockedGames(slate, shown) : [];
  const total = slate ? new Set(slate.map((p) => String(p.gameId))).size : 0;
  return { locked, total };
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

function PickCard({ pick, compact = false }) {
  const [open, setOpen] = useState(!compact);
  const click = (target) => track('max_heat_pick_click', { sport: 'nfl', n: pick.n, target, market: pick.market, state: pick.result?.state || 'upcoming' });
  const now = pick.current;
  return (
    <li className={`${s.pick} ${compact ? s.pickCompact : ''}`}>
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
      {compact && (
        <div className={s.pickLinks}>
          <button type="button" className={s.pickLink} aria-expanded={open} aria-controls={`why-${pick.id}`} onClick={() => { if (!open) click('why'); setOpen(!open); }}>
            {open ? 'Hide the reasons' : 'Why we like it'}
          </button>
          <Link className={s.pickLink} to={pick.game.path} onClick={() => click('game')}>Game breakdown →</Link>
        </div>
      )}
      <div id={`why-${pick.id}`} className={s.reasons} hidden={!open}>
        {pick.why && <p className={s.why}><b>Why:</b> {pick.why}</p>}
        <div className={s.ask}>
          <AskChips items={pick.asks} source="max_heat_pick" detail={{ n: pick.n, state: pick.result?.state || 'upcoming' }} />
        </div>
      </div>
      {!compact && <Link className={s.btnGame} to={pick.game.path} onClick={() => click('game')}>Game breakdown →</Link>}
    </li>
  );
}

function summaryLine(sum, { week = false } = {}) {
  const parts = [];
  const settled = sum.won + sum.lost + sum.push;
  const done = sum.live === 0 && sum.upcoming === 0;
  const lead = done ? 'Final: ' : week ? 'This week: ' : '';
  if (settled > 0) parts.push(`${lead}${sum.won}-${sum.lost}${sum.push ? `-${sum.push}` : ''}${done ? '' : ' so far'}`);
  if (sum.live > 0) parts.push(`${sum.live} live`);
  if (sum.upcoming > 0) parts.push(`${sum.upcoming} to play`);
  return parts.join(' · ');
}

/**
 * Picks from this week's card that are not among the five on show: a
 * Thursday, holiday or Saturday game. They stay on the page, wins and losses
 * alike. Before such a game is over the row gives its kickoff, not a score.
 */
function Earlier({ picks = [] }) {
  if (picks.length === 0) return null;
  const graded = picks.every((p) => p.result?.state === 'final');
  const title = graded ? 'Already graded this week' : 'Also on this week’s card';
  return (
    <section className={s.earlier} aria-label={title}>
      <h2 className={s.earlierTitle}>{title}</h2>
      <ul className={s.earlierList}>
        {picks.map((p) => {
          const chip = VERDICT[p.result?.verdict];
          const started = p.game.status === 'live' || p.game.status === 'final';
          const lean = p.role === 'lean' ? ' · Lean' : '';
          return (
            <li key={p.id} className={s.earlierRow}>
              <span className={s.earlierMain}>
                <b>{p.label}</b>
                <small>
                  {started
                    ? `${p.game.away.abbrev} ${p.game.away.score}, ${p.game.home.abbrev} ${p.game.home.score}`
                    : [p.game.matchup, kickoff(p.game.startTime)].filter(Boolean).join(' · ')}
                  {lean}
                </small>
              </span>
              {chip && <span className={`${s.chip} ${s[chip[1]]}`}>{chip[0]}</span>}
              {!chip && p.game.status === 'live' && <span className={s.live}><i /><b>Live</b></span>}
            </li>
          );
        })}
      </ul>
      <p className={s.earlierFoot}>Every pick is locked before kickoff and stays up, win or lose. <Link to="/record">See the full record</Link>.</p>
    </section>
  );
}

/**
 * A slim bar that keeps the one ask in reach on a long page: it appears once a
 * signed-out reader has scrolled past the first screen and steps aside while
 * the email box itself is on screen.
 */
function SignupBar({ total = 0 }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const box = document.getElementById('get-the-picks');
    let boxOn = false;
    const update = () => setShow(window.scrollY > 420 && !boxOn);
    const io = box && typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((entries) => { boxOn = entries.some((e) => e.isIntersecting); update(); }, { threshold: 0.15 })
      : null;
    if (io) io.observe(box);
    window.addEventListener('scroll', update, { passive: true });
    update();
    return () => { window.removeEventListener('scroll', update); if (io) io.disconnect(); };
  }, []);
  if (!show) return null;
  return (
    <div className={s.bar} data-launcher-clear="">
      <p className={s.barText}><b>{total > 1 ? `The read on all ${total} games` : 'The read on every game'}</b><span>Free account. No password, no card.</span></p>
      <button type="button" className={s.barBtn} onClick={() => goToSignup('bar')}>Create free account</button>
    </div>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true" fill="currentColor">
      <path d="M3.5 5V3.75a2.5 2.5 0 0 1 5 0V5h.25A1.25 1.25 0 0 1 10 6.25v3.5A1.25 1.25 0 0 1 8.75 11h-5.5A1.25 1.25 0 0 1 2 9.75v-3.5A1.25 1.25 0 0 1 3.25 5h.25Zm1.25 0h2.5V3.75a1.25 1.25 0 0 0-2.5 0V5Z" />
    </svg>
  );
}

/**
 * The one email ask, straight after the first pick and short enough to share
 * a phone's first screen with it (January 2027: 1 of 19 ad visitors reached
 * it at 1,160px). What the email opens is spelled out in BoardPreview below.
 */
function EmailCard({ total = 0, locked = 0, onJoined }) {
  const { user } = useAuth();
  const [sentTo, setSentTo] = useState('');
  const { email, setEmail, sending, error, submit: onSubmit } = useEmailSignup({
    placement: 'max_heat', sport: 'nfl', next: HERE,
    onSent: (value) => { grantGuestPass(value); setSentTo(value); if (onJoined) onJoined(); },
  });
  const [hadPass] = useState(() => Boolean(readGuestPass()));
  const ref = useRef(null);
  const show = !user && (sentTo || !hadPass);

  useEffect(() => {
    if (!show || sentTo || !ref.current || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { track('max_heat_email_shown', { sport: 'nfl', locked, layout: 'first_screen' }); io.disconnect(); }
    }, { threshold: 0.5 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [show, sentTo, locked]);

  if (!show) return null;

  if (sentTo) {
    return (
      <section className={s.email} role="status" id="get-the-picks" data-launcher-clear="">
        <h2 className={s.emailTitle}>You’re in. The full board is open.</h2>
        <p className={s.emailText}>Every game this week, with the call and the reasons. Confirm your email below to keep your account, and the picks also arrive every Thursday and Sunday.</p>
        <Link className={s.submit} to="/nfl/insights" onClick={() => track('max_heat_board_opened', { sport: 'nfl' })}>
          {total > 1 ? `See all ${total} games` : 'See every game'}
        </Link>
        <ConfirmEmailBar email={sentTo} next={HERE} placement="max_heat" />
      </section>
    );
  }
  return (
    <section className={s.email} ref={ref} id="get-the-picks" data-launcher-clear="">
      <p className={s.emailKicker}>Free account · No password, no card</p>
      <h2 className={s.emailTitle}>{total > 1 ? `Get the read on all ${total} games.` : 'Get the read on every game.'}</h2>
      <p className={s.emailText}>Every call with the reasons, plus picks by email Thursday and Sunday.</p>
      <form className={s.form} onSubmit={onSubmit} noValidate>
        <label className={s.srOnly} htmlFor="max-heat-email">Email address</label>
        <input
          id="max-heat-email" className={s.input} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
          placeholder="you@example.com" value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={error ? 'true' : undefined} aria-describedby={error ? 'max-heat-email-error' : undefined}
          data-email-capture="max_heat"
        />
        <button className={s.submit} type="submit" disabled={sending}>{sending ? 'Sending…' : 'Sign up free'}</button>
        {error && <p className={s.error} id="max-heat-email-error" role="alert">{error}</p>}
      </form>
      <p className={s.emailFoot}>Opens right away. Unsubscribe any time. By continuing you agree to the <Link to="/terms">Terms</Link> and <Link to="/privacy">Privacy Policy</Link>.</p>
    </section>
  );
}

/** What a free account opens, for the reader who got through the five: the locked games, our record, free and Pro side by side. */
function BoardPreview({ locked = [] }) {
  return (
    <section className={`${s.email} ${s.opens}`} aria-label="What a free account opens">
      <h2 className={s.emailTitle}>What a free account opens</h2>
      <p className={s.emailText}>These five are the highlights. The whole board has every game, team intel, and Ask Maximus for anything else.</p>
      {locked.length > 0 && (
        <>
          <p className={s.lockedHead}>{`${locked.length} more ${locked.length === 1 ? 'game' : 'games'} this week, call locked`}</p>
          <ul className={s.lockedList}>
            {locked.slice(0, LOCKED_MAX).map((g) => (
              <li key={g.gameId} className={s.lockedRow}>
                <span className={s.lockedGame}>
                  <Matchup away={g.matchup.awayTeam} home={g.matchup.homeTeam} size={14} />
                  <span className={s.lockedWhen}>{kickoffShort(g.matchup.startTime)}</span>
                </span>
                <span className={s.lockedCall}><LockIcon />Our call</span>
              </li>
            ))}
            {locked.length > LOCKED_MAX && <li className={s.lockedMore}>{`and ${locked.length - LOCKED_MAX} more`}</li>}
          </ul>
        </>
      )}
      {/* Why this is worth an email: the recent record and hits, then what free and Pro open. */}
      <JoinProof sport="nfl" placement="max_heat" part="proof" />
      <JoinProof sport="nfl" placement="max_heat" part="plans" />
      <button type="button" className={`${s.submit} ${s.opensBtn}`} onClick={() => goToSignup('opens')}>Create free account</button>
    </section>
  );
}

export default function MaxHeat() {
  const card = useCard();
  usePageMeasure(card);
  const { user, loading: authLoading } = useAuth();
  const { locked, total } = useRestOfWeek(card, !authLoading && !user && Boolean(card?.published));
  const { isPro, planTier } = usePlan();
  const picks = card?.picks || [];
  const earlier = card?.earlier || [];
  const hasLean = picks.some((p) => p.role === 'lean');
  const guest = !authLoading && !user;
  const [joined, setJoined] = useState(() => Boolean(readGuestPass()));
  const asking = guest && !joined && Boolean(card?.published);
  // The first-screen layout is for readers who arrive without an account or a pass. It stays put once they join, so nothing jumps.
  const [arrivedWithPass] = useState(() => Boolean(readGuestPass()));
  const firstScreen = !user && !arrivedWithPass && picks.length > 0;
  const day = card?.slateDay || null;
  const tally = card?.published ? summaryLine(earlier.length > 0 ? card.weekSummary : card.summary, { week: earlier.length > 0 }) : '';

  const asks = <div className={s.heroAsk}><AskChips items={card?.asks || []} source="max_heat_top" tone="dark" /></div>;
  const legend = (
    <p className={s.legend}>
      🌡️ The <b>heat-o-meter</b> shows how strongly we like each pick against this week’s top pick. It is not a win probability.
      {hasLean && <> Picks marked <b>Lean</b> are lower conviction: the model’s call on the game, tracked and graded like the rest.</>}
    </p>
  );

  return (
    <div className={`${s.page} ${user ? '' : s.guest}`}>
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
              {card?.label ? `NFL ${card.label}. ` : ''}{day ? `${day}’s five` : 'The five'} we like most<span className={s.subMore}>, off our read of every game: the lines, the matchups, the injuries and the weather</span>. Locked at a real price and graded in public.
            </p>
            {tally && <p className={s.tally}>{tally}</p>}
          </div>
        </header>

        {card && !firstScreen && asks}

        {card === undefined && <div className={s.skeleton} aria-busy="true" aria-label="Loading this week's picks" />}

        {card === null && (
          <div className={s.note}><b>The picks did not load.</b> Check your connection and refresh. They are also on the <Link to="/nfl/insights">NFL picks page</Link>.</div>
        )}

        {card && !card.published && (
          <div className={s.note}><b>This week’s MAX HEAT 5 is not out yet.</b> The five go up once the week’s picks are locked. Get them by email below, or see the <Link to="/nfl/insights">NFL board</Link> now.</div>
        )}

        {picks.length > 0 && (
          <>
            {!firstScreen && legend}
            {/* One column on a phone; on a wide screen the lists dissolve into a two-column board. */}
            <div className={s.board}>
              <ol className={s.list}>
                {picks.slice(0, 1).map((p) => <PickCard key={`${p.id}-${firstScreen}`} pick={p} compact={firstScreen} />)}
              </ol>
              <EmailCard locked={locked.length} total={total} onJoined={() => setJoined(true)} />
              {firstScreen && <div className={s.between}>{legend}{asks}</div>}
              <ol className={s.list} start={2}>
                {picks.slice(1).map((p) => <PickCard key={p.id} pick={p} />)}
              </ol>
            </div>
          </>
        )}

        {card && !card.published && <EmailCard />}

        {asking && picks.length > 0 && <BoardPreview locked={locked} />}

        <Earlier picks={earlier} />

        {user && !isPro && planTier === 'free' && picks.length > 0 && (
          <div className={s.pro}><WelcomeProCard userId={user.id} sport="nfl" source="max_heat" /></div>
        )}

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

        {card !== undefined && !authLoading && !user && <PlatformTour page="max_heat" next={HERE} />}

        {asking && <SignupBar total={total} />}

        <footer className={s.foot}>
          <p>Prices are as locked. Lines move, so check before you bet. Every pick and every result is on <Link to="/record">the record</Link>.</p>
          <p>21+. For entertainment only. Picks are not guarantees. Gambling problem? Call 1-800-GAMBLER.</p>
        </footer>
      </div>
    </div>
  );
}
