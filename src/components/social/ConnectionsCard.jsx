/**
 * Instagram + X connection status, shown at the top of both social pages
 * (Content Studio at /dashboard and the Social queue at /dashboard/social).
 *
 * Instagram is checked live on load, every 5 minutes while the tab is open,
 * and on "Check again". X is read from what the app stored (the weekly token
 * renewal keeps it fresh); "Test X" asks X live. Each side also says when the
 * app last posted there and why its last attempt failed, sorted by cause, so
 * a day with nothing to post is not mistaken for a broken login.
 * API: GET /api/social/engine?view=connections, POST x_connect / x_test / x_disconnect.
 */
import { useCallback, useEffect, useState } from 'react';
import { getAuthHeaders } from '../../lib/authHeaders';
import { failureCause } from '../../lib/socialFailure';
import styles from './ConnectionsCard.module.css';

const TZ = 'America/Los_Angeles';
const REFRESH_MS = 5 * 60_000;

async function call(method, body, query = '') {
  const res = await fetch(`/api/social/engine${query}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function when(iso) {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const mins = Math.round((Date.now() - t) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hr ago`;
  return new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric', year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }).format(new Date(t));
}

function permalinkOf(row) {
  if (!row) return null;
  if (row.ig_permalink) return row.ig_permalink;
  try {
    const d = typeof row.status_detail === 'string' ? JSON.parse(row.status_detail) : row.status_detail;
    return d?.permalink ?? null;
  } catch {
    return null;
  }
}

function Dot({ tone }) {
  return <span className={`${styles.dot} ${styles[`dot_${tone}`]}`} aria-hidden="true" />;
}

function Row({ label, children }) {
  return (
    <div className={styles.row}>
      <span className={styles.rowLabel}>{label}</span>
      <span className={styles.rowValue}>{children}</span>
    </div>
  );
}

function LastFailed({ row, destination, sentAt }) {
  if (!row) return <Row label="Last failed try">None</Row>;
  const c = failureCause(row, destination);
  const at = destination === 'x' ? row.x_posted_at || row.updated_at || row.created_at : row.updated_at || row.created_at;
  // A post that went through after this failure means the problem is behind us.
  const fixed = sentAt && Date.parse(sentAt) > Date.parse(at);
  return (
    <Row label="Last failed try">
      <span className={fixed ? styles.small : ''}>{when(at)} · {row.title}</span>
      {fixed
        ? <span className={styles.small}>Fixed since: a later post went through ({c.label.toLowerCase()} at the time).</span>
        : <>
          <span className={`${styles.cause} ${styles[`cause_${c.cause}`]}`}>{c.label}</span>
          {c.summary && <span className={styles.small}>{c.summary}</span>}
          {c.hint && <span className={styles.small}>{c.hint}</span>}
        </>}
    </Row>
  );
}

function instagramTone(ig) {
  if (!ig) return 'idle';
  if (!ig.connected) return 'bad';
  if (ig.daysLeft != null && ig.daysLeft < 10) return 'warn';
  return 'ok';
}

function xState(x) {
  if (!x.configured) return { tone: 'idle', headline: 'Not set up', short: 'not set up', step: 'keys' };
  if (x.sealKey && x.sealKey !== 'ok') return { tone: 'idle', headline: 'Not set up', short: 'setup unfinished', step: 'seal' };
  if (!x.connected) return { tone: 'idle', headline: 'Ready to connect', short: 'ready to connect', step: 'connect' };
  if (x.locked) return { tone: 'bad', headline: 'Sign in again: the saved X sign-in no longer opens', short: 'needs sign-in again', step: 'connect', locked: true };
  if (x.balance != null && x.balance < 0.2) return { tone: 'bad', headline: `Connected as @${x.username}, but out of credit`, short: 'out of credit', step: 'done' };
  if (x.balance != null && x.balance < 2) return { tone: 'warn', headline: `Connected as @${x.username}`, short: `working (@${x.username}), credit low`, step: 'done' };
  return { tone: 'ok', headline: `Connected as @${x.username}`, short: `working (@${x.username})`, step: 'done' };
}

export default function ConnectionsCard({ id = 'connections', startOpen = true }) {
  const [open, setOpen] = useState(startOpen);
  const [report, setReport] = useState(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [xTest, setXTest] = useState(null);
  const [busy, setBusy] = useState(false);

  const check = useCallback(async () => {
    setChecking(true);
    try {
      const r = await call('GET', null, '?view=connections');
      setReport(r);
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    check();
    const t = setInterval(() => { if (document.visibilityState === 'visible') check(); }, REFRESH_MS);
    return () => clearInterval(t);
  }, [check]);

  const act = async (body) => {
    setBusy(true);
    setError('');
    try {
      const r = await call('POST', body);
      if (r.url) { window.location.href = r.url; return; }
      if (r.test) setXTest({ ...r.test, at: new Date().toISOString() });
      await check();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const ig = report?.instagram;
  const x = report?.x;
  const igTone = instagramTone(ig);
  const xs = x ? xState(x) : null;
  const igLatest = ig?.latest;
  const igSentLink = permalinkOf(ig?.lastSent);
  const problem = igTone === 'bad' || xs?.tone === 'bad';
  const showDetails = open || problem;

  return (
    <section className={styles.card} id={id} aria-labelledby={`${id}-title`}>
      <header className={styles.head}>
        <div>
          <h2 id={`${id}-title`} className={styles.title}>Connections</h2>
          <p className={styles.sub}>Where posts go, and whether each account is working right now.</p>
        </div>
        {report && !showDetails && (
          <div className={styles.summary}>
            <span><Dot tone={igTone} /> Instagram: {ig.connected ? `working (@${ig.username})` : 'not working'}</span>
            <span><Dot tone={xs.tone} /> X: {xs.short}</span>
          </div>
        )}
        <div className={styles.headRight}>
          <span className={styles.small} aria-live="polite">
            {checking ? 'Checking…' : report ? `Checked ${when(report.checkedAt)}` : ''}
          </span>
          <button type="button" className={styles.btn} onClick={check} disabled={checking}>Check again</button>
          {!problem && (
            <button type="button" className={styles.btn} aria-expanded={showDetails} aria-controls={`${id}-body`} onClick={() => setOpen((o) => !o)}>
              {showDetails ? 'Hide details' : 'Details'}
            </button>
          )}
        </div>
      </header>

      {error && <p className={styles.error} role="alert">{error}</p>}
      {!report && !error && <p className={styles.small}>Checking Instagram and X…</p>}

      {report && showDetails && (
        <div className={styles.grid} id={`${id}-body`}>
          {/* ── Instagram ── */}
          <div className={`${styles.dest} ${styles[`dest_${igTone}`]}`}>
            <div className={styles.destHead}>
              <Dot tone={igTone} />
              <strong>Instagram</strong>
              <span className={styles.state}>
                {ig.connected ? `Working · @${ig.username}` : 'Not working'}
              </span>
            </div>
            {!ig.connected && (
              <p className={styles.problem}>
                {ig.problem} Posting to Instagram will fail until this is fixed: put a new long-lived token in INSTAGRAM_ACCESS_TOKEN in Vercel, then redeploy.
              </p>
            )}
            {ig.connected && (
              <Row label="Login">
                {ig.daysLeft != null ? `Token renews itself weekly · ${ig.daysLeft} days left` : 'Token accepted (expiry shows after the first weekly renewal)'}
              </Row>
            )}
            {ig.connected && (
              <Row label="Newest post on the account">
                {igLatest ? <>{when(igLatest.at)}{igLatest.permalink && <> · <a href={igLatest.permalink} target="_blank" rel="noreferrer">open ↗</a></>}</> : 'None found'}
                <span className={styles.small}>Includes posts made in the Instagram app.</span>
              </Row>
            )}
            <Row label="Last post sent by this site">
              {ig.lastSent ? <>{when(ig.lastSent.posted_at || ig.lastSent.created_at)} · {ig.lastSent.title}{igSentLink && <> · <a href={igSentLink} target="_blank" rel="noreferrer">open ↗</a></>}</> : 'None yet'}
            </Row>
            <LastFailed row={ig.lastFailed} destination="instagram" sentAt={ig.lastSent?.posted_at || ig.lastSent?.created_at} />
          </div>

          {/* ── X ── */}
          <div className={`${styles.dest} ${styles[`dest_${xs.tone}`]}`}>
            <div className={styles.destHead}>
              <Dot tone={xs.tone} />
              <strong>X</strong>
              <span className={styles.state}>{xs.headline}</span>
            </div>
            {xs.step !== 'done' && (
              <ol className={styles.steps}>
                <li className={x.configured ? styles.stepDone : styles.stepTodo}>
                  {x.configured ? 'App keys are in Vercel.' : 'Add X_CLIENT_ID and X_CLIENT_SECRET in Vercel (Production), then redeploy.'}
                </li>
                <li className={x.sealKey === 'ok' ? styles.stepDone : x.configured ? styles.stepTodo : styles.stepLater}>
                  {x.sealKey === 'ok' && 'Token lock key (SOCIAL_SEAL_KEY) is set.'}
                  {x.sealKey === 'missing' && 'SOCIAL_SEAL_KEY is not reaching the site. Check it is set for Production, then redeploy.'}
                  {x.sealKey === 'short' && 'SOCIAL_SEAL_KEY is set but too short. Use at least 16 characters (32 random characters is best), save, then redeploy.'}
                </li>
                <li className={xs.step === 'connect' ? styles.stepTodo : styles.stepLater}>
                  {xs.locked
                    ? 'SOCIAL_SEAL_KEY changed after X was connected, so the saved sign-in can no longer be opened. Nothing goes to X until you sign in again.'
                    : 'Sign in to the Maximus X account.'}{' '}
                  {xs.step === 'connect' && <button type="button" className={styles.primary} disabled={busy} onClick={() => act({ action: 'x_connect' })}>Connect with X</button>}
                </li>
              </ol>
            )}
            {xs.step === 'done' && (
              <>
                <Row label="Login">
                  {x.refreshedAt ? `Renewed ${when(x.refreshedAt)} (renews itself weekly)` : 'Connected'}
                </Row>
                <Row label="Credit">
                  {x.balance != null ? <span className={x.balance < 2 ? styles.warnText : ''}>${x.balance.toFixed(2)} · about $0.20 a post</span> : 'Unknown until the first test or post'}
                </Row>
                <Row label="Last post sent by this site">
                  {x.lastSent ? <>{when(x.lastSent.x_posted_at)} · {x.lastSent.title}</> : 'None yet'}
                </Row>
                <LastFailed row={x.lastFailed} destination="x" sentAt={x.lastSent?.x_posted_at} />
                {xTest && (
                  <p className={xTest.ok ? styles.okText : styles.error} role="status">
                    {xTest.ok ? `Live test passed ${when(xTest.at)}: X answered as @${xTest.username}.` : `Live test failed: ${xTest.problem}`}
                  </p>
                )}
                <div className={styles.actions}>
                  <button type="button" className={styles.btn} disabled={busy} onClick={() => act({ action: 'x_test' })}>Test X</button>
                  <button type="button" className={styles.linkBtn} disabled={busy} onClick={() => window.confirm('Disconnect X? Nothing will post to X until you connect again.') && act({ action: 'x_disconnect' })}>Disconnect</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
