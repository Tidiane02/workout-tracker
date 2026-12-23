import { useMemo, useState, type ReactNode } from 'react';
import type { Exercise, LoggedExercise, Session, Template, TemplateItem } from '../types';
import { blockGroup, summarizeSets } from '../logic/format';
import { newSet } from '../logic/build';
import { fmtShort } from '../util';
import { ExerciseCard } from './ExerciseCard';
import { IntervalsCard } from './IntervalsCard';
import { Sheet } from './ui';
import { getPrefs } from '../prefs';
import { addWeightActions, addWeightDue } from '../logic/progression';
import { applyAlt, rowFinder } from '../logic/finish';
import { targetLabel } from '../logic/format';

/** Most recent logged result per exercise, before this session. */
export function useLastResults(sessions: Session[] | undefined, current: Session, exMap: Map<string, Exercise>) {
  return useMemo(() => {
    const out = new Map<string, string>();
    const prior = (sessions ?? [])
      .filter((s) => s.status === 'done' && s.id !== current.id && s.date <= current.date)
      .sort((a, b) => b.date.localeCompare(a.date));
    for (const s of prior) {
      for (const le of s.exercises) {
        if (out.has(le.exerciseId) || !le.sets.some((x) => x.done)) continue;
        out.set(le.exerciseId, `${fmtShort(s.date)} · ${summarizeSets(le, exMap.get(le.exerciseId))}`);
      }
    }
    return out;
  }, [sessions, current.id, current.date, exMap]);
}

type Focus = { ex: number; set: number } | null;

const firstOpenSet = (le: LoggedExercise) => le.sets.findIndex((s) => !s.done);

function firstFocus(list: LoggedExercise[], from = 0): Focus {
  for (let n = 0; n < list.length; n++) {
    const k = (from + n) % list.length;
    const s = firstOpenSet(list[k]);
    if (s >= 0) return { ex: k, set: s };
  }
  return null;
}

/**
 * After logging a set in exercise k: the next set of the same exercise, then the next exercise down the page.
 * With `alternate`, supersets go back and forth instead (A1 → A2 → A1…).
 */
export function nextFocus(list: LoggedExercise[], k: number, alternate = false): Focus {
  const g = alternate ? blockGroup(list[k].block) : null;
  if (g) {
    let start = k;
    while (start > 0 && blockGroup(list[start - 1].block) === g) start--;
    let end = k;
    while (end < list.length - 1 && blockGroup(list[end + 1].block) === g) end++;
    const size = end - start + 1;
    if (size > 1) {
      for (let n = 1; n <= size; n++) {
        const m = start + ((k - start + n) % size);
        const s = firstOpenSet(list[m]);
        if (s >= 0) return { ex: m, set: s };
      }
    }
  }
  const s = firstOpenSet(list[k]);
  if (s >= 0) return { ex: k, set: s };
  return firstFocus(list, k + 1);
}

export function SessionEditor({
  session,
  exercises,
  template,
  templates,
  sessions,
  live,
  onChange,
}: {
  session: Session;
  exercises: Exercise[];
  template?: Template;
  /** All templates (to find rows that share a target); only needed for the live session. */
  templates?: Template[];
  sessions?: Session[];
  live: boolean;
  onChange: (s: Session) => void;
}) {
  const exMap = useMemo(() => new Map(exercises.map((e) => [e.id, e])), [exercises]);
  const last = useLastResults(sessions, session, exMap);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const [focus, setFocus] = useState<Focus>(() => (live ? firstFocus(session.exercises) : null));

  const setEx = (i: number, le: LoggedExercise) =>
    onChange({ ...session, exercises: session.exercises.map((x, j) => (j === i ? le : x)) });
  const logged = (i: number, le: LoggedExercise) => {
    const exercises = session.exercises.map((x, j) => (j === i ? le : x));
    onChange({ ...session, exercises });
    setFocus(nextFocus(exercises, i, getPrefs().supersetAlternate));
  };
  const rowOf = useMemo(() => rowFinder(templates ?? (template ? [template] : [])), [templates, template]);

  /** "Add 5 lb": the shared target goes up, and this session's open sets take the new weight and reps. */
  const addWeight = async (k: number, item: TemplateItem, ex: Exercise) => {
    const [add] = addWeightActions(item, ex);
    await applyAlt(template!.id, item.id, add.patch);
    const le = session.exercises[k];
    setEx(k, { ...le, sets: le.sets.map((x) => (x.done ? x : { ...x, weight: add.patch.targetWeight, reps: item.repsMin })) });
  };
  const notYet = (item: TemplateItem, ex: Exercise) => void applyAlt(template!.id, item.id, addWeightActions(item, ex)[1].patch);

  const removeEx = (i: number) => {
    onChange({ ...session, exercises: session.exercises.filter((_, j) => j !== i) });
    setFocus(null);
  };

  const addExercise = (ex: Exercise) => {
    const lastLogged = [...(sessions ?? [])]
      .filter((s) => s.status === 'done')
      .sort((a, b) => b.date.localeCompare(a.date))
      .flatMap((s) => s.exercises)
      .find((le) => le.exerciseId === ex.id && le.sets.some((x) => x.done));
    const sets = lastLogged
      ? lastLogged.sets.filter((x) => x.done).map((x) => ({ ...x, done: false, feel: undefined, repsLeft: undefined }))
      : Array.from({ length: 3 }, () => newSet(ex, {}, undefined, 10));
    onChange({ ...session, exercises: [...session.exercises, { exerciseId: ex.id, block: 'X', sets, restSeconds: 90 }] });
    setAdding(false);
    setQuery('');
  };

  // Group consecutive supersets (A1/A2 → "Superset A").
  const blocks: ReactNode[] = [];
  let i = 0;
  while (i < session.exercises.length) {
    const g = blockGroup(session.exercises[i].block);
    let j = i + 1;
    while (g && j < session.exercises.length && blockGroup(session.exercises[j].block) === g) j++;
    const cards = [];
    for (let k = i; k < j; k++) {
      const le = session.exercises[k];
      const item = template?.items.find((it) => it.id === le.itemId);
      const ex = exMap.get(le.exerciseId);
      const due = live && item && ex && sessions && addWeightDue(item, ex, sessions, rowOf);
      cards.push(
        <ExerciseCard
          key={`${session.id}-${k}-${le.exerciseId}`}
          le={le}
          ex={exMap.get(le.exerciseId)}
          item={item}
          lastText={last.get(le.exerciseId)}
          live={live}
          active={focus?.ex === k ? focus.set : null}
          onActivate={(s) => setFocus(s == null ? null : { ex: k, set: s })}
          onLogged={(_set, x) => logged(k, x)}
          onChange={(x) => setEx(k, x)}
          onRemove={() => removeEx(k)}
          addWeight={
            due && item && ex
              ? {
                  text: `${targetLabel(item, ex)}${ex.tracksUnbroken ? ' unbroken' : ''} done last time — time to add weight.`,
                  label: addWeightActions(item, ex)[0].label,
                  onAdd: () => void addWeight(k, item, ex),
                  onNotYet: () => notYet(item, ex),
                }
              : undefined
          }
        />,
      );
    }
    blocks.push(
      j - i > 1 ? (
        <div className="group" key={`g-${i}`}>
          <div className="group-label">{g === 'F' && template?.id === 'conditioning' ? 'Finisher' : `Superset ${g}`}</div>
          {cards}
        </div>
      ) : (
        cards[0]
      ),
    );
    i = j;
  }

  const hasIntervals = !!session.intervals || !!template?.intervalPlan;
  const filtered = exercises
    .filter((e) => e.name.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div>
      {hasIntervals && (
        <IntervalsCard
          session={session.intervals ? session : { ...session, intervals: [] }}
          plan={template?.intervalPlan}
          live={live}
          onChange={onChange}
        />
      )}
      {hasIntervals && session.exercises.length > 0 && <div style={{ height: 12 }} />}
      {blocks}

      <div className="card" style={{ marginTop: 12 }}>
        <button className="btn block" onClick={() => setAdding(true)}>+ Add exercise to this session</button>
        <textarea
          className="text"
          style={{ marginTop: 10 }}
          placeholder="Session note (e.g. indoor soccer yesterday, legs heavy…)"
          value={session.note ?? ''}
          onChange={(e) => onChange({ ...session, note: e.target.value || undefined })}
        />
      </div>

      {adding && (
        <Sheet title="Add exercise" onClose={() => setAdding(false)}>
          <input className="text" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="list" style={{ marginTop: 8 }}>
            {filtered.map((e) => (
              <button key={e.id} className="list-item" onClick={() => addExercise(e)}>
                <span className="grow">{e.name}</span>
                <span className="muted small">{e.type}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  );
}
