/**
 * SportsbookSetting — "Your sportsbook" in Settings. Pro shows every pick
 * at this book next to the best number across books (YourBookLine).
 */
import { useEffect, useRef, useState } from 'react';
import { getSupabase } from '../../lib/supabaseClient';
import { SPORTSBOOKS, myBook, saveMyBook } from '../../features/account/sportsbook';
import { track } from '../../analytics/index';
import s from './SportsbookSetting.module.css';

export default function SportsbookSetting({ user, isPro, sectionClass, titleClass }) {
  const [value, setValue] = useState(myBook(user)?.key || '');
  const [status, setStatus] = useState('');
  const ref = useRef(null);

  // Arriving from a pick's "Set your sportsbook" link: bring this into view.
  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.hash === '#sportsbook') {
      try { ref.current?.scrollIntoView({ block: 'center' }); } catch { /* old browsers */ }
    }
  }, []);

  async function change(e) {
    const key = e.target.value || null;
    setValue(e.target.value);
    setStatus('saving');
    const out = await saveMyBook(getSupabase(), key);
    setStatus(out.ok ? 'saved' : 'error');
    if (out.ok) track('sportsbook_set', { book: key || 'none', is_pro: !!isPro });
  }

  return (
    <div className={sectionClass} id="sportsbook" ref={ref}>
      <h3 className={titleClass}>Your sportsbook</h3>
      <p className={s.note}>
        {isPro
          ? 'Every pick shows its price at your book, next to the best number across the books.'
          : 'With Pro, every pick shows its price at your book, next to the best number across the books.'}
      </p>
      <div className={s.row}>
        <label className={s.srOnly} htmlFor="sportsbook-select">Your sportsbook</label>
        <select id="sportsbook-select" className={s.select} value={value} onChange={change}>
          <option value="">Choose your sportsbook</option>
          {SPORTSBOOKS.map((b) => <option key={b.key} value={b.key}>{b.name}</option>)}
        </select>
        <span role="status" className={s.status}>
          {status === 'saving' && 'Saving…'}
          {status === 'saved' && 'Saved ✓'}
          {status === 'error' && 'Could not save. Try again.'}
        </span>
      </div>
    </div>
  );
}
