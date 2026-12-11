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
  targetReps?: number; // v1+: current rep target (double progression / bodyweight)
  targetWeight?: number;
  setWeights?: number[]; // v1+: per-set weights for ramps, e.g. 155,155,165,165
  targetSeconds?: number;
  distance?: number; // v1+: metres, for sprints
  restSeconds: number;
  rule: Rule;
  notes?: string;
  missStreak?: number; // v1+: consecutive sessions with 2+ missed sets (rule 4)
}

export interface IntervalPlan {
  count: number;
  workSeconds: number;
  speedMph: number;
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
  feel?: Feel;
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
}

export interface Session {
  id: string;
  date: string; // ISO date (local) YYYY-MM-DD
  templateId?: string;
  name?: string; // v1+: free activities, e.g. "Indoor soccer"
  status: 'active' | 'done'; // v1+: in-progress sessions survive closing the app
  exercises: LoggedExercise[];
  intervals?: Interval[];
  intervalTarget?: { workSeconds: number; speedMph: number; incline?: number };
  note?: string;
  changes?: Change[];
  finishedAt?: string;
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

// ---- Future (v2) — tables exist in the database already, nothing writes to them yet.
export interface Profile {
  id: 'me';
  bodyweightLb?: number;
  proteinTargetG?: number;
}
export interface Readiness {
  date: string;
  legs?: number;
  sleep?: number;
  indoorSoccerYesterday?: boolean;
}
