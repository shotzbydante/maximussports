/**
 * Roster talent for the team page and the game matchup page.
 *
 * Team page: a snapshot near the top (ranks and a strip of position
 * groups), the week's unit matchups beside the game, and lower down
 * every group with its starters and ratings. Game page: unit against
 * unit with the players behind each grade.
 * Context only: none of it moves a fair price.
 */

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import NflLogo from './NflLogo';
import s from './nfl.module.css';
import t from './talent.module.css';
import { fetchNflGameTalent } from '../../api/nfl';
import {
  ordinal, unitPlayers, OFFENSE_GROUPS, DEFENSE_GROUPS, OFFENSE_UNITS,
} from '../../features/nfl/talent/talentView';

const UNIT_KEY = {
  quarterback: 'QB', 'pass protection': 'Pass protection', receivers: 'Receivers', 'run game': 'Run game',
  'pass defense': 'Pass defense', 'pass rush': 'Pass rush', coverage: 'Coverage', 'run defense': 'Run defense',
};
const TIER_CLASS = { Elite: 'tierElite', Good: 'tierGood', Average: 'tierAverage', 'Below average': 'tierBelow' };
const cap = (v) => (v ? v.charAt(0).toUpperCase() + v.slice(1) : '');
const fmt = (v) => (typeof v === 'number' ? (Number.isInteger(v) ? `${v}` : v.toFixed(1)) : '—');
const signed = (v) => (typeof v === 'number' ? `${v > 0 ? '+' : ''}${v.toFixed(1)}` : '—');
const tone = (rank, of = 32) => (rank == null ? '' : rank <= 10 ? t.strong : rank > of - 10 ? t.weak : '');

function Method({ data }) {
  const w = data.weights || {};
  const pct = (v) => `${Math.round((v || 0) * 100)}%`;
  return (
    <p className={s.footnote}>
      Maximus score blends a player&rsquo;s Madden overall ({pct(w.madden)}), his rank on PFF&rsquo;s position list ({pct(w.pff)})
      {' '}and 2026 production ({pct(w.production)}), using the parts he has. A group grade averages the starters counted there.
      {data.week ? ` Week ${data.week} snapshot.` : ''} {data.note}
    </p>
  );
}

/** Grade on a 60 to 100 track, with a tick at the league average. */
function GradeBar({ grade, average, rank }) {
  const at = (v) => `${Math.max(0, Math.min(100, ((v - 60) / 40) * 100))}%`;
  return (
    <span className={t.bar} aria-hidden>
      <span className={`${t.barFill} ${tone(rank)}`} style={{ width: typeof grade === 'number' ? at(grade) : 0 }} />
      {typeof average === 'number' && <span className={t.barTick} style={{ left: at(average) }} />}
    </span>
  );
}

function Tier({ tier }) {
  return tier ? <span className={`${t.tier} ${t[TIER_CLASS[tier]] || ''}`}>{tier}</span> : null;
}

function PlayersTable({ players, title }) {
  if (!players.length) return null;
  return (
    <div className={`${s.card} ${s.cardFlush}`}>
      <div className={t.tableTitle}>{title}</div>
      <div className={s.tableWrap}>
        <table className={`${s.table} ${s.tableCompact}`}>
          <thead>
            <tr>
              <th>Player</th>
              <th>Pos</th>
              <th className={s.right}>Madden</th>
              <th className={`${s.right} ${s.hideSm}`}>PFF rank</th>
              <th className={`${s.right} ${s.hideSm}`}>Production</th>
              <th className={s.right}>Maximus</th>
              <th className={`${s.right} ${s.hideSm}`}>Pos. rank</th>
              <th className={s.right}>Tier</th>
            </tr>
          </thead>
          <tbody>
            {players.map((p) => (
              <tr key={`${p.group}-${p.name}`}>
                <td className={s.cellStrong}>
                  {p.name}{p.xFactor && <span className={t.xf} title="Madden X-Factor">X</span>}
                </td>
                <td>{p.pos}</td>
                <td className={`${s.right} ${s.num}`}>{fmt(p.madden)}</td>
                <td className={`${s.right} ${s.num} ${s.hideSm}`}>{p.pffRank != null ? `#${p.pffRank}` : '—'}</td>
                <td className={`${s.right} ${s.num} ${s.hideSm}`}>{fmt(p.production)}</td>
                <td className={`${s.right} ${s.num} ${s.cellStrong}`}>{fmt(p.score)}</td>
                <td className={`${s.right} ${s.num} ${s.hideSm}`}>{p.groupRank != null ? `${p.group} ${p.groupRank}` : '—'}</td>
                <td className={s.right}><Tier tier={p.tier} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** One unit against the unit across from it, with the edge drawn from the middle. */
function EdgeRow({ m, teams, showPlayers }) {
  const off = teams[m.offenseTeam];
  const def = teams[m.defenseTeam];
  const width = `${Math.min(50, (Math.abs(m.edge) / 20) * 50)}%`;
  const toOffense = m.edge > 0;
  const names = (team, unit) => unitPlayers(team, UNIT_KEY[unit]).slice(0, 3).map((p) => `${p.name} ${fmt(p.score)}`).join(' · ');
  return (
    <div className={t.edge}>
      <div className={t.edgeSide}>
        <NflLogo slug={off?.slug} size={22} />
        <span>
          <span className={t.edgeUnit}>{cap(m.offense)}</span>
          <span className={`${t.edgeGrade} ${s.num}`}>{fmt(m.offenseGrade)}</span>
          {showPlayers && off && <span className={t.edgeNames}>{names(off, m.offense)}</span>}
        </span>
      </div>
      <div className={t.edgeMid}>
        <span className={t.edgeTrack} aria-hidden>
          {m.size !== 'even' && (
            <span
              className={`${t.edgeFill} ${toOffense ? t.edgeToOffense : t.edgeToDefense}`}
              style={toOffense ? { right: '50%', width } : { left: '50%', width }}
            />
          )}
        </span>
        <span className={`${t.chip} ${m.size === 'big' ? t.chipBig : m.size === 'edge' ? t.chipEdge : ''}`}>
          {m.size === 'even' ? 'Even' : `${m.favours} ${signed(Math.abs(m.edge))}`}
        </span>
      </div>
      <div className={`${t.edgeSide} ${t.edgeSideRight}`}>
        <span>
          <span className={t.edgeUnit}>{cap(m.defense)}</span>
          <span className={`${t.edgeGrade} ${s.num}`}>{fmt(m.defenseGrade)}</span>
          {showPlayers && def && <span className={t.edgeNames}>{names(def, m.defense)}</span>}
        </span>
        <NflLogo slug={def?.slug} size={22} />
      </div>
    </div>
  );
}

/** Each team's four offense-side matchups, in a fixed order. */
function matchupSides(data) {
  const order = OFFENSE_UNITS.map((u) => Object.keys(UNIT_KEY).find((k) => UNIT_KEY[k] === u));
  return data.teams.map((x) => ({
    team: x,
    rows: data.matchup.matchups
      .filter((m) => m.offenseTeam === x.abbrev)
      .sort((p, q) => order.indexOf(p.offense) - order.indexOf(q.offense)),
  }));
}

function Matchups({ data, showPlayers = false }) {
  if (!data.matchup) return null;
  const teams = Object.fromEntries(data.teams.map((x) => [x.abbrev, x]));
  return (
    <div className={t.matchGrid}>
      {matchupSides(data).map(({ team: x, rows }) => (
        <div key={x.abbrev} className={s.card}>
          <div className={t.matchHead}>
            <NflLogo slug={x.slug} size={22} />
            <span>When {x.nickname} have the ball</span>
          </div>
          {rows.map((m) => <EdgeRow key={m.offense} m={m} teams={teams} showPlayers={showPlayers} />)}
        </div>
      ))}
    </div>
  );
}

function leanLine(data) {
  const { matchup, teams } = data;
  if (!matchup) return '';
  const name = (code) => teams.find((x) => x.abbrev === code)?.nickname || code;
  const top = matchup.matchups[0];
  const biggest = top && top.size !== 'even'
    ? ` The biggest gap: ${name(top.favours)} ${top.favours === top.offenseTeam ? top.offense : top.defense}, by ${Math.abs(top.edge).toFixed(1)}.`
    : '';
  if (!matchup.leansTo) return `Roster talent is close to even across the eight unit matchups.${biggest}`;
  return `Roster talent leans to the ${name(matchup.leansTo)} by ${Math.abs(matchup.netHome).toFixed(1)} points across the eight unit matchups.${biggest}`;
}

function GroupCell({ row }) {
  return (
    <span className={`${t.cell} ${row.rank <= 10 ? t.cellStrong : row.rank > 22 ? t.cellWeak : ''}`} title={`${row.label}: ${fmt(row.grade)}, ${ordinal(row.rank)} of 32`}>
      <span className={t.cellLabel}>{row.group}</span>
      <span className={t.cellRank}>{ordinal(row.rank)}</span>
    </span>
  );
}

/** Top of the team page: where the roster ranks and where it is strong or thin, at a glance. */
export function TalentSnapshot({ me, name, teamCount = 32 }) {
  const side = (groups) => me.groups.filter((r) => groups.includes(r.group));
  return (
    <section className={`${s.card} ${t.snap}`}>
      <div className={t.snapHead}>
        <h2 className={s.sectionTitle}>Roster talent</h2>
        <a href="#roster-talent" className={t.snapLink}>Starters and ratings</a>
      </div>
      <div className={t.snapNums}>
        {[['Overall', me.overall], ['Offense', me.offense], ['Defense', me.defense]].map(([label, v]) => (
          <div key={label} className={t.snapNum}>
            <span className={`${t.snapRank} ${tone(v.rank)}`}>{ordinal(v.rank)}</span>
            <span className={t.snapLabel}>{label} · {fmt(v.grade)}</span>
          </div>
        ))}
      </div>
      <div className={t.strips}>
        <div>
          <span className={t.stripLabel}>Offense</span>
          <div className={t.strip}>{side(OFFENSE_GROUPS).map((r) => <GroupCell key={r.group} row={r} />)}</div>
        </div>
        <div>
          <span className={t.stripLabel}>Defense</span>
          <div className={t.strip}>{side(DEFENSE_GROUPS).map((r) => <GroupCell key={r.group} row={r} />)}</div>
        </div>
      </div>
      <p className={t.snapText}>
        {name} are strongest at {me.strengths.map((r) => r.label.toLowerCase()).join(', ')} and thinnest at {me.weaknesses.map((r) => r.label.toLowerCase()).join(', ')}.
      </p>
      <p className={s.footnote}>Position-group rank of {teamCount}. Blue is top ten, orange is bottom ten.</p>
    </section>
  );
}

const TOP_EDGES = 3;

/**
 * Beside this week's game: the eight unit matchups in one card. On a phone
 * it opens on the three biggest edges, and the full eight are a tap away.
 */
export function WeekTalent({ week, matchupPath }) {
  const [all, setAll] = useState(false);
  const teams = Object.fromEntries(week.teams.map((x) => [x.abbrev, x]));
  const biggest = [...(week.matchup?.matchups || [])]
    .sort((p, q) => Math.abs(q.edge) - Math.abs(p.edge))
    .slice(0, TOP_EDGES);
  return (
    <div className={`${s.card} ${t.weekCard}`}>
      <div className={t.snapHead}>
        <h3 className={t.subTitle}>Talent matchup</h3>
        {matchupPath && <Link to={matchupPath} className={t.snapLink}>Full matchup</Link>}
      </div>
      <p className={t.sentence}>{leanLine(week)}</p>
      {!all && biggest.length > 0 && (
        <div className={t.onlyXs}>
          <div className={t.matchHead}><span>Biggest edges</span></div>
          {biggest.map((m) => <EdgeRow key={`${m.offenseTeam}-${m.offense}`} m={m} teams={teams} />)}
        </div>
      )}
      {matchupSides(week).map(({ team: x, rows }) => (
        <div key={x.abbrev} className={all ? undefined : t.hideXsBlock}>
          <div className={t.matchHead}>
            <NflLogo slug={x.slug} size={20} />
            <span>When {x.nickname} have the ball</span>
          </div>
          {rows.map((m) => <EdgeRow key={m.offense} m={m} teams={teams} />)}
        </div>
      ))}
      {biggest.length > 0 && (
        <button type="button" className={`${t.moreBtn} ${t.onlyXs}`} onClick={() => setAll((v) => !v)} aria-expanded={all}>
          {all ? 'Show the biggest edges' : 'All eight unit matchups'}
        </button>
      )}
    </div>
  );
}

function PlayerRow({ p }) {
  return (
    <div className={t.player}>
      <span className={t.playerName}>
        {p.name}{p.xFactor && <span className={t.xf} title="Madden X-Factor">X</span>}
        <span className={t.playerPos}>{p.pos}</span>
      </span>
      <span className={s.num}>{fmt(p.madden)}</span>
      <span className={`${s.num} ${t.hideXs}`}>{p.pffRank != null ? `#${p.pffRank}` : '—'}</span>
      <span className={`${s.num} ${t.hideXs}`}>{fmt(p.production)}</span>
      <span><span className={`${t.scorePill} ${t[TIER_CLASS[p.tier]] || ''} ${s.num}`} title={p.tier || undefined}>{fmt(p.score)}</span></span>
    </div>
  );
}

/** Lower on the team page: every position group with its grade, rank and the starters behind it. */
export function RosterTalent({ me, data }) {
  const sides = [['Offense', OFFENSE_GROUPS, me.offense], ['Defense', DEFENSE_GROUPS, me.defense]];
  // A phone shows one side at a time; a wide screen shows both.
  const [side, setSide] = useState('Offense');
  return (
    <section id="roster-talent" className={`${s.section} ${t.anchor}`}>
      <div className={s.sectionHead}>
        <h2 className={s.sectionTitle}>Starters and ratings</h2>
        <span className={s.sectionSub}>Each position group&rsquo;s grade, league rank and the players behind it</span>
      </div>
      <div className={`${t.sideToggle} ${t.onlyXs}`} role="group" aria-label="Side of the ball">
        {sides.map(([title]) => (
          <button key={title} type="button" className={`${t.sideBtn} ${side === title ? t.sideOn : ''}`} aria-pressed={side === title} onClick={() => setSide(title)}>
            {title}
          </button>
        ))}
      </div>
      <div className={t.depthGrid}>
        {sides.map(([title, groups, v]) => (
          <div key={title} className={`${s.card} ${s.cardFlush} ${side === title ? '' : t.hideXsBlock}`}>
            <div className={t.depthHead}>
              <span>{title}</span>
              <span className={tone(v.rank)}>{fmt(v.grade)} · {ordinal(v.rank)} of {data.teamCount}</span>
            </div>
            <div className={`${t.player} ${t.playerCols}`}>
              <span>Player</span><span>Madden</span><span className={t.hideXs}>PFF</span><span className={t.hideXs}>Prod.</span><span>Maximus</span>
            </div>
            {groups.map((g) => {
              const row = me.groups.find((r) => r.group === g);
              const players = me.players.filter((p) => p.group === g);
              if (!row) return null;
              return (
                <div key={g} className={t.group}>
                  <div className={t.groupHead}>
                    <span className={t.groupLabel}>{row.label}</span>
                    <GradeBar grade={row.grade} average={row.average} rank={row.rank} />
                    <span className={`${t.groupGrade} ${s.num}`}>{fmt(row.grade)}</span>
                    <span className={`${t.tileRank} ${tone(row.rank)}`}>{ordinal(row.rank)}</span>
                  </div>
                  {players.map((p) => <PlayerRow key={p.name} p={p} />)}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p className={s.footnote}>
        Madden is the overall rating. PFF is the rank on its position list. Prod. is a 60 to 99 score from 2026 production. The Maximus score is shaded by tier: 90 and up elite, 80 and up good, under 70 below average. Each bar shows the group grade against the league average (the tick).
      </p>
      <Method data={data} />
    </section>
  );
}

/** Game page: unit edges with the players behind them, groups side by side, both starting groups. */
export function MatchupTalent({ away, home }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    let cancelled = false;
    fetchNflGameTalent({ away, home }).then((d) => { if (!cancelled) setData(d); });
    return () => { cancelled = true; };
  }, [away, home]);

  if (data === null) return <div className={s.skeleton} />;
  if (!data.available || data.teams.length < 2) return <div className={s.empty}>Roster talent is unavailable for this game.</div>;
  const [a, h] = data.teams;
  const pairs = a.groups.map((row, i) => ({ away: row, home: h.groups[i] }));

  return (
    <>
      <section className={s.section}>
        <div className={s.sectionHead}>
          <h2 className={s.sectionTitle}>Talent matchup</h2>
          <span className={s.sectionSub}>Unit against unit, with the starters behind each grade</span>
        </div>
        <div className={s.stats}>
          {[a, h].map((x) => (
            <div key={x.abbrev} className={s.stat}>
              <span className={s.statLabel}>{x.nickname} talent</span>
              <span className={s.statValue}>{fmt(x.overall.grade)}</span>
              <span className={`${s.statSub} ${tone(x.overall.rank)}`}>
                {ordinal(x.overall.rank)} overall · {ordinal(x.offense.rank)} offense · {ordinal(x.defense.rank)} defense
              </span>
            </div>
          ))}
          <div className={s.stat}>
            <span className={s.statLabel}>Net talent edge</span>
            <span className={s.statValue}>
              {data.matchup?.leansTo ? `${data.matchup.leansTo} ${signed(Math.abs(data.matchup.netHome))}` : 'Even'}
            </span>
            <span className={s.statSub}>Sum of eight unit matchups</span>
          </div>
        </div>
        <p className={t.sentence}>{leanLine(data)}</p>
        <Matchups data={data} showPlayers />
        <p className={s.footnote}>
          Each edge is the offense unit&rsquo;s distance above league average minus the defense unit&rsquo;s. Three points is an edge, six a big one.
          The bar points to the side that holds it.
        </p>
      </section>

      <section className={s.section}>
        <h2 className={s.sectionTitle}>Position groups, side by side</h2>
        <div className={`${s.card} ${s.cardFlush}`}>
          <div className={s.tableWrap}>
            <table className={`${s.table} ${s.tableCompact}`}>
              <thead>
                <tr>
                  <th className={s.right}><span className={t.thTeam}><NflLogo slug={a.slug} size={18} />{a.abbrev}</span></th>
                  <th className={s.right}>Rank</th>
                  <th className={t.center}>Group</th>
                  <th>Rank</th>
                  <th><span className={t.thTeam}><NflLogo slug={h.slug} size={18} />{h.abbrev}</span></th>
                </tr>
              </thead>
              <tbody>
                {pairs.map(({ away: x, home: y }) => {
                  const diff = (x.grade ?? 0) - (y.grade ?? 0);
                  return (
                    <tr key={x.group}>
                      <td className={`${s.right} ${s.num} ${diff >= 3 ? s.cellStrong : ''}`}>{fmt(x.grade)}</td>
                      <td className={`${s.right} ${s.num} ${tone(x.rank)}`}>{ordinal(x.rank)}</td>
                      <td className={t.center}>{x.label}</td>
                      <td className={`${s.num} ${tone(y.rank)}`}>{ordinal(y.rank)}</td>
                      <td className={`${s.num} ${diff <= -3 ? s.cellStrong : ''}`}>{fmt(y.grade)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {[a, h].map((x) => (
        <section key={x.abbrev} className={s.section}>
          <h2 className={s.sectionTitle}>{x.name}: starters and ratings</h2>
          <PlayersTable players={x.players.filter((p) => OFFENSE_GROUPS.includes(p.group))} title="Offense" />
          <PlayersTable players={x.players.filter((p) => DEFENSE_GROUPS.includes(p.group))} title="Defense" />
        </section>
      ))}
      <Method data={data} />
    </>
  );
}
