import type { Exercise, LoggedExercise, LoggedSet, Session, Template, TemplateItem } from '../types';
import { daysBetween, roundTo, uid } from '../util';
import { currentTargetReps, itemWeights } from './format';
import { planSpeeds } from './targets';

export const DETRAIN_DAYS = 7;

export function newSet(ex: Exercise | undefined, item: Partial<TemplateItem>, weight?: number, reps?: number): LoggedSet {
  const s: LoggedSet = { done: false };
  switch (ex?.type) {
    case 'time':
      s.seconds = item.targetSeconds ?? 30;
      break;
    case 'bodyweight':
      s.reps = reps;
      if (weight != null) s.weight = weight;
      if (ex.tracksUnbroken) s.unbroken = true;
      break;
    case 'interval':
      s.reps = reps;
      if (item.distance) s.distance = item.distance;
      break;
    default:
      s.weight = weight;
      s.reps = reps;
  }
  return s;
}

export function exerciseFromItem(item: TemplateItem, ex: Exercise | undefined, deload: boolean): LoggedExercise {
  let weights = itemWeights(item);
  if (deload && ex?.mainLift && weights) weights = weights.map((w) => roundTo(w * 0.9, 5));
  const reps = currentTargetReps(item, ex);
  return {
    exerciseId: item.exerciseId,
    block: item.block,
    itemId: item.id,
    restSeconds: item.restSeconds,
    sets: Array.from({ length: item.sets }, (_, i) => newSet(ex, item, weights?.[i], reps)),
  };
}

/** Last training date strictly before `date` (ignores in-progress sessions). */
export function lastTrainingDate(sessions: Session[], date: string): string | undefined {
  let last: string | undefined;
  for (const s of sessions) if (s.status === 'done' && s.date < date && (!last || s.date > last)) last = s.date;
  return last;
}

export interface BuiltSession {
  session: Session;
  notice?: string;
}

export interface BuildOptions {
  /** Light version (V2 §4.3). `legs`: the legs are the reason → no jumps or bounds. */
  light?: { legs: boolean };
  readinessId?: string;
}

/** About 10% lighter, rounded DOWN to a weight that exists for the exercise (V2 §4.3). */
export function lighter(w: number, ex?: Exercise): number {
  const inc = ex && ex.increment > 0 ? ex.increment : 5;
  return Math.max(0, Math.floor((w * 0.9) / inc + 1e-9) * inc);
}

const isJumpOrBound = (le: LoggedExercise, ex?: Exercise) => /^power$/i.test(le.block.trim()) && /jump|bound|hop/i.test(ex?.name ?? '');

/** Turns a full session into its light version (V2 §4.3). */
function makeLight(s: Session, exMap: Map<string, Exercise>, legs: boolean): Session {
  const exercises = s.exercises
    .filter((le) => {
      const ex = exMap.get(le.exerciseId);
      if (ex?.type === 'interval') return false; // no sprints
      return !(legs && isJumpOrBound(le, ex));
    })
    .map((le) => {
      const ex = exMap.get(le.exerciseId);
      const n = le.sets.length > 2 ? le.sets.length - 1 : le.sets.length; // one fewer, minimum 2
      return {
        ...le,
        sets: le.sets.slice(0, n).map((x) =>
          (ex?.type === 'weight' || ex?.type === 'bodyweight') && x.weight ? { ...x, weight: lighter(x.weight, ex) || undefined } : x,
        ),
      };
    });
  const out: Session = { ...s, exercises, mode: 'light' };
  if (s.intervals?.length && s.intervalTarget) {
    // 2 intervals instead of 4, at the slower speed in the plan.
    const slow = Math.min(...(s.intervalTarget.speedsMph ?? [s.intervalTarget.speedMph]));
    out.intervals = s.intervals.slice(0, Math.min(2, s.intervals.length)).map((iv) => ({ ...iv, speedMph: slow }));
    out.intervalTarget = { ...s.intervalTarget, speedMph: slow, speedsMph: out.intervals.map(() => slow) };
  }
  return out;
}

/** Builds today's session from a template with weights pre-filled (spec §4.1, rule 7; V2 §4.3). */
export function buildSession(
  t: Template,
  exMap: Map<string, Exercise>,
  date: string,
  sessions: Session[],
  opts: BuildOptions = {},
): BuiltSession {
  const last = lastTrainingDate(sessions, date);
  const gap = last ? daysBetween(last, date) : 0;
  // The light version is already ~10% lighter: the 7-day ease-back drop isn't added on top.
  const deload = gap >= DETRAIN_DAYS && !opts.light;
  const hasMainLift = t.items.some((i) => exMap.get(i.exerciseId)?.mainLift);
  const session: Session = {
    id: uid(),
    date,
    templateId: t.id,
    status: 'active',
    exercises: t.items.map((item) => exerciseFromItem(item, exMap.get(item.exerciseId), deload)),
  };
  if (t.intervalPlan) {
    const p = t.intervalPlan;
    const speeds = planSpeeds(p);
    session.intervalTarget = { workSeconds: p.workSeconds, speedMph: Math.min(...speeds), speedsMph: speeds, incline: p.incline };
    session.intervals = speeds.map((speedMph) => ({
      targetSeconds: p.workSeconds,
      actualSeconds: p.workSeconds,
      speedMph,
      incline: p.incline,
      completed: false,
    }));
  }
  const notice =
    deload && hasMainLift
      ? `${gap} days since your last session — main lifts are pre-filled ~10% lighter to ease back in.`
      : undefined;
  if (opts.readinessId) session.readinessId = opts.readinessId;
  return { session: opts.light ? makeLight(session, exMap, opts.light.legs) : session, notice };
}
