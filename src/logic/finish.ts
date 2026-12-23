import { db } from '../db';
import type { Change, Session, TemplateItem } from '../types';
import { progressIntervals, progressItem } from './progression';
import { mergeTemplate, progressFromItem, progressKey, progressMap, stripItem } from './targets';

/**
 * Finishes a session: applies the progression rules to its template (next targets),
 * stores the reasons on the session, and marks it done. Returns the saved session.
 * Targets are shared (V2 §2.2): only the rows trained here write their shared target.
 */
export async function finishSession(s: Session): Promise<Session> {
  return db.transaction('rw', [db.sessions, db.templates, db.exercises, db.progress], async () => {
    const changes: Change[] = [];
    const stored = s.templateId ? await db.templates.get(s.templateId) : undefined;
    if (stored) {
      const template = mergeTemplate(stored, progressMap(await db.progress.toArray()));
      const exMap = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
      const items = [...template.items];
      const trained: TemplateItem[] = [];
      for (const le of s.exercises) {
        const idx = items.findIndex((i) => i.id === le.itemId);
        if (idx < 0) continue;
        const { next, change } = progressItem(items[idx], exMap.get(items[idx].exerciseId), le);
        items[idx] = next;
        trained.push(next);
        if (change) changes.push(change);
      }
      let intervalPlan = template.intervalPlan;
      if (intervalPlan && s.intervals?.length) {
        const r = progressIntervals(intervalPlan, s);
        intervalPlan = r.next;
        if (r.change) changes.unshift(r.change);
      }
      await db.templates.put({ ...stored, items: items.map(stripItem), intervalPlan });
      for (const item of trained) await db.progress.put(progressFromItem(item, await db.progress.get(progressKey(item))));
    }
    const saved: Session = { ...s, status: 'done', changes, finishedAt: new Date().toISOString() };
    await db.sessions.put(saved);
    return saved;
  });
}

/** Applies a one-tap alternative from the summary (e.g. "drop 5–10%"). */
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
