import { useSlip } from '../../features/slip/useSlip';
import s from './slip.module.css';

/**
 * Add a pick to the bet slip, or take it off. The same button in every sport.
 */
export default function SlipButton({ pick, sport, surface, lean = false, className = '' }) {
  const { add, remove, has } = useSlip();
  if (!pick?.id) return null;
  const on = has(sport, String(pick.id));
  const toggle = () => (on ? remove(sport, String(pick.id), { surface }) : add(pick, sport, { surface, lean }));
  return (
    <button
      type="button"
      className={`${s.btn} ${on ? s.btnOn : ''} ${className}`.trim()}
      title={on ? 'Tap to take it off your slip' : 'Save this pick, its price and the reasoning to your bet slip'}
      aria-pressed={on}
      onClick={toggle}
      data-slip-button
    >
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        {on
          ? <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          : <path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
      </svg>
      {on ? 'In your slip' : 'Add to slip'}
    </button>
  );
}
