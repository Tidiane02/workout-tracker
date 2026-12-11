// Seed data — spec §8. Loaded once on first launch; everything is editable afterwards.
import type {
  Exercise,
  ExerciseType,
  Feel,
  Interval,
  LoggedExercise,
  LoggedSet,
  Milestone,
  Schedule,
  Session,
  Template,
  TemplateItem,
} from './types';

// ---------------------------------------------------------------- exercises
const ex = (id: string, name: string, type: ExerciseType, increment: number, extra: Partial<Exercise> = {}): Exercise => ({
  id, name, type, increment, ...extra,
});

export const seedExercises: Exercise[] = [
  // Upper A
  ex('mb-rot', 'Med ball rotational throw', 'weight', 2, { perSide: true }),
  ex('bench', 'Barbell bench press', 'weight', 5, { mainLift: true }),
  ex('pullup', 'Pull-ups', 'bodyweight', 5, { tracksUnbroken: true }),
  ex('hk-ohp', 'Half-kneeling single-arm overhead press', 'weight', 5, { perSide: true }),
  ex('sa-row', 'Single-arm dumbbell row', 'weight', 5, { perSide: true }),
  ex('lat-raise', 'Dumbbell lateral raise', 'weight', 2.5),
  ex('face-pull', 'Face pull', 'weight', 2.5),
  ex('incline-curl', 'Incline dumbbell curl', 'weight', 5),
  ex('pushdown', 'Triceps rope pushdown', 'weight', 5),
  ex('pallof', 'Pallof press (2 s hold)', 'weight', 2.5, { perSide: true }),
  // Upper B
  ex('mb-chest', 'Med ball chest pass', 'weight', 2),
  ex('cg-bench', 'Close-grip bench press', 'weight', 5, { mainLift: true }),
  ex('chinup', 'Chin-ups', 'bodyweight', 5, { tracksUnbroken: true }),
  ex('incline-db', 'Incline dumbbell press', 'weight', 5),
  ex('cs-row', 'Chest-supported dumbbell row', 'weight', 5),
  ex('dips', 'Dips', 'bodyweight', 5),
  ex('chest-fly', 'Chest fly (cable or DB)', 'weight', 5),
  ex('hollow', 'Hollow body hold', 'time', 5),
  // Lower
  ex('broad-jump', 'Broad jump', 'bodyweight', 0),
  ex('skater', 'Lateral skater bound', 'bodyweight', 0, { perSide: true }),
  ex('front-squat', 'Front squat', 'weight', 5, { mainLift: true }),
  ex('dead-bug', 'Weighted dead bug', 'weight', 2.5, { perSide: true }),
  ex('sl-rdl', 'Single-leg RDL', 'weight', 5, { perSide: true }),
  ex('lat-lunge', 'Lateral lunge', 'weight', 5, { perSide: true }),
  ex('leg-press', 'Leg press', 'weight', 10, { notes: '450 lb = 5 plates (45s) per side' }),
  ex('ham-curl', 'Hamstring curl (3 s lowering)', 'weight', 5),
  ex('calf-raise', 'Calf raise', 'bodyweight', 0),
  ex('copenhagen', 'Copenhagen plank', 'time', 5, { perSide: true }),
  // Conditioning
  ex('sprints', 'Sprints', 'interval', 0),
  ex('hammer-curl', 'Hammer curl', 'weight', 5),
  ex('oh-tri', 'Overhead DB triceps extension', 'weight', 5),
  ex('rev-crunch', 'Hanging reverse crunch', 'bodyweight', 0),
  // Only in past sessions
  ex('db-bench', 'Dumbbell bench press', 'weight', 5),
  ex('step-up', 'Step-up', 'weight', 5, { perSide: true }),
  ex('nordic', 'Nordic curl', 'bodyweight', 0),
  ex('landmine', 'Landmine press', 'weight', 5),
  ex('curl-press', 'Curl-to-press', 'weight', 5),
  ex('knee-raise', 'Hanging knee raise', 'bodyweight', 0),
];

// ---------------------------------------------------------------- templates
const it = (
  exerciseId: string,
  block: string,
  sets: number,
  repsMin: number,
  repsMax: number,
  extra: Partial<TemplateItem> = {},
): TemplateItem => ({
  id: `${exerciseId}-${block}`.toLowerCase(),
  exerciseId, block, sets, repsMin, repsMax,
  restSeconds: 75,
  rule: 'linear',
  ...extra,
});

export const seedTemplates: Template[] = [
  {
    id: 'upper-a',
    name: 'Upper A',
    subtitle: 'Strength + Size',
    notes: 'Rest 2 min on strength work, 60–75 s on accessories.',
    order: 0,
    items: [
      it('mb-rot', 'Power', 3, 6, 6, { targetWeight: 14, rule: 'none', restSeconds: 60, notes: '14 lb ball' }),
      it('bench', 'A1', 4, 6, 6, { setWeights: [155, 155, 165, 165], targetWeight: 165, restSeconds: 120 }),
      it('pullup', 'A2', 4, 6, 8, { targetReps: 8, restSeconds: 120 }),
      it('hk-ohp', 'B1', 3, 8, 8, { targetWeight: 40 }),
      it('sa-row', 'B2', 3, 10, 10, { targetWeight: 50 }),
      it('lat-raise', 'C1', 3, 15, 15, { targetWeight: 15, restSeconds: 60 }),
      it('face-pull', 'C2', 3, 15, 15, { targetWeight: 27.5, restSeconds: 60 }),
      it('incline-curl', 'D1', 3, 10, 10, { targetWeight: 20, restSeconds: 60 }),
      it('pushdown', 'D2', 3, 12, 12, { targetWeight: 32.5, restSeconds: 60 }),
      it('pallof', 'Core', 2, 10, 10, { targetWeight: 22.5, restSeconds: 60 }),
    ],
  },
  {
    id: 'upper-b',
    name: 'Upper B',
    subtitle: 'Size + Bench Support',
    order: 1,
    items: [
      it('mb-chest', 'Power', 3, 6, 6, { targetWeight: 14, rule: 'none', restSeconds: 60, notes: '10–14 lb ball' }),
      it('cg-bench', 'A1', 3, 8, 8, { targetWeight: 135, restSeconds: 120 }),
      it('chinup', 'A2', 4, 6, 8, { targetReps: 8, restSeconds: 120 }),
      it('incline-db', 'B1', 3, 8, 8, { targetWeight: 50 }),
      it('cs-row', 'B2', 3, 10, 10, { targetWeight: 40 }),
      it('dips', 'C1', 3, 8, 10, { rule: 'double', targetReps: 8 }),
      it('chest-fly', 'C2', 3, 12, 12, { targetWeight: 25, restSeconds: 60 }),
      it('lat-raise', 'D1', 3, 15, 15, { targetWeight: 15, restSeconds: 60 }),
      it('pushdown', 'D2', 2, 12, 12, { targetWeight: 32.5, restSeconds: 60 }),
      it('hollow', 'Core', 3, 1, 1, { targetSeconds: 30, rule: 'none', restSeconds: 45 }),
    ],
  },
  {
    id: 'lower',
    name: 'Lower',
    subtitle: 'Strength + Size',
    order: 2,
    items: [
      it('broad-jump', 'Power', 4, 3, 3, { rule: 'none', restSeconds: 60 }),
      it('skater', 'Power', 3, 4, 4, { rule: 'none', restSeconds: 60 }),
      it('front-squat', 'A1', 4, 6, 6, { setWeights: [165, 165, 175, 175], targetWeight: 175, restSeconds: 120 }),
      it('dead-bug', 'A2', 3, 8, 8, { targetWeight: 10, rule: 'none', restSeconds: 60, notes: '2 × 10 lb DBs. Or hollow body hold 3 × 30 s.' }),
      it('sl-rdl', 'B1', 3, 8, 8, { targetWeight: 45, notes: '45–50 lb' }),
      it('lat-lunge', 'B2', 3, 6, 6, { targetWeight: 40 }),
      it('leg-press', 'C1', 3, 10, 10, { targetWeight: 450, notes: '5 plates/side' }),
      it('ham-curl', 'C2', 3, 10, 10, { targetWeight: 60, notes: '60–70 lb, 3 s lowering' }),
      it('calf-raise', 'D1', 3, 12, 12, { rule: 'none', restSeconds: 60 }),
      it('copenhagen', 'D2', 2, 1, 1, { targetSeconds: 30, rule: 'none', restSeconds: 45 }),
    ],
  },
  {
    id: 'conditioning',
    name: 'Conditioning',
    subtitle: 'Treadmill intervals + sprints',
    notes: 'Warm-up 10 min first. Recovery between intervals: easy jog 5–6 mph.',
    order: 3,
    intervalPlan: {
      count: 4,
      workSeconds: 240,
      speedMph: 8.5,
      incline: 1.5,
      recoverySeconds: 180,
      recoverySpeedMph: 5.5,
      maxWorkSeconds: 240,
      speedStep: 0.5,
    },
    items: [
      it('sprints', 'Sprints', 2, 5, 5, { rule: 'none', restSeconds: 120, notes: 'Walk-back recovery, 2 min between sets' }),
      it('hammer-curl', 'F1', 3, 10, 10, { targetWeight: 25, restSeconds: 60 }),
      it('oh-tri', 'F2', 3, 12, 12, { targetWeight: 45, restSeconds: 60 }),
      it('rev-crunch', 'F3', 2, 15, 15, { rule: 'none', restSeconds: 60 }),
    ],
  },
];

export const seedSchedule: Schedule = {
  0: 'ball',
  1: 'upper-a',
  2: 'easy',
  3: 'conditioning',
  4: 'easy',
  5: 'lower',
  6: 'upper-b',
};

export const seedGoals = [
  'Bench press 225 lb for 1 rep (two 45 lb plates per side). Current estimated max ≈ 198 lb.',
  'Stamina for a full 90 minutes as a box-to-box soccer midfielder.',
  'Build muscle and get stronger overall.',
];

export const seedMilestones: Milestone[] = [
  { id: 'm-bench-175', label: 'Bench 175 lb × 4×6', kind: 'lift', exerciseId: 'bench', weight: 175, sets: 4, reps: 6 },
  { id: 'm-bench-185', label: 'Bench 185 lb × 5', kind: 'lift', exerciseId: 'bench', weight: 185, sets: 1, reps: 5 },
  { id: 'm-bench-205', label: 'Bench 205 lb × 3', kind: 'lift', exerciseId: 'bench', weight: 205, sets: 1, reps: 3 },
  { id: 'm-bench-225', label: 'Bench 225 lb × 1', kind: 'lift', exerciseId: 'bench', weight: 225, sets: 1, reps: 1, goal: true },
  { id: 'm-fsq-175', label: 'Front squat 4×6 @ 175 lb', kind: 'lift', exerciseId: 'front-squat', weight: 175, sets: 4, reps: 6 },
  { id: 'm-tread', label: 'Treadmill 4 × 4 min @ 8.5 mph', kind: 'intervals', sets: 4, minutes: 4, speedMph: 8.5 },
  { id: 'm-pullups', label: 'Pull-ups 4×8 unbroken', kind: 'lift', exerciseId: 'pullup', sets: 4, reps: 8, unbroken: true },
];

// ---------------------------------------------------------------- history (§8.3)
type W = number | undefined;
const set = (weight: W, reps: number | undefined, feel?: Feel, extra: Partial<LoggedSet> = {}): LoggedSet => ({
  weight, reps, feel, done: true, ...extra,
});
/** n identical sets */
const x = (n: number, weight: W, reps: number, feel?: Feel): LoggedSet[] => Array.from({ length: n }, () => set(weight, reps, feel));
/** explicit [weight, reps, feel?] list */
const ws = (...list: [W, number, Feel?][]): LoggedSet[] => list.map(([w, r, f]) => set(w, r, f));
/** bodyweight reps with unbroken flags */
const bw = (reps: number[], unbroken: (boolean | undefined)[], feel?: Feel): LoggedSet[] =>
  reps.map((r, i) => set(undefined, r, feel, { unbroken: unbroken[i] }));
const secs = (n: number, s: number): LoggedSet[] => Array.from({ length: n }, () => ({ seconds: s, done: true }));
const le = (exerciseId: string, block: string, sets: LoggedSet[], note?: string): LoggedExercise => ({
  exerciseId, block, sets, ...(note ? { note } : {}),
});
const sess = (date: string, templateId: string | undefined, exercises: LoggedExercise[], extra: Partial<Session> = {}): Session => ({
  id: `hist-${date}-${templateId ?? 'other'}`,
  date, templateId, status: 'done', exercises, ...extra,
});
const ivs = (target: number, list: [number, number, boolean][]): Interval[] =>
  list.map(([actual, speed, completed]) => ({ targetSeconds: target, actualSeconds: actual, speedMph: speed, incline: 1.5, completed }));
const T = true;
const F = false;

export const seedSessions: Session[] = [
  // ---- Upper A
  sess('2026-11-15', 'upper-a', [
    le('db-bench', 'A1', ws([40, 8], [40, 8], [45, 8], [50, 8])),
    le('pullup', 'A2', bw([6, 6, 6, 6], [F, F, F, F]), 'With breaks'),
    le('hk-ohp', 'B1', x(3, 30, 8)),
    le('sa-row', 'B2', ws([35, 10], [45, 10], [45, 10])),
    le('pallof', 'Core', x(3, 17.5, 10)),
  ]),
  sess('2026-11-21', 'upper-a', [
    le('mb-rot', 'Power', [{ weight: 14, done: true }], '14 lb ball (sets not recorded)'),
    le('bench', 'A1', ws([145, 6], [145, 6], [155, 6], [155, 6], [165, 6])),
    le('pullup', 'A2', bw([6, 6, 6, 6], [T, T, T, F]), 'Last set 5 + 1 after a pause'),
    le('hk-ohp', 'B1', x(3, 35, 8)),
    le('sa-row', 'B2', x(3, 45, 10)),
    le('pallof', 'Core', x(3, 17.5, 10)),
    le('face-pull', 'C2', x(2, 27.5, 15)),
  ]),
  sess('2026-11-30', 'upper-a', [
    le('bench', 'A1', ws([155, 6], [155, 6], [155, 6, 'grind'], [155, 6, 'grind'], [165, 3]), 'Last 2 sets grind; extra set 165 × 3'),
    le('pullup', 'A2', bw([6, 6, 6, 6], [T, T, T, T])),
    le('hk-ohp', 'B1', ws([40, 8], [40, 8], [40, 8, 'grind']), 'Grind on last reps'),
    le('sa-row', 'B2', x(3, 50, 10)),
    le('lat-raise', 'C1', x(3, 15, 12)),
    le('face-pull', 'C2', x(3, 27.5, 15)),
    le('incline-curl', 'D1', ws([25, 10], [25, 10], [20, 10])),
    le('pushdown', 'D2', ws([32.5, 12], [37.5, 12], [42.5, 12]), 'Form unsure'),
    le('pallof', 'Core', x(2, 22.5, 10)),
  ]),
  sess('2026-12-07', 'upper-a', [
    le('mb-rot', 'Power', [{ weight: 14, done: true }], '14 lb ball (sets not recorded)'),
    le('bench', 'A1', ws([155, 6], [155, 6], [165, 6], [165, 4], [155, 6]), 'Extra set 155 × 6'),
    le('pullup', 'A2', bw([7, 7, 7, 7], [T, T, T, T])),
    le('hk-ohp', 'B1', x(3, 40, 8)),
    le('sa-row', 'B2', x(3, 50, 10)),
    le('lat-raise', 'C1', x(3, 15, 15)),
    le('face-pull', 'C2', x(3, 27.5, 15)),
    le('incline-curl', 'D1', x(3, 20, 10)),
    le('pushdown', 'D2', x(3, 32.5, 12)),
    le('pallof', 'Core', x(2, 22.5, 10)),
  ]),
  // ---- Upper B
  sess('2026-11-18', 'upper-b', [
    le('mb-chest', 'Power', [{ weight: 20, done: true }], '18–20 lb ball (sets not recorded)'),
    le('incline-db', 'B1', ws([40, 8], [45, 8], [45, 8])),
    le('chinup', 'A2', bw([6, 6, 6, 6], [T, T, T, F]), 'Last set 3 + 3'),
    le('landmine', 'B1', ws([25, 8], [35, 8], [35, 8])),
    le('cs-row', 'B2', x(3, 40, 10, 'grind'), 'Hard'),
    le('face-pull', 'C2', ws([17.5, 15], [27.5, 15], [27.5, 15])),
    le('curl-press', 'D1', x(2, 25, 10)),
    le('knee-raise', 'Core', bw([5, 5], []), 'Grip issue'),
  ]),
  sess('2026-12-04', 'upper-b', [
    le('mb-chest', 'Power', [{ done: true }], 'Sets not recorded'),
    le('cg-bench', 'A1', ws([135, 10]), 'Worked up to 135 × 10'),
    le('chinup', 'A2', bw([7, 7, 7, 7], [T, T, T, T], 'easy')),
    le('incline-db', 'B1', x(3, 45, 8)),
    le('cs-row', 'B2', x(3, 40, 10)),
    le('dips', 'C1', bw([8, 8, 8], []), '8–10 reps per set'),
    le('chest-fly', 'C2', x(3, 25, 12)),
    le('lat-raise', 'D1', x(3, 15, 15)),
    le('pushdown', 'D2', x(2, 32.5, 12)),
    le('hollow', 'Core', secs(3, 30)),
  ]),
  // ---- Lower
  sess('2026-11-16', 'lower', [
    le('front-squat', 'A1', x(4, 155, 6)),
    le('sl-rdl', 'B1', x(3, 35, 8)),
    le('lat-lunge', 'B2', x(3, 35, 6)),
    le('step-up', 'C1', x(3, 35, 8)),
    le('nordic', 'C2', bw([6, 6, 6], [])),
  ]),
  sess('2026-11-23', 'lower', [
    le('front-squat', 'A1', ws([155, 6], [155, 6], [165, 6], [165, 6])),
    le('sl-rdl', 'B1', ws([40, 8], [45, 8], [45, 8])),
    le('lat-lunge', 'B2', x(3, 35, 6)),
    le('step-up', 'C1', x(3, 40, 8)),
    le('nordic', 'C2', bw([5, 5, 5], [])),
  ]),
  sess('2026-11-29', 'lower', [
    le('front-squat', 'A1', x(3, 150, 6), '~150 lb'),
    le('dead-bug', 'A2', x(3, 10, 8), '2 × 10 lb'),
    le('sl-rdl', 'B1', x(3, 40, 8)),
    le('lat-lunge', 'B2', x(3, 35, 6)),
    le('ham-curl', 'C2', x(3, undefined, 8)),
    le('copenhagen', 'D2', secs(2, 20)),
  ], { note: 'Re-entry after a week off. Bike 6 × 30 s hard / 90 s easy.' }),
  sess('2026-12-05', 'lower', [
    le('front-squat', 'A1', x(4, 165, 6)),
    le('sl-rdl', 'B1', x(3, 45, 8)),
    le('lat-lunge', 'B2', x(3, 40, 6)),
    le('leg-press', 'C1', x(3, 450, 10), 'Worked up to 5 plates/side'),
    le('ham-curl', 'C2', ws([50, 10], [50, 10], [70, 10])),
    le('calf-raise', 'D1', bw([12, 12, 12], [])),
    le('copenhagen', 'D2', secs(2, 30)),
  ]),
  // ---- Conditioning
  sess('2026-11-13', 'conditioning', [], {
    name: 'Park session',
    note: 'Box-to-box repeats 2×5, short sprints 2×6, 12 min loop fartlek.',
  }),
  sess('2026-11-20', 'conditioning', [
    le('sprints', 'Sprints', bw([5, 5], [])),
  ], {
    intervals: ivs(240, [[240, 8.5, T], [240, 9.0, T], [120, 8.5, F]]),
    intervalTarget: { workSeconds: 240, speedMph: 8.5, incline: 1.5 },
    note: '4 min @ 8.5, 4 min @ 9.0, 2 min @ 8.5 (stopped).',
  }),
  sess('2026-12-02', 'conditioning', [
    le('sprints', 'Sprints', bw([5, 5], [])),
    le('hammer-curl', 'F1', x(3, 25, 10)),
    le('oh-tri', 'F2', x(3, 45, 12)),
    le('rev-crunch', 'F3', bw([12, 12], [])),
  ], {
    intervals: ivs(180, [[180, 8.5, T], [180, 8.5, T]]),
    intervalTarget: { workSeconds: 180, speedMph: 8.5, incline: 1.5 },
    note: 'Stopped after 2 intervals — legs tired from indoor soccer Monday.',
  }),
  sess('2026-12-09', 'conditioning', [
    le('sprints', 'Sprints', bw([5, 5], [])),
    le('hammer-curl', 'F1', x(3, 25, 10)),
    le('oh-tri', 'F2', x(3, 45, 12)),
    le('rev-crunch', 'F3', bw([15, 15], [])),
  ], {
    intervals: ivs(180, [[180, 8.5, T], [180, 8.5, T], [180, 8.5, T], [180, 8.5, T]]),
    intervalTarget: { workSeconds: 180, speedMph: 8.5, incline: 1.5 },
    note: 'All intervals completed.',
  }),
  // ---- Other
  sess('2026-11-30', undefined, [], { id: 'hist-2026-11-30-soccer', name: 'Indoor soccer', note: 'Evening.' }),
];
