// Data model — follows WORKOUT_APP_SPEC.md §5, with a few additive fields (marked "v1+").

export type ExerciseType = 'weight' | 'bodyweight' | 'time' | 'interval';

export interface Exercise {
  id: string;
  name: string;
  type: ExerciseType;
  increment: number; // lb added on progression
  perSide?: boolean;
  mainLift?: boolean; // v1+: gets the ~10% re-entry drop after 7+ days off (rule 7)
  tracksUnbroken?: boolean; // v1+: pull-ups / chin-ups — log "unbroken" per set (rule 6)
  notes?: string;
}

export type Rule = 'double' | 'linear' | 'none';

export interface TemplateItem {
  id: string; // v1+: stable id of this row inside its template
  exerciseId: string;
  block: string; // "A1", "A2", "Power", "Core"...
  sets: number;
  repsMin: number;
  repsMax: number; // repsMin === repsMax for fixed reps
  targetSeconds?: number;
  distance?: number; // v1+: metres, for sprints
  restSeconds: number;
  rule: Rule;
  notes?: string;
  // Target fields. Since Version 2 these are stored in the shared ExerciseProgress record and only
  // filled in on the "merged" view of a template (logic/targets.ts). Stored Version 1 templates had them.
  targetReps?: number;
  targetWeight?: number;
  setWeights?: number[]; // per-set weights for ramps, e.g. 160,160,170,170
  missStreak?: number;
  hideAddWeightSessions?: number;
}

export interface IntervalPlan {
  count: number;
  workSeconds: number;
  speedMph: number; // base speed; `speedsMph` wins when present
  speedsMph?: number[]; // Version 2: one speed per interval, e.g. 9, 9, 8.5, 8.5
  incline?: number;
  recoverySeconds: number;
  recoverySpeedMph?: number;
  maxWorkSeconds: number; // rule 9: +1 min per interval up to this, then +speedStep
  speedStep: number;
}

export interface Template {
  id: string;
  name: string; // "Upper A"
  subtitle?: string; // "Strength + Size"
  notes?: string;
  order: number;
  items: TemplateItem[];
  intervalPlan?: IntervalPlan;
}

export type Feel = 'easy' | 'solid' | 'grind';

export interface LoggedSet {
  weight?: number;
  reps?: number;
  seconds?: number;
  distance?: number;
  feel?: Feel; // Version 1 rating — kept as is, never converted
  repsLeft?: RepsLeft; // Version 2 rating
  done: boolean;
  unbroken?: boolean;
}

export interface LoggedExercise {
  exerciseId: string;
  block: string;
  sets: LoggedSet[];
  note?: string;
  itemId?: string; // template row this came from (undefined = added ad hoc)
  restSeconds?: number;
}

export interface Interval {
  targetSeconds: number;
  actualSeconds: number;
  speedMph: number;
  incline?: number;
  completed: boolean;
}

export type ChangeKind = 'up' | 'same' | 'suggest' | 'down';

/** One line of the "what changed" summary after finishing a session. */
export interface Change {
  exerciseId?: string; // undefined = treadmill intervals
  itemId?: string;
  name: string;
  kind: ChangeKind;
  from: string;
  to: string;
  reason: string;
  /** Optional alternative the user can apply with one tap (e.g. a 5–10% drop). */
  alt?: { label: string; patch: Partial<TemplateItem> };
  /** Version 2: a choice of one-tap actions, e.g. "Add 5 lb" / "Not yet" (spec V2 §2.4). */
  actions?: ChangeAction[];
}

export interface ChangeAction {
  label: string;
  /** Shown after it was applied. */
  done: string;
  patch: Partial<TemplateItem>;
}

export interface Session {
  id: string;
  date: string; // ISO date (local) YYYY-MM-DD
  templateId?: string;
  name?: string; // v1+: free activities, e.g. "Indoor soccer"
  status: 'active' | 'done'; // v1+: in-progress sessions survive closing the app
  exercises: LoggedExercise[];
  intervals?: Interval[];
  intervalTarget?: { workSeconds: number; speedMph: number; speedsMph?: number[]; incline?: number };
  note?: string;
  changes?: Change[];
  finishedAt?: string;
  // Version 2
  mode?: 'full' | 'light';
  readinessId?: string;
  soccer?: { type: 'indoor' | 'pickup' | 'ball'; minutes?: number; effort: 'light' | 'full' };
}

/** 0 = Sunday. Value = template id, or 'rest' | 'easy' | 'ball'. */
export type Schedule = Record<number, string>;

export interface Milestone {
  id: string;
  label: string;
  kind: 'lift' | 'intervals';
  exerciseId?: string;
  weight?: number;
  sets: number;
  reps?: number;
  unbroken?: boolean;
  minutes?: number;
  speedMph?: number;
  goal?: boolean;
}

// ---- Version 2 (WORKOUT_APP_V2_SPEC.md §6.2)

export type RepsLeft = 0 | 1 | 2 | 3 | 4; // 4 = "4 or more"

/**
 * The shared target for one exercise + rep range (§2.2). Template rows with the same exercise and
 * the same repsMin–repsMax read and write this one record; the number of sets stays per template.
 */
export interface ExerciseProgress {
  id: string; // `${exerciseId}:${repsMin}-${repsMax}`
  exerciseId: string;
  targetWeight?: number; // added weight for bodyweight exercises
  setWeights?: number[];
  targetReps?: number;
  missStreak: number;
  hideAddWeightSessions?: number; // counts down after "Not yet"
}

export interface Readiness {
  id: string;
  date: string;
  legs: 'fresh' | 'bit-sore' | 'very-sore';
  sleep: 'under6' | '6to7' | '7plus';
  soccer: 'none' | 'light' | 'full';
  pain: boolean;
  suggestion: 'full' | 'light' | 'swap';
  chosen: 'full' | 'light' | 'swap';
}

export interface BodyLog {
  date: string; // one per day
  weightLb?: number;
  proteinG?: number;
  creatine?: boolean;
  note?: string;
}

export interface Profile {
  id: 'me';
  proteinMinG: number;
  proteinMaxG: number;
  gainMinLbPerMonth: number;
  gainMaxLbPerMonth: number;
  creatineStart?: string;
}

/** A full copy of the data kept inside the app (e.g. the Version 1 copy taken before upgrading). */
export interface Snapshot {
  id: string; // 'v1-before-upgrade' | 'before-import'
  label: string;
  createdAt: string;
  backup: unknown; // a Backup object (see logic/backup.ts)
}
