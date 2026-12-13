import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSlip } from '../../features/slip/useSlip';
import { track } from '../../analytics/index';
import s from './slip.module.css';

const STEPS = [
  'Tap “Add to slip” on any pick or lean.',
  'Keep going in any sport. Your slip follows you.',
  'Open your slip to print it or email it to yourself.',
];

const PERKS = [
  ['One slip, every sport', 'NFL, NBA and college basketball together.'],
  ['The number you saw', 'Line, price and book are saved when you add a pick.'],
  ['The reasoning comes with it', 'Every pick keeps the full why behind it.'],
  ['Print or email', 'A clean Maximus Sports slip in one tap.'],
];

export const SlipIcon = ({ size = 16 }) => (
  <svg viewBox="0 0 20 20" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 2.5h10v15l-2.5-1.6L10 17.5l-2.5-1.6L5 17.5z" />
    <path d="M7.8 7h4.4M7.8 10h4.4" />
  </svg>
);

/**
 * The invitation to build a bet slip, shown above each sport's list of games.
 * One short line; how it works and what the slip does are one tap away.
 */
export default function SlipIntro({ sport }) {
  const { count } = useSlip();
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const tipId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (wrap.current && !wrap.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = () => {
    setOpen((v) => {
      if (!v) track('slip_help_opened', { sport, slip_size: count });
      return !v;
    });
  };

  return (
    <div className={s.intro} data-slip-intro>
      <span className={s.introIcon}><SlipIcon size={20} /></span>
      <div className={s.introText}>
        <b>Build your bet slip</b>
        <span>
          {count > 0
            ? `${count} ${count === 1 ? 'pick' : 'picks'} in your slip. Add more from any sport.`
            : 'Tap “Add to slip” on any game below. Mix sports in one slip.'}
        </span>
      </div>
      <div className={s.introActions} ref={wrap}>
        <button
          type="button"
          className={s.introHelp}
          aria-expanded={open}
          aria-controls={tipId}
          onClick={toggle}
        >
          <span className={s.introQ} aria-hidden="true">?</span>
          How it works
        </button>
        {count > 0 && (
          <Link
            to="/slip"
            className={s.introGo}
            onClick={() => track('slip_opened', { from: 'slip_intro', sport, slip_size: count })}
          >
            View my slip
            <span className={s.introCount}>{count}</span>
          </Link>
        )}
        {open && (
          <div className={s.tip} id={tipId} role="dialog" aria-label="How the bet slip works">
            <p className={s.tipHead}>How it works</p>
            <ol className={s.tipSteps}>
              {STEPS.map((t, i) => <li key={t}><span className={s.tipNum}>{i + 1}</span>{t}</li>)}
            </ol>
            <p className={s.tipHead}>What your slip does</p>
            <ul className={s.tipPerks}>
              {PERKS.map(([a, b]) => <li key={a}><b>{a}</b>{b}</li>)}
            </ul>
            <p className={s.tipFine}>A slip is your plan, not a bet. You place bets at your own sportsbook.</p>
          </div>
        )}
      </div>
    </div>
  );
}
