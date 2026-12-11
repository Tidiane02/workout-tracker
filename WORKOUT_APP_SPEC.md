# Workout Tracker — Version 1 Spec

A personal, mobile-first workout app for one user (Amadou). It replaces the chat-based coaching loop: it shows today's session with weights pre-filled, lets me log sets fast between reps, applies my progression rules automatically, and charts my progress toward my goals.

> **For Claude Code:** Read this whole file before writing code. Build Version 1 only (see Scope). Ask before adding dependencies beyond the suggested stack. Keep everything editable by the user — no hard-coded program that can't be changed in the UI.

---

## 1. Goals of the user (shown in the app)

- **Bench press 225 lb** for 1 rep (two 45 lb plates per side). Current estimated max ≈ 198 lb.
- **Stamina for a full 90 minutes** as a box-to-box soccer midfielder.
- **Build muscle and get stronger** overall.

## 2. Scope

### Version 1 (build now)
1. **Today's workout** — shows the planned session for today with exercises, sets, reps, and target weights pre-filled.
2. **Fast logging** — log weight + reps per set, a feel rating per set, and notes.
3. **Automatic progression** — computes next session's targets from what I logged (rules in §6).
4. **Progress & projections** — charts per exercise and a bench-press projection to 225 lb.
5. **Program editor** — add/remove/reorder exercises in each session template, change sets/reps/targets, and change which template falls on which weekday.
6. **History** — list of past sessions; tap to view or edit.
7. **Backup** — export all data to a JSON file and import it back.

### Later versions (do NOT build yet, but keep the data model ready)
- Profile (bodyweight, protein target).
- Daily readiness check-in (leg soreness, sleep, indoor soccer yesterday) that suggests a lighter session or a swap.
- Built-in AI coaching ("make today shorter", "swap this exercise").

## 3. Suggested stack

- React + Vite + TypeScript
- Installable **PWA** (works offline, add to home screen on iPhone)
- Local storage with **IndexedDB** (e.g. Dexie). No backend, no login.
- Charts: Recharts (or similar lightweight library)
- Styling: simple, dark-friendly, large tap targets (min 44px), one-handed use

## 4. Screens

### 4.1 Today
- Header: date + session name (e.g. "Upper A — Strength + Size").
- If today has no planned session: show "Rest day" with a button to start any template anyway.
- Exercise cards in order, each with:
  - Name, target (e.g. `4 × 6 @ 155 lb`), last time's result in small text.
  - Set rows: weight (pre-filled), reps (pre-filled with target), feel tap: **Easy / Solid / Grind**, check button to mark done.
  - `+ set` and `– set` buttons; quick weight steppers (±2.5 / ±5 lb).
  - Optional note field.
- Supersets shown grouped (A1/A2, B1/B2…).
- Rest timer that starts when a set is checked (default per exercise, e.g. 90 s; editable).
- "Finish session" saves it and shows a summary: what went up, what to aim for next time.

### 4.2 Conditioning logging
Conditioning sessions use interval fields instead of weight:
- Intervals: count, duration, speed (mph), incline, recovery duration, and per-interval "completed" + actual duration.
- Sprints: sets × reps, distance (optional).
- Summary metric: **total hard minutes** at target speed.

### 4.3 Progress
- Exercise picker → line chart of top working weight per session (and reps).
- Bench press chart: **estimated 1RM** per session (Epley: `w × (1 + reps/30)`, using the best set) + projection lines to 225 lb (§7).
- Conditioning chart: hard minutes per session.
- Pull-ups / chin-ups chart: total reps and "unbroken sets."
- Milestones list with check marks (§7).

### 4.4 Program
- Weekly schedule: map weekdays → template (or rest / easy / ball work). Editable.
- Template editor: exercises with block label (A1, A2…), sets, reps (or rep range), target weight, rest time, notes, and progression rule.
- Exercise library: add custom exercises (name, type: weight / bodyweight / time / interval, increment).

### 4.5 History
- Reverse-chronological list; tap to view/edit a session.

## 5. Data model (TypeScript sketch)

```ts
type ExerciseType = 'weight' | 'bodyweight' | 'time' | 'interval';

interface Exercise {
  id: string;
  name: string;
  type: ExerciseType;
  increment: number;          // lb added on progression, e.g. 5 for barbell, 5 for DB pairs
  perSide?: boolean;          // e.g. single-arm row, lateral lunge
}

interface TemplateItem {
  exerciseId: string;
  block: string;              // "A1", "A2", "B1", "Power", "Core"...
  sets: number;
  repsMin: number;
  repsMax: number;            // repsMin === repsMax for fixed reps
  targetWeight?: number;
  targetSeconds?: number;
  restSeconds: number;
  rule: 'double' | 'linear' | 'none';
  notes?: string;
}

interface Template {
  id: string;
  name: string;               // "Upper A", "Upper B", "Lower", "Conditioning"
  items: TemplateItem[];
}

type Feel = 'easy' | 'solid' | 'grind';

interface LoggedSet {
  weight?: number;
  reps?: number;
  seconds?: number;
  feel?: Feel;
  done: boolean;
  unbroken?: boolean;         // for pull-ups / chin-ups
}

interface LoggedExercise {
  exerciseId: string;
  block: string;
  sets: LoggedSet[];
  note?: string;
}

interface Interval { targetSeconds: number; actualSeconds: number; speedMph: number; incline?: number; completed: boolean; }

interface Session {
  id: string;
  date: string;               // ISO date
  templateId?: string;
  exercises: LoggedExercise[];
  intervals?: Interval[];
  note?: string;
}

interface Schedule { [weekday: number]: string | 'rest' | 'easy'; }  // 0 = Sunday

// Future (v2): Profile { bodyweightLb, proteinTargetG }, Readiness { legs, sleep, indoorSoccerYesterday }
```

## 6. Progression rules (my coaching rules — implement exactly)

Applied per exercise when a session is finished; result becomes the next target.

1. **All sets hit the top of the rep range and no set was "Grind"** → increase weight by the exercise `increment` (default 5 lb; 2.5–5 lb for lateral raises / small dumbbells).
2. **All reps done but any set rated "Grind"** → keep the same weight.
3. **Missed reps on 1 set** → keep the same weight.
4. **Missed reps on 2+ sets** → keep the same weight; if this happens 2 sessions in a row, suggest dropping ~5–10%.
5. **Double progression (`rule: 'double'`, rep ranges like 8–12):** add reps first; only when every set reaches `repsMax`, add weight and reset to `repsMin`.
6. **Bodyweight (pull-ups/chin-ups):** when all sets are done unbroken at the target, add 1 rep per set (e.g. 4×7 → 4×8). After 4×8, suggest adding weight.
7. **Coming back after 7+ days without training:** next session suggests ~10% lighter on main lifts.
8. **Never auto-add extra sets.** Extra sets I log are saved but don't change targets.
9. **Conditioning:** if all intervals were completed at target speed, next target = +1 minute per interval (up to 4 min), then +0.5 mph. If fewer than all were completed, keep the same target.

Show the reason for every suggestion, e.g. "All 4 sets clean → 165 → 170 lb".

## 7. Projections & milestones

- Bench e1RM projection from the latest e1RM: two lines — **faster +2.5 lb/week** and **steady +1.5 lb/week** — plus a flat goal line at 225 lb. Show the estimated date each line crosses 225.
- Recompute after every logged bench session.
- Bench milestones: 175 × 4×6 → 185 × 5 → 205 × 3 → **225 × 1**.
- Other milestones: front squat 4×6 @ 175; treadmill 4×4 @ 8.5 mph; pull-ups 4×8 unbroken.

## 8. Seed data (preload on first launch)

### 8.1 Weekly schedule (default, editable)
- Mon: Upper A · Tue: rest/short · Wed: Conditioning · Thu: rest/short · Fri: Lower · Sat: Upper B · Sun: rest or ball work
- Note: I sometimes play indoor soccer; I'll log it as a session with a note.

### 8.2 Templates with current targets

**Upper A — Strength + Size** (rest 2 min strength, 60–75 s accessories)
| Block | Exercise | Sets × Reps | Target |
|---|---|---|---|
| Power | Med ball rotational throw | 3 × 6/side | 14 lb ball |
| A1 | Barbell bench press | 4 × 6 | 155 lb (2 sets) → 165 lb (2 sets) |
| A2 | Pull-ups | 4 × 8 | bodyweight |
| B1 | Half-kneeling single-arm overhead press | 3 × 8/side | 40 lb |
| B2 | Single-arm dumbbell row | 3 × 10/side | 50 lb |
| C1 | Dumbbell lateral raise | 3 × 15 | 15 lb |
| C2 | Face pull | 3 × 15 | 27.5 lb |
| D1 | Incline dumbbell curl | 3 × 10 | 20 lb |
| D2 | Triceps rope pushdown | 3 × 12 | 32.5 lb |
| Core | Pallof press (2 s hold) | 2 × 10/side | 22.5 lb |

**Upper B — Size + Bench Support**
| Block | Exercise | Sets × Reps | Target |
|---|---|---|---|
| Power | Med ball chest pass | 3 × 6 | 10–14 lb ball |
| A1 | Close-grip bench press | 3 × 8 | 135 lb |
| A2 | Chin-ups | 4 × 8 | bodyweight |
| B1 | Incline dumbbell press | 3 × 8 | 50 lb |
| B2 | Chest-supported dumbbell row | 3 × 10 | 40 lb |
| C1 | Dips | 3 × 8–10 | bodyweight |
| C2 | Chest fly (cable or DB) | 3 × 12 | 25 lb |
| D1 | Dumbbell lateral raise | 3 × 15 | 15 lb |
| D2 | Triceps rope pushdown | 2 × 12 | 32.5 lb |
| Core | Hollow body hold | 3 × 30 s | — |

**Lower — Strength + Size**
| Block | Exercise | Sets × Reps | Target |
|---|---|---|---|
| Power | Broad jump | 4 × 3 | — |
| Power | Lateral skater bound | 3 × 4/side | — |
| A1 | Front squat | 4 × 6 | 165 lb (2 sets) → 175 lb (2 sets) |
| A2 | Hollow body hold or weighted dead bug | 3 × 30 s / 3 × 8/side | 2 × 10 lb DBs |
| B1 | Single-leg RDL | 3 × 8/side | 45–50 lb |
| B2 | Lateral lunge | 3 × 6/side | 40 lb |
| C1 | Leg press | 3 × 10 | 5 plates/side |
| C2 | Hamstring curl (3 s lowering) | 3 × 10 | 60–70 lb |
| D1 | Calf raise | 3 × 12 | — |
| D2 | Copenhagen plank | 2 × 30 s/side | — |

**Conditioning**
- Warm-up 10 min → **4 × 4 min @ 8.5 mph, 1–2% incline, 3 min easy jog (5–6 mph)** → sprints 2 × 5 (walk-back recovery, 2 min between sets) → arms/core finisher:
  - Hammer curl 3 × 10 @ 25 lb · Overhead DB triceps extension 3 × 12 @ 45 lb · Hanging reverse crunch 2 × 15

### 8.3 History to import (so charts start with real data)

**Upper A**
- **2026-11-15:** DB bench 40×8, 40×8, 45×8, 50×8 · Pull-ups 4×6 (with breaks) · Half-kneeling OHP 30 lb 3×8 · Single-arm row 35×10, 45×10, 45×10 · Pallof 17.5 lb 3×10
- **2026-11-21:** Med ball 14 lb · Barbell bench 145×6, 145×6, 155×6, 155×6, 165×6 · Pull-ups 6, 6, 6, 6 (last set 5 + 1 after pause) · OHP 35 lb 3×8 · Row 45 lb 3×10 · Pallof 17.5 lb 3×10 · Face pull 27.5 lb 2×15
- **2026-11-30:** Bench 155×6 ×4 (last 2 grind), extra 165×3 · Pull-ups 4×6 unbroken · OHP 40 lb 3×8 (grind on last reps) · Row 50 lb 3×10 · Lateral raise 15 lb 3×12 · Face pull 27.5 lb 3×15 · Incline curl 25×10, 25×10, 20×10 · Pushdown 32.5×12, 37.5×12, 42.5×12 (form unsure) · Pallof 22.5 lb 2×10
- **2026-12-07:** Med ball 14 lb · Bench 155×6, 155×6, 165×6, 165×4, extra 155×6 · Pull-ups 4×7 unbroken · OHP 40 lb 3×8 · Row 50 lb 3×10 · Lateral raise 15 lb 3×15 · Face pull 27.5 lb 3×15 · Incline curl 20 lb 3×10 · Pushdown 32.5 lb 3×12 · Pallof 22.5 lb 2×10

**Upper B**
- **2026-11-18:** Med ball 18–20 lb · Incline DB 40×8, 45×8, 45×8 · Chin-ups 6, 6, 6, 6 (last set 3 + 3) · Landmine press 25×8, 35×8, 35×8 · Chest-supported row 40 lb 3×10 (hard) · Face pull 17.5×15, 27.5×15, 27.5×15 · Curl-to-press 25 lb 2×10 · Hanging knee raise 2×5 (grip issue)
- **2026-12-04:** Med ball chest pass · Close-grip bench worked up to 135×10 · Chin-ups 4×7 (easy) · Incline DB 45 lb 3×8 · Chest-supported row 40 lb 3×10 · Dips BW 3×8–10 · Chest fly 25 lb 3×12 · Lateral raise 15 lb 3×15 · Pushdown 32.5 lb 2×12 · Hollow hold 3×30 s

**Lower**
- **2026-11-16:** Front squat 155 lb 4×6 · Single-leg RDL 35 lb 3×8 · Lateral lunge 35 lb 3×6 · Step-up 35 lb 3×8 · Nordic curl 3×6
- **2026-11-23:** Front squat 155×6, 155×6, 165×6, 165×6 · Single-leg RDL 40×8, 45×8, 45×8 · Lateral lunge 35 lb 3×6 · Step-up 40 lb 3×8 · Nordic curl 3×5
- **2026-11-29 (re-entry after a week off):** Front squat ~150 lb 3×6 · Weighted dead bug 2×10 lb 3×8 · Single-leg RDL 40 lb 3×8 · Lateral lunge 35 lb 3×6 · Hamstring curl 3×8 · Copenhagen 2×20 s · Bike 6 × 30 s hard / 90 s easy
- **2026-12-05:** Front squat 165 lb 4×6 · Single-leg RDL 45 lb 3×8 · Lateral lunge 40 lb 3×6 · Leg press worked up to 5 plates/side 3×10 · Hamstring curl 50×10, 50×10, 70×10 · Calf raise 3×12 · Copenhagen 2×30 s

**Conditioning**
- **2026-11-13:** Park session — box-to-box repeats 2×5, short sprints 2×6, 12 min loop fartlek
- **2026-11-20:** Treadmill 4 min @ 8.5, 4 min @ 9.0, 2 min @ 8.5 (stopped) → 10 hard min · Sprints 2×5
- **2026-12-02:** Treadmill 2 × 3 min @ 8.5 (stopped; legs tired from indoor soccer Monday) → 6 hard min · Sprints 2×5 · Hammer curl 25 lb 3×10 · OH triceps ext 45 lb 3×12 · Reverse crunch 2×12
- **2026-12-09:** Treadmill 4 × 3 min @ 8.5 (all completed) → 12 hard min · Sprints 2×5 · Hammer curl 25 lb 3×10 · OH triceps ext 45 lb 3×12 · Hanging reverse crunch 2×15

**Other:** 2026-11-30 indoor soccer (evening).

## 9. Acceptance criteria for Version 1

- [ ] Opening the app on a Monday shows Upper A with bench pre-filled at 155/165 lb and pull-ups at 4×8.
- [ ] I can log a full session one-handed on my phone in under ~10 seconds per set.
- [ ] Finishing a session updates next targets per §6 and shows the reason for each change.
- [ ] Bench progress chart shows e1RM for 2026-11-21, 2026-11-30, 2026-12-07 and the two projection lines to 225 lb with estimated dates.
- [ ] I can edit any template, exercise, target, and the weekly schedule from the UI.
- [ ] Data survives closing the app and works offline; export/import JSON round-trips without loss.
- [ ] Works well on an iPhone screen (portrait) and can be added to the home screen.

## 10. Out of scope for Version 1
Accounts, cloud sync, social features, nutrition logging, readiness check-in, AI coaching. Keep the code modular so these can be added later.
