import { db } from '../db';
import type { Change, Session, TemplateItem } from '../types';
import { progressIntervals, progressItem } from './progression';

/**
 * Finishes a session: applies the progression rules to its template (next targets),
 * stores the reasons on the session, and marks it done. Returns the saved session.
 */
export async function finishSession(s: Session): Promise<Session> {
  return db.transaction('rw', db.sessions, db.templates, db.exercises, async () => {
    const changes: Change[] = [];
    const template = s.templateId ? await db.templates.get(s.templateId) : undefined;
    if (template) {
      const exMap = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
      const items = [...template.items];
      for (const le of s.exercises) {
        const idx = items.findIndex((i) => i.id === le.itemId);
        if (idx < 0) continue;
        const { next, change } = progressItem(items[idx], exMap.get(items[idx].exerciseId), le);
        items[idx] = next;
        if (change) changes.push(change);
      }
      let intervalPlan = template.intervalPlan;
      if (intervalPlan && s.intervals?.length) {
        const r = progressIntervals(intervalPlan, s);
        intervalPlan = r.next;
        if (r.change) changes.unshift(r.change);
      }
      await db.templates.put({ ...template, items, intervalPlan });
    }
    const saved: Session = { ...s, status: 'done', changes, finishedAt: new Date().toISOString() };
    await db.sessions.put(saved);
    return saved;
  });
}

/** Applies a one-tap alternative from the summary (e.g. "drop 5–10%"). */
export async function applyAlt(templateId: string, itemId: string, patch: Partial<TemplateItem>): Promise<void> {
  await db.transaction('rw', db.templates, async () => {
    const t = await db.templates.get(templateId);
    if (!t) return;
    await db.templates.put({ ...t, items: t.items.map((i) => (i.id === itemId ? { ...i, ...patch } : i)) });
  });
}
