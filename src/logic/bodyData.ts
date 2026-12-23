// Database side of logic/body.ts.
import { db } from '../db';
import type { BodyLog, Profile } from '../types';
import { DEFAULT_PROFILE, FIRST_ENTRY } from './body';

/** Adds the default targets and the first weigh-in (V2 §5) once. Never overwrites what's there. */
export async function ensureBodyDefaults(): Promise<void> {
  await db.transaction('rw', db.profile, db.body, db.meta, async () => {
    if (!(await db.profile.get('me'))) await db.profile.put(DEFAULT_PROFILE);
    if (await db.meta.get('bodySeeded')) return;
    if (!(await db.body.get(FIRST_ENTRY.date))) await db.body.put(FIRST_ENTRY);
    await db.meta.put({ key: 'bodySeeded', value: new Date().toISOString() });
  });
}

export async function getProfile(): Promise<Profile> {
  return ((await db.profile.get('me')) as Profile | undefined) ?? DEFAULT_PROFILE;
}

export async function saveProfile(p: Profile): Promise<void> {
  await db.profile.put(p);
}

/** Changes one day's log (one row per day). Empty rows are removed. */
export async function updateDay(date: string, patch: Partial<BodyLog>): Promise<void> {
  await db.transaction('rw', db.body, async () => {
    const next: BodyLog = { ...((await db.body.get(date)) ?? { date }), ...patch, date };
    for (const k of Object.keys(next) as (keyof BodyLog)[]) if (next[k] === undefined) delete next[k];
    if (next.weightLb == null && !next.proteinG && !next.creatine && !next.note) await db.body.delete(date);
    else await db.body.put(next);
  });
}

export async function addProtein(date: string, grams: number): Promise<void> {
  await db.transaction('rw', db.body, async () => {
    const cur = await db.body.get(date);
    const total = Math.max(0, Math.round(((cur?.proteinG ?? 0) + grams) * 10) / 10);
    await updateDay(date, { proteinG: total || undefined });
  });
}
