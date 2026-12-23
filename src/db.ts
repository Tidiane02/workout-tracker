import Dexie, { type Table } from 'dexie';
import type {
  BodyLog,
  Exercise,
  ExerciseProgress,
  Milestone,
  Profile,
  Readiness,
  Schedule,
  Session,
  Snapshot,
  Template,
} from './types';
import type { WeekOverrides } from './logic/readiness';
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
  /** Shape of the stored data: missing = Version 1, 2 = Version 2 (see logic/migrate.ts). */
  dataVersion: number;
  migratedAt: string;
  /** What the upgrade changed (e.g. "Triceps pushdown: 42.5 lb in Upper A, 40 lb in Upper B → shared 40 lb"). */
  migrationNotes: string[];
  /** This week's swaps (V2 §4.2) — the saved weekly schedule never changes. */
  weekOverrides: WeekOverrides;
  /** When the default targets and the first weigh-in were added (V2 §5). */
  bodySeeded: string;
}

class WorkoutDB extends Dexie {
  exercises!: Table<Exercise, string>;
  templates!: Table<Template, string>;
  sessions!: Table<Session, string>;
  meta!: Table<MetaRow, string>;
  profile!: Table<Profile, string>;
  readiness!: Table<Readiness, string>;
  // Version 2
  progress!: Table<ExerciseProgress, string>;
  body!: Table<BodyLog, string>;
  snapshots!: Table<Snapshot, string>;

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
    // `readiness` changes its key from `date` to `id`. IndexedDB can't change a key in place, so the
    // table is dropped (it was never written to in Version 1) and created again in the next version.
    this.version(2).stores({ readiness: null });
    // Schema only. Moving the data into the new shape is done by logic/upgrade.ts in one transaction,
    // after a full Version 1 copy has been saved.
    this.version(3).stores({
      readiness: 'id, date',
      progress: 'id, exerciseId',
      body: 'date',
      snapshots: 'id',
    });
  }
}

export const db = new WorkoutDB();

/** Tables that hold the user's data and go into backups (snapshots are not exported). */
export const DATA_TABLES = ['exercises', 'templates', 'sessions', 'meta', 'profile', 'readiness', 'progress', 'body'] as const;
export type DataTable = (typeof DATA_TABLES)[number];

export async function getMeta<K extends keyof MetaMap>(key: K): Promise<MetaMap[K] | undefined> {
  const row = await db.meta.get(key);
  return row?.value as MetaMap[K] | undefined;
}

export async function setMeta<K extends keyof MetaMap>(key: K, value: MetaMap[K]): Promise<void> {
  await db.meta.put({ key, value });
}

/** Preloads the program and history on first launch (spec §8). The seed is Version 1 data; the upgrade runs next. */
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
