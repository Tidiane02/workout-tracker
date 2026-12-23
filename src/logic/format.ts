import type { Exercise, LoggedExercise, LoggedSet, TemplateItem } from '../types';
import { fmtNum, fmtSec } from '../util';

/** Per-set target weights for a template row (length = sets), or undefined. */
export function itemWeights(item: TemplateItem): number[] | undefined {
  const sw = item.setWeights?.filter((w) => w != null && !Number.isNaN(w));
  if (sw && sw.length) {
    return Array.from({ length: item.sets }, (_, i) => sw[Math.min(i, sw.length - 1)]);
  }
  if (item.targetWeight != null) return Array.from({ length: item.sets }, () => item.targetWeight!);
  return undefined;
}

/** The rep count to aim for on every set right now. */
export function currentTargetReps(item: TemplateItem, ex?: Exercise): number {
  if (item.rule === 'double' || ex?.type === 'bodyweight') {
    return item.targetReps ?? (item.rule === 'double' ? item.repsMin : item.repsMax);
  }
  return item.repsMax;
}

/** "155/165 lb" — distinct consecutive weights. */
export function weightsLabel(ws?: number[]): string {
  if (!ws?.length) return '';
  const steps = ws.filter((w, i) => i === 0 || w !== ws[i - 1]);
  return steps.map(fmtNum).join('/') + ' lb';
}

/** "4 × 6 @ 155/165 lb", "3 × 8–10 (aim 9)", "3 × 30 s", "4 × 8/side @ 40 lb" */
export function targetLabel(item: TemplateItem, ex?: Exercise): string {
  const per = ex?.perSide ? '/side' : '';
  if (ex?.type === 'time') return `${item.sets} × ${item.targetSeconds ?? 30} s${per}`;
  const t = currentTargetReps(item, ex);
  if (ex?.type === 'bodyweight') {
    // Added weight shows as "+5 lb"; plain bodyweight has no weight (V2 §2.4).
    const added = item.targetWeight ? ` @ +${fmtNum(item.targetWeight)} lb` : '';
    return `${item.sets} × ${t}${per}${added}`;
  }
  let reps: string;
  if (item.repsMin !== item.repsMax && item.rule === 'double') {
    reps = `${item.repsMin}–${item.repsMax}${t !== item.repsMin ? ` (aim ${t})` : ''}`;
  } else {
    reps = String(t);
  }
  let s = `${item.sets} × ${reps}${per}`;
  const w = weightsLabel(itemWeights(item));
  if (w) s += ` @ ${w}`;
  if (item.distance) s += ` · ${item.distance} m`;
  return s;
}

function setText(s: LoggedSet, ex?: Exercise): string {
  if (ex?.type === 'time' || (s.seconds != null && s.reps == null)) return s.seconds != null ? `${s.seconds} s` : '—';
  const reps = s.reps != null ? String(s.reps) : '?';
  if (s.weight != null && ex?.type !== 'bodyweight') return `${fmtNum(s.weight)}×${reps}`;
  if (s.weight != null) return `+${fmtNum(s.weight)}×${reps}`;
  return reps;
}

/** Compact "155×6 ×2, 165×6, 165×4" summary of the sets actually done. */
export function summarizeSets(le: LoggedExercise, ex?: Exercise): string {
  const done = le.sets.filter((s) => s.done);
  if (!done.length) return 'no sets logged';
  const parts: { text: string; n: number; flag: string }[] = [];
  for (const s of done) {
    const text = setText(s, ex);
    const flag = s.repsLeft === 0 || (s.repsLeft == null && s.feel === 'grind') ? '!' : s.unbroken === false ? '*' : '';
    const last = parts[parts.length - 1];
    if (last && last.text === text && last.flag === flag) last.n++;
    else parts.push({ text, n: 1, flag });
  }
  return parts.map((p) => `${p.text}${p.flag}${p.n > 1 ? ` ×${p.n}` : ''}`).join(', ');
}

export function blockGroup(block: string): string | null {
  const m = /^([A-Z])\d+$/i.exec(block.trim());
  return m ? m[1].toUpperCase() : null;
}

export { fmtSec };
