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

/** Builds today's session from a template with weights pre-filled (spec §4.1, rule 7). */
export function buildSession(
  t: Template,
  exMap: Map<string, Exercise>,
  date: string,
  sessions: Session[],
): BuiltSession {
  const last = lastTrainingDate(sessions, date);
  const gap = last ? daysBetween(last, date) : 0;
  const deload = gap >= DETRAIN_DAYS;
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
  return { session, notice };
}
