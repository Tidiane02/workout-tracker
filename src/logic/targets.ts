// Shared targets (V2 spec §2.2). Pure helpers — no database access, so they run in tests too.
//
// Stored templates hold the plan (exercise, sets, rep range, rest, rule…). The target itself
// (weight, per-set weights, target reps, miss streak) lives in one ExerciseProgress record per
// exercise + rep range, shared by every template that has that exercise with that rep range.
// The app works on a "merged" view of each template, where every row carries its shared target.
import type { ExerciseProgress, Template, TemplateItem } from '../types';

export const progressKey = (i: Pick<TemplateItem, 'exerciseId' | 'repsMin' | 'repsMax'>): string =>
  `${i.exerciseId}:${i.repsMin}-${i.repsMax}`;

const TARGET_FIELDS = ['targetWeight', 'setWeights', 'targetReps', 'missStreak', 'hideAddWeightSessions'] as const;

/** Row with its shared target filled in. A row with no record yet keeps its own (Version 1) values. */
export function mergeItem(item: TemplateItem, progress: Map<string, ExerciseProgress>): TemplateItem {
  const p = progress.get(progressKey(item));
  if (!p) return item;
  const merged: TemplateItem = { ...item };
  for (const f of TARGET_FIELDS) delete merged[f];
  if (p.targetWeight != null) merged.targetWeight = p.targetWeight;
  if (p.setWeights?.length) merged.setWeights = [...p.setWeights];
  if (p.targetReps != null) merged.targetReps = p.targetReps;
  merged.missStreak = p.missStreak ?? 0;
  if (p.hideAddWeightSessions != null) merged.hideAddWeightSessions = p.hideAddWeightSessions;
  return merged;
}

export function mergeTemplate(t: Template, progress: Map<string, ExerciseProgress>): Template {
  return { ...t, items: t.items.map((i) => mergeItem(i, progress)) };
}

export function progressMap(list: ExerciseProgress[]): Map<string, ExerciseProgress> {
  return new Map(list.map((p) => [p.id, p]));
}

/** The plan part of a row, as stored in the template (no target fields). */
export function stripItem(item: TemplateItem): TemplateItem {
  const plain: TemplateItem = { ...item };
  for (const f of TARGET_FIELDS) delete plain[f];
  return plain;
}

/** The target part of a merged row, as stored in ExerciseProgress. */
export function progressFromItem(item: TemplateItem, existing?: ExerciseProgress): ExerciseProgress {
  const p: ExerciseProgress = {
    ...(existing ?? {}),
    id: progressKey(item),
    exerciseId: item.exerciseId,
    missStreak: item.missStreak ?? existing?.missStreak ?? 0,
  };
  // Copy the merged values exactly, including "no value" (e.g. per-set weights cleared in the editor).
  if (item.targetWeight != null) p.targetWeight = item.targetWeight;
  else delete p.targetWeight;
  if (item.setWeights?.length) p.setWeights = [...item.setWeights];
  else delete p.setWeights;
  if (item.targetReps != null) p.targetReps = item.targetReps;
  else delete p.targetReps;
  if (item.hideAddWeightSessions) p.hideAddWeightSessions = item.hideAddWeightSessions;
  else delete p.hideAddWeightSessions;
  return p;
}

/** Per-interval speeds of a treadmill plan (V2 §2.5), always `count` long. */
export function planSpeeds(plan: { count: number; speedMph: number; speedsMph?: number[] }): number[] {
  const s = plan.speedsMph?.length ? plan.speedsMph : [plan.speedMph];
  return Array.from({ length: plan.count }, (_, i) => s[Math.min(i, s.length - 1)]);
}
