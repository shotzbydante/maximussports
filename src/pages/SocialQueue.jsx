/**
 * /dashboard/social — the social engine's queue (admin only).
 *
 * Modeled on Politique's /admin/content: connection status for Instagram and
 * X, the daily "Called It" switch per sport, and the queue of recaps with
 * their slides, caption and X text. Nothing posts until a sport's daily post
 * is turned on, a draft is scheduled, or Post now is pressed.
 * API: /api/social/engine.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { isAdminUser } from '../config/admin';
import { getAuthHeaders } from '../lib/authHeaders';
import { failureCause } from '../lib/socialFailure';
import ConnectionsCard from '../components/social/ConnectionsCard';
import SocialNav from '../components/social/SocialNav';
import styles from './SocialQueue.module.css';

const TZ = 'America/Los_Angeles';
const STATUS_LABEL = { draft: 'Draft: waiting for you', scheduled: 'Scheduled', publishing: 'Posting…', posted: 'Posted', failed: 'Did not post', skipped: 'Skipped', pending: 'Pending' };
const clock = (h, m) => new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(Date.UTC(2000, 0, 1, h ?? 0, m ?? 0)));

async function api(method, body) {
  const res = await fetch('/api/social/engine', {
    method,
    headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

const fmt = (iso) => (iso ? new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(iso)) : '');
function localInput(date) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(date);
  const g = (t) => p.find((x) => x.type === t)?.value;
  return `${g('year')}-${g('month')}-${g('day')}T${g('hour')}:${g('minute')}`;
}
const yesterday = () => localInput(new Date(Date.now() - 86_400_000)).slice(0, 10);

function xCount(text) {
  let n = 0;
  const rest = String(text || '').replace(/https?:\/\/\S+/g, () => { n += 23; return ''; });
  for (const ch of rest) n += ch.codePointAt(0) > 0x10ff ? 2 : 1;
  return n;
}

function FailureNote({ post, destination }) {
  const c = failureCause(post, destination);
  return (
    <p className={styles.failNote}>
      <span className={`${styles.cause} ${styles[`cause_${c.cause}`]}`}>{destination === 'x' ? 'X: ' : 'Instagram: '}{c.label}</span>{' '}
      {c.summary}
      {c.hint && <span className={styles.dim}> {c.hint}</span>}
    </p>
  );
}

function PostCard({ post, busy, run, xConnected }) {
  const [caption, setCaption] = useState(post.caption || '');
  const [xText, setXText] = useState(post.x_text || '');
  const [at, setAt] = useState(() => localInput(post.scheduled_for ? new Date(post.scheduled_for) : new Date(Date.now() + 3_600_000)));
  const [open, setOpen] = useState(post.lifecycle_status === 'draft' || post.lifecycle_status === 'scheduled');
  const slides = post.slide_urls || [];
  const editable = ['draft', 'scheduled', 'failed'].includes(post.lifecycle_status);
  const dirty = caption !== (post.caption || '') || xText !== (post.x_text || '');
  const deck = post.deck || {};

  return (
    <article className={`${styles.card} ${styles[`s_${post.lifecycle_status}`] || ''}`}>
      <header className={styles.cardHead}>
        <div>
          <div className={styles.cardTitle}>{post.title}</div>
          <div className={styles.meta}>
            <span className={styles.badge}>{STATUS_LABEL[post.lifecycle_status] || post.lifecycle_status}</span>
            {post.origin === 'daily' && <span className={styles.dim}>Daily</span>}
            {post.scheduled_for && post.lifecycle_status === 'scheduled' && <span>Goes out {fmt(post.scheduled_for)}</span>}
            {post.lifecycle_status === 'draft' && <span className={styles.dim}>Not scheduled: post it now or pick a time below.</span>}
            {post.posted_at && <span>Posted {fmt(post.posted_at)}</span>}
            {deck.hero && <span className={styles.dim}>{deck.hero.record} on {deck.hero.label}</span>}
          </div>
        </div>
        <div className={styles.links}>
          {post.ig_permalink && <a href={post.ig_permalink} target="_blank" rel="noreferrer">Instagram ↗</a>}
          {post.x_post_id && <span className={styles.ok}>On X</span>}
          {slides.length > 0 && <button type="button" className={styles.linkBtn} onClick={() => setOpen((o) => !o)}>{open ? 'Hide' : 'Show'}</button>}
        </div>
      </header>

      {post.error_message && post.lifecycle_status === 'failed' && <FailureNote post={post} destination="instagram" />}
      {post.error_message && post.lifecycle_status === 'skipped' && <p className={styles.dim}>{post.error_message}</p>}
      {post.error_message && post.lifecycle_status === 'posted' && <p className={styles.warn}>{post.error_message}</p>}
      {post.x_error && <FailureNote post={post} destination="x" />}

      {open && slides.length > 0 && (
        <>
          <div className={styles.strip}>
            {slides.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noreferrer"><img src={s.url} alt={s.name} loading="lazy" /></a>)}
          </div>
          <label className={styles.lbl}>Instagram caption <span className={styles.dim}>{caption.length}/2200</span></label>
          <textarea className={styles.ta} rows={10} value={caption} onChange={(e) => setCaption(e.target.value)} disabled={!editable} />
          <label className={styles.lbl}>X text <span className={xCount(xText) > 280 ? styles.err : styles.dim}>{xCount(xText)}/280</span></label>
          <textarea className={styles.ta} rows={5} value={xText} onChange={(e) => setXText(e.target.value)} disabled={!editable || post.x_status === 'posted'} />
          {editable && dirty && <button type="button" disabled={busy} onClick={() => run({ action: 'text', id: post.id, caption, xText })}>Save text</button>}
        </>
      )}

      <div className={styles.actions}>
        {editable && slides.length > 0 && (
          <>
            <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
            <button type="button" disabled={busy} onClick={() => run({ action: 'schedule', id: post.id, at })}>{post.lifecycle_status === 'scheduled' ? 'Reschedule' : 'Schedule'}</button>
            {post.lifecycle_status === 'scheduled' && <button type="button" disabled={busy} onClick={() => run({ action: 'unschedule', id: post.id })}>Back to draft</button>}
            <button type="button" className={styles.primary} disabled={busy || dirty} title={dirty ? 'Save the text first' : ''}
              onClick={() => window.confirm(`Post this to Instagram now${post.x_enabled ? ' and X' : ''}? It goes live publicly.`) && run({ action: 'post_now', id: post.id }, 'Posting… this takes one to three minutes. Keep the tab open.')}>
              Post now
            </button>
          </>
        )}
        {xConnected && post.x_status !== 'posted' && ['draft', 'scheduled', 'failed'].includes(post.lifecycle_status) && (
          <label className={styles.check}><input type="checkbox" checked={Boolean(post.x_enabled)} disabled={busy} onChange={(e) => run({ action: 'x', id: post.id, enabled: e.target.checked })} /> Also send to X</label>
        )}
        {xConnected && post.lifecycle_status === 'posted' && post.x_status !== 'posted' && post.x_status !== 'posting' && slides.length > 0 && (
          <button type="button" disabled={busy} onClick={() => window.confirm('Post this to X now? It goes live publicly.') && run({ action: 'post_x', id: post.id })}>{post.x_status === 'failed' ? 'Try X again' : 'Post to X'}</button>
        )}
        {['draft', 'failed', 'skipped', 'scheduled'].includes(post.lifecycle_status) && post.x_status !== 'posted' && (
          <button type="button" disabled={busy} onClick={() => run({ action: 'rebuild', id: post.id }, 'Drawing the slides again…')}>Rebuild</button>
        )}
        {['draft', 'scheduled', 'failed'].includes(post.lifecycle_status) && <button type="button" disabled={busy} onClick={() => run({ action: 'skip', id: post.id })}>Skip</button>}
        {post.origin !== 'daily' && post.lifecycle_status !== 'posted' && post.x_status !== 'posted' && (
          <button type="button" className={styles.danger} disabled={busy} onClick={() => window.confirm('Delete this draft and its slides?') && run({ action: 'delete', id: post.id })}>Delete</button>
        )}
      </div>
    </article>
  );
}

export default function SocialQueue() {
  const { user, loading } = useAuth();
  const admin = !loading && isAdminUser(user?.email);
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(params.get('notice') || '');
  const [error, setError] = useState(params.get('error') || '');
  const [daily, setDaily] = useState(null);
  const [xDaily, setXDaily] = useState(false);
  const [make, setMake] = useState({ sport: 'nba', slateDate: yesterday() });

  const load = useCallback(async () => {
    try {
      const d = await api('GET');
      setData(d);
      setDaily(d.settings.daily);
      setXDaily(d.settings.xDailyEnabled);
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => { if (admin) load(); }, [admin, load]);
  useEffect(() => { if (params.get('notice') || params.get('error')) setParams({}, { replace: true }); }, [params, setParams]);

  const run = useCallback(async (body, pending) => {
    setBusy(true);
    setError('');
    setNote(pending || '');
    try {
      const r = await api('POST', body);
      if (r.url) { window.location.href = r.url; return; }
      if (r.skip) setNote(`No post: ${({ no_winning_market: 'no market had a winning record', not_graded_yet: 'most picks are not graded yet', no_picks: 'no picks on that slate', already_made: 'the daily recap for that slate already exists' })[r.skip] || r.skip}.`);
      else if (r.post?.lifecycle_status === 'failed') setError(r.post.error_message || 'Did not post.');
      else setNote(body.action === 'post_now' ? 'Posted.' : 'Saved.');
      await load();
    } catch (e) {
      setNote('');
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }, [load]);

  const posts = useMemo(() => data?.posts ?? [], [data]);
  const upcoming = posts.filter((p) => ['draft', 'scheduled', 'publishing', 'failed'].includes(p.lifecycle_status));
  const past = posts.filter((p) => !upcoming.includes(p));

  if (loading) return <div className={styles.page}>Loading…</div>;
  if (!admin) {
    return (
      <div className={styles.page}>
        <h1>Unauthorized</h1>
        <p>{user ? 'Your account does not have access to this page.' : 'You must be signed in to access this page.'}</p>
        <Link to="/settings">{user ? 'Go to Settings' : 'Sign in'}</Link>
      </div>
    );
  }
  if (!data) return <div className={styles.page}>{error ? <p className={styles.err}>{error}</p> : 'Loading the queue…'}</div>;

  const { settings, sports } = data;
  const x = settings.x;
  const dirtySettings = Boolean(daily) && (xDaily !== settings.xDailyEnabled || JSON.stringify(daily) !== JSON.stringify(settings.daily));

  return (
    <div className={styles.page}>
      <SocialNav />
      <div className={styles.top}>
        <h1>Social queue</h1>
        <p className={styles.lede}>
          Every morning the site grades last night's picks and draws a "Called It" recap for each sport that had a winning market.
          Recaps land here as drafts. Nothing goes public until you press Post now, schedule one, or turn on automatic posting below.
        </p>
      </div>
      {note && <p className={styles.note} role="status">{note}</p>}
      {error && <p className={styles.err} role="alert">{error}</p>}

      <ConnectionsCard />

      <section className={styles.panel}>
        <h2>Automatic posting</h2>
        <p className={styles.dim}>
          Recaps are drawn from 3 AM Pacific and only include markets with a winning record (losing markets are left out; a night with none makes no post).
          A sport switched <b>on</b> posts by itself at its time. Switched <b>off</b>, its recap waits in the queue below for you.
        </p>
        {daily && Object.entries(sports).map(([k, label]) => {
          const savedOn = Boolean(settings.daily?.[k]?.enabled);
          return (
            <div key={k} className={styles.dailyRow}>
              <label className={styles.check}><input type="checkbox" checked={Boolean(daily[k]?.enabled)} onChange={(e) => setDaily({ ...daily, [k]: { ...daily[k], enabled: e.target.checked } })} /> {label}</label>
              <input type="time" aria-label={`${label} posting time`} value={`${String(daily[k]?.hour ?? 10).padStart(2, '0')}:${String(daily[k]?.minute ?? 0).padStart(2, '0')}`}
                onChange={(e) => { const [h, m] = e.target.value.split(':').map(Number); setDaily({ ...daily, [k]: { ...daily[k], hour: h, minute: m } }); }} />
              <span className={savedOn ? styles.pillOn : styles.pillOff}>
                {savedOn ? `On: posts itself at ${clock(settings.daily[k].hour, settings.daily[k].minute)} PT` : 'Off: draft for you to review'}
              </span>
            </div>
          );
        })}
        {x.connected
          ? <label className={styles.check}><input type="checkbox" checked={xDaily} onChange={(e) => setXDaily(e.target.checked)} /> Also send automatic recaps to X</label>
          : <p className={styles.dim}>Connect X above to also send recaps to X.</p>}
        <div className={styles.actions}>
          {dirtySettings && <span className={styles.warn}>Unsaved changes</span>}
          <button type="button" className={styles.primary} disabled={busy || !dirtySettings} onClick={() => {
            const on = Object.entries(daily).filter(([, v]) => v.enabled).map(([k]) => sports[k]);
            if (on.length && !window.confirm(`Turn on automatic posting for ${on.join(', ')}? Recaps will go live on Instagram${xDaily ? ' and X' : ''} at the set time without review.`)) return;
            run({ action: 'settings', daily, xDailyEnabled: xDaily });
          }}>Save automatic posting</button>
        </div>
      </section>

      <section className={styles.panel}>
        <h2>Make a recap by hand</h2>
        <p className={styles.dim}>Draws a draft for any past slate. It does not post; it lands in the queue for review.</p>
        <div className={styles.actions}>
          <select value={make.sport} onChange={(e) => setMake({ ...make, sport: e.target.value })}>
            {Object.entries(sports).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
          <input type="date" value={make.slateDate} onChange={(e) => setMake({ ...make, slateDate: e.target.value })} />
          <button type="button" disabled={busy} onClick={() => run({ action: 'make', ...make }, 'Grading and drawing the slides… about a minute.')}>Make draft</button>
        </div>
      </section>

      <section>
        <h2>Queue <span className={styles.count}>{upcoming.length}</span></h2>
        <p className={styles.dim}>Drafts, scheduled posts and anything that did not go out.</p>
        {upcoming.length === 0 && <p className={styles.empty}>Nothing waiting. The next recaps are drawn from 3 AM Pacific.</p>}
        {upcoming.map((p) => <PostCard key={`${p.id}-${p.updated_at}`} post={p} busy={busy} run={run} xConnected={x.connected} />)}
        <h2>History <span className={styles.count}>{past.length}</span></h2>
        <p className={styles.dim}>Posted and skipped recaps. Posts made in Content Studio are listed there, under Post history.</p>
        {past.map((p) => <PostCard key={`${p.id}-${p.updated_at}`} post={p} busy={busy} run={run} xConnected={x.connected} />)}
      </section>
    </div>
  );
}
