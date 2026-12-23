// Progression rules — V2 spec §2 (replaces the Version 1 rules of WORKOUT_APP_SPEC.md §6).
// Pure functions (no database access), so they are tested directly.
import type { Change, ChangeAction, Exercise, IntervalPlan, LoggedExercise, LoggedSet, Session, TemplateItem } from '../types';
import { fmtNum, fmtSec, roundTo } from '../util';
import { currentTargetReps, itemWeights, targetLabel, weightsLabel } from './format';
import { planSpeeds, progressKey } from './targets';

export interface ItemResult {
  next: TemplateItem;
  change?: Change;
}

export interface ProgressOptions {
  /** Light session (§2.3 rule 1): why it is light, e.g. "Back after 9 days". Nothing changes. */
  light?: string;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Finished sessions, oldest first: by date, then by finish time (§2.2). */
export function chronological(sessions: Session[]): Session[] {
  return sessions
    .filter((s) => s.status === 'done')
    .sort((a, b) => a.date.localeCompare(b.date) || (a.finishedAt ?? '').localeCompare(b.finishedAt ?? ''));
}

/**
 * Reps left on a set (0–4, 4 = "4 or more"). Version 2 rating first; an old rating counts as
 * Grind = 0 left, Easy / Solid = clean but never 4+ (§3); an unrated set = 1–3 left (§2.3).
 */
export function repsLeftOf(s: LoggedSet): number {
  if (s.repsLeft != null) return s.repsLeft;
  if (s.feel === 'grind') return 0;
  return 2;
}

function withWeights(item: TemplateItem, ws: number[], bodyweight: boolean): TemplateItem {
  if (bodyweight) {
    // Added weight: one value for all sets; none = plain bodyweight.
    const w = Math.min(...ws);
    return { ...item, targetWeight: w > 0 ? w : undefined, setWeights: undefined };
  }
  const allSame = ws.every((w) => w === ws[0]);
  return allSame
    ? { ...item, targetWeight: ws[0], setWeights: undefined }
    : { ...item, targetWeight: Math.max(...ws), setWeights: ws };
}

/** The "Add 5 lb" / "Not yet" choice for a bodyweight exercise at the top of its range (§2.4). */
export function addWeightActions(item: TemplateItem, ex: Exercise): ChangeAction[] {
  const inc = ex.increment > 0 ? ex.increment : 5;
  const added: TemplateItem = {
    ...item,
    targetWeight: (item.targetWeight ?? 0) + inc,
    setWeights: undefined,
    targetReps: item.repsMin,
    missStreak: 0,
    hideAddWeightSessions: undefined,
  };
  return [
    {
      label: `Add ${fmtNum(inc)} lb`,
      done: `Added — next: ${targetLabel(added, ex)}`,
      patch: { targetWeight: added.targetWeight, setWeights: undefined, targetReps: item.repsMin, missStreak: 0, hideAddWeightSessions: undefined },
    },
    { label: 'Not yet', done: 'OK — asking again after 2 more sessions', patch: { hideAddWeightSessions: 2 } },
  ];
}

/**
 * Computes the next target for one template row from what was logged (§2.3, checked in order).
 * Only the first `item.sets` sets count — extra sets are saved but never change targets.
 */
export function progressItem(item: TemplateItem, ex: Exercise | undefined, logged: LoggedExercise, opts: ProgressOptions = {}): ItemResult {
  if (!ex || item.rule === 'none' || ex.type === 'time' || ex.type === 'interval') return { next: item };

  const base = { exerciseId: item.exerciseId, itemId: item.id, name: ex.name };
  const n = item.sets;
  const bw = ex.type === 'bodyweight';
  const working: (LoggedSet | undefined)[] = Array.from({ length: n }, (_, i) => logged.sets[i]);
  const from = targetLabel(item, ex);

  if (!working.some((s) => s?.done)) {
    return { next: item, change: { ...base, kind: 'same', from, to: from, reason: 'Not logged this session → target unchanged' } };
  }

  const T = currentTargetReps(item, ex);
  const inc = ex.increment > 0 ? ex.increment : 5;
  const reps = working.map((s) => (s?.done ? (s.reps ?? 0) : 0));
  const extraSets = logged.sets.slice(n).filter((s) => s.done).length;
  const extraNote = extraSets ? ` (${plural(extraSets, 'extra set')} saved, not counted)` : '';

  // Planned and lifted weight per set. Bodyweight: added weight, empty = none.
  const planned: (number | undefined)[] = bw ? working.map(() => item.targetWeight ?? 0) : (itemWeights(item) ?? working.map(() => undefined));
  const lifted = working.map((s, i) => (s?.done && s.weight != null ? s.weight : bw && s?.done ? 0 : planned[i]));
  const keepW = planned.map((p, i) => p ?? lifted[i]);
  const hasKeep = keepW.every((w) => w != null);
  const hasLifted = lifted.every((w) => w != null);
  const heavier = working.some((s, i) => s?.done && planned[i] != null && lifted[i] != null && lifted[i]! > planned[i]!);
  const hide = item.hideAddWeightSessions ? item.hideAddWeightSessions - 1 : item.hideAddWeightSessions;

  // "What I did" (§2.6): "Lifted 40 lb for 10, 10" · "Did 3×10" · "Did 4×6 at +5 lb"
  const repsText = working.every((s) => s?.done) && reps.every((r) => r === reps[0]) ? `${n}×${reps[0]}` : working.map((s, i) => (s?.done ? reps[i] : '–')).join(', ');
  const doneW = lifted.filter((w, i): w is number => w != null && !!working[i]?.done);
  let did: string;
  if (bw) did = doneW.length && Math.max(...doneW) > 0 ? `Did ${repsText} at +${weightsLabel(doneW)}` : `Did ${repsText}`;
  else did = doneW.length ? `Lifted ${weightsLabel(doneW)} for ${repsText}` : `Did ${repsText}`;
  if (ex.tracksUnbroken) {
    const ub = working.filter((s) => s?.done && s.unbroken !== false).length;
    if (ub === working.filter((s) => s?.done).length) did += ' unbroken';
  }

  /** How a target reads in a note: "37.5 lb" for fixed reps, else the full label. */
  const goal = (x: TemplateItem) => {
    const ws = itemWeights(x);
    return !bw && ws && x.repsMin === x.repsMax ? weightsLabel(ws) : targetLabel(x, ex);
  };
  const finish = (next: TemplateItem, kind: Change['kind'], reason: string, extra: Partial<Change> = {}): ItemResult => ({
    next,
    change: { ...base, kind, from, to: targetLabel(next, ex), reason: reason + extraNote, ...extra },
  });

  // ---- Rule 1: light session — nothing changes, not even the miss streak.
  if (opts.light) return { next: item, change: { ...base, kind: 'same', from, to: from, reason: `${did}. ${opts.light} → light session, target unchanged` } };

  // Rules 2–4 keep the target: the PLANNED weight, even if a heavier one was lifted (§2.3).
  const kept: TemplateItem = { ...(hasKeep ? withWeights(item, keepW as number[], bw) : item), hideAddWeightSessions: hide };
  const stay = heavier ? 'back to' : 'stay at';

  const missed = reps.filter((r) => r < T).length;
  // ---- Rule 2: missed reps on 1 set.
  if (missed === 1) return finish({ ...kept, missStreak: 0 }, 'same', `${did}, missed reps on 1 set → ${stay} ${goal(kept)}`);
  // ---- Rule 3: missed reps on 2+ sets; two sessions in a row → suggest 5–10% less.
  if (missed >= 2) {
    const streak = (item.missStreak ?? 0) + 1;
    const next = { ...kept, missStreak: streak };
    const reason = `${did}, missed reps on ${missed} sets → ${stay} ${goal(next)}`;
    if (streak >= 2 && !bw && hasKeep) {
      const dropped = (keepW as number[]).map((w) => roundTo(w * 0.925, 2.5));
      return finish(next, 'suggest', `${reason}. Two sessions in a row — consider about 5–10% less (${weightsLabel(dropped)})`, {
        alt: { label: `Drop to ${weightsLabel(dropped)}`, patch: { ...withWeights(item, dropped, false), missStreak: 0 } },
      });
    }
    if (streak >= 2) return finish(next, 'suggest', `${reason}. Two sessions in a row — consider an easier variation or fewer reps`);
    return finish(next, 'same', reason);
  }
  // ---- Rule 4: all reps done, but a set had 0 left (or, for pull-ups / chin-ups, was not unbroken).
  const zero = working.filter((s) => s && repsLeftOf(s) === 0).length;
  if (zero) return finish({ ...kept, missStreak: 0 }, 'same', `${did}, all reps done but ${plural(zero, 'set')} with nothing left → ${stay} ${goal(kept)}`);
  const broken = ex.tracksUnbroken ? working.filter((s) => s?.unbroken === false).length : 0;
  if (broken) return finish({ ...kept, missStreak: 0 }, 'same', `${did}, all reps done but ${plural(broken, 'set')} not unbroken → ${stay} ${goal(kept)}`);

  // ---- Clean. Progress from what was lifted (a heavier clean lift counts).
  if (!hasLifted) return { next: item }; // weight exercise with no weight planned or logged
  const liftedW = lifted as number[];
  const all4 = working.every((s) => s && repsLeftOf(s) >= 4);
  const steps = all4 && !ex.mainLift ? 2 : 1; // rules 5 and 6
  const why = all4 ? (ex.mainLift ? 'clean with 4+ left (main lift: one step)' : 'clean with 4+ left (two steps)') : 'clean';
  const atTop = reps.every((r) => r >= item.repsMax);
  const nextReps = Math.min(Math.min(...reps) + 1, item.repsMax);

  // Bodyweight (§2.4): reps up to the top of the range, then the "Add 5 lb" card.
  if (bw) {
    const w = withWeights(item, liftedW, true);
    if (atTop) {
      const next = { ...w, targetReps: item.repsMax, missStreak: 0, hideAddWeightSessions: hide };
      if ((hide ?? 0) > 0) return finish(next, 'same', `${did}, top of the range → stay at ${targetLabel(next, ex)} (add-weight card hidden for ${plural(hide!, 'more session')})`);
      return finish(next, 'suggest', `${did}, top of the range → ready to add weight`, { actions: addWeightActions(next, ex) });
    }
    return finish({ ...w, targetReps: nextReps, missStreak: 0, hideAddWeightSessions: hide }, 'up', `${did}, clean → aim for ${nextReps} reps`);
  }

  // Rep range (§2.3): lowest reps done + 1, up to the top; at the top, add weight and go back to the bottom.
  if (item.rule === 'double') {
    if (atTop) {
      const up = liftedW.map((w) => w + steps * inc);
      return finish(
        { ...withWeights(item, up, false), targetReps: item.repsMin, missStreak: 0, hideAddWeightSessions: hide },
        'up',
        `${did}, all sets at ${item.repsMax}, ${why} → ${weightsLabel(up)}, back to ${item.repsMin} reps`,
      );
    }
    return finish(
      { ...withWeights(item, liftedW, false), targetReps: nextReps, missStreak: 0, hideAddWeightSessions: hide },
      'up',
      `${did}, clean → aim for ${nextReps} reps at ${weightsLabel(liftedW)}`,
    );
  }

  // Fixed reps: every set goes up by the same amount (§2.3, "sets with different weights").
  const up = liftedW.map((w) => w + steps * inc);
  return finish({ ...withWeights(item, up, false), missStreak: 0, hideAddWeightSessions: hide }, 'up', `${did}, ${why} → ${weightsLabel(up)}`);
}

/**
 * Should the "Add 5 lb" card show for this row (§2.4)? Yes when the target is at the top of the range,
 * the latest session that trained it had every planned set at the top (unbroken where tracked, not
 * at 0 left) with at least the current added weight, and "Not yet" is not hiding it.
 * `rowOf` finds the template row a logged exercise came from (any template).
 */
export function addWeightDue(
  item: TemplateItem,
  ex: Exercise | undefined,
  sessions: Session[],
  rowOf: (itemId?: string) => TemplateItem | undefined,
): boolean {
  if (!ex || ex.type !== 'bodyweight' || item.rule === 'none') return false;
  if ((item.hideAddWeightSessions ?? 0) > 0) return false;
  if (currentTargetReps(item, ex) < item.repsMax) return false;
  const key = progressKey(item);
  const done = chronological(sessions);
  for (let k = done.length - 1; k >= 0; k--) {
    const s = done[k];
    if (s.mode === 'light') continue;
    for (const le of s.exercises) {
      const row = rowOf(le.itemId);
      if (le.exerciseId !== item.exerciseId || !row || progressKey(row) !== key || !le.sets.some((x) => x.done)) continue;
      const working = le.sets.slice(0, row.sets);
      return (
        working.length > 0 &&
        working.every(
          (x) =>
            x.done &&
            (x.reps ?? 0) >= item.repsMax &&
            (!ex.tracksUnbroken || x.unbroken !== false) &&
            repsLeftOf(x) > 0 &&
            (x.weight ?? 0) >= (item.targetWeight ?? 0),
        )
      );
    }
  }
  return false;
}

/** "4 × 4:00 @ 9/9/8.5/8.5 mph · 1.5%" — one speed shown when they're all the same. */
export function intervalPlanLabel(p: { count?: number; workSeconds: number; speedMph: number; speedsMph?: number[]; incline?: number }): string {
  const c = p.count != null ? `${p.count} × ` : '';
  const speeds = p.count != null ? planSpeeds({ count: p.count, speedMph: p.speedMph, speedsMph: p.speedsMph }) : p.speedsMph ?? [p.speedMph];
  const sp = speeds.every((s) => s === speeds[0]) ? fmtNum(speeds[0]) : speeds.map(fmtNum).join('/');
  return `${c}${fmtSec(p.workSeconds)} @ ${sp} mph${p.incline ? ` · ${fmtNum(p.incline)}%` : ''}`;
}

/** Completed intervals count in full; an unfinished one counts only if a shorter actual time was entered. */
export function hardMinutes(s: Session): number {
  return (
    (s.intervals ?? []).reduce(
      (sum, i) => sum + (i.completed || i.actualSeconds < i.targetSeconds ? i.actualSeconds || 0 : 0),
      0,
    ) / 60
  );
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Treadmill (V2 §2.5). All intervals completed at their target speed →
 * +1 min per interval up to the max; at the max, speed goes up in two steps:
 * all at 8.5 → 9.0/9.0/8.5/8.5 → all at 9.0. Anything missed → same plan. Light session → same plan.
 */
export function progressIntervals(plan: IntervalPlan, s: Session, opts: ProgressOptions = {}): { next: IntervalPlan; change?: Change } {
  const ivs = s.intervals ?? [];
  if (!ivs.length) return { next: plan };
  const base = { name: 'Treadmill intervals' };
  if (opts.light) {
    const label = intervalPlanLabel(plan);
    return { next: plan, change: { ...base, kind: 'same', from: label, to: label, reason: `${opts.light} → light session, plan unchanged` } };
  }
  const tgt = s.intervalTarget ?? { workSeconds: plan.workSeconds, speedMph: plan.speedMph, speedsMph: plan.speedsMph, incline: plan.incline };
  const speeds = planSpeeds({ count: plan.count, speedMph: tgt.speedMph, speedsMph: tgt.speedsMph });
  const ok = speeds.filter((sp, i) => {
    const iv = ivs[i];
    return iv && iv.completed && iv.speedMph >= sp - 1e-9 && iv.actualSeconds >= tgt.workSeconds;
  }).length;
  const fromPlan: IntervalPlan = { ...plan, workSeconds: tgt.workSeconds, speedMph: Math.min(...speeds), speedsMph: speeds };
  const from = intervalPlanLabel(fromPlan);
  if (ok >= plan.count) {
    let next: IntervalPlan;
    let what: string;
    if (tgt.workSeconds < plan.maxWorkSeconds) {
      next = { ...fromPlan, workSeconds: Math.min(tgt.workSeconds + 60, plan.maxWorkSeconds) };
      what = '+1 min per interval';
    } else {
      const lo = Math.min(...speeds);
      const hi = Math.max(...speeds);
      if (hi - lo < 1e-9) {
        const up = round1(lo + plan.speedStep);
        const half = Math.ceil(plan.count / 2);
        next = { ...fromPlan, speedsMph: speeds.map((_, i) => (i < half ? up : lo)) };
        what = `first ${half} at ${fmtNum(up)} mph, the rest stay at ${fmtNum(lo)}`;
      } else {
        next = { ...fromPlan, speedMph: hi, speedsMph: speeds.map(() => hi) };
        what = `all ${plan.count} at ${fmtNum(hi)} mph`;
      }
    }
    const to = intervalPlanLabel(next);
    return { next, change: { ...base, kind: 'up', from, to, reason: `All ${plan.count} intervals completed at target speed → ${what}` } };
  }
  return {
    next: fromPlan,
    change: { ...base, kind: 'same', from, to: from, reason: `Completed ${ok} of ${plan.count} intervals at target → keep the same plan` },
  };
}
