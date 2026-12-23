import { useEffect, useRef, useState } from 'react';
import type { Exercise, LoggedExercise, LoggedSet, RepsLeft, TemplateItem } from '../types';
import { fmtNum, fmtSec } from '../util';
import { targetLabel } from '../logic/format';
import { newSet } from '../logic/build';
import { NumInput, Stepper } from './ui';
import { useRestTimer } from './RestTimer';

const LEFT: RepsLeft[] = [0, 1, 2, 3, 4];
const leftText = (n: RepsLeft) => (n >= 4 ? '4+' : String(n));

/** Reps left is asked on lifts only — not on power moves, sprints or timed holds (V2 §3). */
export function ratesRepsLeft(ex: Exercise | undefined, block: string): boolean {
  return (ex?.type === 'weight' || ex?.type === 'bodyweight') && !/^power$/i.test(block.trim());
}
const REST_OPTIONS = [0, 30, 45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 300];

function setValue(s: LoggedSet, ex?: Exercise): string {
  const per = ex?.perSide ? '/side' : '';
  if (ex?.type === 'time') return s.seconds != null ? `${s.seconds} s${per}` : '—';
  const r = s.reps != null ? String(s.reps) : '—';
  if (ex?.type === 'interval') return `${r} reps${per}${s.distance ? ` · ${s.distance} m` : ''}`;
  if (s.weight != null) return `${ex?.type === 'bodyweight' ? '+' : ''}${fmtNum(s.weight)} lb × ${r}${per}`;
  return ex?.type === 'bodyweight' ? `${r} reps${per}` : `— × ${r}${per}`;
}

export function ExerciseCard({
  le,
  ex,
  item,
  lastText,
  live,
  active,
  onActivate,
  onLogged,
  onChange,
  onRemove,
  addWeight,
}: {
  le: LoggedExercise;
  ex?: Exercise;
  item?: TemplateItem;
  lastText?: string;
  live: boolean;
  /** Index of the open set in this card (only one set is open in the whole session). */
  active: number | null;
  onActivate: (i: number | null) => void;
  /** A set was logged: the parent saves it and moves the focus to the next set. */
  onLogged: (i: number, le: LoggedExercise) => void;
  onChange: (le: LoggedExercise) => void;
  onRemove: () => void;
  /** The "Add 5 lb" card (V2 §2.4). */
  addWeight?: { text: string; label: string; onAdd: () => void; onNotYet: () => void };
}) {
  const timer = useRestTimer();
  const setActive = onActivate;
  const [showNote, setShowNote] = useState(!!le.note);
  const rest = le.restSeconds ?? item?.restSeconds ?? 90;
  const plannedSets = item?.sets ?? le.sets.length;

  const updateSet = (i: number, patch: Partial<LoggedSet>) =>
    onChange({ ...le, sets: le.sets.map((s, j) => (j === i ? { ...s, ...patch } : s)) });

  const rated = ratesRepsLeft(ex, le.block);
  /** Logs set i; tapping a reps-left number logs it with that rating (one tap, V2 §3). */
  const logSet = (i: number, repsLeft?: RepsLeft) => {
    const sets = le.sets.map((x, j) => (j === i ? { ...x, done: true, ...(repsLeft != null ? { repsLeft } : {}) } : x));
    onLogged(i, { ...le, sets });
    if (live && rest > 0) timer.start(rest, `Rest · ${ex?.name ?? ''}`);
  };

  const addSet = () => {
    const last = le.sets[le.sets.length - 1];
    const s: LoggedSet = last
      ? { ...last, done: false, feel: undefined, repsLeft: undefined, unbroken: ex?.tracksUnbroken ? true : undefined }
      : newSet(ex, item ?? {}, item?.targetWeight, item?.repsMax);
    onChange({ ...le, sets: [...le.sets, s] });
    setActive(le.sets.length);
  };
  const removeSet = () => {
    if (!le.sets.length) return;
    const last = le.sets[le.sets.length - 1];
    if (last.done && !confirm('Remove the last (logged) set?')) return;
    onChange({ ...le, sets: le.sets.slice(0, -1) });
    if (active != null && active >= le.sets.length - 1) setActive(null);
  };

  return (
    <div className="card">
      <div className="ex-head">
        <span className="badge">{le.block || '—'}</span>
        <div className="grow">
          <div className="name">{ex?.name ?? 'Unknown exercise'}</div>
          {item && (
            <div className="target num">
              {targetLabel(item, ex)}
              {rated && <span className="aim"> · {ex?.mainLift ? '1–2 left' : 'about 1 left'}</span>}
            </div>
          )}
          {lastText && <div className="last">Last: {lastText}</div>}
          {item?.notes && <div className="last">{item.notes}</div>}
        </div>
      </div>

      {addWeight && (
        <div className="notice info" style={{ margin: '10px 0 0' }}>
          <div>{addWeight.text}</div>
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn primary sm" onClick={addWeight.onAdd}>{addWeight.label}</button>
            <button className="btn sm" onClick={addWeight.onNotYet}>Not yet</button>
          </div>
        </div>
      )}

      <div className="sets">
        {le.sets.map((s, i) =>
          active === i ? (
            <SetEditor
              key={i}
              index={i}
              set={s}
              ex={ex}
              extra={i >= plannedSets}
              rated={rated}
              onPatch={(p) => updateSet(i, p)}
              onLog={(r) => logSet(i, r)}
              onClose={() => setActive(null)}
            />
          ) : (
            <button
              key={i}
              type="button"
              className={`set-row ${s.done ? 'done' : ''} ${i >= plannedSets ? 'extra' : ''}`}
              onClick={() => setActive(i)}
              aria-label={`Set ${i + 1}: ${setValue(s, ex)}${s.done ? ', done' : ''}`}
            >
              <span className="idx">{i + 1}</span>
              <span className={`val ${s.done ? '' : 'muted'}`}>{setValue(s, ex)}</span>
              {s.unbroken === false && <span className="chip broken">broken</span>}
              {s.done && s.repsLeft != null && <span className={`chip ${s.repsLeft === 0 ? 'grind' : 'left'}`}>{leftText(s.repsLeft)} left</span>}
              {s.done && s.repsLeft == null && s.feel && <span className={`chip ${s.feel}`}>{s.feel}</span>}
              {s.done ? <span className="tick">✓</span> : <span className="muted small">tap</span>}
            </button>
          ),
        )}
      </div>

      {showNote && (
        <textarea
          className="text"
          style={{ marginTop: 8 }}
          placeholder="Note"
          value={le.note ?? ''}
          onChange={(e) => onChange({ ...le, note: e.target.value || undefined })}
        />
      )}

      <div className="card-foot">
        <button className="btn sm" onClick={addSet}>+ set</button>
        <button className="btn sm" onClick={removeSet} disabled={!le.sets.length}>– set</button>
        {!showNote && <button className="btn sm" onClick={() => setShowNote(true)}>Note</button>}
        <label className="btn sm" style={{ position: 'relative' }}>
          Rest {fmtSec(rest)}
          <select
            aria-label="Rest time"
            value={rest}
            onChange={(e) => onChange({ ...le, restSeconds: Number(e.target.value) })}
            style={{ position: 'absolute', inset: 0, opacity: 0 }}
          >
            {[...new Set([...REST_OPTIONS, rest])].sort((a, b) => a - b).map((r) => (
              <option key={r} value={r}>{r === 0 ? 'No timer' : fmtSec(r)}</option>
            ))}
          </select>
        </label>
        <span className="grow" />
        <button className="btn sm danger" onClick={() => confirm(`Remove ${ex?.name ?? 'this exercise'} from this session?`) && onRemove()}>
          Remove
        </button>
      </div>
    </div>
  );
}

function SetEditor({
  index,
  set,
  ex,
  extra,
  rated,
  onPatch,
  onLog,
  onClose,
}: {
  index: number;
  set: LoggedSet;
  ex?: Exercise;
  extra: boolean;
  rated: boolean;
  onPatch: (p: Partial<LoggedSet>) => void;
  onLog: (repsLeft?: RepsLeft) => void;
  onClose: () => void;
}) {
  const per = ex?.perSide ? '/side' : '';
  const type = ex?.type ?? 'weight';
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Bring the newly opened set into view (e.g. after a jump A1 → A2), unless it's already visible.
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.top < 60 || r.bottom > window.innerHeight - 150) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);
  return (
    <div className="set-edit" ref={ref}>
      <div className="row spread">
        <strong>Set {index + 1}{extra ? ' · extra' : ''}</strong>
        <button className="btn ghost sm" onClick={onClose}>Close</button>
      </div>

      {type === 'weight' && <Stepper label="Weight" value={set.weight} onChange={(v) => onPatch({ weight: v })} steps={[5, 2.5]} unit="lb" />}
      {type === 'bodyweight' && (
        // Added weight (V2 §2.4): empty or 0 = plain bodyweight.
        <Stepper label="Added weight" value={set.weight} onChange={(v) => onPatch({ weight: v ? v : undefined })} steps={[5, 2.5]} unit="lb added" />
      )}
      {type === 'time' ? (
        <Stepper label="Seconds" value={set.seconds} onChange={(v) => onPatch({ seconds: v })} steps={[5]} unit={'s' + per} />
      ) : (
        <Stepper label="Reps" value={set.reps} onChange={(v) => onPatch({ reps: v })} steps={[1]} unit={per ? 'reps' + per : 'reps'} />
      )}
      {type === 'interval' && (
        <label className="row">
          <span className="muted small" style={{ width: 70 }}>Distance</span>
          <NumInput value={set.distance} onChange={(v) => onPatch({ distance: v })} placeholder="optional" />
          <span className="muted small">m</span>
        </label>
      )}
      {ex?.tracksUnbroken && (
        <div className="feel" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <button className={set.unbroken !== false ? 'on solid' : ''} onClick={() => onPatch({ unbroken: true })}>Unbroken</button>
          <button className={set.unbroken === false ? 'on grind' : ''} onClick={() => onPatch({ unbroken: false })}>With breaks</button>
        </div>
      )}
      {rated && (
        <div>
          <div className="muted small" style={{ marginBottom: 6 }}>How many more could you have done?</div>
          <div className="left-pick" role="group" aria-label="Reps left">
            {LEFT.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={set.repsLeft === n}
                aria-label={`${leftText(n)} reps left${set.done ? '' : ' — log set'}`}
                className={`${set.repsLeft === n ? 'on' : ''} ${n === 0 ? 'zero' : ''}`}
                onClick={() => (set.done ? onPatch({ repsLeft: set.repsLeft === n ? undefined : n }) : onLog(n))}
              >
                {leftText(n)}
              </button>
            ))}
          </div>
          {set.repsLeft == null && set.feel && <div className="muted small" style={{ marginTop: 4 }}>Rated “{set.feel}” (Version 1 rating, kept as is)</div>}
        </div>
      )}
      {set.done ? (
        <div className="row">
          <button className="btn grow" onClick={() => onPatch({ done: false })}>Mark not done</button>
          <button className="btn primary grow" onClick={onClose}>Save</button>
        </div>
      ) : (
        <button className={`btn big block ${rated ? '' : 'primary'}`} onClick={() => onLog()}>
          ✓ Log set{rated ? ' without rating' : ''}
        </button>
      )}
    </div>
  );
}
