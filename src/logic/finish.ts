import { db } from '../db';
import type { Change, Session, Template, TemplateItem } from '../types';
import { daysBetween, fmtShort } from '../util';
import { DETRAIN_DAYS, lastTrainingDate } from './build';
import { targetLabel } from './format';
import { progressIntervals, progressItem } from './progression';
import { mergeTemplate, progressFromItem, progressKey, progressMap, stripItem } from './targets';

/** Why a session is light (V2 §2.3 rule 1), or undefined. 7+ days off counts as light (§2.3). */
export function lightReason(s: Session, sessions: Session[]): string | undefined {
  if (s.mode === 'light') return 'Light version';
  const last = lastTrainingDate(sessions.filter((x) => x.id !== s.id), s.date);
  const gap = last ? daysBetween(last, s.date) : 0;
  return gap >= DETRAIN_DAYS ? `Back after ${gap} days` : undefined;
}

/** Template row (any template) by its id. */
export function rowFinder(templates: Template[]): (itemId?: string) => TemplateItem | undefined {
  const map = new Map(templates.flatMap((t) => t.items.map((i) => [i.id, i] as const)));
  return (itemId) => (itemId ? map.get(itemId) : undefined);
}

/**
 * Finishes a session: applies the progression rules to its template (next targets),
 * stores the reasons on the session, and marks it done. Returns the saved session.
 * Targets are shared (V2 §2.2): only the rows trained here write their shared target, and the
 * latest session decides — a session dated before one already finished doesn't change that target.
 */
export async function finishSession(s: Session): Promise<Session> {
  return db.transaction('rw', [db.sessions, db.templates, db.exercises, db.progress], async () => {
    const changes: Change[] = [];
    const sessions = await db.sessions.toArray();
    const light = lightReason(s, sessions);
    const stored = s.templateId ? await db.templates.get(s.templateId) : undefined;
    if (stored) {
      const progress = progressMap(await db.progress.toArray());
      const template = mergeTemplate(stored, progress);
      const rowOf = rowFinder(await db.templates.toArray());
      const later = sessions.filter((x) => x.status === 'done' && x.id !== s.id && x.date > s.date);
      /** A later finished session that already trained this row's exercise + rep range. */
      const laterFor = (item: TemplateItem) =>
        later.find((x) => x.exercises.some((le) => le.sets.some((z) => z.done) && rowOf(le.itemId) && progressKey(rowOf(le.itemId)!) === progressKey(item)));

      const exMap = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
      const items = [...template.items];
      const trained: TemplateItem[] = [];
      for (const le of s.exercises) {
        const idx = items.findIndex((i) => i.id === le.itemId);
        if (idx < 0) continue;
        const ex = exMap.get(items[idx].exerciseId);
        const newer = laterFor(items[idx]);
        if (newer && ex && le.sets.some((z) => z.done)) {
          const label = targetLabel(items[idx], ex);
          changes.push({ exerciseId: ex.id, itemId: items[idx].id, name: ex.name, kind: 'same', from: label, to: label, reason: `The ${fmtShort(newer.date)} session is more recent and already set this target → unchanged` });
          continue;
        }
        const { next, change } = progressItem(items[idx], ex, le, { light });
        items[idx] = next;
        trained.push(next);
        if (change) changes.push(change);
      }
      let intervalPlan = template.intervalPlan;
      const newerIntervals = later.some((x) => x.templateId === s.templateId && x.intervals?.some((i) => i.completed));
      if (intervalPlan && s.intervals?.length && !newerIntervals) {
        const r = progressIntervals(intervalPlan, s, { light });
        intervalPlan = r.next;
        if (r.change) changes.unshift(r.change);
      }
      await db.templates.put({ ...stored, items: items.map(stripItem), intervalPlan });
      for (const item of trained) await db.progress.put(progressFromItem(item, await db.progress.get(progressKey(item))));
    }
    const saved: Session = { ...s, status: 'done', changes, finishedAt: new Date().toISOString(), ...(light ? { mode: 'light' as const } : {}) };
    await db.sessions.put(saved);
    return saved;
  });
}

/** Applies a one-tap choice from the summary or the session ("drop 5–10%", "Add 5 lb", "Not yet"). */
export async function applyAlt(templateId: string, itemId: string, patch: Partial<TemplateItem>): Promise<void> {
  await db.transaction('rw', db.templates, db.progress, async () => {
    const stored = await db.templates.get(templateId);
    const t = stored && mergeTemplate(stored, progressMap(await db.progress.toArray()));
    const item = t?.items.find((i) => i.id === itemId);
    if (!item) return;
    const next = { ...item, ...patch };
    await db.progress.put(progressFromItem(next, await db.progress.get(progressKey(next))));
  });
}
