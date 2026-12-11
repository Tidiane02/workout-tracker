import { useMemo, useState, type ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { db, getMeta, setMeta } from '../db';
import { useLive } from '../hooks';
import type { Exercise, Session } from '../types';
import {
  BENCH_GOAL,
  BENCH_ID,
  RATES,
  conditioningSeries,
  e1rmSeries,
  exerciseSeries,
  loggedExerciseIds,
  milestoneDate,
  projectTo,
  pullSeries,
} from '../logic/stats';
import { Sheet } from '../components/ui';
import { fmtDate, fmtNum, fmtShort, parseISODate, toISODate } from '../util';

import { useChartColors } from '../theme';

/** Theme-aware chart colours (validated categorical slots 1–3 + chrome) and shared mark styles. */
function useChart() {
  const C = useChartColors();
  return {
    C,
    tick: { fill: C.muted, fontSize: 12 },
    dot: { r: 4, fill: C.s1, stroke: C.surface, strokeWidth: 2 },
  };
}

/** Round domain with 3–6 evenly spaced ticks (steps of 1/2/5 × 10ⁿ). */
function niceAxis(values: number[]): { lo: number; hi: number; ticks: number[] } {
  if (!values.length) return { lo: 0, hi: 10, ticks: [0, 5, 10] };
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(max - min, Math.max(4, max * 0.1));
  const raw = span / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const lo = Math.max(0, Math.floor((min - step / 2) / step) * step);
  const hi = Math.ceil((max + step / 2) / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100);
  return { lo, hi, ticks };
}

interface TipRow { label: string; value: string }
function Tip({ title, rows }: { title: string; rows: TipRow[] }) {
  return (
    <div className="tooltip">
      <div className="t">{title}</div>
      {rows.map((r) => (
        <div key={r.label}>
          {r.label}: <strong className="num">{r.value}</strong>
        </div>
      ))}
    </div>
  );
}

function Card({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="card">
      <div className="row spread">
        <h2>{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

export default function Progress() {
  const sessions = useLive(() => db.sessions.toArray());
  const exercises = useLive(() => db.exercises.toArray());
  const milestones = useLive(() => getMeta('milestones'));
  const goals = useLive(() => getMeta('goals'));
  const [editGoals, setEditGoals] = useState(false);

  if (!sessions || !exercises) return <p className="muted">Loading…</p>;

  return (
    <div>
      <header className="page-head">
        <h1>Progress</h1>
      </header>

      <Card title="Goals" right={<button className="btn ghost sm" onClick={() => setEditGoals(true)}>Edit</button>}>
        <ul style={{ margin: '8px 0 0', paddingLeft: 20 }}>
          {(goals ?? []).map((g, i) => <li key={i} style={{ marginBottom: 4 }}>{g}</li>)}
        </ul>
      </Card>

      <BenchCard sessions={sessions} />

      <Card title="Milestones">
        <div style={{ marginTop: 6 }}>
          {(milestones ?? []).map((m) => {
            const d = milestoneDate(m, sessions);
            return (
              <div className={`milestone ${m.goal ? 'goal' : ''}`} key={m.id}>
                <span className={`mk ${d ? 'ok' : ''}`} aria-label={d ? 'achieved' : 'not yet'}>✓</span>
                <span className="grow label">{m.label}</span>
                <span className="muted small">{d ? fmtShort(d) : m.goal ? 'goal' : '—'}</span>
              </div>
            );
          })}
        </div>
      </Card>

      <ExerciseCardChart sessions={sessions} exercises={exercises} />
      <ConditioningCard sessions={sessions} />
      <PullCard sessions={sessions} />

      {editGoals && <GoalsSheet goals={goals ?? []} onClose={() => setEditGoals(false)} />}
    </div>
  );
}

// ------------------------------------------------------------------ bench e1RM + projection
function BenchCard({ sessions }: { sessions: Session[] }) {
  const { C, tick, dot } = useChart();
  const series = useMemo(() => e1rmSeries(sessions, BENCH_ID), [sessions]);
  if (!series.length) {
    return <Card title="Bench press — estimated 1RM"><p className="muted small">Log a bench session to see your estimated max.</p></Card>;
  }
  const last = series[series.length - 1];
  const fast = projectTo(BENCH_GOAL, last, RATES.faster);
  const steady = projectTo(BENCH_GOAL, last, RATES.steady);
  const reached = last.e1rm >= BENCH_GOAL;
  const t = (iso: string) => parseISODate(iso).getTime();

  type Pt = { t: number; e1rm?: number; fast?: number; steady?: number; label?: string };
  const pts: Pt[] = series.map((p) => ({ t: p.t, e1rm: Math.round(p.e1rm * 10) / 10, label: `${fmtNum(p.weight)} × ${p.reps}` }));
  if (!reached) {
    pts[pts.length - 1] = { ...pts[pts.length - 1], fast: pts[pts.length - 1].e1rm, steady: pts[pts.length - 1].e1rm };
    pts.push({ t: t(fast.date), fast: BENCH_GOAL }, { t: t(steady.date), steady: BENCH_GOAL });
  }
  pts.sort((a, b) => a.t - b.t);
  const minY = Math.floor((Math.min(...series.map((p) => p.e1rm)) - 10) / 10) * 10;
  // Month ticks across the whole span (actual + projection).
  const ticks: number[] = [];
  const end = pts[pts.length - 1].t;
  const m = new Date(pts[0].t);
  m.setDate(1);
  m.setMonth(m.getMonth() + 1);
  for (; m.getTime() <= end; m.setMonth(m.getMonth() + 1)) ticks.push(m.getTime());

  return (
    <Card title="Bench press — estimated 1RM">
      <div className="row" style={{ gap: 18, marginTop: 6 }}>
        <div>
          <div className="stat num">{fmtNum(Math.round(last.e1rm))} lb</div>
          <div className="muted small">latest e1RM · {fmtShort(last.date)}</div>
        </div>
        <div>
          <div className="stat num" style={{ color: 'var(--muted)' }}>{reached ? '✓' : `${fmtNum(Math.round(BENCH_GOAL - last.e1rm))} lb`}</div>
          <div className="muted small">{reached ? 'goal reached' : `to ${BENCH_GOAL}`}</div>
        </div>
      </div>
      <div className="chart" style={{ height: 240 }}>
        <ResponsiveContainer>
          <LineChart data={pts} margin={{ top: 16, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={C.grid} vertical={false} />
            <XAxis
              dataKey="t"
              type="number"
              scale="time"
              domain={['dataMin', 'dataMax']}
              ticks={ticks.length >= 2 ? ticks : undefined}
              tickFormatter={(v: number) =>
                new Date(v).toLocaleDateString('en-US', ticks.length >= 2 ? { month: 'short' } : { month: 'short', day: 'numeric' })
              }
              tick={tick}
              axisLine={{ stroke: C.axis }}
              tickLine={false}
              minTickGap={24}
            />
            <YAxis domain={[minY, BENCH_GOAL + 5]} tick={tick} axisLine={false} tickLine={false} width={36} />
            <ReferenceLine y={BENCH_GOAL} stroke={C.muted} strokeDasharray="2 4" label={{ value: `Goal ${BENCH_GOAL}`, position: 'insideTopLeft', fill: C.muted, fontSize: 12 }} />
            <Tooltip
              cursor={{ stroke: C.axis }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as Pt;
                const rows: TipRow[] = [];
                if (p.e1rm != null) rows.push({ label: 'e1RM', value: `${fmtNum(p.e1rm)} lb (${p.label})` });
                if (p.fast != null && p.e1rm == null) rows.push({ label: 'Faster', value: `${p.fast} lb` });
                if (p.steady != null && p.e1rm == null) rows.push({ label: 'Steady', value: `${p.steady} lb` });
                return <Tip title={fmtDate(toISODate(new Date(p.t)), true)} rows={rows} />;
              }}
            />
            <Line dataKey="steady" stroke={C.s3} strokeWidth={2} strokeDasharray="6 4" dot={false} connectNulls isAnimationActive={false} />
            <Line dataKey="fast" stroke={C.s2} strokeWidth={2} strokeDasharray="6 4" dot={false} connectNulls isAnimationActive={false} />
            <Line dataKey="e1rm" stroke={C.s1} strokeWidth={2} dot={dot} activeDot={{ ...dot, r: 6 }} connectNulls isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="legend">
        <span><i style={{ background: C.s1 }} />e1RM (best set, Epley)</span>
        <span style={{ color: C.s2 }}><i className="dash" /><span className="muted">Faster +{RATES.faster} lb/wk</span></span>
        <span style={{ color: C.s3 }}><i className="dash" /><span className="muted">Steady +{RATES.steady} lb/wk</span></span>
      </div>
      {!reached && (
        <div className="grid2" style={{ marginTop: 10 }}>
          <div>
            <div className="muted small">Faster pace hits 225</div>
            <div style={{ fontWeight: 700 }}>{fmtDate(fast.date, true)}</div>
            <div className="muted tiny">≈ {fmtNum(Math.round(fast.weeks * 10) / 10)} weeks</div>
          </div>
          <div>
            <div className="muted small">Steady pace hits 225</div>
            <div style={{ fontWeight: 700 }}>{fmtDate(steady.date, true)}</div>
            <div className="muted tiny">≈ {fmtNum(Math.round(steady.weeks * 10) / 10)} weeks</div>
          </div>
        </div>
      )}
      <details>
        <summary>Show data table</summary>
        <table className="data">
          <thead><tr><th>Date</th><th>Best set</th><th>e1RM</th></tr></thead>
          <tbody>
            {series.map((p) => (
              <tr key={p.date}><td>{fmtShort(p.date)}</td><td>{fmtNum(p.weight)} × {p.reps}</td><td>{fmtNum(Math.round(p.e1rm * 10) / 10)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </Card>
  );
}

// ------------------------------------------------------------------ per-exercise
function ExerciseCardChart({ sessions, exercises }: { sessions: Session[]; exercises: Exercise[] }) {
  const { C, tick, dot } = useChart();
  const logged = useMemo(() => loggedExerciseIds(sessions), [sessions]);
  const options = exercises.filter((e) => logged.has(e.id)).sort((a, b) => a.name.localeCompare(b.name));
  const [id, setId] = useState<string>(logged.has(BENCH_ID) ? BENCH_ID : options[0]?.id ?? '');
  const ex = exercises.find((e) => e.id === id);
  const data = useMemo(
    () => exerciseSeries(sessions, id).map((p) => ({ ...p, label: fmtShort(p.date) })),
    [sessions, id],
  );
  if (!options.length) return null;
  const isWeight = ex?.type === 'weight' || data.some((d) => d.top > 0);
  const isTime = ex?.type === 'time';
  const primary = isTime ? 'maxSeconds' : isWeight ? 'top' : 'totalReps';
  const primaryLabel = isTime ? 'Longest hold (s)' : isWeight ? 'Top working weight (lb)' : 'Total reps';
  const yAxis = niceAxis(data.map((d) => d[primary]));

  return (
    <Card title="By exercise">
      <select className="text" style={{ marginTop: 8 }} value={id} onChange={(e) => setId(e.target.value)} aria-label="Exercise">
        {options.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
      </select>
      <div className="muted small" style={{ marginTop: 10 }}>{primaryLabel}</div>
      <div className="chart small">
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 10, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={C.grid} vertical={false} />
            <XAxis dataKey="label" tick={tick} axisLine={{ stroke: C.axis }} tickLine={false} minTickGap={12} />
            <YAxis tick={tick} axisLine={false} tickLine={false} width={36} domain={[yAxis.lo, yAxis.hi]} ticks={yAxis.ticks} />
            <Tooltip
              cursor={{ stroke: C.axis }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as (typeof data)[number];
                const rows: TipRow[] = isTime
                  ? [{ label: 'Longest', value: `${p.maxSeconds} s` }]
                  : isWeight
                    ? [{ label: 'Top set', value: `${fmtNum(p.top)} lb × ${p.reps}` }, { label: 'Total reps', value: String(p.totalReps) }]
                    : [{ label: 'Total reps', value: String(p.totalReps) }];
                return <Tip title={fmtDate(p.date, true)} rows={rows} />;
              }}
            />
            <Line dataKey={primary} stroke={C.s1} strokeWidth={2} dot={dot} activeDot={{ ...dot, r: 6 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      {isWeight && (
        <>
          <div className="muted small" style={{ marginTop: 10 }}>Reps at top weight</div>
          <div className="chart small" style={{ height: 120 }}>
            <ResponsiveContainer>
              <BarChart data={data} margin={{ top: 10, right: 12, bottom: 0, left: 0 }}>
                <CartesianGrid stroke={C.grid} vertical={false} />
                <XAxis dataKey="label" tick={tick} axisLine={{ stroke: C.axis }} tickLine={false} minTickGap={12} />
                <YAxis tick={tick} axisLine={false} tickLine={false} width={36} allowDecimals={false} />
                <Tooltip
                  cursor={{ fill: C.hover }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const p = payload[0].payload as (typeof data)[number];
                    return <Tip title={fmtDate(p.date, true)} rows={[{ label: 'Reps', value: `${p.reps} @ ${fmtNum(p.top)} lb` }]} />;
                  }}
                />
                <Bar dataKey="reps" fill={C.s1} radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------ conditioning
function ConditioningCard({ sessions }: { sessions: Session[] }) {
  const { C, tick } = useChart();
  const data = useMemo(() => conditioningSeries(sessions).map((p) => ({ ...p, label: fmtShort(p.date) })), [sessions]);
  if (!data.length) return null;
  const top = Math.max(20, Math.ceil((Math.max(...data.map((d) => d.minutes)) + 1) / 4) * 4);
  return (
    <Card title="Conditioning — hard minutes">
      <div className="muted small" style={{ marginTop: 4 }}>Minutes of hard treadmill intervals per session. Goal: 16 (4 × 4 min).</div>
      <div className="chart small">
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 16, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={C.grid} vertical={false} />
            <XAxis dataKey="label" tick={tick} axisLine={{ stroke: C.axis }} tickLine={false} />
            <YAxis
              tick={tick}
              axisLine={false}
              tickLine={false}
              width={36}
              domain={[0, top]}
              ticks={Array.from({ length: top / 4 + 1 }, (_, i) => i * 4)}
            />
            <ReferenceLine y={16} stroke={C.muted} strokeDasharray="2 4" label={{ value: '16 min', position: 'insideTopLeft', fill: C.muted, fontSize: 12 }} />
            <Tooltip
              cursor={{ fill: C.hover }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as (typeof data)[number];
                return <Tip title={fmtDate(p.date, true)} rows={[{ label: 'Hard minutes', value: fmtNum(p.minutes) }]} />;
              }}
            />
            <Bar dataKey="minutes" fill={C.s1} radius={[4, 4, 0, 0]} maxBarSize={30} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------ pull-ups / chin-ups
function PullCard({ sessions }: { sessions: Session[] }) {
  const { C, tick } = useChart();
  const [which, setWhich] = useState<'pullup' | 'chinup'>('pullup');
  const data = useMemo(() => pullSeries(sessions, which).map((p) => ({ ...p, label: fmtShort(p.date) })), [sessions, which]);
  return (
    <Card title="Pull-ups & chin-ups">
      <div className="seg" style={{ marginTop: 8, marginBottom: 4 }}>
        <button className={which === 'pullup' ? 'on' : ''} onClick={() => setWhich('pullup')}>Pull-ups</button>
        <button className={which === 'chinup' ? 'on' : ''} onClick={() => setWhich('chinup')}>Chin-ups</button>
      </div>
      {!data.length ? (
        <p className="muted small">No sessions logged yet.</p>
      ) : (
        <>
          {[
            { key: 'totalReps' as const, title: 'Total reps', color: C.s1 },
            { key: 'unbrokenSets' as const, title: 'Unbroken sets', color: C.s1 },
          ].map((c) => (
            <div key={c.key}>
              <div className="muted small" style={{ marginTop: 8 }}>{c.title}</div>
              <div className="chart small" style={{ height: 130 }}>
                <ResponsiveContainer>
                  <BarChart data={data} margin={{ top: 10, right: 12, bottom: 0, left: 0 }}>
                    <CartesianGrid stroke={C.grid} vertical={false} />
                    <XAxis dataKey="label" tick={tick} axisLine={{ stroke: C.axis }} tickLine={false} />
                    <YAxis tick={tick} axisLine={false} tickLine={false} width={36} allowDecimals={false} />
                    <Tooltip
                      cursor={{ fill: C.hover }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const p = payload[0].payload as (typeof data)[number];
                        return (
                          <Tip
                            title={fmtDate(p.date, true)}
                            rows={[
                              { label: 'Total reps', value: String(p.totalReps) },
                              { label: 'Unbroken sets', value: `${p.unbrokenSets} of ${p.sets}` },
                            ]}
                          />
                        );
                      }}
                    />
                    <Bar dataKey={c.key} fill={c.color} radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          ))}
        </>
      )}
    </Card>
  );
}

function GoalsSheet({ goals, onClose }: { goals: string[]; onClose: () => void }) {
  const [text, setText] = useState(goals.join('\n'));
  return (
    <Sheet title="Edit goals" onClose={onClose}>
      <p className="muted small" style={{ marginBottom: 8 }}>One goal per line.</p>
      <textarea className="text" style={{ minHeight: 160 }} value={text} onChange={(e) => setText(e.target.value)} />
      <button
        className="btn primary block"
        style={{ marginTop: 10 }}
        onClick={async () => {
          await setMeta('goals', text.split('\n').map((s) => s.trim()).filter(Boolean));
          onClose();
        }}
      >
        Save
      </button>
    </Sheet>
  );
}
