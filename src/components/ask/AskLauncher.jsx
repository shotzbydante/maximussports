/**
 * AskLauncher — how Ask Maximus sits in the app before anyone uses it.
 *
 * Closed, it is one small mascot in the corner. Once per page it may say
 * one line that is true right now ("Raiders at Chiefs. Want my read?"),
 * then go quiet again. It never opens itself and never covers the page.
 * Tapping the line asks that question; tapping the mascot opens the panel.
 *
 * The panel's code is loaded the first time it is opened, so the launcher
 * costs a page almost nothing.
 *
 * It steps aside while a block marked `data-launcher-clear` (an email ask)
 * scrolls under it: on a phone it covered the locked-game rows and the
 * email field.
 */

import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getRouteAccess } from '../../hooks/useAuthGate';
import { mascotFor } from '../../brand/mascots';
import { track } from '../../analytics/index';
import { useAsk } from './askState';
import { launcherAllowed, pageContext, peekLine } from './askContext';
import a from './ask.module.css';

const AskPanel = lazy(() => import('./AskPanel'));

const PEEK_AFTER_MS = 4500;
const PEEK_FOR_MS = 9000;
const PEEKS_PER_VISIT = 3;
/** On a page that holds its line for a scroll: how far down counts as reading on. */
const PEEK_SCROLL_PX = 320;
const PEEK_KEY = 'mx_ask_peeks';
/**
 * True while a `[data-launcher-clear]` block passes under the launcher.
 * Measured against the launcher's own box, so it steps aside only while it
 * would actually cover the ask, not whenever an ask is on screen.
 */
function useClearZone(pathname, ref) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    let frame = 0;
    const check = () => {
      frame = 0;
      const me = ref.current?.getBoundingClientRect();
      if (!me || me.height === 0) { setBusy(false); return; }
      let hit = false;
      document.querySelectorAll('[data-launcher-clear]').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.top < me.bottom && r.bottom > me.top && r.left < me.right && r.right > me.left) hit = true;
      });
      setBusy(hit);
    };
    const soon = () => { if (!frame) frame = requestAnimationFrame(check); };
    check();
    window.addEventListener('scroll', soon, { passive: true });
    window.addEventListener('resize', soon);
    // Email asks appear once a page's data loads.
    const mo = typeof MutationObserver === 'undefined' ? null : new MutationObserver(soon);
    mo?.observe(document.body, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', soon);
      window.removeEventListener('resize', soon);
      mo?.disconnect();
      setBusy(false);
    };
  }, [pathname, ref]);
  return busy;
}

function readPeeks() {
  try { return JSON.parse(window.sessionStorage.getItem(PEEK_KEY) || '{}'); } catch { return {}; }
}
function writePeeks(next) {
  try { window.sessionStorage.setItem(PEEK_KEY, JSON.stringify(next)); } catch { /* storage blocked: peeks repeat, nothing breaks */ }
}

export default function AskLauncher() {
  const { enabled, status, open, openAsk } = useAsk();
  const { pathname } = useLocation();
  const { user } = useAuth();
  const [peek, setPeek] = useState(null);
  const puckRef = useRef(null);
  const wasOpen = useRef(false);
  const wrapRef = useRef(null);
  const clear = useClearZone(pathname, wrapRef);

  const allowed = launcherAllowed(pathname);
  const here = pageContext(pathname);
  const key = here.key;
  const sport = here.league || 'nfl';

  // One line, once per kind of page, a few seconds after arriving. Never
  // again after it has been dismissed or the panel has been used.
  useEffect(() => {
    if (!enabled || !allowed || open) return undefined;
    const state = readPeeks();
    const seen = state.seen || [];
    if (state.off || seen.includes(key) || seen.length >= PEEKS_PER_VISIT) return undefined;
    const ctx = pageContext(pathname);
    if (ctx.quiet) return undefined;
    let hide;
    const say = () => {
      writePeeks({ ...state, seen: [...seen, key] });
      setPeek({ key, ...peekLine(ctx, status || {}) });
      track('ask_peek_shown', { sport: ctx.league || 'nfl', page: ctx.kind });
      hide = setTimeout(() => setPeek(null), PEEK_FOR_MS);
    };
    const onScroll = () => {
      if (window.scrollY < PEEK_SCROLL_PX) return;
      window.removeEventListener('scroll', onScroll);
      say();
    };
    const show = setTimeout(() => {
      if (!ctx.afterScroll || window.scrollY >= PEEK_SCROLL_PX) say();
      else window.addEventListener('scroll', onScroll, { passive: true });
    }, PEEK_AFTER_MS);
    return () => { clearTimeout(show); clearTimeout(hide); window.removeEventListener('scroll', onScroll); };
  }, [enabled, allowed, open, key, pathname, status]);

  // Closing the panel hands focus back to the button that opened it.
  useEffect(() => {
    if (wasOpen.current && !open) puckRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  if (!enabled || !allowed) return null;

  const line = peek && peek.key === key ? peek : null;
  const quiet = () => { writePeeks({ ...readPeeks(), off: true }); setPeek(null); track('ask_peek_dismissed', { sport }); };
  const stopPeeks = () => { writePeeks({ ...readPeeks(), off: true }); setPeek(null); };
  // Signed out, an open page carries the sign-up bar along the bottom: sit above it.
  const aboveBar = !user && pathname !== '/' && !here.quiet && getRouteAccess(pathname) !== 'preview';

  if (open) {
    return <Suspense fallback={null}><AskPanel /></Suspense>;
  }

  return (
    <div className={`${a.launcher} ${aboveBar ? a.aboveBar : ''} ${clear ? a.launcherAway : ''}`} aria-hidden={clear || undefined} ref={wrapRef}>
      {line && (
        <div className={a.peek}>
          <button type="button" className={a.peekLine} onClick={() => { stopPeeks(); openAsk({ question: line.question, source: 'peek' }); }}>
            {line.text}
          </button>
          <button type="button" className={a.peekClose} onClick={quiet} aria-label="Dismiss">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" /></svg>
          </button>
        </div>
      )}
      <button
        ref={puckRef}
        type="button"
        className={a.puck}
        onClick={() => { stopPeeks(); openAsk({ source: 'launcher' }); }}
        aria-label="Ask Maximus"
        aria-haspopup="dialog"
      >
        <span className={a.puckFace}><img src={mascotFor(sport).flat} alt="" width="34" height="34" /></span>
        <span className={a.puckLabel}>Ask Maximus</span>
      </button>
    </div>
  );
}
