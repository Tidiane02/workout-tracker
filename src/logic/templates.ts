// Reading and saving templates together with their shared targets (database side of targets.ts).
import { db } from '../db';
import type { Template, TemplateItem } from '../types';
import { mergeTemplate, progressFromItem, progressKey, progressMap, stripItem } from './targets';

/** All templates, in order, each row carrying its shared target. Safe to use with useLive(). */
export async function loadTemplates(): Promise<Template[]> {
  const [templates, progress] = await Promise.all([db.templates.orderBy('order').toArray(), db.progress.toArray()]);
  const map = progressMap(progress);
  return templates.map((t) => mergeTemplate(t, map));
}

export async function loadTemplate(id: string): Promise<Template | undefined> {
  const [t, progress] = await Promise.all([db.templates.get(id), db.progress.toArray()]);
  return t ? mergeTemplate(t, progressMap(progress)) : undefined;
}

/**
 * Saves a merged template: the plan goes to the template, each row's target to its shared record.
 * Pass `onlyItems` to write the targets of those rows only (e.g. the rows trained in a session).
 */
export async function saveTemplate(t: Template, onlyItems?: TemplateItem[]): Promise<void> {
  await db.transaction('rw', db.templates, db.progress, async () => {
    await db.templates.put({ ...t, items: t.items.map(stripItem) });
    for (const item of onlyItems ?? t.items) {
      const existing = await db.progress.get(progressKey(item));
      await db.progress.put(progressFromItem(item, existing));
    }
  });
}
