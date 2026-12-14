/**
 * AskThread — the conversation itself: messages, cards, what to ask next,
 * and the box to type in. The launcher's panel and the full page both
 * render this one component over the same state (AskProvider).
 *
 * Every answer has the same anatomy: a line or two from Maximus, then
 * cards the server built from the data, then follow-up chips. Chips and
 * starter questions send ordinary messages, so there is one way in.
 *
 * What changes by visitor is decided on the server. This component only
 * shows it: a guest sees how many free questions are left and, at the
 * limit, one email field; a free account sees the Pro offer at its limit.
 */

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import usePinnedTeams from '../../hooks/usePinnedTeams';
import { mascotFor } from '../../brand/mascots';
import { track } from '../../analytics/index';
import { PLAN_LIMITS } from '../../lib/entitlements';
import { TeamText } from '../nfl/home/NflTeamTag';
import ConfirmEmailBar from '../common/ConfirmEmailBar';
import AskCards, { Chips, UpgradeCard } from './AskCards';
import AskEmailGate from './AskEmailGate';
import { useAsk, useAskThread } from './askState';
import AskIdeas from './AskIdeas';
import AskTopCall from './AskTopCall';
import { useTopCall } from './useTopCall';
import { parseAnswer } from './answerFormat';
import { greeting, staleCount, whenLabel } from './askOpen';
import { angleFor, ideas, pageContext, starters } from './askContext';
import a from './ask.module.css';

const SPORT = 'nfl';

/** Shown while Maximus is working and has not said what on. In character, never "searching". */
const WORKING = ['Reading the board', 'Checking the prices', 'Doing the math'];

const RESPONSIBLE = 'Maximus is an AI. 21+. For entertainment only. Gambling problem? Call 1-800-GAMBLER.';

/** An answer's words: a lead line, paragraphs, and points with an icon and a label. */
const Words = memo(function Words({ text }) {
  const blocks = parseAnswer(text);
  return (
    <div className={a.answer}>
      {blocks.map((b, i) => (b.type === 'points' ? (
        <ul className={a.points} key={i}>
          {b.items.map((item, j) => (
            <li key={j}>
              <span className={a.pointIcon} aria-hidden="true">{item.icon}</span>
              <span className={a.pointText}>
                {item.label && <b>{item.label}</b>}
                {/* One element, so the sentence wraps as a sentence: .pointText stacks its children. */}
                <span><TeamText text={item.text} size={15} /></span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={b.lead ? `${a.words} ${a.lead}` : a.words} key={i}><TeamText text={b.text} size={16} /></p>
      )))}
    </div>
  );
});

const Message = memo(function Message({ message, now, last, busy, onAsk, onOpen, mascot, userId, guestPass }) {
  if (message.role === 'user') {
    return <li className={a.user} data-ask-turn={message.id}><p>{message.text}</p></li>;
  }
  return (
    <li className={a.bot}>
      <img className={a.face} src={mascot} alt="" width="28" height="28" />
      <div className={a.botBody}>
        {message.text && <Words text={message.text} />}
        <AskCards cards={message.cards} now={now} last={last} disabled={busy} onAsk={onAsk} onOpen={onOpen} userId={userId} guestPass={guestPass} />
      </div>
    </li>
  );
});

/** What stands where the box would be once today's questions are used. */
function AtTheLimit({ t }) {
  const { usage, tier, guestPass, userId } = t;
  // One event per limit reached, with the reader's tier, so the cap can be read as a funnel step.
  const seen = useRef(false);
  useEffect(() => {
    if (seen.current) return;
    seen.current = true;
    track('ask_cap_shown', { sport: SPORT, tier: tier === 'guest' && guestPass ? 'guest_pass' : tier, cap: usage?.cap ?? null });
  }, [tier, guestPass, usage?.cap]);
  if (tier === 'guest' && !guestPass) {
    return (
      <div className={a.limit} role="status">
        <p><b>That is today’s {usage.cap} free questions.</b> Enter your email for more today, every call on the board, and a conversation that is saved.</p>
        <AskEmailGate placement="ask_cap" cta="Keep asking" />
      </div>
    );
  }
  if (tier === 'guest') {
    return (
      <div className={a.limit} role="status">
        <p><b>That is today’s questions.</b> Confirm your email and you get {PLAN_LIMITS.free.askDailyMessages} a day, saved across your devices.</p>
        <ConfirmEmailBar email={guestPass.email} next="/nfl/ask" />
      </div>
    );
  }
  if (tier === 'free') {
    return (
      <div className={a.limit} role="status">
        <p><b>That is today’s {usage.cap} questions.</b> They reset at midnight Eastern.</p>
        <UpgradeCard card={{ reason: 'ask_cap' }} userId={userId} placement="ask_cap" />
      </div>
    );
  }
  return <p className={a.notice} role="status">You have used today’s {usage.cap} questions. They reset at midnight Eastern.</p>;
}

/** Scroll position that shows the end of the last answer (and the line under it) at the bottom of the view. */
const endOfThread = (el, list) => (list ? Math.max(0, list.offsetTop + list.offsetHeight + 44 - el.clientHeight) : el.scrollHeight);

const EMAIL_PROMPT_KEY = 'mx_ask_email_prompt_closed';
const ANGLE_KEY = 'mx_ask_angle';
const emailPromptClosed = () => { try { return window.sessionStorage.getItem(EMAIL_PROMPT_KEY) === '1'; } catch { return false; } };

/**
 * Under a guest's newest answer: the picks by email, for one field.
 * Someone who has just read an answer is the visitor most likely to want
 * the next one sent to them. "Not now" puts it away for this tab.
 */
function AnswerEmail({ guestPass, sent, onSent, onClose }) {
  const seen = useRef(false);
  useEffect(() => {
    if (seen.current || guestPass) return;
    seen.current = true;
    track('ask_email_prompt_shown', { sport: SPORT });
  }, [guestPass]);
  if (guestPass) {
    // Only straight after the email was given here: a pass from elsewhere needs no second notice.
    if (!sent) return null;
    return (
      <div className={`${a.limit} ${a.answerEmail}`} role="status">
        <p><b>Check your inbox.</b> Confirm your email and the NFL picks arrive every Thursday and Sunday.</p>
        <ConfirmEmailBar email={guestPass.email} next="/nfl/ask" placement="ask_answer" />
      </div>
    );
  }
  return (
    <div className={`${a.limit} ${a.answerEmail}`}>
      <p><b>Get the picks by email.</b> Free: the NFL picks every Thursday and Sunday, every call on the board, and more questions today.</p>
      <AskEmailGate placement="ask_answer" cta="Send me the picks" onDone={onSent} />
      <button type="button" className={a.clear} onClick={onClose}>Not now</button>
    </div>
  );
}

export default function AskThread({ variant = 'page', autoFocus = false, seed = '' }) {
  const t = useAskThread();
  const { pathname } = useLocation();
  const { pinnedTeams } = usePinnedTeams({ sport: SPORT });
  const ctx = useMemo(() => pageContext(pathname), [pathname]);
  const college = ctx.league === 'ncaam';
  const nba = ctx.league === 'nba';
  // Maximus holds a basketball on a college or NBA page.
  const mascot = mascotFor(ctx.league || SPORT).flat;
  const { messages: allMessages, usage, ready, reason, loading, busy, streamed, working, draft, setDraft, notice, askedKey, ask, clear, want, tier, userId, guestPass, maxChars } = t;
  const { user } = useAuth();
  const meta = user?.user_metadata || {};
  const accountName = meta.full_name || meta.name || meta.display_name || '';

  // In the panel, a thread that has gone quiet is set aside when it loads
  // (decided once per open): the panel greets instead of reopening mid-answer.
  const panel = variant === 'panel';
  const [cut, setCut] = useState(null);
  const [showEarlier, setShowEarlier] = useState(false);
  if (panel && cut === null && !loading) setCut(staleCount(allMessages));
  const hidden = panel && !showEarlier ? (cut || 0) : 0;
  const messages = useMemo(() => (hidden ? allMessages.slice(hidden) : allMessages), [allMessages, hidden]);
  const earlierAt = hidden ? whenLabel(allMessages[hidden - 1]?.createdAt) : '';
  // Reopened while the thread is still recent: it picks up at the end of the last answer.
  const resumed = panel && cut === 0 && allMessages.length > 0;
  const resumedAt = resumed && messages.length === allMessages.length && askedKey === null
    ? whenLabel(allMessages.at(-1)?.createdAt) : '';

  const [confirmClear, setConfirmClear] = useState(false);
  const [emailClosed, setEmailClosed] = useState(emailPromptClosed);
  const [emailSent, setEmailSent] = useState(false);
  const closeEmail = () => {
    track('ask_email_prompt_closed', { sport: SPORT });
    try { window.sessionStorage.setItem(EMAIL_PROMPT_KEY, '1'); } catch { /* storage blocked: it comes back after a reload */ }
    setEmailClosed(true);
  };
  const { ideasOpen: showIdeas, setIdeasOpen: setShowIdeas } = useAsk();
  const [now, setNow] = useState(() => Date.now());
  const [tick, setTick] = useState(0);
  const scrollRef = useRef(null);
  const endRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => { want(); }, [want]);

  // A question carried in the link (/ask?q=...) is put in the box, not sent: the visitor decides.
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current || !seed) return;
    seeded.current = true;
    setDraft(seed.slice(0, maxChars));
  }, [seed, setDraft, maxChars]);

  // Card ages are relative to now; a minute's resolution is plenty.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  // Rotate the working line until Maximus says what it is doing.
  useEffect(() => {
    if (!busy) return undefined;
    const timer = setInterval(() => setTick((n) => n + 1), 2200);
    return () => clearInterval(timer);
  }, [busy]);

  // A new question is brought to the top of the view and the answer grows
  // beneath it, so the first line of the answer is what the reader sees.
  // Nothing scrolls while the words arrive: the reader keeps their place.
  const lastUserId = [...messages].reverse().find((m) => m.role === 'user')?.id;
  const placed = useRef(null);
  const restored = useRef(null);
  const threadRef = useRef(null);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const turn = lastUserId != null ? el?.querySelector(`[data-ask-turn="${lastUserId}"]`) : null;
    const spacer = endRef.current;
    if (!el || !spacer) return;
    if (!panel) {
      if (turn && placed.current !== lastUserId) {
        if (placed.current !== null || busy) turn.scrollIntoView({ block: 'start' });
        placed.current = lastUserId;
      }
      return;
    }
    // Room under a short answer, so the question can still reach the top.
    // Measured from where the content ends (the spacer's own top), never by
    // collapsing the spacer first: collapsing it lets the browser pull the
    // view back down to the bottom, which hid the answer under the question.
    // Opening on a conversation already there: show the end of it, with no
    // room left under it. The question goes to the top only once one is asked.
    if (placed.current === null && !busy) {
      if (cut === null) return;
      spacer.style.height = '0px';
      placed.current = lastUserId ?? 'none';
      restored.current = lastUserId ?? 'none';
      el.scrollTop = endOfThread(el, threadRef.current);
      return;
    }
    if (turn && restored.current !== lastUserId) {
      const content = spacer.offsetTop - turn.offsetTop;
      spacer.style.height = `${Math.max(0, el.clientHeight - content - 20)}px`;
    } else {
      spacer.style.height = '0px';
    }
    if (turn && placed.current !== lastUserId) {
      placed.current = lastUserId;
      el.scrollTop = turn.offsetTop - 10;
    }
  }, [lastUserId, messages.length, streamed, working, busy, panel, cut]);

  // Bringing the earlier conversation back shows where it ended.
  useLayoutEffect(() => {
    if (showEarlier && scrollRef.current) scrollRef.current.scrollTop = endOfThread(scrollRef.current, threadRef.current);
  }, [showEarlier]);

  // The box grows with what is typed, up to a few lines. (CSS field-sizing is not in Safari.)
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [draft]);

  useEffect(() => { if (autoFocus && !loading) inputRef.current?.focus(); }, [autoFocus, loading]);

  const send = useCallback((text, source) => { setShowIdeas(false); ask(text, source); }, [ask, setShowIdeas]);
  const onSubmit = (e) => { e.preventDefault(); send(draft, 'typed'); };
  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(draft, 'typed'); }
  };
  const onOpen = useCallback((card) => track('ask_card_opened', { sport: SPORT, card_type: card.type, game_id: card.gameId }), []);
  const onClear = async () => { setConfirmClear(false); await clear(); };

  // The ad a visitor came from sets the opening questions for this tab (an ATS ad opens on ATS questions).
  const [angle] = useState(() => {
    const fromLink = angleFor(typeof window === 'undefined' ? '' : window.location.search);
    try {
      if (fromLink) sessionStorage.setItem(ANGLE_KEY, fromLink);
      return fromLink || sessionStorage.getItem(ANGLE_KEY) || null;
    } catch { return fromLink; }
  });
  const prompts = useMemo(
    () => starters(ctx, { followed: pinnedTeams?.[0], shopPrices: !!usage?.shopPrices, angle }),
    [ctx, pinnedTeams, usage?.shopPrices, angle],
  );
  const ideaSections = useMemo(
    () => ideas(ctx, { followed: pinnedTeams?.[0], shopPrices: !!usage?.shopPrices }),
    [ctx, pinnedTeams, usage?.shopPrices],
  );
  const toggleIdeas = () => {
    if (!showIdeas) track('ask_ideas_opened', { sport: ctx.league || SPORT, page: ctx.kind, from: panel ? 'panel' : 'page' });
    setShowIdeas(!showIdeas);
  };
  // Opening the ideas page starts it from the top.
  useEffect(() => { if (showIdeas && scrollRef.current) scrollRef.current.scrollTop = 0; }, [showIdeas]);
  const capped = !!usage && usage.left === 0;
  const off = !ready;
  const lastAssistantId = [...messages].reverse().find((m) => m.role === 'assistant')?.id;
  const workingLine = working || WORKING[tick % WORKING.length];
  const over = draft.length > maxChars;
  const empty = messages.length === 0 && !loading && !busy && !(panel && cut === null);
  // The picks by email, under a guest's newest answer. At the limit the dock asks instead.
  // Not when that answer already carries the email field of its own (the locked-calls card): one ask at a time.
  const answerAsksForEmail = !!messages.find((m) => m.id === lastAssistantId)?.cards?.some((c) => c.type === 'locked');
  const offerEmail = tier === 'guest' && !!lastAssistantId && !busy && !capped && !off && !showIdeas
    && (guestPass ? emailSent : !emailClosed && !answerAsksForEmail);
  // The full page opens with the week's top call already answered, in place
  // of the greeting: the page's own heading has said whose page this is.
  const top = useTopCall(variant === 'page' || (panel && (ctx.league || SPORT) === 'nfl' && cut !== null && (cut > 0 || allMessages.length === 0)));
  const leadWithCall = variant === 'page' && !off && !capped && top !== null;
  // An earlier conversation is still in the panel when it opens on a new page:
  // offer that page's questions above the box, so the next one is about what is on screen.
  const offerPageQuestions = panel && askedKey !== null && !empty && !loading && !showIdeas && !busy && !off && !capped && askedKey !== ctx.key;

  return (
    <section className={`${a.chat} ${variant === 'panel' ? a.inPanel : a.inPage}`} aria-label="Ask Maximus">
      <div className={a.scroll} ref={scrollRef}>
        {(messages.length > 0 || (showIdeas && empty)) && (
          <div className={a.bar}>
            {showIdeas && (
              <button type="button" className={`${a.clear} ${a.barLeft}`} onClick={() => setShowIdeas(false)}>Back to the conversation</button>
            )}
            {showIdeas || hidden ? null : confirmClear ? (
              <span className={a.confirm}>
                Clear this conversation?
                <button type="button" onClick={onClear}>Clear</button>
                <button type="button" onClick={() => setConfirmClear(false)}>Keep</button>
              </span>
            ) : (
              <button type="button" className={a.clear} onClick={() => setConfirmClear(true)} disabled={busy}>Clear conversation</button>
            )}
          </div>
        )}

        {hidden > 0 && !empty && (
          <button type="button" className={a.earlier} onClick={() => setShowEarlier(true)}>
            Last chat {earlierAt} <u>Show it</u>
          </button>
        )}

        {empty && panel && !showIdeas && (
          <div className={a.empty}>
            {hidden > 0 && (
              <button type="button" className={`${a.earlier} ${a.earlierTop}`} onClick={() => setShowEarlier(true)}>
                Last chat {earlierAt} <u>Show it</u>
              </button>
            )}
            <h2 className={a.hello}>
              {user ? `${greeting(accountName)} ` : ''}
              {college ? 'I’ve done the math on today’s college games.' : nba ? 'I’ve done the math on tonight’s NBA games.' : 'I’ve done the math on this week.'}
            </h2>
            <p className={a.sub}>
              {college ? 'Ask about a game, a price or a team.' : 'Ask about a pick, a price or a matchup.'} I’ll give you my call, the reason and how strong it is.
              {tier === 'guest' && usage?.left > 0 && ` Your first ${usage.cap} questions need no account.`}
            </p>
            {!off && !capped && top && (
              <button type="button" className={a.nextCall} disabled={busy} onClick={() => send(top.why, 'top_call')}>
                <span className={a.nextCallDot} aria-hidden="true" />
                <span className={a.nextCallText}>
                  <b>{top.card.recommended ? 'My top call' : 'My strongest lean'}: {top.card.label}</b>
                  <span>{top.card.away.name} at {top.card.home.name}</span>
                </span>
                <span className={a.nextCallGo} aria-hidden="true">Why →</span>
              </button>
            )}
            {!off && !capped && (
              <div className={a.chips}>
                {prompts.slice(0, 2).map((q) => (
                  <button key={q} type="button" className={a.chipBtn} disabled={busy} onClick={() => send(q, 'starter')}>{q}</button>
                ))}
                <button type="button" className={a.chipGhost} onClick={toggleIdeas}>
                  <span aria-hidden="true">💡</span> See everything I can do
                </button>
              </div>
            )}
          </div>
        )}

        {empty && !panel && (
          <div className={a.empty}>
            {leadWithCall ? (
              <>
                <AskTopCall top={top} mascot={mascot} now={now} onAsk={send} disabled={busy} />
                <p className={a.sub}>
                  Or ask about any pick, price or matchup.
                  {tier === 'guest' && usage?.left > 0 && ` Your first ${usage.cap} questions need no account.`}
                </p>
              </>
            ) : (
              <>
                {variant === 'page' && <img className={a.hero} src={mascot} alt="" width="72" height="72" />}
                <h2 className={a.hello}>{college ? 'I’m Maximus. I’ve done the math on today’s college games.' : nba ? 'I’m Maximus. I’ve done the math on tonight’s NBA games.' : 'I’m Maximus. I’ve done the math on this week.'}</h2>
                <p className={a.sub}>
                  {college ? 'Ask about a game, a price or a team.' : 'Ask about a pick, a price or a matchup.'} I’ll give you my call and the reason, and say how strong it is.
                  {tier === 'guest' && usage?.left > 0 && ` Your first ${usage.cap} questions need no account.`}
                </p>
              </>
            )}
            {!off && !capped && <Chips items={leadWithCall ? prompts.filter((q) => q !== 'What are your best bets this week?') : prompts} onAsk={send} disabled={busy} source="starter" />}
            {!off && !capped && <AskIdeas sections={ideaSections} onAsk={(q) => send(q, 'idea')} disabled={busy} />}
          </div>
        )}

        {showIdeas && (!empty || panel) && (
          <AskIdeas sections={ideaSections} onAsk={(q) => send(q, 'idea')} disabled={busy || off || capped} />
        )}

        <ol className={a.thread} ref={threadRef} hidden={showIdeas && !empty}>
          {messages.map((m) => (
            <Message
              key={m.id}
              message={m}
              now={now}
              mascot={mascot}
              last={m.id === lastAssistantId && !busy}
              busy={busy || off || capped}
              onAsk={send}
              onOpen={onOpen}
              userId={userId}
              guestPass={guestPass}
            />
          ))}
          {busy && (
            <li className={a.bot}>
              <img className={`${a.face} ${a.faceBusy}`} src={mascot} alt="" width="28" height="28" />
              <div className={a.botBody}>
                {streamed
                  ? <Words text={streamed} />
                  : <p className={a.working}>{workingLine}<span className={a.dots} aria-hidden="true" /></p>}
              </div>
            </li>
          )}
        </ol>
        {resumedAt && !showIdeas && <p className={a.resumedAt}>Last message {resumedAt}</p>}
        {offerEmail && (
          <AnswerEmail guestPass={guestPass} sent={emailSent} onSent={() => setEmailSent(true)} onClose={closeEmail} />
        )}
        <div ref={endRef} aria-hidden="true" />
      </div>

      {/* Screen readers hear what Maximus is doing and then the finished answer, not every streamed word. */}
      <p className={a.srOnly} aria-live="polite">
        {busy ? `${workingLine}.` : (messages.at(-1)?.role === 'assistant' ? messages.at(-1).text : '')}
      </p>

      <div className={a.dock}>
        {variant === 'page' && !empty && (
          <button type="button" className={a.ideasPill} onClick={toggleIdeas} aria-pressed={showIdeas}>
            <span aria-hidden="true">💡</span> {showIdeas ? 'Back to chat' : 'See what I can do'}
          </button>
        )}
        {offerPageQuestions && (
          <div className={a.dockChips} role="group" aria-label="Questions for this page">
            <Chips items={prompts} onAsk={send} disabled={busy} source="page_starter" />
          </div>
        )}
        {notice && <p className={a.notice} role="alert">{notice.message}</p>}
        {off && !loading && (
          <p className={a.notice} role="status">
            {reason === 'unreachable'
              ? 'Could not reach Maximus. Check your connection and reload.'
              : 'Ask Maximus is not switched on yet.'}
          </p>
        )}
        {capped && !off ? <AtTheLimit t={t} /> : (
          <form className={a.composer} onSubmit={onSubmit}>
            <label className={a.srOnly} htmlFor={`ask-input-${variant}`}>Ask Maximus</label>
            <textarea
              id={`ask-input-${variant}`}
              ref={inputRef}
              className={a.input}
              rows={1}
              value={draft}
              placeholder={panel
                ? (college ? 'Ask about a college game' : nba ? 'Ask about an NBA game' : 'Ask about a pick or a game')
                : (college ? 'Ask about a college game, a price or a team' : nba ? 'Ask about an NBA game, a pick or a team' : 'Ask about a pick, a price or a matchup')}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKeyDown}
              disabled={off || loading}
              enterKeyHint="send"
            />
            {panel && (
              <button
                type="button"
                className={`${a.boxIdeas} ${showIdeas ? a.boxIdeasOn : ''}`}
                onClick={toggleIdeas}
                aria-pressed={showIdeas}
                aria-label={showIdeas ? 'Back to the conversation' : 'See what Maximus can do'}
                title="Ideas"
              >
                <span aria-hidden="true">💡</span>
              </button>
            )}
            <button type="submit" className={a.send} disabled={busy || off || loading || !draft.trim() || over} aria-label="Send">
              <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M10 16V4M10 4 5 9M10 4l5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </form>
        )}
        <p className={a.fine}>
          {over && <span className={a.overText}>{draft.length - maxChars} characters over. </span>}
          {usage && usage.left > 0 && (tier !== 'pro' || usage.left <= 10) && (
            <span>{usage.left} of {usage.cap} {tier === 'guest' ? 'free ' : ''}questions left today. </span>
          )}
          {RESPONSIBLE}
        </p>
      </div>
    </section>
  );
}
