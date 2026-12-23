// Progression rules — spec §6, implemented exactly. Pure functions (no database access).
import type { Change, Exercise, IntervalPlan, LoggedExercise, LoggedSet, Session, TemplateItem } from '../types';
import { fmtNum, fmtSec, roundTo } from '../util';
import { currentTargetReps, itemWeights, targetLabel, weightsLabel } from './format';
import { planSpeeds } from './targets';

export interface ItemResult {
  next: TemplateItem;
  change?: Change;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function withWeights(item: TemplateItem, ws: number[]): TemplateItem {
  const allSame = ws.every((w) => w === ws[0]);
  return allSame
    ? { ...item, targetWeight: ws[0], setWeights: undefined }
    : { ...item, targetWeight: Math.max(...ws), setWeights: ws };
}

/**
 * Computes the next target for one template row from what was logged.
 * Only the first `item.sets` sets count — extra sets are saved but never change targets (rule 8),
 * and sets are never added automatically.
 */
export function progressItem(item: TemplateItem, ex: Exercise | undefined, logged: LoggedExercise): ItemResult {
  if (!ex || item.rule === 'none' || ex.type === 'time' || ex.type === 'interval') return { next: item };

  const base = { exerciseId: item.exerciseId, itemId: item.id, name: ex.name };
  const n = item.sets;
  const working: (LoggedSet | undefined)[] = Array.from({ length: n }, (_, i) => logged.sets[i]);
  const from = targetLabel(item, ex);

  if (!working.some((s) => s?.done)) {
    return { next: item, change: { ...base, kind: 'same', from, to: from, reason: 'Not logged this session → target unchanged' } };
  }

  const T = currentTargetReps(item, ex);
  const repsOf = (s?: LoggedSet) => (s?.done ? (s.reps ?? 0) : 0);
  const missed = working.filter((s) => repsOf(s) < T).length;
  const grinds = working.filter((s) => s?.done && s.feel === 'grind').length;
  const extraSets = logged.sets.slice(n).filter((s) => s.done).length;
  const extraNote = extraSets ? ` (${plural(extraSets, 'extra set')} saved, not counted)` : '';
  const inc = ex.increment > 0 ? ex.increment : 5;

  // Weights to carry forward: what was actually lifted on the working sets, else the old target.
  const itemW = itemWeights(item);
  const loggedW = working.map((s, i) => (s?.done && s.weight != null ? s.weight : itemW?.[i]));
  const baseW = loggedW.every((w) => w != null) ? (loggedW as number[]) : itemW;

  const finish = (next: TemplateItem, kind: Change['kind'], reason: string, alt?: Change['alt']): ItemResult => ({
    next,
    change: { ...base, kind, from, to: targetLabel(next, ex), reason: reason + extraNote, ...(alt ? { alt } : {}) },
  });

  /** Rules 3 & 4: missed reps → keep the weight; 2+ sets two sessions running → suggest a 5–10% drop. */
  const missedOutcome = (keep: TemplateItem): ItemResult => {
    const stay = baseW ? weightsLabel(baseW) : `${n}×${T}`;
    if (missed === 1) return finish({ ...keep, missStreak: 0 }, 'same', `Missed reps on 1 set → stay at ${stay}`);
    const streak = (item.missStreak ?? 0) + 1;
    const next = { ...keep, missStreak: streak };
    const reason = `Missed reps on ${missed} sets → stay at ${stay}`;
    if (streak >= 2 && baseW && ex.type === 'weight') {
      const dropped = baseW.map((w) => roundTo(w * 0.925, 2.5));
      return finish(next, 'suggest', `${reason}. Two sessions in a row — consider dropping ~5–10% (${weightsLabel(baseW)} → ${weightsLabel(dropped)})`, {
        label: `Drop to ${weightsLabel(dropped)}`,
        patch: { ...withWeights(item, dropped), missStreak: 0 },
      });
    }
    if (streak >= 2) return finish(next, 'suggest', `${reason}. Two sessions in a row — consider an easier variation or fewer reps`);
    return finish(next, 'same', reason);
  };

  const kept = baseW ? withWeights(item, baseW) : item;

  // ---- Rule 6: bodyweight (pull-ups, chin-ups, dips…) — add reps, then suggest adding weight.
  if (ex.type === 'bodyweight') {
    const broken = ex.tracksUnbroken ? working.filter((s) => s?.done && s.unbroken === false).length : 0;
    const ub = ex.tracksUnbroken ? ' unbroken' : '';
    if (missed === 0 && broken === 0) {
      if (T < item.repsMax) {
        return finish({ ...kept, targetReps: T + 1, missStreak: 0 }, 'up', `All ${n} sets${ub} at ${T} → ${n}×${T + 1}`);
      }
      return finish(
        { ...kept, targetReps: T, missStreak: 0 },
        'suggest',
        `${n}×${T}${ub} done — time to add weight (e.g. +5 lb). Set a target weight in Program.`,
      );
    }
    if (missed === 0) {
      return finish({ ...kept, missStreak: 0 }, 'same', `All reps done but ${plural(broken, 'set')} not unbroken → stay at ${n}×${T}`);
    }
    return missedOutcome(kept);
  }

  if (!baseW) return { next: item }; // weight exercise with no weight logged or targeted

  // ---- Rule 5: double progression — reps first, then weight.
  if (item.rule === 'double') {
    const allTop = working.every((s) => repsOf(s) >= item.repsMax);
    if (allTop && grinds === 0) {
      const up = baseW.map((w) => w + inc);
      return finish(
        { ...withWeights(item, up), targetReps: item.repsMin, missStreak: 0 },
        'up',
        `All ${n} sets hit ${item.repsMax} → ${weightsLabel(baseW)} → ${weightsLabel(up)}, back to ${item.repsMin} reps`,
      );
    }
    if (missed === 0 && grinds === 0) {
      const t = Math.min(T + 1, item.repsMax);
      return finish({ ...kept, targetReps: t, missStreak: 0 }, 'up', `All ${n} sets hit ${T} reps → aim for ${t} at ${weightsLabel(baseW)}`);
    }
    if (missed === 0) {
      return finish({ ...kept, missStreak: 0 }, 'same', `All reps done but ${plural(grinds, 'set')} rated Grind → stay at ${weightsLabel(baseW)}`);
    }
    return missedOutcome(kept);
  }

  // ---- Rules 1–4: linear.
  if (missed === 0 && grinds === 0) {
    const up = baseW.map((w) => w + inc);
    return finish({ ...withWeights(item, up), missStreak: 0 }, 'up', `All ${n} sets clean → ${weightsLabel(baseW)} → ${weightsLabel(up)}`);
  }
  if (missed === 0) {
    return finish({ ...kept, missStreak: 0 }, 'same', `All reps done but ${plural(grinds, 'set')} rated Grind → stay at ${weightsLabel(baseW)}`);
  }
  return missedOutcome(kept);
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
 * Treadmill (V1 rule 9 + V2 §2.5). All intervals completed at their target speed →
 * +1 min per interval up to the max; at the max, speed goes up in two steps:
 * all at 8.5 → 9.0/9.0/8.5/8.5 → all at 9.0. Anything missed → same plan.
 */
export function progressIntervals(plan: IntervalPlan, s: Session): { next: IntervalPlan; change?: Change } {
  const ivs = s.intervals ?? [];
  if (!ivs.length) return { next: plan };
  const tgt = s.intervalTarget ?? { workSeconds: plan.workSeconds, speedMph: plan.speedMph, speedsMph: plan.speedsMph, incline: plan.incline };
  const speeds = planSpeeds({ count: plan.count, speedMph: tgt.speedMph, speedsMph: tgt.speedsMph });
  const ok = speeds.filter((sp, i) => {
    const iv = ivs[i];
    return iv && iv.completed && iv.speedMph >= sp - 1e-9 && iv.actualSeconds >= tgt.workSeconds;
  }).length;
  const fromPlan: IntervalPlan = { ...plan, workSeconds: tgt.workSeconds, speedMph: Math.min(...speeds), speedsMph: speeds };
  const from = intervalPlanLabel(fromPlan);
  const base = { name: 'Treadmill intervals' };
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
