/**
 * /dashboard/social — the social engine's queue (admin only).
 *
 * Modeled on Politique's /admin/content: connection status for Instagram and
 * X, the daily "Called It" (what we got right) recap per sport with its
 * window (last night or last 7 days) and look, a form to make one by hand,
 * and the queue. Each post card shows the Instagram and X versions side by
 * side, the text, where it goes (Instagram, X or both), when, and a restyle
 * panel. Nothing posts until a sport's daily post is turned on, a draft is
 * scheduled, or Post now is pressed.
 * API: /api/social/engine.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { isAdminUser } from '../config/admin';
import { getAuthHeaders } from '../lib/authHeaders';
import { failureCause } from '../lib/socialFailure';
import { INKS, MASCOTS, ROTATE, THEMES, THEME_KEYS, WINDOWS, WINDOW_DAYS, inkIsFaint, rotationTheme, inkLabel, inkOptions, normalizeStyle, themeLabel, themeSwatch } from '../features/social/calledItStyle';
import ConnectionsCard from '../components/social/ConnectionsCard';
import SocialNav from '../components/social/SocialNav';
import StyleFields from '../components/social/StyleFields';
import styles from './SocialQueue.module.css';

const TZ = 'America/Los_Angeles';
const STATUS_LABEL = { draft: 'Draft', scheduled: 'Scheduled', publishing: 'Posting…', posted: 'Posted', failed: 'Did not post', skipped: 'Skipped', pending: 'Pending' };
const X_COST = 0.2;
const X_TARGET = 250;
const SKIP_TEXT = {
  no_winning_market: 'no market had a winning record',
  not_graded_yet: 'most picks are not graded yet',
  no_picks: 'no picks in that window',
  already_made: 'the daily recap for that slate already exists',
};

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
// The slate the next daily draw (3 AM Pacific) will recap: today's, until 3 AM tomorrow.
const nextDailySlate = () => localInput(new Date(Date.now() - 3 * 3_600_000)).slice(0, 10);
const clock = (h, m) => new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(Date.UTC(2000, 0, 1, h ?? 0, m ?? 0)));

function xCount(text) {
  let n = 0;
  const rest = String(text || '').replace(/https?:\/\/\S+/g, () => { n += 23; return ''; });
  for (const ch of rest) n += ch.codePointAt(0) > 0x10ff ? 2 : 1;
  return n;
}

/** Same order the server sends to X (api/_lib/social/calledItSlides.js pickXSlides). */
function xSlides(slides) {
  const wanted = ['cover', 'list1', 'spotlight1', 'spotlight2', 'list2', 'cta'];
  return wanted.map((n) => slides.find((s) => s.name === n)).filter(Boolean).slice(0, 4);
}

function postTitle(post, sports) {
  const d = post.deck || {};
  const sport = sports[post.sport] || post.sport?.toUpperCase() || 'Recap';
  const span = d.days > 1 ? `${d.day ?? post.slate_date} (${d.days} days)` : d.day ?? post.slate_date;
  return `${sport}: what we got right · ${span}`;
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

function Chip({ children, tone }) {
  return <span className={`${styles.chip} ${tone ? styles[`chip_${tone}`] : ''}`}>{children}</span>;
}

const STATUS_TONE = { draft: 'draft', scheduled: 'blue', publishing: 'blue', posted: 'green', failed: 'red', skipped: 'muted' };

function PostCard({ post, busy, run, x, sports }) {
  const deck = post.deck || {};
  const look = normalizeStyle(deck.style);
  const slides = post.slide_urls || [];
  const sx = xSlides(slides);
  const toInstagram = deck.sendInstagram !== false;
  const toX = Boolean(post.x_enabled);
  const editable = ['draft', 'scheduled', 'failed'].includes(post.lifecycle_status) && post.x_status !== 'posted';
  const [caption, setCaption] = useState(post.caption || '');
  const [xText, setXText] = useState(post.x_text || '');
  const [at, setAt] = useState(() => localInput(post.scheduled_for ? new Date(post.scheduled_for) : new Date(Date.now() + 3_600_000)));
  const [checked, setChecked] = useState(false);
  const [restyle, setRestyle] = useState(look);
  const [days, setDays] = useState(WINDOW_DAYS.includes(deck.days) ? deck.days : 1);
  const [showSlides, setShowSlides] = useState(editable);
  const dirty = caption !== (post.caption || '') || xText !== (post.x_text || '');
  const restyled = restyle.theme !== look.theme || restyle.mascot !== look.mascot || restyle.ink !== look.ink;
  const where = [toInstagram && 'Instagram', toX && 'X'].filter(Boolean).join(' and ') || 'nowhere';

  return (
    <article className={`${styles.card} ${styles[`s_${post.lifecycle_status}`] || ''}`}>
      <header className={styles.cardHead}>
        <h3 className={styles.cardTitle}>{postTitle(post, sports)}</h3>
        <Chip tone={STATUS_TONE[post.lifecycle_status]}>{STATUS_LABEL[post.lifecycle_status] || post.lifecycle_status}</Chip>
        {post.origin === 'daily' && <Chip>Daily</Chip>}
        {slides.length > 0 && toInstagram && <Chip>◎ Instagram</Chip>}
        {slides.length > 0 && toX && <Chip>{toInstagram ? 'Also goes to X' : 'X only'}</Chip>}
        {slides.length > 0 && (
          <span className={styles.lookNote}>
            <span className={styles.swatch} style={{ background: themeSwatch(look.theme) }} aria-hidden="true" />
            {themeLabel(look.theme)}{look.ink !== 'auto' ? ` · ${inkLabel(look.ink)} text` : ''} · {MASCOTS[look.mascot]?.label}
          </span>
        )}
        <span className={styles.headRight}>
          {post.lifecycle_status === 'scheduled' && post.scheduled_for && <b>Goes out {fmt(post.scheduled_for)}</b>}
          {post.posted_at && <span>Posted {fmt(post.posted_at)}</span>}
          {post.ig_permalink && <a href={post.ig_permalink} target="_blank" rel="noreferrer">Instagram ↗</a>}
          {post.x_post_id && x.username && <a href={`https://x.com/${x.username}/status/${post.x_post_id}`} target="_blank" rel="noreferrer">X ↗</a>}
          {!editable && slides.length > 0 && <button type="button" className={styles.linkBtn} onClick={() => setShowSlides((o) => !o)}>{showSlides ? 'Hide slides' : 'Show slides'}</button>}
        </span>
      </header>

      <div className={styles.cardBody}>
        {post.error_message && post.lifecycle_status === 'failed' && <FailureNote post={post} destination="instagram" />}
        {post.error_message && post.lifecycle_status === 'skipped' && <p className={styles.dim}>{post.error_message}</p>}
        {post.error_message && post.lifecycle_status === 'posted' && post.response_stage !== 'x_only' && <p className={styles.warn}>{post.error_message}</p>}
        {post.x_error && <FailureNote post={post} destination="x" />}

        {showSlides && slides.length > 0 && (
          <div className={styles.versions}>
            <section className={`${styles.version} ${toInstagram ? '' : styles.versionOff}`} aria-label="Instagram version">
              <div className={styles.versionHead}><b>◎ Instagram</b><span>· {slides.length} slides · caption {caption.length}/2,200</span>{!toInstagram && <Chip tone="muted">Not sending</Chip>}</div>
              <div className={styles.strip}>
                {slides.map((s, i) => (
                  <a key={s.url} href={s.url} target="_blank" rel="noreferrer" title={`Open slide ${i + 1} full size`}>
                    <img src={s.url} alt={`Slide ${i + 1} of ${slides.length}`} loading="lazy" />
                  </a>
                ))}
              </div>
              <div className={styles.textPreview}>{caption}</div>
            </section>
            <section className={`${styles.version} ${toX ? '' : styles.versionOff}`} aria-label="X version">
              <div className={styles.versionHead}><b>X</b><span>· {sx.length} slides, full 4:5 · text {xCount(xText)}/{X_TARGET}</span>{!toX && <Chip tone="muted">Not sending</Chip>}</div>
              {!toX && <p className={styles.dim}>This post is not going to X. Tick X under Send to to add it; these are the 4 slides it would use.</p>}
              <div className={`${styles.xGrid} ${toX ? '' : styles.xGridSmall}`}>
                {sx.map((s, i) => (
                  <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className={styles.xTile} title={`Open X slide ${i + 1}`}>
                    <img src={s.url} alt={`X slide ${i + 1} of ${sx.length}`} loading="lazy" />
                  </a>
                ))}
              </div>
              <div className={styles.textPreview}>{xText}</div>
            </section>
          </div>
        )}

        {editable && slides.length > 0 && (
          <>
            <details className={styles.fold}>
              <summary><b>Edit the text</b> <span className={styles.dim}>Instagram caption and the X post</span>{dirty && <span className={styles.warn}> · unsaved</span>}</summary>
              <div className={styles.editGrid}>
                <label className={styles.field}>
                  <span className={styles.lbl}>Instagram caption · {caption.length}/2,200</span>
                  <textarea className={styles.ta} rows={12} maxLength={2200} value={caption} onChange={(e) => setCaption(e.target.value)} />
                </label>
                <label className={styles.field}>
                  <span className={styles.lbl}>X post · <span className={xCount(xText) > X_TARGET ? styles.err : ''}>{xCount(xText)}/{X_TARGET}</span> (a link counts as 23)</span>
                  <textarea className={styles.ta} rows={12} value={xText} onChange={(e) => setXText(e.target.value)} disabled={post.x_status === 'posted'} />
                </label>
              </div>
              <div className={styles.actions}>
                <button type="button" className={styles.btn} disabled={busy || !dirty} onClick={() => run({ action: 'text', id: post.id, caption, xText })}>Save text</button>
                {dirty && <button type="button" className={styles.linkBtn} onClick={() => { setCaption(post.caption || ''); setXText(post.x_text || ''); }}>Undo changes</button>}
              </div>
            </details>

            <div className={styles.sendPanel}>
              <div className={styles.sendRow}>
                <span className={styles.lbl}>Send to</span>
                <label className={`${styles.dest} ${toInstagram ? styles.destOn : ''}`}>
                  <input type="checkbox" checked={toInstagram} disabled={busy || (toInstagram && !toX)} onChange={(e) => run({ action: 'send_to', id: post.id, instagram: e.target.checked, x: toX })} />
                  ◎ Instagram
                </label>
                <label className={`${styles.dest} ${toX ? styles.destOn : ''}`} title={x.connected ? '' : 'Connect X above first'}>
                  <input type="checkbox" checked={toX} disabled={busy || !x.connected || (toX && !toInstagram)} onChange={(e) => run({ action: 'send_to', id: post.id, instagram: toInstagram, x: e.target.checked })} />
                  X <span className={styles.dim}>about ${X_COST.toFixed(2)}</span>
                </label>
                {!x.connected && <span className={styles.dim}>Connect X above to send there too.</span>}
              </div>
              <div className={styles.sendRow}>
                <input type="datetime-local" className={styles.input} value={at} onChange={(e) => setAt(e.target.value)} aria-label="Date and time to post (Pacific)" />
                <button type="button" className={styles.btn} disabled={busy || dirty} title={dirty ? 'Save the text first' : ''} onClick={() => run({ action: 'schedule', id: post.id, at })}>
                  {post.lifecycle_status === 'scheduled' ? 'Move' : 'Schedule'}
                </button>
                {post.lifecycle_status === 'scheduled' && <button type="button" className={styles.btn} disabled={busy} onClick={() => run({ action: 'unschedule', id: post.id })}>Back to draft</button>}
                <span className={styles.spacer} />
                <label className={styles.check}><input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} /> I&apos;ve checked the slides</label>
                <button type="button" className={styles.primary} disabled={busy || dirty || !checked}
                  title={dirty ? 'Save the text first' : !checked ? 'Tick "I\'ve checked the slides" first' : ''}
                  onClick={() => window.confirm(`Post this to ${where} now? It goes live publicly.`) && run({ action: 'post_now', id: post.id }, 'Posting… this takes one to three minutes. Keep the tab open.')}>
                  Post now
                </button>
              </div>
              <p className={styles.dim}>The boxes apply to both buttons. Untick Instagram to send this one to X only, or untick X to keep it off X. Times are Pacific.</p>
            </div>

            <details className={styles.fold}>
              <summary><b>Restyle, rebuild or delete</b> <span className={styles.dim}>background, text colour, mascot, last night or last 7 days</span></summary>
              <div className={styles.restyle}>
                <div>
                  <StyleFields name={`look-${post.id}`} value={restyle} onChange={setRestyle} />
                  <div className={styles.actions}>
                    <button type="button" className={styles.btn} disabled={busy || !restyled} onClick={() => run({ action: 'restyle', id: post.id, ...restyle }, 'Drawing the slides in the new look…')}>Apply new look</button>
                    <span className={styles.dim}>Same results and text, new slides.</span>
                  </div>
                </div>
                <div className={styles.rebuildBox}>
                  <span className={styles.lbl}>Results window</span>
                  <div className={styles.segment} role="radiogroup" aria-label="Results window">
                    {WINDOW_DAYS.map((d) => (
                      <label key={d} className={days === d ? styles.segOn : ''}>
                        <input type="radio" name={`days-${post.id}`} checked={days === d} onChange={() => setDays(d)} className={styles.sr} />
                        {WINDOWS[d].label}
                      </label>
                    ))}
                  </div>
                  <div className={styles.actions}>
                    <button type="button" className={styles.btn} disabled={busy} onClick={() => window.confirm('Rebuild from the latest grades? Text edits are replaced.') && run({ action: 'rebuild', id: post.id, days, ...restyle }, 'Grading and drawing again…')}>Rebuild with today&apos;s data</button>
                    <button type="button" className={styles.btn} disabled={busy} onClick={() => run({ action: 'skip', id: post.id })}>Skip</button>
                    {post.origin !== 'daily' && (
                      <button type="button" className={styles.danger} disabled={busy} onClick={() => window.confirm('Delete this draft and its slides?') && run({ action: 'delete', id: post.id })}>Delete</button>
                    )}
                  </div>
                </div>
              </div>
            </details>
          </>
        )}

        {post.lifecycle_status === 'posted' && x.connected && post.x_status !== 'posted' && post.x_status !== 'posting' && slides.length > 0 && (
          <div className={styles.actions}>
            <button type="button" className={styles.btn} disabled={busy} onClick={() => window.confirm('Post this to X now? It goes live publicly.') && run({ action: 'post_x', id: post.id })}>{post.x_status === 'failed' ? 'Try X again' : 'Also post to X'}</button>
          </div>
        )}
        {post.lifecycle_status === 'skipped' && (
          <div className={styles.actions}>
            <button type="button" className={styles.btn} disabled={busy} onClick={() => run({ action: 'rebuild', id: post.id }, 'Grading and drawing again…')}>Rebuild with today&apos;s data</button>
          </div>
        )}
      </div>
    </article>
  );
}

function DailyRow({ sportKey, label, value, saved, onChange }) {
  const on = Boolean(saved?.enabled);
  const set = (patch) => onChange({ ...value, ...patch });
  return (
    <div className={styles.dailyRow}>
      <label className={styles.dailySport}><input type="checkbox" checked={Boolean(value.enabled)} onChange={(e) => set({ enabled: e.target.checked })} /> <b>{label}</b></label>
      <input type="time" className={styles.input} aria-label={`${label} posting time`} value={`${String(value.hour ?? 10).padStart(2, '0')}:${String(value.minute ?? 0).padStart(2, '0')}`}
        onChange={(e) => { const [h, m] = e.target.value.split(':').map(Number); set({ hour: h, minute: m }); }} />
      <select className={styles.input} aria-label={`${label} results window`} value={value.days === 'auto' ? 'auto' : WINDOW_DAYS.includes(value.days) ? value.days : 1} onChange={(e) => set({ days: e.target.value === 'auto' ? 'auto' : Number(e.target.value) })}>
        <option value="auto">Auto (1–3 days)</option>
        {WINDOW_DAYS.map((d) => <option key={d} value={d}>{WINDOWS[d].label}</option>)}
      </select>
      <select className={styles.input} aria-label={`${label} colour`} value={value.theme === ROTATE ? ROTATE : THEME_KEYS.includes(value.theme) ? value.theme : 'custom'} onChange={(e) => e.target.value !== 'custom' && set({ theme: e.target.value, ink: e.target.value === ROTATE ? 'auto' : value.ink && value.ink !== 'auto' && inkIsFaint(e.target.value, value.ink) ? 'auto' : value.ink })}>
        <option value={ROTATE}>Rotate (next: {THEMES[rotationTheme(sportKey, nextDailySlate())].label})</option>
        {THEME_KEYS.map((t) => <option key={t} value={t}>{THEMES[t].label}</option>)}
        {value.theme !== ROTATE && !THEME_KEYS.includes(value.theme) && <option value="custom">{themeLabel(value.theme)}</option>}
      </select>
      <select className={styles.input} aria-label={`${label} text colour`} disabled={value.theme === ROTATE} title={value.theme === ROTATE ? 'Rotating colours use their paired text colour' : ''} value={value.theme !== ROTATE && value.ink && value.ink !== 'auto' ? (INKS[value.ink] ? value.ink : 'custom') : 'auto'} onChange={(e) => e.target.value !== 'custom' && set({ ink: e.target.value })}>
        <option value="auto">Paired text</option>
        {inkOptions(value.theme ?? 'midnight').map((k) => <option key={k} value={k}>{INKS[k].label} text</option>)}
        {value.ink && value.ink !== 'auto' && !inkOptions(value.theme ?? 'midnight').includes(value.ink) && <option value={INKS[value.ink] ? value.ink : 'custom'}>{inkLabel(value.ink)} text</option>}
      </select>
      <select className={styles.input} aria-label={`${label} mascot`} value={value.mascot ?? '3d'} onChange={(e) => set({ mascot: e.target.value })}>
        {Object.entries(MASCOTS).map(([m, v]) => <option key={m} value={m}>{v.label}</option>)}
      </select>
      <span className={on ? styles.pillOn : styles.pillOff}>
        {on ? `On: posts itself at ${clock(saved.hour, saved.minute)} PT` : 'Off: draft for you'}
      </span>
    </div>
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
  const [make, setMake] = useState({ sport: 'nba', slateDate: yesterday(), days: 1 });
  const [makeLook, setMakeLook] = useState({ theme: 'midnight', mascot: '3d', ink: 'auto' });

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
      if (r.skip) setNote(`No post: ${SKIP_TEXT[r.skip] || r.skip}.`);
      else if (r.post?.lifecycle_status === 'failed') setError(r.post.error_message || 'Did not post.');
      else setNote(({ post_now: 'Sent.', make: 'Draft made. It is at the top of the queue.', restyle: 'New look applied.', rebuild: 'Rebuilt.' })[body.action] || 'Saved.');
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
          &ldquo;Called It&rdquo; recaps show what we got right, by sport, over last night or the last 7 days. Only markets with a winning record make it in.
          Each morning a recap is drawn for every sport and lands here as a draft. Nothing goes public until you press Post now, schedule one, or turn on automatic posting.
        </p>
      </div>
      {note && <p className={styles.note} role="status">{note}</p>}
      {error && <p className={styles.errBox} role="alert">{error}</p>}

      <ConnectionsCard />

      <section className={styles.panel}>
        <h2>Make a recap</h2>
        <p className={styles.dim}>Draws a draft from the graded picks. It does not post; it lands in the queue below for review.</p>
        <div className={styles.makeGrid}>
          <div className={styles.makeFields}>
            <label className={styles.field}>
              <span className={styles.lbl}>Sport</span>
              <select className={styles.input} value={make.sport} onChange={(e) => setMake({ ...make, sport: e.target.value })}>
                {Object.entries(sports).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
            </label>
            <label className={styles.field}>
              <span className={styles.lbl}>{make.days > 1 ? 'Last day' : 'Slate date'}</span>
              <input type="date" className={styles.input} value={make.slateDate} onChange={(e) => setMake({ ...make, slateDate: e.target.value })} />
            </label>
            <div className={styles.field}>
              <span className={styles.lbl}>Window</span>
              <div className={styles.segment} role="radiogroup" aria-label="Results window">
                {WINDOW_DAYS.map((d) => (
                  <label key={d} className={make.days === d ? styles.segOn : ''}>
                    <input type="radio" name="make-days" checked={make.days === d} onChange={() => setMake({ ...make, days: d })} className={styles.sr} />
                    {WINDOWS[d].label}
                  </label>
                ))}
              </div>
            </div>
          </div>
          <StyleFields name="make" value={makeLook} onChange={setMakeLook} />
        </div>
        <div className={styles.actions}>
          <button type="button" className={styles.primary} disabled={busy} onClick={() => run({ action: 'make', ...make, ...makeLook }, 'Grading and drawing the slides… about a minute.')}>Make draft</button>
        </div>
      </section>

      <section className={styles.panel}>
        <h2>Automatic daily recaps</h2>
        <p className={styles.dim}>
          Drawn from 3 AM Pacific for each sport, in the window and look set here. <b>Auto</b> recaps yesterday and stretches to 2 or 3 days when one night is too thin to celebrate. <b>Rotate</b> moves each sport through the colours so no two sports match on a day and the grid stays mixed. Each recap gets its own headline, a line on the day before, and a slide on where the highlighted teams stand. A sport switched <b>on</b> posts by itself at its time. Switched <b>off</b>, its recap waits in the queue for you.
        </p>
        <div className={styles.dailyHead} aria-hidden="true"><span>Sport</span><span>Time (PT)</span><span>Window</span><span>Background</span><span>Text colour</span><span>Mascot</span><span>Status</span></div>
        {daily && Object.entries(sports).map(([k, label]) => (
          <DailyRow key={k} sportKey={k} label={label} value={daily[k] ?? {}} saved={settings.daily?.[k]} onChange={(v) => setDaily({ ...daily, [k]: v })} />
        ))}
        {x.connected
          ? <label className={styles.check}><input type="checkbox" checked={xDaily} onChange={(e) => setXDaily(e.target.checked)} /> Also send daily recaps to X (about ${X_COST.toFixed(2)} each)</label>
          : <p className={styles.dim}>Connect X above to also send recaps to X.</p>}
        <div className={styles.actions}>
          {dirtySettings && <span className={styles.warn}>Unsaved changes</span>}
          <button type="button" className={styles.primary} disabled={busy || !dirtySettings} onClick={() => {
            const on = Object.entries(daily).filter(([, v]) => v.enabled).map(([k]) => sports[k]);
            if (on.length && !window.confirm(`Turn on automatic posting for ${on.join(', ')}? Recaps will go live on Instagram${xDaily ? ' and X' : ''} at the set time without review.`)) return;
            run({ action: 'settings', daily, xDailyEnabled: xDaily });
          }}>Save daily settings</button>
        </div>
      </section>

      <section>
        <h2>Queue <span className={styles.count}>{upcoming.length}</span></h2>
        <p className={styles.dim}>Drafts, scheduled posts and anything that did not go out.</p>
        {upcoming.length === 0 && <p className={styles.empty}>Nothing waiting. The next recaps are drawn from 3 AM Pacific, or make one above.</p>}
        {upcoming.map((p) => <PostCard key={`${p.id}-${p.updated_at}`} post={p} busy={busy} run={run} x={x} sports={sports} />)}
        <h2>History <span className={styles.count}>{past.length}</span></h2>
        <p className={styles.dim}>Posted and skipped recaps. Posts made in Content Studio are listed there, under Instagram post history.</p>
        {past.map((p) => <PostCard key={`${p.id}-${p.updated_at}`} post={p} busy={busy} run={run} x={x} sports={sports} />)}
      </section>
    </div>
  );
}
