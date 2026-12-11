// Progress charts, projections and milestones — spec §4.3 and §7. Pure functions.
import type { LoggedExercise, LoggedSet, Milestone, Session } from '../types';
import { addDays, parseISODate } from '../util';
import { hardMinutes } from './progression';

export const BENCH_ID = 'bench';
export const BENCH_GOAL = 225;
export const RATES = { faster: 2.5, steady: 1.5 }; // lb per week

export const epley = (w: number, reps: number) => w * (1 + reps / 30);

const doneSets = (le: LoggedExercise): LoggedSet[] => le.sets.filter((s) => s.done);

export function doneSessions(sessions: Session[]): Session[] {
  return sessions.filter((s) => s.status === 'done').sort((a, b) => a.date.localeCompare(b.date));
}

/** All logged blocks of one exercise in a session merged together. */
function setsFor(s: Session, exerciseId: string): LoggedSet[] {
  return s.exercises.filter((e) => e.exerciseId === exerciseId).flatMap(doneSets);
}

export interface E1rmPoint {
  date: string;
  t: number;
  e1rm: number;
  weight: number;
  reps: number;
}

/** Best-set Epley estimate per session. */
export function e1rmSeries(sessions: Session[], exerciseId = BENCH_ID): E1rmPoint[] {
  const out: E1rmPoint[] = [];
  for (const s of doneSessions(sessions)) {
    let best: E1rmPoint | undefined;
    for (const set of setsFor(s, exerciseId)) {
      if (!set.weight || !set.reps) continue;
      const e = epley(set.weight, set.reps);
      if (!best || e > best.e1rm) best = { date: s.date, t: parseISODate(s.date).getTime(), e1rm: e, weight: set.weight, reps: set.reps };
    }
    if (best) out.push(best);
  }
  return out;
}

export interface Projection {
  rate: number;
  weeks: number;
  date: string; // date the line crosses the goal
}

export function projectTo(goal: number, from: E1rmPoint, rate: number): Projection {
  const weeks = Math.max(0, (goal - from.e1rm) / rate);
  return { rate, weeks, date: addDays(from.date, weeks * 7) };
}

export interface WeightPoint {
  date: string;
  top: number; // top working weight
  reps: number; // best reps at that weight
  totalReps: number;
  maxSeconds: number;
}

export function exerciseSeries(sessions: Session[], exerciseId: string): WeightPoint[] {
  const out: WeightPoint[] = [];
  for (const s of doneSessions(sessions)) {
    const sets = setsFor(s, exerciseId);
    if (!sets.length) continue;
    let top = 0;
    let reps = 0;
    for (const set of sets) {
      const w = set.weight ?? 0;
      if (w > top) { top = w; reps = set.reps ?? 0; }
      else if (w === top) reps = Math.max(reps, set.reps ?? 0);
    }
    out.push({
      date: s.date,
      top,
      reps,
      totalReps: sets.reduce((a, b) => a + (b.reps ?? 0), 0),
      maxSeconds: Math.max(0, ...sets.map((x) => x.seconds ?? 0)),
    });
  }
  return out;
}

export interface PullPoint {
  date: string;
  totalReps: number;
  unbrokenSets: number;
  sets: number;
}

export function pullSeries(sessions: Session[], exerciseId: string): PullPoint[] {
  const out: PullPoint[] = [];
  for (const s of doneSessions(sessions)) {
    const sets = setsFor(s, exerciseId);
    if (!sets.length) continue;
    out.push({
      date: s.date,
      totalReps: sets.reduce((a, b) => a + (b.reps ?? 0), 0),
      unbrokenSets: sets.filter((x) => x.unbroken === true).length,
      sets: sets.length,
    });
  }
  return out;
}

export function conditioningSeries(sessions: Session[]): { date: string; minutes: number }[] {
  return doneSessions(sessions)
    .filter((s) => s.intervals?.length)
    .map((s) => ({ date: s.date, minutes: Math.round(hardMinutes(s) * 10) / 10 }));
}

/** First date the milestone was hit, or undefined. */
export function milestoneDate(m: Milestone, sessions: Session[]): string | undefined {
  for (const s of doneSessions(sessions)) {
    if (m.kind === 'intervals') {
      const ok = (s.intervals ?? []).filter(
        (i) => i.completed && i.actualSeconds >= (m.minutes ?? 0) * 60 && i.speedMph >= (m.speedMph ?? 0) - 1e-9,
      ).length;
      if (ok >= m.sets) return s.date;
      continue;
    }
    if (!m.exerciseId) continue;
    const ok = setsFor(s, m.exerciseId).filter(
      (x) =>
        (x.reps ?? 0) >= (m.reps ?? 0) &&
        (m.weight == null || (x.weight ?? 0) >= m.weight) &&
        (!m.unbroken || x.unbroken === true),
    ).length;
    if (ok >= m.sets) return s.date;
  }
  return undefined;
}

export function loggedExerciseIds(sessions: Session[]): Set<string> {
  const ids = new Set<string>();
  for (const s of sessions) if (s.status === 'done') for (const e of s.exercises) if (e.sets.some((x) => x.done)) ids.add(e.exerciseId);
  return ids;
}
