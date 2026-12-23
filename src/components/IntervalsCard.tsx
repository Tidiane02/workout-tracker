import type { Interval, IntervalPlan, Session } from '../types';
import { fmtNum, fmtSec } from '../util';
import { hardMinutes, intervalPlanLabel } from '../logic/progression';
import { NumInput, Stepper } from './ui';
import { useRestTimer } from './RestTimer';
import { useState } from 'react';

export function IntervalsCard({
  session,
  plan,
  live,
  onChange,
}: {
  session: Session;
  plan?: IntervalPlan;
  live: boolean;
  onChange: (s: Session) => void;
}) {
  const timer = useRestTimer();
  const ivs = session.intervals ?? [];
  const tgt = session.intervalTarget ?? (plan ? { workSeconds: plan.workSeconds, speedMph: plan.speedMph, speedsMph: plan.speedsMph, incline: plan.incline } : undefined);
  const [open, setOpen] = useState<number | null>(null);

  const set = (i: number, patch: Partial<Interval>) =>
    onChange({ ...session, intervals: ivs.map((x, j) => (j === i ? { ...x, ...patch } : x)) });

  const toggle = (i: number) => {
    const completed = !ivs[i].completed;
    set(i, { completed });
    if (completed && live && plan?.recoverySeconds && i < ivs.length - 1) {
      timer.start(plan.recoverySeconds, `Recovery jog${plan.recoverySpeedMph ? ` @ ${fmtNum(plan.recoverySpeedMph)} mph` : ''}`);
    }
  };

  const add = () => {
    const last = ivs[ivs.length - 1];
    const base: Interval = last
      ? { ...last, completed: false }
      : { targetSeconds: tgt?.workSeconds ?? 240, actualSeconds: tgt?.workSeconds ?? 240, speedMph: tgt?.speedMph ?? 8.5, incline: tgt?.incline, completed: false };
    onChange({ ...session, intervals: [...ivs, base] });
  };

  return (
    <div className="card">
      <div className="ex-head">
        <span className="badge">Run</span>
        <div className="grow">
          <div className="name">Treadmill intervals</div>
          {tgt && <div className="target num">{intervalPlanLabel({ count: ivs.length, ...tgt })}</div>}
          {plan && (
            <div className="last">
              Recovery {fmtSec(plan.recoverySeconds)}
              {plan.recoverySpeedMph ? ` easy jog @ ${fmtNum(plan.recoverySpeedMph)} mph` : ''}
            </div>
          )}
        </div>
        <div className="center">
          <div className="stat num" style={{ fontSize: 24 }}>{fmtNum(Math.round(hardMinutes(session) * 10) / 10)}</div>
          <div className="tiny muted">hard min</div>
        </div>
      </div>

      <div className="sets">
        {ivs.map((iv, i) => (
          <div key={i}>
            <div className="row">
              <button
                type="button"
                className={`set-row ${iv.completed ? 'done' : ''}`}
                style={{ flex: 1 }}
                onClick={() => setOpen(open === i ? null : i)}
              >
                <span className="idx">{i + 1}</span>
                <span className={`val ${iv.completed ? '' : 'muted'}`}>
                  {fmtSec(iv.actualSeconds)} @ {fmtNum(iv.speedMph)} mph{iv.incline ? ` · ${fmtNum(iv.incline)}%` : ''}
                </span>
                {iv.actualSeconds < iv.targetSeconds && <span className="chip broken">short</span>}
              </button>
              <button
                className={`icon-btn ${iv.completed ? 'on' : ''}`}
                style={iv.completed ? { background: 'var(--good)', color: '#fff', borderColor: 'transparent' } : undefined}
                aria-label={`Interval ${i + 1} completed`}
                onClick={() => toggle(i)}
              >
                ✓
              </button>
            </div>
            {open === i && (
              <div className="set-edit" style={{ marginTop: 6 }}>
                <div className="muted small">Actual time (target {fmtSec(iv.targetSeconds)})</div>
                <div className="row">
                  <button className="icon-btn" onClick={() => set(i, { actualSeconds: Math.max(0, iv.actualSeconds - 15) })}>−15</button>
                  <span className="stat num grow center" style={{ fontSize: 22 }}>{fmtSec(iv.actualSeconds)}</span>
                  <button className="icon-btn" onClick={() => set(i, { actualSeconds: iv.actualSeconds + 15 })}>+15</button>
                </div>
                <div className="muted small">Speed</div>
                <Stepper label="Speed" value={iv.speedMph} onChange={(v) => set(i, { speedMph: v ?? 0 })} steps={[0.5, 0.1]} unit="mph" />
                <label className="row">
                  <span className="muted small" style={{ width: 70 }}>Incline</span>
                  <NumInput value={iv.incline} onChange={(v) => set(i, { incline: v })} />
                  <span className="muted small">%</span>
                </label>
                <button className="btn primary block" onClick={() => setOpen(null)}>Done</button>
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="card-foot">
        <button className="btn sm" onClick={add}>+ interval</button>
        <button className="btn sm" disabled={!ivs.length} onClick={() => onChange({ ...session, intervals: ivs.slice(0, -1) })}>
          – interval
        </button>
      </div>
    </div>
  );
}
