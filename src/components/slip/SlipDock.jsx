import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useSlip } from '../../features/slip/useSlip';
import { clearSlip } from '../../features/slip/slipStore';
import { useOptionalAuth } from '../../context/AuthContext';
import { getRouteAccess } from '../../hooks/useAuthGate';
import { SPORT_LABEL, matchupText, parlayPrice, pickLine } from '../../features/slip/slipFormat';
import { track } from '../../analytics/index';
import s from './slipDock.module.css';

const Chevron = ({ up }) => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" style={{ transform: up ? 'none' : 'rotate(180deg)' }}>
    <path d="M3.5 10l4.5-4.5 4.5 4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const shortTime = (iso) => {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(d);
};

/**
 * The bet slip, docked at the bottom of every page once it has a pick. Tap the
 * bar to open the picks in a drawer, take one off, or open the full slip to
 * print or email it.
 */
export default function SlipDock() {
  const { items, remove, count } = useSlip();
  const { user } = useOptionalAuth();
  const { pathname } = useLocation();
  // Open belongs to the page it was opened on, so moving to another page closes it.
  const [openOn, setOpenOn] = useState(null);
  const open = openOn === pathname && count > 0;
  const setOpen = (v) => setOpenOn(v ? pathname : null);
  const panel = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpenOn(null); };
    document.addEventListener('keydown', onKey);
    panel.current?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  if (count === 0 || pathname.startsWith('/slip')) return null;

  const aboveBar = !user && pathname !== '/' && getRouteAccess(pathname) !== 'preview';
  const sports = [...new Set(items.map((i) => i.sport))];
  const parlay = parlayPrice(items);
  const toggle = () => {
    if (!open) track('slip_dock_opened', { from: pathname, slip_size: count });
    setOpen(!open);
  };

  return (
    <>
      {open && <button type="button" className={s.scrim} aria-label="Close bet slip" onClick={() => setOpen(false)} />}
      <div className={`${s.dock} ${aboveBar ? s.aboveBar : ''} ${open ? s.dockOpen : ''}`} data-slip-dock>
        <button type="button" className={s.bar} aria-expanded={open} aria-controls="slip-dock-panel" onClick={toggle}>
          <span className={s.badge}>{count}</span>
          <span className={s.barText}>
            <b>Bet slip</b>
            <span>{sports.map((sp) => SPORT_LABEL[sp] === 'College basketball' ? 'CBB' : SPORT_LABEL[sp]).join(' · ')}</span>
          </span>
          {parlay && !open && <span className={s.barPrice}>{parlay}</span>}
          <Chevron up={!open} />
        </button>

        {open && (
          <div className={s.panel} id="slip-dock-panel" ref={panel} tabIndex={-1} role="region" aria-label="Bet slip">
            <div className={s.groupHead}>
              <b>{count === 1 ? 'Your pick' : `Your picks (${count})`}</b>
              {parlay && <span>{parlay}</span>}
            </div>
            <ul className={s.list}>
              {items.map((it) => (
                <li key={`${it.sport}:${it.pick_key}`} className={s.item}>
                  <button
                    type="button"
                    className={s.x}
                    aria-label={`Take ${it.label || 'this pick'} off your slip`}
                    onClick={() => remove(it.sport, it.pick_key, { surface: 'slip_dock' })}
                  >
                    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                  </button>
                  <div className={s.itemText}>
                    <b>{pickLine(it)}</b>
                    <span>{matchupText(it)}</span>
                    <span className={s.itemMeta}>
                      <span className={s.sport}>{SPORT_LABEL[it.sport] || it.sport}</span>
                      {[shortTime(it.start_time), it.book].filter(Boolean).join(' · ')}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
            <div className={s.foot}>
              <dl className={s.totals}>
                <div><dt>Picks</dt><dd>{count}</dd></div>
                <div><dt>Sports</dt><dd>{sports.length}</dd></div>
                {parlay && <div><dt>As one parlay</dt><dd>{parlay}</dd></div>}
              </dl>
              {parlay && <p className={s.note}>Combined price at the numbers you saved, for reference. Place bets at your own sportsbook.</p>}
              <Link
                to="/slip"
                className={s.go}
                onClick={() => track('slip_opened', { from: 'slip_dock', slip_size: count })}
              >
                Open my slip to print or email
              </Link>
              <button
                type="button"
                className={s.clear}
                onClick={() => { clearSlip(); track('slip_cleared', { surface: 'slip_dock', slip_size: count }); }}
              >
                Clear slip
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
