# Workout Tracker: Version 2 Spec

Version 1 works and is in daily use. Version 2 makes the coaching smarter. It has four parts:

1. Fix the progression rules
2. Replace Easy / Solid / Grind with reps left
3. Add a check-in before training
4. Track bodyweight, protein and creatine

> **For Claude Code**
> - Read the existing code and `WORKOUT_APP_SPEC.md` before changing anything. This file adds to that spec, and wins where the two disagree.
> - Names below (`setWeights`, `targetReps`, `missStreak`, `intervalPlan`, `changes`...) come from a real Version 1 backup. If the code differs, follow the code and tell me.
> - Build in the order of section 8. Stop after each step so I can test it on my phone.
> - Never lose my data. Section 6 comes before any new feature.
> - Keep the current stack. Ask before adding a dependency.

---

## 1. Scope

**In Version 2:** the four parts above, plus the data migration.

**Not in Version 2:** weekly review, sets per muscle group, easier-week suggestions, Ask Claude, accounts, cloud sync, calorie or meal logging.

## 2. Progression rules

### 2.1 Problems found in my real data

| Exercise | What happened | What should happen |
|---|---|---|
| Dips | Did 3×10 on Dec 12, next target was 9 | Use the reps I actually did |
| Pull-ups | Told to add weight on Dec 14 and Dec 21, target never changed | Offer a button that changes the target |
| Pushdown | 42.5 lb in Upper A, 40 lb in Upper B | One shared target |
| Pushdown | Planned 37.5 lb, lifted 40 lb and missed reps, note said "from 37.5 lb" and "stay at 40 lb" | Show what I lifted, and go back to the last weight I completed |

### 2.2 One target per exercise

- When an exercise is in several templates with the **same rep range**, its weight, target reps and miss streak are shared.
- The number of sets stays separate for each template (pushdown is 3 sets in Upper A and 2 in Upper B).
- If the rep ranges differ, keep separate targets.
- The latest finished session decides the next target, whichever template it came from. Order sessions by date, then by finish time.

### 2.3 Rules

"Clean" means every planned set reached its target reps with at least 1 rep left. Check these in order and use the first one that fits.

1. **Light session** (section 4): change nothing. It is not a miss.
2. **Missed reps on 1 set:** keep the target.
3. **Missed reps on 2 or more sets:** keep the target and add 1 to the miss streak. At 2 in a row, suggest 5-10% less.
4. **All reps done, but any set had 0 reps left:** keep the target.
5. **Clean, and every set had 4+ reps left:** go up by 2 increments. For exercises with `mainLift: true`, go up by only 1.
6. **Clean:** go up by 1 increment.

Any result other than rule 3 resets the miss streak, except a light session, which leaves it alone.

More details:

- **Different weight than planned:** if I lifted heavier than the target and missed reps, the next target is the planned weight, not the heavier one. If I lifted heavier and it was clean, progress from the weight I lifted.
- **Sets with different weights** (`setWeights`): raise every set by the same amount.
- **Unrated sets:** treat them as having 1-3 reps left.
- **Rep ranges** (`rule: 'double'`): next target reps = the lowest reps I did on any planned set + 1, up to `repsMax`. If every set is already at `repsMax`, add weight and go back to `repsMin`.
- **Extra sets** are saved but never change a target.
- **7+ days without training:** keep the Version 1 rule (about 10% lighter on main lifts). Treat that session as a light session.

### 2.4 Adding weight to pull-ups, chin-ups and dips

- When every set is at the top of the rep range (and unbroken, for exercises with `tracksUnbroken`), show a card:
  - **Add 5 lb:** saves the added weight and resets the target reps to `repsMin`.
  - **Not yet:** keeps the target and hides the card for the next 2 sessions of that exercise.
- Show added weight as `4 × 6 @ +5 lb`. Plain bodyweight stays `4 × 8`.
- For bodyweight exercises, `weight` on a set means added weight. Empty means none.
- After that, progress reps from `repsMin` to `repsMax`, then show the card again.

### 2.5 Treadmill: smaller steps in speed

Going from 8.5 to 9 mph on all 4 intervals is a big jump, so do it in two steps:

1. All 4 intervals done at 8.5 → next: **2 at 9.0, then 2 at 8.5**
2. That is completed → next: **all 4 at 9.0**

Store one speed per interval, editable on the Today screen. If any interval is missed, keep the same plan.

### 2.6 Change notes

Every note says what I did, what is next, and why.
Example: `Lifted 40 lb, missed reps on 2 sets → back to 37.5 lb`

## 3. Reps left

- Replace the three effort buttons with: **0 · 1 · 2 · 3 · 4+**
- Label: "How many more could you have done?"
- Tapping a number also marks the set as done and starts the rest timer. The check button still works without a rating.
- Targets shown on each exercise: main lifts **1-2 left**, accessories **about 1 left**.
- No rating on power exercises, sprints or timed holds.
- Save as `repsLeft: 0 | 1 | 2 | 3 | 4`, where 4 means "4 or more".
- **Old ratings:** keep `feel` exactly as it is and show it in History. Do not turn it into a number. When a rule needs an old rating, `grind` counts as 0 left, and `easy` and `solid` count as clean but never as 4+.

## 4. Check-in before training

### 4.1 Questions

One screen when I start a session, under 10 seconds, with a Skip button.

1. **Legs:** Fresh / A bit sore / Very sore
2. **Sleep last night:** Under 6 h / 6-7 h / 7+ h
3. **Soccer in the last 2 days:** None / Light / Full game. Fill this in from History when soccer is logged.
4. **Any pain?** (sharp or in a joint, not normal soreness): No / Yes

### 4.2 Suggestions

Check in this order:

| Answers | Suggestion |
|---|---|
| Pain: Yes | Say to skip anything that hurts, and to see a doctor or athletic trainer if it lasts or gets worse. Then continue with the rows below. |
| Lower or Conditioning day, legs very sore | **Swap** to the next upper session of the week |
| Lower or Conditioning day, legs a bit sore or full game | **Light version** |
| Any day, sleep under 6 h | **Light version** |
| Anything else | **Full session** |

- Always show the reason, and always let me choose the full session anyway.
- Swapping changes this week only, not the saved weekly schedule. Move the skipped session to the next free day, and ask me if there is none.

### 4.3 Light version

- **Weights:** main lifts and accessories about 10% lighter, rounded down to a weight that exists for that exercise
- **Sets:** one fewer per exercise, minimum 2
- **Power exercises:** skip jumps and bounds when legs are the reason
- **Conditioning:** 2 intervals instead of 4, at the slower speed in the plan, no sprints
- Save `mode: 'light'` on the session, and show a small "Light" label in History

### 4.4 Quick soccer log

Add a "Log soccer" button on Today: type (indoor / pickup / ball work), minutes, and Light or Full game.

## 5. Bodyweight, protein and creatine

New **Body** screen:

- **Bodyweight:** one entry per day in lb. The chart shows daily dots and a 7-day average line. The average is the main number.
- **First entry:** 143 lb on 2026-12-14. Label it "weighed in the afternoon", because later entries should be in the morning.
- **Creatine note:** started 2026-12-12. Shade the first 4 weeks on the chart with "Part of this gain is water from creatine".
- **Gain target:** 1.5-3 lb per month, editable. Compare it with the average only after those 4 weeks.
- **If the average has not gone up in 3 weeks:** suggest eating about 200-300 more calories a day.
- **Protein:** daily target 130-145 g, editable. Buttons: `+24 g whey`, `+32 g whey with milk`, `+ other`.
- **Creatine:** one checkbox a day, 5 g. Show it on Today too, including rest days. If I miss a day, do not suggest a double dose.

## 6. Data and migration

### 6.1 Safety first

- Before migrating, save a full Version 1 copy that can be restored from Settings.
- Run the migration in one transaction. If anything fails, keep the old data and show a clear message.
- The export format goes to `version: 2`. Import must accept both version 1 and version 2.
- `WORKOUT_APP` backups are personal. Do not commit my real backup to a public repository.

### 6.2 New fields (TypeScript sketch)

```ts
// LoggedSet: add
repsLeft?: 0 | 1 | 2 | 3 | 4;      // 4 = 4 or more. Keep the old `feel`.

// Session: add
mode?: 'full' | 'light';
readinessId?: string;
soccer?: { type: 'indoor' | 'pickup' | 'ball'; minutes?: number; effort: 'light' | 'full' };

// intervalPlan: add
speedsMph?: number[];              // one per interval, replaces speedMph when present

// Shared target, one per exercise + rep range
interface ExerciseProgress {
  id: string;                      // `${exerciseId}:${repsMin}-${repsMax}`
  exerciseId: string;
  targetWeight?: number;           // added weight for bodyweight exercises
  setWeights?: number[];
  targetReps?: number;
  missStreak: number;
  hideAddWeightSessions?: number;  // counts down after "Not yet"
}

interface Readiness {
  id: string;
  date: string;
  legs: 'fresh' | 'bit-sore' | 'very-sore';
  sleep: 'under6' | '6to7' | '7plus';
  soccer: 'none' | 'light' | 'full';
  pain: boolean;
  suggestion: 'full' | 'light' | 'swap';
  chosen: 'full' | 'light' | 'swap';
}

interface BodyLog {
  date: string;                    // one per day
  weightLb?: number;
  proteinG?: number;
  creatine?: boolean;
  note?: string;
}

interface Profile {
  proteinMinG: number;
  proteinMaxG: number;
  gainMinLbPerMonth: number;
  gainMaxLbPerMonth: number;
  creatineStart?: string;
}
```

The Version 1 backup already has empty `profile` and `readiness` tables. Reuse them.

### 6.3 Targets after migration

Move each template target into `ExerciseProgress`. If two templates disagree, use the lower weight. Then check these values against my backup from 2026-12-22:

| Exercise | Target after migration |
|---|---|
| Bench press | 4×6 @ 160 / 160 / 170 / 170 lb |
| Front squat | 4×6 @ 175 / 175 / 185 / 185 lb |
| Triceps pushdown | 40 lb in Upper A and Upper B, and change its increment from 5 to 2.5 lb |
| Lateral raise | 20 lb in Upper A and Upper B |
| Pull-ups | 4×8, "Add 5 lb" card showing |
| Chin-ups | 4×8, no card (last set on Dec 19 was not unbroken) |
| Dips | 3×10, "Add 5 lb" card showing |
| Treadmill | 4 × 4 min @ 9.0 / 9.0 / 8.5 / 8.5 mph |

If I trained after that backup, my newer sessions win.

## 7. Done when

**Data**
- [ ] My Version 1 backup imports with all sessions, and the targets match section 6.3
- [ ] Exporting and importing a Version 2 backup loses nothing
- [ ] Old Easy / Solid / Grind ratings still show in History

**Progression (automated tests)**
- [ ] Dips 10, 10, 10 with a top of 10 → "Add 5 lb" card, never "aim 9"
- [ ] Dips 9, 9, 8 → next target 9
- [ ] Pushdown planned 37.5, lifted 40 for 10 and 10 → next target 37.5 in both templates
- [ ] Pushdown clean at 37.5 in Upper A → 40 in both templates
- [ ] Bench clean with 4+ left on every set → up 5 lb, not 10
- [ ] Hammer curl clean with 4+ left on every set → up 10 lb
- [ ] One set with 0 left → same weight
- [ ] A light session changes no target and no miss streak
- [ ] All intervals done at 8.5 → 9.0 / 9.0 / 8.5 / 8.5

**On my phone**
- [ ] Logging a set as planned takes one tap
- [ ] The check-in takes under 10 seconds and can be skipped
- [ ] Legs "very sore" on a Lower day suggests a swap, and I can still choose the full session
- [ ] Everything works offline

## 8. Build order

1. Safety copy, migration, and Version 1 + 2 import
2. Progression rules with tests
3. Reps left
4. Check-in, light version and soccer log
5. Body screen

## 9. Version 3 ideas (do not build yet)

- **Weekly review:** hard sets per muscle group, lifts that went up or stalled, updated 225 lb bench date, easier-week suggestions
- **Ask Claude:** "swap this exercise", "I only have 30 minutes". Needs a small backend so the API key is never in the app.
