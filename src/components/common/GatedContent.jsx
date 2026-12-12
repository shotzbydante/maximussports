/**
 * GatedContent — shared preview+fade+CTA treatment for guest users.
 *
 * Usage:
 *   <GatedContent sport="mlb" next="/mlb/games">{children}</GatedContent>
 *
 * Renders children clipped to ~25% of their full height, with a gradient
 * fade and a centered email ask below. What the ask says comes from
 * wallCopy.js, by sport and page.
 *
 * A page can say where its free part ends by rendering an element with
 * `data-gate-start` (see GateStart below). The preview then runs to that
 * element instead of to a share of the page, and the wall can take its
 * heading from it, so the ask names what is behind the wall.
 *
 * A page that is still fetching its free part marks the placeholder with
 * `data-gate-loading`. Until that mark is gone the wall is not drawn: before
 * December 2026 the preview was capped at 420px while the picks loaded, so a
 * phone showed the sign-up card first and the picks second, and
 * signup_wall_viewed fired 1.5 seconds after landing for a wall that sits
 * two screens down.
 */

/** A page that never clears its loading mark still gets its wall. */
const LOADING_GRACE_MS = 6000;

import { useRef, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import styles from './GatedContent.module.css';
import { trackSignupWallViewed } from '../../analytics/onboarding';
import EmailCapture from './EmailCapture';
import AskAbout from '../ask/AskAbout';
import JoinProof from '../marketing/JoinProof';

/** Sports whose wall shows the recent record and Free vs Pro (the ones with a track record). */
const PROOF_SPORTS = new Set(['nfl', 'nba', 'ncaam']);
import { wallCopy } from './wallCopy';

/** How much of the gated part shows, faded, below the free part. */
const PEEK_PX = 96;

/** Marks where a page's free part ends. Renders nothing a reader can see. */
export function GateStart({ title, sub, button, freePicks }) {
  return <div data-gate-start="" data-gate-title={title || undefined} data-gate-sub={sub || undefined} data-gate-button={button || undefined} data-gate-free={freePicks ?? undefined} aria-hidden="true" />;
}

export default function GatedContent({
  sport = 'mlb',
  next,
  previewPercent = 25,
  children,
}) {
  const clipRef = useRef(null);
  const innerRef = useRef(null);
  const wallRef = useRef(null);
  const [previewPx, setPreviewPx] = useState(420);
  const [mark, setMark] = useState(null);
  const [loading, setLoading] = useState(true);
  const { pathname } = useLocation();
  // The page's own heading wins where it marks its wall; the button and the chat question come from the route.
  const copy = { ...wallCopy({ sport, pathname }), ...(mark?.title ? { title: mark.title } : {}), ...(mark?.sub ? { sub: mark.sub } : {}), ...(mark?.button ? { button: mark.button } : {}) };

  useEffect(() => {
    function measure() {
      const el = clipRef.current;
      if (!el) return;
      const busy = !graceOver && !!el.querySelector('[data-gate-loading]');
      setLoading(busy);
      if (busy) return;
      const start = el.querySelector('[data-gate-start]');
      if (start) {
        const top = start.getBoundingClientRect().top - el.getBoundingClientRect().top;
        setPreviewPx(Math.round(top) + PEEK_PX);
        const d = start.dataset;
        setMark((m) => (m && m.title === d.gateTitle && m.sub === d.gateSub && m.button === d.gateButton && m.free === d.gateFree
          ? m : { title: d.gateTitle, sub: d.gateSub, button: d.gateButton, free: d.gateFree }));
        return;
      }
      setMark(null);
      const full = el.scrollHeight;
      const viewport = window.innerHeight || 800;
      const minDesktop = 400;
      const minMobile = 520;
      const mobile = window.innerWidth < 720;
      const target = Math.max(
        mobile ? minMobile : minDesktop,
        Math.floor(full * (previewPercent / 100))
      );
      setPreviewPx(Math.min(target, Math.floor(viewport * 0.9)));
    }
    let graceOver = false;
    measure();
    const grace = setTimeout(() => { graceOver = true; measure(); }, LOADING_GRACE_MS);
    // The loading mark leaving is a change to the tree, not always to a size.
    const mo = typeof MutationObserver === 'undefined' ? null : new MutationObserver(measure);
    if (mo && innerRef.current) mo.observe(innerRef.current, { childList: true, subtree: true });
    const ro = new ResizeObserver(measure);
    if (clipRef.current) ro.observe(clipRef.current);
    // The clip's own box stops growing once it is capped; the content inside is what changes as data loads.
    if (innerRef.current) ro.observe(innerRef.current);
    window.addEventListener('resize', measure);
    return () => { clearTimeout(grace); mo?.disconnect(); ro.disconnect(); window.removeEventListener('resize', measure); };
  }, [previewPercent]);

  // One signup_wall_viewed per mount, the first time the wall is on screen.
  const freePicks = mark?.free;
  useEffect(() => {
    const el = loading ? null : wallRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    // Half the wall, on screen for a full second: a page that is still loading can flash it past.
    let timer = null;
    const io = new IntersectionObserver((entries) => {
      const on = entries[entries.length - 1]?.isIntersecting;
      clearTimeout(timer);
      if (!on) return;
      timer = setTimeout(() => {
        io.disconnect();
        trackSignupWallViewed({ placement: 'gate_wall', sport, freePicks: freePicks === undefined ? undefined : Number(freePicks) });
      }, 1000);
    }, { threshold: 0.5 });
    io.observe(el);
    return () => { clearTimeout(timer); io.disconnect(); };
  }, [sport, freePicks, loading]);

  return (
    <div className={styles.root}>
      {/* Preview: real content, clipped */}
      <div className={styles.contentClip} ref={clipRef} style={{ maxHeight: loading ? '100vh' : `${previewPx}px` }}>
        <div className={styles.contentInner} ref={innerRef}>{children}</div>
        {!loading && <div className={`${styles.fadeBand} ${styles[`fade_${sport}`] || ''}`} style={mark ? { height: `${PEEK_PX}px` } : undefined} aria-hidden />}
      </div>

      {/* CTA card: not until the page's free part has loaded */}
      {!loading && <div className={`${styles.ctaFill} ${styles[`fill_${sport}`] || ''}`}>
        <div className={styles.ctaCard} ref={wallRef} data-launcher-clear="">
          {/* No padlock: a lock reads as a paywall before anyone reads the word free. */}
          <span className={styles.freeTag}>Free</span>
          <h3 className={styles.ctaTitle}>{copy.title}</h3>
          <p className={styles.ctaSub}>{copy.sub}</p>
          {/* NFL ad visitors gave no emails at this wall without a reason to (Dec 2026): show the record, then the plans. */}
          {PROOF_SPORTS.has(sport) && <JoinProof sport={sport} placement="gate_wall" part="proof" />}
          <EmailCapture sport={sport} next={next} placement="gate_wall" label={copy.button} buttonClassName={styles[`btn_${sport}`] || ''} />
          {PROOF_SPORTS.has(sport) && <JoinProof sport={sport} placement="gate_wall" part="plans" />}
          {copy.ask && <AskAbout question={copy.ask} label={copy.askLabel} source="signup_wall" className={styles.askAlt} sport={sport} />}
        </div>
      </div>}
    </div>
  );
}
