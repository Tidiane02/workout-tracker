// Version 1 → Version 2 data upgrade (V2 spec §6). Pure: takes backup-style tables, returns new
// tables plus a list of what was changed. Used both for the one-time upgrade on the phone and for
// importing a Version 1 backup file. No database access here, so it runs in tests on a real backup.
import type { Exercise, ExerciseProgress, IntervalPlan, Session, Template, TemplateItem } from '../types';
import { fmtNum } from '../util';
import { itemWeights } from './format';
import { progressIntervals } from './progression';
import { mergeTemplate, progressKey, progressMap, stripItem } from './targets';

export const DATA_VERSION = 2;

export type Tables = Record<string, unknown[]>;

export interface MigrationResult {
  tables: Tables;
  notes: string[];
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null)) ?? ([] as unknown as T);

/** Finished sessions, oldest first: by date, then by finish time (§2.2). */
export function chronological(sessions: Session[]): Session[] {
  return sessions
    .filter((s) => s.status === 'done')
    .sort((a, b) => a.date.localeCompare(b.date) || (a.finishedAt ?? '').localeCompare(b.finishedAt ?? ''));
}

const topWeight = (i: TemplateItem): number | undefined => {
  const ws = itemWeights(i);
  return ws?.length ? Math.max(...ws) : undefined;
};

/** What Version 1's treadmill rule produced from a session (to recognise a plan it set). */
function v1NextPlan(plan: IntervalPlan, s: Session): { workSeconds: number; speedMph: number } {
  const tgt = s.intervalTarget ?? { workSeconds: plan.workSeconds, speedMph: plan.speedMph };
  const ivs = s.intervals ?? [];
  const ok = ivs.filter((i) => i.completed && i.speedMph >= tgt.speedMph - 1e-9 && i.actualSeconds >= tgt.workSeconds).length;
  if (ok < plan.count) return { workSeconds: tgt.workSeconds, speedMph: tgt.speedMph };
  if (tgt.workSeconds < plan.maxWorkSeconds) return { workSeconds: Math.min(tgt.workSeconds + 60, plan.maxWorkSeconds), speedMph: tgt.speedMph };
  return { workSeconds: tgt.workSeconds, speedMph: Math.round((tgt.speedMph + plan.speedStep) * 10) / 10 };
}

export function migrateV1ToV2(input: Tables, now = new Date().toISOString()): MigrationResult {
  const notes: string[] = [];
  const exercises = clone(input.exercises ?? []) as Exercise[];
  // Rows read the way the app showed them: if a shared record already exists (e.g. a session was
  // finished while an earlier upgrade attempt had failed), it is the current target for that row.
  const existing = progressMap(clone(input.progress ?? []) as ExerciseProgress[]);
  const templates = (clone(input.templates ?? []) as Template[]).map((t) => mergeTemplate(t, existing));
  const sessions = clone(input.sessions ?? []) as Session[];
  const exName = (id: string) => exercises.find((e) => e.id === id)?.name ?? id;

  // ---- §6.3: pushdown moves in 2.5 lb steps.
  const pushdown = exercises.find((e) => e.id === 'pushdown');
  if (pushdown && pushdown.increment === 5) {
    pushdown.increment = 2.5;
    notes.push(`${pushdown.name}: increment 5 → 2.5 lb`);
  }

  // ---- §2.2: one shared target per exercise + rep range.
  const done = chronological(sessions);
  /** Position of the latest finished session that trained this template row (-1 = never). */
  const lastTrained = (templateId: string, itemId: string) => {
    for (let k = done.length - 1; k >= 0; k--) {
      const s = done[k];
      if (s.templateId === templateId && s.exercises.some((e) => e.itemId === itemId && e.sets.some((x) => x.done))) return k;
    }
    return -1;
  };
  const groups = new Map<string, { t: Template; item: TemplateItem; rank: number }[]>();
  for (const t of templates) {
    for (const item of t.items) {
      const key = progressKey(item);
      groups.set(key, [...(groups.get(key) ?? []), { t, item, rank: lastTrained(t.id, item.id) }]);
    }
  }
  const progress: ExerciseProgress[] = [];
  for (const [key, entries] of groups) {
    const { exerciseId } = entries[0].item;
    const latest = entries.reduce((a, b) => (b.rank > a.rank ? b : a));
    // Weight: if templates disagree, the lower one (§6.3).
    const weighted = entries.filter((e) => topWeight(e.item) != null);
    const weightSrc = weighted.length ? weighted.reduce((a, b) => (topWeight(b.item)! < topWeight(a.item)! ? b : a)) : undefined;
    // Target reps and miss streak: from the template trained most recently.
    const repsSrc = latest.item.targetReps != null ? latest.item : entries.find((e) => e.item.targetReps != null)?.item;
    const p: ExerciseProgress = { id: key, exerciseId, missStreak: latest.item.missStreak ?? 0 };
    if (weightSrc?.item.targetWeight != null) p.targetWeight = weightSrc.item.targetWeight;
    if (weightSrc?.item.setWeights?.length) p.setWeights = [...weightSrc.item.setWeights];
    if (repsSrc?.targetReps != null) p.targetReps = repsSrc.targetReps;
    progress.push(p);

    const tops = [...new Set(weighted.map((e) => topWeight(e.item)))];
    if (tops.length > 1) {
      notes.push(
        `${exName(exerciseId)}: ${weighted.map((e) => `${fmtNum(topWeight(e.item))} lb in ${e.t.name}`).join(', ')} → shared ${fmtNum(topWeight(weightSrc!.item))} lb`,
      );
    }
  }

  // ---- Templates keep the plan only; treadmill gets one speed per interval (§2.5).
  for (const t of templates) {
    t.items = t.items.map(stripItem);
    const plan = t.intervalPlan;
    if (!plan || plan.speedsMph?.length) continue;
    let speeds = Array.from({ length: plan.count }, () => plan.speedMph);
    const latest = [...done].reverse().find((s) => s.templateId === t.id && s.intervals?.length);
    if (latest) {
      // If the current plan is exactly what Version 1 set after that session, redo that step with the
      // Version 2 rule (e.g. all at 8.5 → 9.0/9.0/8.5/8.5 instead of all at 9.0). Otherwise keep the plan.
      const v1 = v1NextPlan(plan, latest);
      if (v1.workSeconds === plan.workSeconds && Math.abs(v1.speedMph - plan.speedMph) < 1e-9) {
        const v2 = progressIntervals({ ...plan, speedsMph: undefined }, latest).next;
        speeds = v2.speedsMph ?? speeds;
        plan.speedMph = Math.min(...speeds);
      }
    }
    plan.speedsMph = speeds;
    if (speeds.some((s) => s !== speeds[0])) notes.push(`${t.name}: treadmill speeds ${speeds.map(fmtNum).join(' / ')} mph`);
  }

  // ---- Meta, and tables that are new or changed shape.
  const own = ['dataVersion', 'migratedAt', 'migrationNotes'];
  const meta = (clone(input.meta ?? []) as { key: string; value: unknown }[]).filter((m) => !own.includes(m.key));
  meta.push({ key: 'dataVersion', value: DATA_VERSION }, { key: 'migratedAt', value: now }, { key: 'migrationNotes', value: notes });
  const readiness = (clone(input.readiness ?? []) as Record<string, unknown>[]).map((r) => ({ ...r, id: r.id ?? `readiness-${r.date}` }));

  return {
    tables: {
      exercises,
      templates,
      sessions,
      meta,
      profile: clone(input.profile ?? []),
      readiness,
      progress,
      body: clone(input.body ?? []),
    },
    notes,
  };
}
