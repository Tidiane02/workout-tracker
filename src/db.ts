import Dexie, { type Table } from 'dexie';
import type { Exercise, Milestone, Profile, Readiness, Schedule, Session, Template } from './types';
import { seedExercises, seedGoals, seedMilestones, seedSchedule, seedSessions, seedTemplates } from './seed';

export interface MetaRow {
  key: string;
  value: unknown;
}

export interface MetaMap {
  schedule: Schedule;
  milestones: Milestone[];
  goals: string[];
  seededAt: string;
}

class WorkoutDB extends Dexie {
  exercises!: Table<Exercise, string>;
  templates!: Table<Template, string>;
  sessions!: Table<Session, string>;
  meta!: Table<MetaRow, string>;
  // v2-ready tables (unused in v1)
  profile!: Table<Profile, string>;
  readiness!: Table<Readiness, string>;

  constructor() {
    super('workout-tracker');
    this.version(1).stores({
      exercises: 'id, name',
      templates: 'id, order',
      sessions: 'id, date, status, templateId',
      meta: 'key',
      profile: 'id',
      readiness: 'date',
    });
  }
}

export const db = new WorkoutDB();

export const ALL_TABLES = ['exercises', 'templates', 'sessions', 'meta', 'profile', 'readiness'] as const;

export async function getMeta<K extends keyof MetaMap>(key: K): Promise<MetaMap[K] | undefined> {
  const row = await db.meta.get(key);
  return row?.value as MetaMap[K] | undefined;
}

export async function setMeta<K extends keyof MetaMap>(key: K, value: MetaMap[K]): Promise<void> {
  await db.meta.put({ key, value });
}

/** Preloads the program and history on first launch (spec §8). */
export async function ensureSeeded(): Promise<void> {
  await db.transaction('rw', db.exercises, db.templates, db.sessions, db.meta, async () => {
    if (await db.meta.get('seededAt')) return;
    await db.exercises.bulkPut(seedExercises);
    await db.templates.bulkPut(seedTemplates);
    await db.sessions.bulkPut(seedSessions);
    await setMeta('schedule', seedSchedule);
    await setMeta('milestones', seedMilestones);
    await setMeta('goals', seedGoals);
    await setMeta('seededAt', new Date().toISOString());
  });
}
