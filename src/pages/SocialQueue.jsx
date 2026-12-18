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
import { CADENCES, CADENCE_KEYS, FORMATS, INKS, cadenceOf, MASCOTS, ROTATE, THEMES, THEME_KEYS, WINDOWS, WINDOW_DAYS, formatOf, inkIsFaint, inkLabel, inkOptions, normalizeStyle, pickXSlides, splitThread, themeLabel, themeSwatch } from '../features/social/calledItStyle';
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
  already_made: 'the automatic post for that slate already exists',
  no_recommended_pick: 'no recommended pick is on the board that has not started yet (leans are never teased)',
  games_not_final: 'not every game with a pick is final yet',
  unknown_topic: 'pick a topic',
  too_few_closed: 'too few recommended spreads and totals had a closing line that week',
  did_not_beat_close: 'more recommended picks closed on a worse number than a better one that week',
  board_too_thin: 'fewer than 3 recommended picks are left on today\'s board that have not started',
  no_marquee_game: 'no NFL game stands alone in its window on that day (pick a game from the list instead)',
  no_call_yet: 'the board has no call on that game yet',
};
const TABS = [
  { key: 'called_it', label: 'Called It', blurb: 'Morning recap of what we got right' },
  { key: 'board', label: 'The Top 5', blurb: 'Daily hero: today\'s board, ranked' },
  { key: 'preview', label: 'Game preview', blurb: 'Marquee NFL game: the full breakdown' },
  { key: 'tease', label: 'Tonight\'s top play', blurb: 'One game: the fallback on a thin day' },
  { key: 'night', label: 'Final tonight', blurb: 'Results the same night' },
  { key: 'explainer', label: 'Explainers', blurb: 'How the picks work, weekly' },
  { key: 'beat_close', label: 'Beat the Close', blurb: 'Weekly: locked line vs closing line' },
  { key: 'scorecard', label: 'Scorecard', blurb: 'Which format brings people in' },
];
const ALL_LABEL = 'All sports (merged)';
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

async function api(method, body, query = '') {
  const res = await fetch(`/api/social/engine${query}`, {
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
const today = () => localInput(new Date()).slice(0, 10);
// "Tonight" until 4 AM Pacific, as the job counts it.
const tonight = () => localInput(new Date(Date.now() - 4 * 3_600_000)).slice(0, 10);
// The slate the next daily draw (3 AM Pacific) will recap: today's, until 3 AM tomorrow.
const clock = (h, m) => new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(Date.UTC(2000, 0, 1, h ?? 0, m ?? 0)));

function xCount(text) {
  let n = 0;
  const rest = String(text || '').replace(/https?:\/\/\S+/g, () => { n += 23; return ''; });
  for (const ch of rest) n += ch.codePointAt(0) > 0x10ff ? 2 : 1;
  return n;
}

/** The slides the server sends to X, in its order (pickXSlides is shared with the server). */
function xSlides(slides) {
  return pickXSlides(slides.map((s) => s.name)).map((n) => slides.find((s) => s.name === n));
}

function postTitle(post, sports) {
  const d = post.deck || {};
  const sport = post.sport === 'all' ? 'All sports' : sports[post.sport] || post.sport?.toUpperCase() || 'Recap';
  if (post.kind === 'board') return d.top ? `${d.name}: ${d.top.call} leads · ${d.day}` : `Top 5 · ${post.slate_date}`;
  if (post.kind === 'preview') return d.name ? `Game preview: ${d.name} · ${d.slot ?? post.slate_date}` : `Game preview · ${post.slate_date}`;
  if (post.kind === 'tease') return d.away ? `${sport} top play: ${d.away.name} at ${d.home.name} · ${d.day}` : `${sport} top play · ${post.slate_date}`;
  if (post.kind === 'night') return `${sport}: final tonight · ${d.day ?? post.slate_date}`;
  if (post.kind === 'explainer') return `Explainer: ${d.topicLabel ?? post.title}`;
  if (post.kind === 'beat_close') return d.stats ? `Beat the Close: ${d.stats.all.beat} of ${d.stats.all.n} · ${d.day}` : `Beat the Close · ${post.slate_date}`;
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
  const kind = formatOf(post.kind);
  // An explainer goes to X as a thread: each post has its own 280, so count the longest.
  const thread = kind === 'explainer' ? splitThread(xText) : null;
  const xLen = thread ? Math.max(0, ...thread.map(xCount)) : xCount(xText);
  const xLimit = thread ? 280 : X_TARGET;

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
              <div className={styles.versionHead}><b>X</b><span>· {sx.length} slides, full 4:5 · {thread ? `thread of ${thread.length}, longest ${xLen}/${xLimit}` : `text ${xLen}/${xLimit}`}</span>{!toX && <Chip tone="muted">Not sending</Chip>}</div>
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
                  <span className={styles.lbl}>{thread ? `X thread · ${thread.length} posts · longest ` : 'X post · '}<span className={xLen > xLimit ? styles.err : ''}>{xLen}/{xLimit}</span> {thread ? '(a line of --- starts the next post)' : '(a link counts as 23)'}</span>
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
              <summary><b>Restyle, rebuild or delete</b> <span className={styles.dim}>background, text colour, mascot{kind === 'called_it' ? ', last night or last 7 days' : ''}</span></summary>
              <div className={styles.restyle}>
                <div>
                  <StyleFields name={`look-${post.id}`} value={restyle} onChange={setRestyle} />
                  <div className={styles.actions}>
                    <button type="button" className={styles.btn} disabled={busy || !restyled} onClick={() => run({ action: 'restyle', id: post.id, ...restyle }, 'Drawing the slides in the new look…')}>Apply new look</button>
                    <span className={styles.dim}>Same results and text, new slides.</span>
                  </div>
                </div>
                <div className={styles.rebuildBox}>
                  {kind === 'called_it' && (
                    <>
                      <span className={styles.lbl}>Results window</span>
                      <div className={styles.segment} role="radiogroup" aria-label="Results window">
                        {WINDOW_DAYS.map((d) => (
                          <label key={d} className={days === d ? styles.segOn : ''}>
                            <input type="radio" name={`days-${post.id}`} checked={days === d} onChange={() => setDays(d)} className={styles.sr} />
                            {WINDOWS[d].label}
                          </label>
                        ))}
                      </div>
                    </>
                  )}
                  {kind !== 'called_it' && <span className={styles.dim}>{kind === 'preview' ? 'Rebuild reads the board again and redraws every slide with the numbers as they are now.' : kind === 'tease' ? 'Rebuild picks the top play again from the board as it is now.' : kind === 'night' ? 'Rebuild grades tonight again from the final scores.' : 'Rebuild restores the original text.'}</span>}
                  <div className={styles.actions}>
                    <button type="button" className={styles.btn} disabled={busy} onClick={() => window.confirm('Rebuild from the latest data? Text edits are replaced.') && run({ action: 'rebuild', id: post.id, ...(kind === 'called_it' ? { days } : {}), ...restyle }, 'Drawing again…')}>Rebuild with today&apos;s data</button>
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

function DailyRow({ label, value, saved, onChange }) {
  const on = Boolean(saved?.enabled);
  const set = (patch) => onChange({ ...value, ...patch });
  return (
    <div className={styles.dailyRow}>
      <label className={styles.dailySport}><input type="checkbox" checked={Boolean(value.enabled)} onChange={(e) => set({ enabled: e.target.checked })} /> <b>{label}</b></label>
      <input type="time" className={styles.input} aria-label={`${label} posting time`} value={`${String(value.hour ?? 10).padStart(2, '0')}:${String(value.minute ?? 0).padStart(2, '0')}`}
        onChange={(e) => { const [h, m] = e.target.value.split(':').map(Number); set({ hour: h, minute: m }); }} />
      <select className={styles.input} aria-label={`${label} how often`} value={cadenceOf(value.weekdays)} onChange={(e) => e.target.value !== 'custom' && set({ weekdays: CADENCES[e.target.value].weekdays })}>
        {CADENCE_KEYS.map((k) => <option key={k} value={k}>{CADENCES[k].label}</option>)}
        {cadenceOf(value.weekdays) === 'custom' && <option value="custom">Custom days</option>}
      </select>
      <select className={styles.input} aria-label={`${label} results window`} value={value.days === 'auto' ? 'auto' : WINDOW_DAYS.includes(value.days) ? value.days : 1} onChange={(e) => set({ days: e.target.value === 'auto' ? 'auto' : Number(e.target.value) })}>
        <option value="auto">{value.weekdays ? 'Auto (since last post)' : 'Auto (1–3 days)'}</option>
        {WINDOW_DAYS.map((d) => <option key={d} value={d}>{WINDOWS[d].label}</option>)}
      </select>
      <select className={styles.input} aria-label={`${label} colour`} value={value.theme === ROTATE ? ROTATE : THEME_KEYS.includes(value.theme) ? value.theme : 'custom'} onChange={(e) => e.target.value !== 'custom' && set({ theme: e.target.value, ink: e.target.value === ROTATE ? 'auto' : value.ink && value.ink !== 'auto' && inkIsFaint(e.target.value, value.ink) ? 'auto' : value.ink })}>
        <option value={ROTATE}>Grid (alternates Midnight and Paper)</option>
        {THEME_KEYS.map((t) => <option key={t} value={t}>{THEMES[t].label}</option>)}
        {value.theme !== ROTATE && !THEME_KEYS.includes(value.theme) && <option value="custom">{themeLabel(value.theme)}</option>}
      </select>
      <select className={styles.input} aria-label={`${label} text colour`} disabled={value.theme === ROTATE} title={value.theme === ROTATE ? 'The grid uses each ground\'s paired text colour' : ''} value={value.theme !== ROTATE && value.ink && value.ink !== 'auto' ? (INKS[value.ink] ? value.ink : 'custom') : 'auto'} onChange={(e) => e.target.value !== 'custom' && set({ ink: e.target.value })}>
        <option value="auto">Paired text</option>
        {inkOptions(value.theme ?? 'midnight').map((k) => <option key={k} value={k}>{INKS[k].label} text</option>)}
        {value.ink && value.ink !== 'auto' && !inkOptions(value.theme ?? 'midnight').includes(value.ink) && <option value={INKS[value.ink] ? value.ink : 'custom'}>{inkLabel(value.ink)} text</option>}
      </select>
      <select className={styles.input} aria-label={`${label} mascot`} value={value.mascot ?? '3d'} onChange={(e) => set({ mascot: e.target.value })}>
        {Object.entries(MASCOTS).map(([m, v]) => <option key={m} value={m}>{v.label}</option>)}
      </select>
      <span className={on ? styles.pillOn : styles.pillOff}>
        {on ? `On: ${saved.weekdays ? `${CADENCES[cadenceOf(saved.weekdays)]?.label ?? 'set days'}, ` : ''}posts itself at ${clock(saved.hour, saved.minute)} PT` : 'Off: draft for you'}
      </span>
    </div>
  );
}

function TimeInput({ label, value, onChange }) {
  return (
    <input type="time" className={styles.input} aria-label={label} value={`${String(value.hour ?? 0).padStart(2, '0')}:${String(value.minute ?? 0).padStart(2, '0')}`}
      onChange={(e) => { const [h, m] = e.target.value.split(':').map(Number); onChange({ ...value, hour: h, minute: m }); }} />
  );
}

/** One sport's switch for a format's automation, with its time when the format has one. */
function AutoRow({ label, value, saved, onChange, timed, onText }) {
  const on = Boolean(saved?.enabled);
  return (
    <div className={styles.autoRow}>
      <label className={styles.dailySport}><input type="checkbox" checked={Boolean(value.enabled)} onChange={(e) => onChange({ ...value, enabled: e.target.checked })} /> <b>{label}</b></label>
      {timed ? <TimeInput label={`${label} posting time`} value={value} onChange={onChange} /> : <span className={styles.dim}>When the last game is final</span>}
      <span className={on ? styles.pillOn : styles.pillOff}>{on ? onText(saved) : 'Off: make drafts by hand'}</span>
    </div>
  );
}

const SOURCE_LABEL = { x: 'X', instagram: 'Instagram' };

function Scorecard() {
  const [days, setDays] = useState(7);
  const [state, setState] = useState({ days: 0, data: null, error: '' });
  useEffect(() => {
    let live = true;
    api('GET', null, `?view=scorecard&days=${days}`)
      .then((d) => live && setState({ days, data: d, error: '' }))
      .catch((e) => live && setState({ days, data: null, error: e.message }));
    return () => { live = false; };
  }, [days]);
  const fresh = state.days === days;
  const data = fresh ? state.data : null;
  const error = fresh ? state.error : '';
  return (
    <section className={styles.panel}>
      <h2>Scorecard</h2>
      <p className={styles.dim}>
        Which format brings people to the site and gets them to sign up. Every X post carries its own tagged link, so X is measured post by post.
        Instagram posts cannot carry a link, so Instagram is measured through the bio link and any boosted post&apos;s own link.
      </p>
      <div className={styles.segment} role="radiogroup" aria-label="Period">
        {[7, 14, 30].map((d) => (
          <label key={d} className={days === d ? styles.segOn : ''}>
            <input type="radio" name="score-days" checked={days === d} onChange={() => setDays(d)} className={styles.sr} />
            Last {d} days
          </label>
        ))}
      </div>
      {error && <p className={styles.errBox}>{error}</p>}
      {!data && !error && <p className={styles.dim}>Loading…</p>}
      {data && !data.configured && (
        <p className={styles.note}>
          Visitors and sign-ups need a PostHog key. In PostHog, create a personal API key with the <b>Query Read</b> scope, add it in Vercel as <code>POSTHOG_PERSONAL_API_KEY</code> (Production), and redeploy. Until then this shows what was sent.
        </p>
      )}
      {data?.problem && <p className={styles.errBox}>{data.problem}</p>}
      {data && (
        <>
          <h3 className={styles.h3}>By format</h3>
          {data.formats.length === 0 ? <p className={styles.empty}>Nothing sent and no tagged visits in this period.</p> : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead><tr><th>Format</th><th>From</th><th>Posts sent</th><th>Visitors</th><th>Visitors per post</th><th>Emails</th><th>Sign-ups</th></tr></thead>
                <tbody>
                  {data.formats.map((r) => (
                    <tr key={`${r.format}-${r.source}`}>
                      <td><b>{r.label}</b></td><td>{SOURCE_LABEL[r.source] || r.source}</td>
                      <td>{r.posts ?? '·'}</td><td>{data.configured ? r.visitors : '·'}</td><td>{r.perPost ?? '·'}</td>
                      <td>{data.configured ? r.emails : '·'}</td><td>{data.configured ? r.signups : '·'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {data.campaigns.length > 0 && (
            <>
              <h3 className={styles.h3}>By link</h3>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead><tr><th>Link (utm_campaign)</th><th>From</th><th>Kind</th><th>Visitors</th><th>Emails</th><th>Sign-ups</th></tr></thead>
                  <tbody>
                    {data.campaigns.map((r) => (
                      <tr key={`${r.source}-${r.medium}-${r.campaign}`}>
                        <td><code>{r.campaign}</code></td><td>{SOURCE_LABEL[r.source] || r.source}</td><td>{r.medium === 'paid_social' ? 'Boosted' : 'Organic'}</td>
                        <td>{r.visitors}</td><td>{r.emails}</td><td>{r.signups}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <p className={styles.dim}>Visitors are people who opened the site from a tagged link. Emails are people who gave an email. Sign-ups are confirmed accounts. Numbers refresh every 10 minutes.</p>
        </>
      )}
    </section>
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
  const [tab, setTab] = useState(() => (TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'called_it'));
  const [daily, setDaily] = useState(null);
  const [formats, setFormats] = useState(null);
  const [xDaily, setXDaily] = useState(false);
  const [make, setMake] = useState({ sport: 'nba', slateDate: yesterday(), days: 1 });
  const [makeLook, setMakeLook] = useState({ theme: 'midnight', mascot: '3d', ink: 'auto' });
  const [makeOther, setMakeOther] = useState({ sport: 'ncaam', topic: 'how_we_pick' });
  const [previewGames, setPreviewGames] = useState(null);
  const [previewGame, setPreviewGame] = useState('');

  const load = useCallback(async () => {
    try {
      const d = await api('GET');
      setData(d);
      setDaily(d.settings.daily);
      setFormats(d.settings.formats);
      setXDaily(d.settings.xDailyEnabled);
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => { if (admin) load(); }, [admin, load]);
  // The game picker is loaded when its tab opens: it reads the NFL board, which the other tabs do not need.
  useEffect(() => {
    if (!admin || tab !== 'preview' || previewGames) return;
    api('GET', null, '?view=preview_games').then((d) => setPreviewGames(d.games ?? [])).catch(() => setPreviewGames([]));
  }, [admin, tab, previewGames]);
  useEffect(() => { if (params.get('notice') || params.get('error')) setParams(tab === 'called_it' ? {} : { tab }, { replace: true }); }, [params, setParams, tab]);
  const pickTab = (key) => { setTab(key); setParams(key === 'called_it' ? {} : { tab: key }, { replace: true }); };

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
  const waiting = (p) => ['draft', 'scheduled', 'publishing', 'failed'].includes(p.lifecycle_status);
  const inTab = posts.filter((p) => formatOf(p.kind) === tab);
  const upcoming = inTab.filter(waiting);
  const past = inTab.filter((p) => !waiting(p));
  const counts = Object.fromEntries(TABS.map((t) => [t.key, posts.filter((p) => formatOf(p.kind) === t.key && waiting(p)).length]));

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
  if (!data) return <div className={styles.page}>{error ? <p className={styles.errBox}>{error}</p> : 'Loading the queue…'}</div>;

  const { settings, sports, topics = {} } = data;
  const x = settings.x;
  const dirtyDaily = Boolean(daily) && JSON.stringify(daily) !== JSON.stringify(settings.daily);
  const dirtyFormat = (k) => Boolean(formats) && JSON.stringify(formats[k]) !== JSON.stringify(settings.formats?.[k]);
  const dirtyX = xDaily !== settings.xDailyEnabled;
  const xCheck = x.connected
    ? <label className={styles.check}><input type="checkbox" checked={xDaily} onChange={(e) => setXDaily(e.target.checked)} /> Also send automatic posts to X (about ${X_COST.toFixed(2)} each; applies to every tab)</label>
    : <p className={styles.dim}>Connect X above to also send automatic posts to X.</p>;
  // One save for a tab's automation: confirms before anything is switched on.
  const saveAuto = (names, what) => {
    if (names.length && !window.confirm(`Turn on automatic ${what} for ${names.join(', ')}? They will go live on Instagram${xDaily ? ' and X' : ''} without review.`)) return;
    run({ action: 'settings', daily, formats, xDailyEnabled: xDaily });
  };
  const queue = (emptyText, pastText) => (
    <section>
      <h2>Queue <span className={styles.count}>{upcoming.length}</span></h2>
      <p className={styles.dim}>Drafts, scheduled posts and anything that did not go out.</p>
      {upcoming.length === 0 && <p className={styles.empty}>{emptyText}</p>}
      {upcoming.map((p) => <PostCard key={`${p.id}-${p.updated_at}`} post={p} busy={busy} run={run} x={x} sports={sports} />)}
      <h2>History <span className={styles.count}>{past.length}</span></h2>
      <p className={styles.dim}>{pastText}</p>
      {past.map((p) => <PostCard key={`${p.id}-${p.updated_at}`} post={p} busy={busy} run={run} x={x} sports={sports} />)}
    </section>
  );
  const sportSelect = (
    <label className={styles.field}>
      <span className={styles.lbl}>Sport</span>
      <select className={styles.input} value={makeOther.sport} onChange={(e) => setMakeOther({ ...makeOther, sport: e.target.value })}>
        {Object.entries(sports).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </select>
    </label>
  );

  return (
    <div className={styles.page}>
      <SocialNav />
      <div className={styles.top}>
        <h1>Social queue</h1>
        <p className={styles.lede}>
          Every post here is made for Instagram and X together: a carousel and caption for Instagram, the strongest slides and a short tagged post for X.
          Pick a format below. Nothing goes public until you press Post now, schedule a draft, or turn on that format&apos;s automatic posting.
        </p>
      </div>
      {note && <p className={styles.note} role="status">{note}</p>}
      {error && <p className={styles.errBox} role="alert">{error}</p>}

      <ConnectionsCard />

      <div className={styles.tabs} role="tablist" aria-label="Post formats">
        {TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={`${styles.tab} ${tab === t.key ? styles.tabOn : ''}`} onClick={() => pickTab(t.key)}>
            <span className={styles.tabTitle}>{t.label}{counts[t.key] > 0 && <span className={styles.count}>{counts[t.key]}</span>}</span>
            <span className={styles.tabBlurb}>{t.blurb}</span>
          </button>
        ))}
      </div>

      {tab === 'called_it' && (
        <>
          <section className={styles.panel}>
            <h2>Make a recap</h2>
            <p className={styles.dim}>&ldquo;Called It&rdquo; recaps show what we got right, by sport, over last night or the last 7 days. Only markets with a winning record make it in. This draws a draft; it does not post.</p>
            <div className={styles.makeGrid}>
              <div className={styles.makeFields}>
                <label className={styles.field}>
                  <span className={styles.lbl}>Sport</span>
                  <select className={styles.input} value={make.sport} onChange={(e) => setMake({ ...make, sport: e.target.value })}>
                    {Object.entries(sports).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                    <option value="all">{ALL_LABEL}</option>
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
              Drawn from 3 AM Pacific for each sport, in the window and look set here. <b>How often</b>: receipts are proof, not reach, so the content plan runs them twice a week (<b>Mon + Thu</b>); on the off days nothing is drawn. On a twice-weekly or weekly cadence, <b>Auto</b> covers every slate since the previous posting day (Monday: Thu–Sun, Thursday: Mon–Wed). Every day, <b>Auto</b> recaps yesterday and stretches to 2 or 3 days when one night is too thin to celebrate. Every recap opens with its best record line and puts the misses on slide 2. <b>Rotate</b> moves each sport through the colours so no two sports match on a day and the grid stays mixed. Each recap gets its own headline, a line on the day before, and a slide on where the highlighted teams stand. A sport switched <b>on</b> posts by itself at its time. Switched <b>off</b>, its recap waits in the queue for you.
            </p>
            <div className={styles.dailyHead} aria-hidden="true"><span>Sport</span><span>Time (PT)</span><span>How often</span><span>Window</span><span>Background</span><span>Text colour</span><span>Mascot</span><span>Status</span></div>
            {daily && <DailyRow label={ALL_LABEL} value={daily.all ?? {}} saved={settings.daily?.all} onChange={(v) => setDaily({ ...daily, all: v })} />}
            <p className={styles.dim}>
              <b>{ALL_LABEL}</b> is one receipts post for every league: each sport is graded by its own rules, the ones with a winning market share a deck, and the lead line is the single best record across them. While it is on, the per-sport recaps below are not drawn, so the feed gets one proof post a morning instead of two that split the same followers.
            </p>
            {daily && Object.entries(sports).map(([k, label]) => (
              <DailyRow key={k} label={label} value={daily[k] ?? {}} saved={settings.daily?.[k]} onChange={(v) => setDaily({ ...daily, [k]: v })} />
            ))}
            {xCheck}
            <div className={styles.actions}>
              {(dirtyDaily || dirtyX) && <span className={styles.warn}>Unsaved changes</span>}
              <button type="button" className={styles.primary} disabled={busy || !(dirtyDaily || dirtyX)} onClick={() => saveAuto(Object.entries(daily).filter(([k, v]) => v.enabled && (k === 'all' || !daily.all?.enabled)).map(([k]) => (k === 'all' ? ALL_LABEL : sports[k])), 'recaps')}>Save daily settings</button>
            </div>
          </section>
          {queue('Nothing waiting. The next recaps are drawn from 3 AM Pacific, or make one above.', 'Posted and skipped recaps. Posts made in Content Studio are listed there, under Instagram post history.')}
        </>
      )}

      {tab === 'board' && formats && (
        <>
          <section className={styles.panel}>
            <h2>Make today&apos;s Top 5</h2>
            <p className={styles.dim}>
              The daily hero post: today&apos;s highest-rated recommended picks across every sport on one ranked board, the Top Play first. Four slides: the cover (the No. 1 call, the rest of the list and last week&apos;s record), the full board with conviction and win chance, why No. 1 leads, and the closing slide. Only recommended picks on games that have not started make it, one a game, and no sport takes more than three places when two sports are playing. It needs at least 3 picks; with fewer there is no board.
            </p>
            <div className={styles.makeGrid}>
              <div className={styles.makeFields}><span /><span /></div>
              <StyleFields name="make-board" value={makeLook} onChange={setMakeLook} />
            </div>
            <div className={styles.actions}>
              <button type="button" className={styles.primary} disabled={busy} onClick={() => run({ action: 'make', kind: 'board', slateDate: today(), ...makeLook }, 'Ranking today\'s board and drawing the slides…')}>Make draft</button>
              <span className={styles.dim}>Built from the picks on the board right now. A game that starts within 45 minutes is left off.</span>
            </div>
          </section>
          <section className={styles.panel}>
            <h2>Automatic daily Top 5</h2>
            <p className={styles.dim}>Off until you turn it on. When on, the board is drawn about 10 minutes before this time, every day, from the picks that will not have started when it posts. On a day with only one or two recommended picks, the single top play (the &ldquo;Tonight&apos;s top play&rdquo; format) goes out in its place; with none, nothing posts and the reason is listed under History.</p>
            <AutoRow label="Every day" timed value={formats.board ?? { hour: 10, minute: 0 }} saved={settings.formats?.board} onChange={(v) => setFormats({ ...formats, board: v })} onText={(v) => `On: posts itself at ${clock(v.hour, v.minute)} PT`} />
            {xCheck}
            <div className={styles.actions}>
              {(dirtyFormat('board') || dirtyX) && <span className={styles.warn}>Unsaved changes</span>}
              <button type="button" className={styles.primary} disabled={busy || !(dirtyFormat('board') || dirtyX)} onClick={() => saveAuto(formats.board?.enabled ? ['the daily Top 5'] : [], 'posting')}>Save Top 5 settings</button>
            </div>
          </section>
          {queue('No Top 5 waiting. Make one above once today\'s picks are on the board.', 'Posted boards, and days when the board was too thin.')}
        </>
      )}

      {tab === 'preview' && formats && (
        <>
          <section className={styles.panel}>
            <h2>Make a game preview</h2>
            <p className={styles.dim}>
              One NFL game, broken down from the same data its game page shows. Seven slides: the cover (both teams and our calls on the spread and the total), our projection against the market, each team&apos;s record against the spread, unit grades with league ranks, position groups head to head, conditions and injuries, and the closing slide. A lean is labelled a lean on every slide and in the caption: it is tracked and graded, but it is not a recommended pick.
            </p>
            <div className={styles.makeGrid}>
              <div className={styles.makeFields}>
                <label>Game
                  <select value={previewGame} onChange={(e) => setPreviewGame(e.target.value)}>
                    <option value="">Today&apos;s marquee game</option>
                    {(previewGames ?? []).map((g) => <option key={g.gameId} value={g.gameId}>{g.label}</option>)}
                  </select>
                </label>
                <span />
              </div>
              <StyleFields name="make-preview" value={makeLook} onChange={setMakeLook} />
            </div>
            <div className={styles.actions}>
              <button type="button" className={styles.primary} disabled={busy} onClick={() => run({ action: 'make', kind: 'preview', slateDate: today(), gameId: previewGame || undefined, ...makeLook }, 'Reading the board and drawing the slides…')}>Make draft</button>
              <span className={styles.dim}>{previewGames === null ? 'Loading this week\'s games…' : 'A marquee game is one alone in its window: Thursday, Sunday and Monday night, or a Saturday or holiday game. Numbers are the board\'s as of now.'}</span>
            </div>
          </section>
          <section className={styles.panel}>
            <h2>Automatic previews</h2>
            <p className={styles.dim}>Off until you turn it on. When on, a day with a marquee NFL game gets that game&apos;s preview as the hero post, at The Top 5&apos;s time and in its place (one hero post a day). Every other day The Top 5 posts as usual. It needs the daily Top 5 to be on.</p>
            <div className={styles.autoRow}>
              <label className={styles.dailySport}><input type="checkbox" checked={Boolean(formats.preview?.enabled)} onChange={(e) => setFormats({ ...formats, preview: { enabled: e.target.checked } })} /> <b>Marquee NFL games</b></label>
              <span className={styles.dim}>{formats.board?.enabled ? `At ${clock(formats.board.hour, formats.board.minute)} PT, The Top 5's time` : 'The daily Top 5 is off, so nothing posts'}</span>
              <span className={settings.formats?.preview?.enabled ? styles.pillOn : styles.pillOff}>{settings.formats?.preview?.enabled ? 'On: replaces The Top 5 on game days' : 'Off: make drafts by hand'}</span>
            </div>
            {xCheck}
            <div className={styles.actions}>
              {(dirtyFormat('preview') || dirtyX) && <span className={styles.warn}>Unsaved changes</span>}
              <button type="button" className={styles.primary} disabled={busy || !(dirtyFormat('preview') || dirtyX)} onClick={() => saveAuto(formats.preview?.enabled ? ['marquee NFL games'] : [], 'game previews')}>Save preview settings</button>
            </div>
          </section>
          {queue('No game preview waiting. Make one above.', 'Posted game previews.')}
        </>
      )}

      {tab === 'tease' && formats && (
        <>
          <section className={styles.panel}>
            <h2>Make tonight&apos;s tease</h2>
            <p className={styles.dim}>
              Takes the highest-rated <b>recommended</b> pick on today&apos;s board that has not started (Top Play first) and announces that it is locked. It spells out our call (side and number) and our conviction, with our call on the game&apos;s other market beside it (a lean is labelled a lean), our win chance beside what the price implies, and the time and price it locked at. The caption opens with the call and ends with one follow ask and one question. Only a Top Play or a recommended pick can headline a tease, so some days there is nothing to make.
            </p>
            <div className={styles.makeGrid}>
              <div className={styles.makeFields}>{sportSelect}<span /></div>
              <StyleFields name="make-tease" value={makeLook} onChange={setMakeLook} />
            </div>
            <div className={styles.actions}>
              <button type="button" className={styles.primary} disabled={busy} onClick={() => run({ action: 'make', kind: 'tease', sport: makeOther.sport, slateDate: today(), ...makeLook }, 'Finding the top play and drawing the slides…')}>Make draft</button>
              <span className={styles.dim}>Instagram: 4 slides (the call, our read on spread and total, why it made the cut, where to find it). X: the same 4 slides and a tagged link to the board.</span>
            </div>
          </section>
          <section className={styles.panel}>
            <h2>Automatic evening tease</h2>
            <p className={styles.dim}>Off until you turn a sport on. When on, the tease is made at the sport&apos;s time and goes out within 10 minutes, in that day&apos;s rotating colour. If no recommended pick is left on the board, nothing posts and the reason is listed under History. Around 2 PM Pacific (5 PM Eastern) catches people before the evening games.</p>
            {Object.entries(sports).map(([k, label]) => (
              <AutoRow key={k} label={label} timed value={formats.tease[k]} saved={settings.formats?.tease?.[k]} onChange={(v) => setFormats({ ...formats, tease: { ...formats.tease, [k]: v } })} onText={(v) => `On: posts itself at ${clock(v.hour, v.minute)} PT`} />
            ))}
            {xCheck}
            <div className={styles.actions}>
              {(dirtyFormat('tease') || dirtyX) && <span className={styles.warn}>Unsaved changes</span>}
              <button type="button" className={styles.primary} disabled={busy || !(dirtyFormat('tease') || dirtyX)} onClick={() => saveAuto(Object.entries(formats.tease).filter(([, v]) => v.enabled).map(([k]) => sports[k]), 'evening teases')}>Save tease settings</button>
            </div>
          </section>
          {queue('No tease waiting. Make one above once today\'s picks are on the board.', 'Posted teases, and days when there was no recommended pick to tease.')}
        </>
      )}

      {tab === 'night' && formats && (
        <>
          <section className={styles.panel}>
            <h2>Make tonight&apos;s result</h2>
            <p className={styles.dim}>
              A short recap the same night, without waiting for the morning. Once every game with a pick is final, the slate is graded from the final scores and drawn as 4 slides. The rule is the same as Called It: only markets with a winning record are shown, so a losing night makes no post. The fuller morning recap still runs from the Called It tab; if you post both, they cover the same games.
            </p>
            <div className={styles.makeGrid}>
              <div className={styles.makeFields}>{sportSelect}<span /></div>
              <StyleFields name="make-night" value={makeLook} onChange={setMakeLook} />
            </div>
            <div className={styles.actions}>
              <button type="button" className={styles.primary} disabled={busy} onClick={() => run({ action: 'make', kind: 'night', sport: makeOther.sport, slateDate: tonight(), ...makeLook }, 'Checking the finals and drawing the slides…')}>Make draft</button>
              <span className={styles.dim}>Works once tonight&apos;s games are over. Before that it tells you which is still to finish.</span>
            </div>
          </section>
          <section className={styles.panel}>
            <h2>Automatic same-night result</h2>
            <p className={styles.dim}>Off until you turn a sport on. When on, the job checks from 5 PM Pacific and posts within about 10 minutes of the last game ending, in that day&apos;s rotating colour. On a late West Coast night that can be after 10 PM Pacific.</p>
            {Object.entries(sports).map(([k, label]) => (
              <AutoRow key={k} label={label} value={formats.night[k]} saved={settings.formats?.night?.[k]} onChange={(v) => setFormats({ ...formats, night: { ...formats.night, [k]: v } })} onText={() => 'On: posts itself after the last final'} />
            ))}
            {xCheck}
            <div className={styles.actions}>
              {(dirtyFormat('night') || dirtyX) && <span className={styles.warn}>Unsaved changes</span>}
              <button type="button" className={styles.primary} disabled={busy || !(dirtyFormat('night') || dirtyX)} onClick={() => saveAuto(Object.entries(formats.night).filter(([, v]) => v.enabled).map(([k]) => sports[k]), 'same-night results')}>Save result settings</button>
            </div>
          </section>
          {queue('No same-night result waiting. Make one above after tonight\'s last game.', 'Posted results, and nights with no winning market.')}
        </>
      )}

      {tab === 'explainer' && formats && (
        <>
          <section className={styles.panel}>
            <h2>Make an explainer</h2>
            <p className={styles.dim}>
              One idea about how the picks work, told plainly. Instagram gets a swipeable carousel (cover, one point a slide, a closing slide) with a caption built to be saved. X gets the same points as a thread, with the cover image on the first post and the link to the public record on the last. You can edit the caption and the thread on the draft.
            </p>
            <div className={styles.makeGrid}>
              <div className={styles.makeFields}>
                <label className={styles.field}>
                  <span className={styles.lbl}>Topic</span>
                  <select className={styles.input} value={makeOther.topic} onChange={(e) => setMakeOther({ ...makeOther, topic: e.target.value })}>
                    {Object.entries(topics).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                  </select>
                </label>
                <span />
              </div>
              <StyleFields name="make-explainer" value={makeLook} onChange={setMakeLook} />
            </div>
            <div className={styles.actions}>
              <button type="button" className={styles.primary} disabled={busy} onClick={() => run({ action: 'make', kind: 'explainer', topic: makeOther.topic, slateDate: today(), ...makeLook }, 'Drawing the slides…')}>Make draft</button>
              <span className={styles.dim}>A thread costs a little more on X: one post with a link plus a few cents for the others.</span>
            </div>
          </section>
          <section className={styles.panel}>
            <h2>Automatic weekly explainer</h2>
            <p className={styles.dim}>Off until you turn it on. When on, the next topic in the list goes out once a week at this time, then the list starts over.</p>
            <div className={styles.autoRow}>
              <label className={styles.dailySport}><input type="checkbox" checked={Boolean(formats.explainer.enabled)} onChange={(e) => setFormats({ ...formats, explainer: { ...formats.explainer, enabled: e.target.checked } })} /> <b>Weekly</b></label>
              <span className={styles.sendRow}>
                <select className={styles.input} aria-label="Day of the week" value={formats.explainer.weekday ?? 3} onChange={(e) => setFormats({ ...formats, explainer: { ...formats.explainer, weekday: Number(e.target.value) } })}>
                  {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
                </select>
                <TimeInput label="Explainer posting time" value={formats.explainer} onChange={(v) => setFormats({ ...formats, explainer: v })} />
              </span>
              <span className={settings.formats?.explainer?.enabled ? styles.pillOn : styles.pillOff}>
                {settings.formats?.explainer?.enabled ? `On: ${WEEKDAYS[settings.formats.explainer.weekday ?? 3]}s at ${clock(settings.formats.explainer.hour, settings.formats.explainer.minute)} PT` : 'Off: make drafts by hand'}
              </span>
            </div>
            {xCheck}
            <div className={styles.actions}>
              {(dirtyFormat('explainer') || dirtyX) && <span className={styles.warn}>Unsaved changes</span>}
              <button type="button" className={styles.primary} disabled={busy || !(dirtyFormat('explainer') || dirtyX)} onClick={() => saveAuto(formats.explainer.enabled ? ['the weekly explainer'] : [], 'posting')}>Save explainer settings</button>
            </div>
          </section>
          {queue('No explainer waiting. Make one above.', 'Posted explainers.')}
        </>
      )}

      {tab === 'beat_close' && formats && (
        <>
          <section className={styles.panel}>
            <h2>Make a Beat the Close recap</h2>
            <p className={styles.dim}>
              The week&apos;s recommended spreads and totals, every sport: the line we locked against the line the market closed at. Five slides: the count that beat the close, what that means in plain English, the best of the week, the ones that closed worse (always shown), and the record. No post when fewer than 6 picks closed or when more closed worse than better.
            </p>
            <div className={styles.makeGrid}>
              <div className={styles.makeFields}>
                <label className={styles.field}>
                  <span className={styles.lbl}>Last day of the week</span>
                  <input type="date" className={styles.input} value={makeOther.closeDate ?? yesterday()} onChange={(e) => setMakeOther({ ...makeOther, closeDate: e.target.value })} />
                </label>
                <span />
              </div>
              <StyleFields name="make-close" value={makeLook} onChange={setMakeLook} />
            </div>
            <div className={styles.actions}>
              <button type="button" className={styles.primary} disabled={busy} onClick={() => run({ action: 'make', kind: 'beat_close', slateDate: makeOther.closeDate ?? yesterday(), ...makeLook }, 'Measuring the week against the close and drawing the slides…')}>Make draft</button>
            </div>
          </section>
          <section className={styles.panel}>
            <h2>Automatic weekly recap</h2>
            <p className={styles.dim}>Off until you turn it on. When on, it covers the 7 days ending the day before, once a week at this time. A week that does not clear the bar makes no post, and the reason is listed under History.</p>
            <div className={styles.autoRow}>
              <label className={styles.dailySport}><input type="checkbox" checked={Boolean(formats.beat_close?.enabled)} onChange={(e) => setFormats({ ...formats, beat_close: { ...formats.beat_close, enabled: e.target.checked } })} /> <b>Weekly</b></label>
              <span className={styles.sendRow}>
                <select className={styles.input} aria-label="Day of the week" value={formats.beat_close?.weekday ?? 2} onChange={(e) => setFormats({ ...formats, beat_close: { ...formats.beat_close, weekday: Number(e.target.value) } })}>
                  {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
                </select>
                <TimeInput label="Beat the Close posting time" value={formats.beat_close ?? { hour: 10, minute: 0 }} onChange={(v) => setFormats({ ...formats, beat_close: v })} />
              </span>
              <span className={settings.formats?.beat_close?.enabled ? styles.pillOn : styles.pillOff}>
                {settings.formats?.beat_close?.enabled ? `On: ${WEEKDAYS[settings.formats.beat_close.weekday ?? 2]}s at ${clock(settings.formats.beat_close.hour, settings.formats.beat_close.minute)} PT` : 'Off: make drafts by hand'}
              </span>
            </div>
            {xCheck}
            <div className={styles.actions}>
              {(dirtyFormat('beat_close') || dirtyX) && <span className={styles.warn}>Unsaved changes</span>}
              <button type="button" className={styles.primary} disabled={busy || !(dirtyFormat('beat_close') || dirtyX)} onClick={() => saveAuto(formats.beat_close?.enabled ? ['the weekly Beat the Close'] : [], 'posting')}>Save Beat the Close settings</button>
            </div>
          </section>
          {queue('No Beat the Close recap waiting. Make one above.', 'Posted recaps, and weeks that did not clear the bar.')}
        </>
      )}

      {tab === 'scorecard' && <Scorecard />}
    </div>
  );
}
