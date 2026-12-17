/**
 * /dashboard/engine — Picks engine analytics (admin only, never linked publicly).
 *
 * Every graded NFL, NBA and college pick since the engines' cut-off, with
 * filters (sport, recommended or leans, window, market), summary tiles, a
 * running-units line, the signal scorecard with internal labels, a breakdown
 * by any dimension (click a row to drill into its picks), the pick log, and
 * the draft public report card, so the admin can decide what to expose.
 * API: /api/admin/picks/engine.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { isAdminUser } from '../config/admin';
import { getAuthHeaders } from '../lib/authHeaders';
import SocialNav from '../components/social/SocialNav';
import ReportCard from '../components/record/ReportCard';
import { recordText, unitsText } from '../features/picks/reportCard';
import { DIMENSIONS, MARKET_NAME, breakdown, filterRows, pickLog, summarize, unitsTrend } from '../features/picks/engineAnalytics';
import s from './PicksEngine.module.css';

const SPORTS = [['all', 'All sports'], ['nfl', 'NFL'], ['nba', 'NBA'], ['ncaam', 'College']];
const KINDS = [['rec', 'Recommended'], ['lean', 'Leans'], ['all', 'Both']];
const WINDOWS = [[null, 'Since Nov 22'], [30, 'Last 30 days'], [7, 'Last 7 days']];
const MARKETS = [['all', 'All markets'], ['Spread', 'Spreads'], ['Total', 'Totals'], ['Moneyline', 'Moneylines']];
const SPORT_TAG = { nfl: 'NFL', nba: 'NBA', ncaam: 'CBB' };

const pct = (x) => (x == null ? '—' : `${(x * 100).toFixed(1)}%`);
const signed = (x, d = 1) => (x == null ? '—' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(d)}`);
const tone = (u) => (u > 0 ? s.up : u < 0 ? s.down : '');
const day = (iso) => (iso ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${String(iso).slice(0, 10)}T12:00:00Z`)) : '');

function Chips({ options, value, onChange, label }) {
  return (
    <div className={s.chips} role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={String(v)} type="button" aria-pressed={value === v} className={`${s.chip} ${value === v ? s.chipOn : ''}`} onClick={() => onChange(v)}>{text}</button>
      ))}
    </div>
  );
}

function Tiles({ sum, breakEven }) {
  const c = sum.close;
  return (
    <div className={s.tiles}>
      <div className={s.tile}><span>Record</span><b>{recordText(sum.record)}</b><small>{sum.picks} graded</small></div>
      <div className={s.tile}><span>Units</span><b className={tone(sum.units)}>{unitsText(sum.units)}</b><small>ROI {sum.roi == null ? '—' : `${signed(sum.roi * 100)}%`}</small></div>
      <div className={s.tile}><span>Win rate</span><b className={sum.winRate == null ? '' : sum.winRate >= breakEven ? s.up : s.down}>{pct(sum.winRate)}</b><small>break-even {pct(breakEven)}</small></div>
      <div className={s.tile}><span>Beat the close</span><b>{c?.moved ? `${c.beat} of ${c.moved}` : '—'}</b><small>{c ? `avg ${signed(c.avgPoints, 2)} pts on ${c.picks}` : 'no closing lines'}</small></div>
    </div>
  );
}

function Trend({ points }) {
  if (points.length < 2) return null;
  const W = 640, H = 120, P = 6;
  const ys = points.map((p) => p.units);
  const lo = Math.min(0, ...ys), hi = Math.max(0, ...ys);
  const x = (i) => P + (i / (points.length - 1)) * (W - 2 * P);
  const y = (v) => (hi === lo ? H / 2 : P + ((hi - v) / (hi - lo)) * (H - 2 * P));
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.units).toFixed(1)}`).join(' ');
  const last = points[points.length - 1];
  return (
    <figure className={s.trend}>
      <figcaption>Running units, {day(points[0].date)} to {day(last.date)}: <b className={tone(last.units)}>{unitsText(last.units)}</b></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Running units ending at ${unitsText(last.units)}`}>
        <line x1={P} x2={W - P} y1={y(0)} y2={y(0)} className={s.zero} />
        <path d={d} className={last.units >= 0 ? s.lineUp : s.lineDown} />
      </svg>
    </figure>
  );
}

function Team({ t }) {
  return (
    <span className={s.team}>
      {t?.logo ? <img src={t.logo} alt="" width="18" height="18" loading="lazy" /> : <i className={s.noLogo} />}
      {t?.name || <span className={s.noName} title={t?.slug || ''}>{t?.slug ? `ESPN ${String(t.slug).replace(/^\D+/, '')}` : '?'}</span>}
    </span>
  );
}

function pickText(p) {
  const side = String(p.selection_side || '');
  if (p.market_type === 'total') return `${side === 'over' ? 'Over' : 'Under'} ${p.line_value ?? ''}`;
  const who = side === 'home' ? p.home?.name || 'Home' : side === 'away' ? p.away?.name || 'Away' : side;
  if (p.market_type === 'moneyline') return `${who} ML`;
  return `${who} ${p.line_value > 0 ? '+' : ''}${p.line_value ?? ''}`;
}

export default function PicksEngine() {
  const { user, loading } = useAuth();
  const admin = !loading && isAdminUser(user?.email);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sport, setSport] = useState('all');
  const [kind, setKind] = useState('rec');
  const [days, setDays] = useState(null);
  const [market, setMarket] = useState('all');
  const [dim, setDim] = useState('market');
  const [drill, setDrill] = useState(null);
  const [shown, setShown] = useState(25);

  const load = useCallback(async (fresh = false) => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/admin/picks/engine${fresh ? '?fresh=1' : ''}`, { headers: await getAuthHeaders() });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.ok) throw new Error(body.error || `HTTP ${res.status}`);
      setData(body);
    } catch (e) {
      setError(e.message || 'Could not load the picks engine data.');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!admin) return undefined;
    const t = setTimeout(() => { load(); }, 0);
    return () => clearTimeout(t);
  }, [admin, load]);

  const rows = useMemo(() => filterRows(data?.picks || [], { sport, kind, days, market }), [data, sport, kind, days, market]);
  const sum = useMemo(() => summarize(rows), [rows]);
  const trend = useMemo(() => unitsTrend(rows), [rows]);
  const groups = useMemo(() => breakdown(rows, dim), [rows, dim]);
  const dimDef = DIMENSIONS.find((d) => d.key === dim);
  const drilled = useMemo(() => (drill ? rows.filter((r) => DIMENSIONS.find((d) => d.key === drill.dim).of(r) === drill.key) : rows), [rows, drill]);
  const log = useMemo(() => pickLog(drilled, shown), [drilled, shown]);
  const signals = (data?.signals || []).filter((x) => sport === 'all' || x.sport === sport);
  const breakEven = data?.breakEven ?? 0.524;

  const reset = (fn) => (v) => { fn(v); setDrill(null); setShown(25); };
  const drillTo = (next) => { setDrill(next); setShown(25); };

  if (loading) return <div className={s.page}><p className={s.dim}>Loading…</p></div>;
  if (!admin) return <div className={s.page}><p className={s.dim}>This page is for the site admin.</p></div>;

  return (
    <div className={s.page}>
      <SocialNav />
      <header className={s.top}>
        <h1>Picks engine</h1>
        <p className={s.lede}>
          Private to you. Every graded NFL, NBA and college pick since Nov 22, one per game, market and side, at the price we took.
          Slice it any way below, then decide what belongs on a public page.
        </p>
        <div className={s.meta}>
          {data && <span className={s.dim}>{data.picks.length} graded picks · updated {new Date(data.generatedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</span>}
          <button type="button" className={s.btn} onClick={() => load(true)} disabled={busy}>{busy ? 'Loading…' : 'Refresh'}</button>
        </div>
      </header>

      {error && <p className={s.errBox} role="alert">{error}</p>}
      {!data && !error && <p className={s.dim}>Loading every graded pick…</p>}

      {data && (
        <>
          <section className={s.filters} aria-label="Filters">
            <Chips label="Sport" options={SPORTS} value={sport} onChange={reset(setSport)} />
            <Chips label="Picks" options={KINDS} value={kind} onChange={reset(setKind)} />
            <Chips label="Window" options={WINDOWS} value={days} onChange={reset(setDays)} />
            <Chips label="Market" options={MARKETS} value={market} onChange={reset(setMarket)} />
          </section>

          <Tiles sum={sum} breakEven={breakEven} />
          <Trend points={trend} />

          <section className={s.panel}>
            <h2>Signals</h2>
            <p className={s.dim}>Internal names, with the name a public page would use. A signal is benched when its last run falls under break-even; benched picks are still made and graded as leans.</p>
            <div className={s.scroll}>
              <table className={s.table}>
                <thead><tr><th>Signal</th><th>Public name</th><th>Record</th><th>Units</th><th>Last run</th><th>Close</th><th>Status</th></tr></thead>
                <tbody>
                  {signals.map((x) => (
                    <tr key={x.key}>
                      <td><span className={s.tag}>{SPORT_TAG[x.sport]}</span> {x.label}</td>
                      <td className={s.dimCell}>{x.publicName}</td>
                      <td>{recordText(x.record)} <small>{pct(x.winRate)}</small></td>
                      <td className={tone(x.units)}>{unitsText(x.units)}</td>
                      <td>{x.last?.n ? <>{x.last.won}-{x.last.lost} <small>{pct(x.last.winRate)} of {x.last.n}/{x.window}</small></> : '—'}</td>
                      <td>{x.clv ? <>{signed(x.clv.points, 2)} <small>on {x.clv.picks}</small></> : '—'}</td>
                      <td><em className={x.probation ? s.benched : s.active}>{x.probation ? 'Benched' : 'Active'}</em>{x.shadow > 0 && <small> {x.shadow} as leans</small>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className={s.panel}>
            <h2>Breakdown</h2>
            <Chips label="Break down by" options={DIMENSIONS.map((d) => [d.key, d.label])} value={dim} onChange={reset(setDim)} />
            <p className={s.dim}>Click a row to see its picks in the log below.</p>
            <div className={s.scroll}>
              <table className={s.table}>
                <thead><tr><th>{dimDef.label}</th><th>Record</th><th>Win rate</th><th>Units</th><th>ROI</th><th>Beat the close</th></tr></thead>
                <tbody>
                  {groups.map((g) => {
                    const on = drill?.dim === dim && drill?.key === g.key;
                    return (
                      <tr key={g.key} className={`${s.click} ${on ? s.rowOn : ''}`} onClick={() => drillTo(on ? null : { dim, key: g.key })} tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') drillTo(on ? null : { dim, key: g.key }); }} aria-selected={on}>
                        <td>{dim === 'week' ? `Week of ${day(g.key)}` : g.key}</td>
                        <td>{recordText(g.record)}</td>
                        <td>
                          <span className={s.rate}>
                            <span className={s.bar}><i style={{ width: `${Math.round((g.winRate ?? 0) * 100)}%` }} className={g.winRate >= breakEven ? s.barUp : s.barDown} /><b style={{ left: `${breakEven * 100}%` }} /></span>
                            {pct(g.winRate)}
                          </span>
                        </td>
                        <td className={tone(g.units)}>{unitsText(g.units)}</td>
                        <td className={tone(g.roi)}>{g.roi == null ? '—' : `${signed(g.roi * 100)}%`}</td>
                        <td>{g.close?.moved ? `${g.close.beat} of ${g.close.moved}` : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className={s.panel}>
            <h2>Pick log</h2>
            <p className={s.dim}>
              {drill ? <>Showing {drilled.length} picks where {DIMENSIONS.find((d) => d.key === drill.dim).label.toLowerCase()} is <b>{drill.dim === 'week' ? `week of ${day(drill.key)}` : drill.key}</b>. <button type="button" className={s.linkBtn} onClick={() => drillTo(null)}>Clear</button></> : <>{rows.length} picks in this filter, newest first.</>}
            </p>
            <div className={s.scroll}>
              <table className={`${s.table} ${s.log}`}>
                <thead><tr><th>Date</th><th>Game</th><th>Pick</th><th>Price</th><th>Book</th><th>Tier</th><th>Close</th><th>Result</th></tr></thead>
                <tbody>
                  {log.map((p) => (
                    <tr key={p.id}>
                      <td>{day(p.slate_date)} <span className={s.tag}>{SPORT_TAG[p.sport]}</span></td>
                      <td className={s.game}><Team t={p.away} /> <span className={s.at}>at</span> <Team t={p.home} /></td>
                      <td>{pickText(p)} <small>{MARKET_NAME[p.market_type] || p.market_type}</small></td>
                      <td>{p.price_american == null ? '—' : `${p.price_american > 0 ? '+' : ''}${p.price_american}`}</td>
                      <td className={s.dimCell}>{p.book || '—'}</td>
                      <td>{p.tier?.startsWith('tier') ? p.tier.replace('tier', 'T') : 'Lean'}</td>
                      <td>{p.closing_line == null ? '—' : <>{p.closing_line} <small className={tone(p.clv_points)}>{p.clv_points == null ? '' : signed(p.clv_points)}</small></>}</td>
                      <td><em className={p.status === 'won' ? s.won : p.status === 'lost' ? s.lost : s.push}>{p.status}</em> <small className={tone(p.units)}>{unitsText(p.units)}</small></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {drilled.length > log.length && (
              <div className={s.more}>
                <button type="button" className={s.btn} onClick={() => setShown((n) => n + 50)}>Show 50 more</button>
                <span className={s.dim}>{log.length} of {drilled.length}</span>
              </div>
            )}
          </section>

          <section className={`${s.panel} ${s.draft}`}>
            <p className={s.draftTag}>Draft · not on the site</p>
            <p className={s.dim}>What a public report card would show today, with public signal names and no method details. It ignores the filters above.</p>
            <ReportCard card={data.publicCard} />
          </section>
        </>
      )}
    </div>
  );
}
