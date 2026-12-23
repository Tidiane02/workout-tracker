// Body screen (V2 spec §5): bodyweight with a 7-day average, protein, creatine.
import { useEffect, useMemo, useState } from 'react';
import { CartesianGrid, ComposedChart, Line, ReferenceArea, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts';
import { db } from '../db';
import { useLive } from '../hooks';
import type { Profile } from '../types';
import { creatineEnd, gainStatus, stalled, weightSeries, type WeightPoint } from '../logic/body';
import { addProtein, getProfile, saveProfile, updateDay } from '../logic/bodyData';
import { Field, NumInput } from '../components/ui';
import { useChartColors } from '../theme';
import { fmtDate, fmtNum, fmtShort, parseISODate, toISODate } from '../util';

/** Pounds with one decimal. */
const lb1 = (n: number) => fmtNum(Math.round(n * 10) / 10);

/** Round domain with evenly spaced ticks (same as Progress). */
function niceAxis(values: number[]): { lo: number; hi: number; ticks: number[] } {
  if (!values.length) return { lo: 0, hi: 10, ticks: [0, 5, 10] };
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(max - min, 4);
  const raw = span / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const lo = Math.floor((min - step / 2) / step) * step;
  const hi = Math.ceil((max + step / 2) / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100);
  return { lo, hi, ticks };
}

export default function Body() {
  const logs = useLive(() => db.body.toArray());
  const profile = useLive(getProfile);
  const today = toISODate();
  if (!logs || !profile) return <p className="muted">Loading…</p>;
  const todayLog = logs.find((l) => l.date === today);
  return (
    <div>
      <header className="page-head">
        <h1>Body</h1>
      </header>
      <WeightCard logs={logs} profile={profile} today={today} />
      <ProteinCard grams={todayLog?.proteinG ?? 0} profile={profile} today={today} />
      <div className="card" style={{ marginTop: 12 }}>
        <h2>Creatine</h2>
        <CreatineCheck checked={!!todayLog?.creatine} today={today} />
      </div>
      <TargetsCard profile={profile} />
    </div>
  );
}

// ------------------------------------------------------------------ bodyweight
function WeightCard({ logs, profile, today }: { logs: { date: string; weightLb?: number; note?: string }[]; profile: Profile; today: string }) {
  const C = useChartColors();
  const series = useMemo(() => weightSeries(logs), [logs]);
  const [date, setDate] = useState(today);
  const existing = logs.find((l) => l.date === date)?.weightLb;
  const [weight, setWeight] = useState<number | undefined>(existing);
  const [savedMsg, setSavedMsg] = useState('');
  const last = series[series.length - 1];
  const gain = gainStatus(series, profile, today);
  const stall = stalled(series, today);
  const cEnd = creatineEnd(profile);

  const t = (iso: string) => parseISODate(iso).getTime();
  const pts = series.map((p) => ({ ...p, t: t(p.date) }));
  const y = niceAxis(series.map((p) => p.weight));
  const tMin = pts.length ? pts[0].t : 0;
  const tMax = pts.length ? Math.max(pts[pts.length - 1].t, tMin + 6 * 86_400_000) : 1;
  const showCreatine = !!profile.creatineStart && !!cEnd && t(cEnd) > tMin && t(profile.creatineStart) < tMax;
  const dot = { r: 4, fill: C.s1, fillOpacity: 0.5, stroke: C.surface, strokeWidth: 2 };

  const save = async () => {
    if (weight == null || weight <= 0) return;
    await updateDay(date, { weightLb: weight });
    setSavedMsg(`Saved ${fmtNum(weight)} lb for ${fmtShort(date)}.`);
  };

  return (
    <section className="card">
      <h2>Bodyweight</h2>
      {last ? (
        <div className="row" style={{ gap: 18, marginTop: 6 }}>
          <div>
            <div className="stat num">{lb1(last.avg)} lb</div>
            <div className="muted small">7-day average</div>
          </div>
          <div>
            <div className="stat num" style={{ color: 'var(--muted)' }}>{fmtNum(last.weight)} lb</div>
            <div className="muted small">last weigh-in · {fmtShort(last.date)}</div>
          </div>
        </div>
      ) : (
        <p className="muted small">No weigh-ins yet.</p>
      )}

      {pts.length > 0 && (
        <>
          <div className="chart" style={{ height: 220 }}>
            <ResponsiveContainer>
              <ComposedChart data={pts} margin={{ top: 14, right: 12, bottom: 0, left: 0 }}>
                <CartesianGrid stroke={C.grid} vertical={false} />
                {showCreatine && (
                  <ReferenceArea
                    x1={Math.max(t(profile.creatineStart!), tMin)}
                    x2={Math.min(t(cEnd!), tMax)}
                    fill={C.muted}
                    fillOpacity={0.07}
                    ifOverflow="hidden"
                    label={{ value: 'Creatine wk 1–4', position: 'insideTopLeft', fill: C.muted, fontSize: 11 }}
                  />
                )}
                <XAxis
                  dataKey="t"
                  type="number"
                  scale="time"
                  domain={[tMin, tMax]}
                  tickFormatter={(v: number) => fmtShort(toISODate(new Date(v)))}
                  tick={{ fill: C.muted, fontSize: 12 }}
                  axisLine={{ stroke: C.axis }}
                  tickLine={false}
                  minTickGap={28}
                />
                <YAxis domain={[y.lo, y.hi]} ticks={y.ticks} tick={{ fill: C.muted, fontSize: 12 }} axisLine={false} tickLine={false} width={40} />
                <Tooltip
                  cursor={{ stroke: C.axis }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const p = payload[0].payload as WeightPoint & { t: number };
                    return (
                      <div className="tooltip">
                        <div className="t">{fmtDate(p.date, true)}</div>
                        <div>Weigh-in: <strong className="num">{fmtNum(p.weight)} lb</strong></div>
                        <div>7-day average: <strong className="num">{lb1(p.avg)} lb</strong></div>
                        {p.note && <div className="muted">{p.note}</div>}
                      </div>
                    );
                  }}
                />
                <Scatter dataKey="weight" shape={(props: { cx?: number; cy?: number }) => <circle cx={props.cx} cy={props.cy} {...dot} />} isAnimationActive={false} />
                <Line dataKey="avg" stroke={C.s1} strokeWidth={2} dot={false} activeDot={{ r: 5, fill: C.s1, stroke: C.surface, strokeWidth: 2 }} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="legend">
            <span><i style={{ background: C.s1, opacity: 0.5, borderRadius: '50%', width: 9, height: 9 }} />Daily weigh-in</span>
            <span><i style={{ background: C.s1 }} />7-day average</span>
          </div>
          {showCreatine && (
            <p className="muted small" style={{ marginTop: 6 }}>
              Shaded: creatine weeks 1–4 ({fmtShort(profile.creatineStart!)} – {fmtShort(cEnd!)}). Part of this gain is water from creatine.
            </p>
          )}
        </>
      )}

      {gain.kind === 'rate' && (
        <div className={`notice ${gain.verdict === 'in' ? 'info' : ''}`} style={{ marginTop: 8 }}>
          Gaining <strong>{fmtNum(gain.lbPerMonth)} lb/month</strong> since {fmtShort(gain.since)} —{' '}
          {gain.verdict === 'in' ? 'on target' : gain.verdict === 'below' ? 'below' : 'above'} ({fmtNum(profile.gainMinLbPerMonth)}–{fmtNum(profile.gainMaxLbPerMonth)} lb/month).
        </div>
      )}
      {(gain.kind === 'creatine' || gain.kind === 'waiting') && (
        <p className="muted small" style={{ marginTop: 8 }}>
          Gain target {fmtNum(profile.gainMinLbPerMonth)}–{fmtNum(profile.gainMaxLbPerMonth)} lb/month. Compared with your average from{' '}
          {fmtShort(gain.from)}{gain.kind === 'creatine' ? ', after the creatine weeks' : ''}.
        </p>
      )}
      {stall && (
        <div className="notice" style={{ marginTop: 8 }}>
          Your 7-day average hasn’t gone up in 3 weeks ({lb1(stall.from)} → {lb1(stall.to)} lb). Try eating about 200–300 more calories a day.
        </div>
      )}

      <div className="grid2" style={{ marginTop: 12 }}>
        <Field label="Date">
          <input
            className="text"
            type="date"
            value={date}
            max={today}
            onChange={(e) => {
              setDate(e.target.value);
              setWeight(logs.find((l) => l.date === e.target.value)?.weightLb);
              setSavedMsg('');
            }}
          />
        </Field>
        <Field label="Weight (lb)">
          <NumInput value={weight} onChange={setWeight} placeholder="e.g. 144.2" ariaLabel="Weight (lb)" />
        </Field>
      </div>
      <button className="btn primary block" style={{ marginTop: 8 }} disabled={weight == null || weight <= 0} onClick={save}>
        {existing != null ? 'Update weigh-in' : 'Save weigh-in'}
      </button>
      <p className="muted tiny" style={{ marginTop: 6 }}>Weigh in the morning, after the bathroom, before eating.</p>
      {savedMsg && <div className="notice info" style={{ marginTop: 6 }}>{savedMsg}</div>}

      {series.length > 0 && (
        <details>
          <summary>Show data table</summary>
          <table className="data">
            <thead><tr><th>Date</th><th>Weight</th><th>7-day avg</th><th /></tr></thead>
            <tbody>
              {[...series].reverse().map((p) => (
                <tr key={p.date}>
                  <td>{fmtShort(p.date)}{p.note ? <div className="muted tiny">{p.note}</div> : null}</td>
                  <td>{fmtNum(p.weight)}</td>
                  <td>{lb1(p.avg)}</td>
                  <td>
                    <button
                      className="btn ghost sm"
                      aria-label={`Delete weigh-in ${fmtShort(p.date)}`}
                      onClick={() => confirm(`Delete the ${fmtShort(p.date)} weigh-in?`) && void updateDay(p.date, { weightLb: undefined, note: undefined })}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ protein
function ProteinCard({ grams, profile, today }: { grams: number; profile: Profile; today: string }) {
  const [other, setOther] = useState<number | undefined>();
  const [showOther, setShowOther] = useState(false);
  const [lastAdd, setLastAdd] = useState<number | null>(null);
  const add = async (g: number) => {
    await addProtein(today, g);
    setLastAdd(g);
  };
  const max = Math.max(profile.proteinMaxG * 1.15, grams);
  const pct = (v: number) => `${Math.min(100, (v / max) * 100)}%`;
  const left = profile.proteinMinG - grams;
  return (
    <section className="card" style={{ marginTop: 12 }}>
      <h2>Protein today</h2>
      <div className="row" style={{ gap: 18, marginTop: 6, alignItems: 'baseline' }}>
        <div className="stat num">{fmtNum(grams)} g</div>
        <div className="muted small">
          target {fmtNum(profile.proteinMinG)}–{fmtNum(profile.proteinMaxG)} g ·{' '}
          {left > 0 ? `${fmtNum(left)} g to go` : grams <= profile.proteinMaxG ? 'in range ✓' : 'above range'}
        </div>
      </div>
      <div className="meter" role="img" aria-label={`${fmtNum(grams)} of ${fmtNum(profile.proteinMinG)}–${fmtNum(profile.proteinMaxG)} g`}>
        <div className="band" style={{ left: pct(profile.proteinMinG), width: `calc(${pct(profile.proteinMaxG)} - ${pct(profile.proteinMinG)})` }} />
        <div className="fill" style={{ width: pct(grams) }} />
      </div>
      <div className="grid2" style={{ marginTop: 10 }}>
        <button className="btn" onClick={() => add(24)}>+24 g whey</button>
        <button className="btn" onClick={() => add(32)}>+32 g whey with milk</button>
      </div>
      {showOther ? (
        <div className="row" style={{ marginTop: 8 }}>
          <NumInput value={other} onChange={setOther} placeholder="grams" ariaLabel="Other protein (g)" />
          <button
            className="btn primary"
            disabled={!other}
            onClick={async () => {
              await add(other!);
              setOther(undefined);
              setShowOther(false);
            }}
          >
            Add
          </button>
          <button className="btn ghost" onClick={() => setShowOther(false)}>Cancel</button>
        </div>
      ) : (
        <button className="btn block" style={{ marginTop: 8 }} onClick={() => setShowOther(true)}>+ other</button>
      )}
      {lastAdd != null && grams > 0 && (
        <button className="btn ghost sm" style={{ marginTop: 6 }} onClick={async () => { await addProtein(today, -lastAdd); setLastAdd(null); }}>
          Undo +{fmtNum(lastAdd)} g
        </button>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ creatine
/** One checkbox a day, 5 g (§5). Also shown on Today. A missed day is just missed — never a double dose. */
export function CreatineCheck({ checked, today }: { checked: boolean; today: string }) {
  // Flips at once; the saved value follows.
  const [on, setOn] = useState(checked);
  useEffect(() => setOn(checked), [checked]);
  return (
    <label className="check creatine" style={{ marginTop: 6 }}>
      <input
        type="checkbox"
        checked={on}
        onChange={(e) => {
          setOn(e.target.checked);
          void updateDay(today, { creatine: e.target.checked || undefined });
        }}
      />
      Creatine 5 g today
    </label>
  );
}

/** Compact creatine row for Today (rest days included). */
export function CreatineToday() {
  const today = toISODate();
  const log = useLive(() => db.body.get(today), [today]);
  const profile = useLive(getProfile);
  if (!profile?.creatineStart || today < profile.creatineStart) return null;
  return (
    <div className="card creatine-today" style={{ marginBottom: 12, paddingTop: 8, paddingBottom: 8 }}>
      <CreatineCheck checked={!!log?.creatine} today={today} />
    </div>
  );
}

// ------------------------------------------------------------------ targets
function TargetsCard({ profile }: { profile: Profile }) {
  const [p, setP] = useState(profile);
  const set = (patch: Partial<Profile>) => {
    const next = { ...p, ...patch };
    setP(next);
    void saveProfile(next);
  };
  return (
    <section className="card stack" style={{ marginTop: 12 }}>
      <h2>Targets</h2>
      <div className="grid2">
        <Field label="Protein min (g)">
          <NumInput decimal={false} value={p.proteinMinG} onChange={(v) => v != null && set({ proteinMinG: v })} />
        </Field>
        <Field label="Protein max (g)">
          <NumInput decimal={false} value={p.proteinMaxG} onChange={(v) => v != null && set({ proteinMaxG: v })} />
        </Field>
        <Field label="Gain min (lb/month)">
          <NumInput value={p.gainMinLbPerMonth} onChange={(v) => v != null && set({ gainMinLbPerMonth: v })} />
        </Field>
        <Field label="Gain max (lb/month)">
          <NumInput value={p.gainMaxLbPerMonth} onChange={(v) => v != null && set({ gainMaxLbPerMonth: v })} />
        </Field>
      </div>
      <Field label="Creatine started">
        <input className="text" type="date" value={p.creatineStart ?? ''} onChange={(e) => set({ creatineStart: e.target.value || undefined })} />
      </Field>
    </section>
  );
}
