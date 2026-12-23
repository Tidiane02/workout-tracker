// Check-in before training (V2 spec §4). Pure functions — the screen is components/CheckIn.tsx.
import type { Readiness, Schedule, Session, Template } from '../types';
import { addDays, daysBetween, fmtDate, parseISODate } from '../util';

export type Legs = Readiness['legs'];
export type Sleep = Readiness['sleep'];
export type SoccerLoad = Readiness['soccer'];
export type Choice = Readiness['chosen'];

export interface Answers {
  legs: Legs;
  sleep: Sleep;
  soccer: SoccerLoad;
  pain: boolean;
}

/** This week's changes to the weekly schedule (§4.2: a swap never changes the saved schedule). */
export type WeekOverrides = Record<string, { plan: string; note: string }>;

/** Days that are free for a moved session (rest, easy or ball days). */
export const FREE_PLANS = ['rest', 'easy', 'ball'];

/** Lower and Conditioning are the leg days (§4.2). */
export const isLegDay = (t?: Pick<Template, 'id' | 'name'>): boolean => !!t && /lower|leg|conditioning/i.test(`${t.id} ${t.name}`);

/** Monday of the week that contains `date` (weeks run Monday → Sunday). */
export function weekStart(date: string): string {
  const wd = parseISODate(date).getDay(); // 0 = Sunday
  return addDays(date, -((wd + 6) % 7));
}

/** What is planned on a day: this week's override, else the weekly schedule. */
export function planFor(date: string, schedule: Schedule, overrides: WeekOverrides = {}): string {
  return overrides[date]?.plan ?? schedule[parseISODate(date).getDay()] ?? 'rest';
}

/** Overrides of the current week only (older ones are dropped). */
export function currentOverrides(overrides: WeekOverrides | undefined, today: string): WeekOverrides {
  const start = weekStart(today);
  return Object.fromEntries(Object.entries(overrides ?? {}).filter(([d]) => d >= start));
}

/** Soccer in the last 2 days, from History (§4.1). An old "soccer" activity without effort counts as a full game. */
export function soccerFromHistory(sessions: Session[], today: string): SoccerLoad {
  let load: SoccerLoad = 'none';
  for (const s of sessions) {
    if (s.status !== 'done' || s.date > today) continue;
    const ago = daysBetween(s.date, today);
    if (ago < 0 || ago > 2) continue;
    const effort = s.soccer?.effort ?? (/soccer|futsal/i.test(s.name ?? '') ? 'full' : undefined);
    if (effort === 'full') return 'full';
    if (effort === 'light') load = 'light';
  }
  return load;
}

export interface SwapPlan {
  /** The upper session pulled forward to today. */
  upper: { templateId: string; date: string };
  /** Where the skipped session goes (undefined = no free day left this week). */
  moveTo?: string;
  overrides: WeekOverrides;
}

/**
 * Swap today's leg session with the next upper session of the week, and move the skipped session
 * to the next free day (§4.2). Returns undefined when there is no upper session left this week.
 */
export function planSwap(
  today: string,
  legTemplateId: string,
  schedule: Schedule,
  overrides: WeekOverrides,
  templates: Template[],
): SwapPlan | undefined {
  const end = addDays(weekStart(today), 6);
  const name = (id: string) => templates.find((t) => t.id === id)?.name ?? id;
  let upper: SwapPlan['upper'] | undefined;
  for (let d = addDays(today, 1); d <= end; d = addDays(d, 1)) {
    const t = templates.find((x) => x.id === planFor(d, schedule, overrides));
    if (t && !isLegDay(t)) {
      upper = { templateId: t.id, date: d };
      break;
    }
  }
  if (!upper) return undefined;
  const short = (d: string) => fmtDate(d).split(',')[0];
  const next: WeekOverrides = {
    ...overrides,
    [today]: { plan: upper.templateId, note: `Swapped with ${name(legTemplateId)} (legs very sore)` },
    [upper.date]: { plan: 'rest', note: `${name(upper.templateId)} was done on ${short(today)}` },
  };
  let moveTo: string | undefined;
  for (let d = addDays(today, 1); d <= end; d = addDays(d, 1)) {
    if (FREE_PLANS.includes(planFor(d, schedule, next))) {
      moveTo = d;
      break;
    }
  }
  if (moveTo) next[moveTo] = { plan: legTemplateId, note: `Moved from ${short(today)} (legs very sore)` };
  return { upper, moveTo, overrides: next };
}

export interface Suggestion {
  suggestion: Choice;
  reason: string;
  /** Light because of the legs (or soccer): skip jumps and bounds (§4.3). */
  legsReason: boolean;
  painNote?: string;
}

export const PAIN_NOTE =
  'Skip anything that hurts. If the pain lasts or gets worse, see a doctor or an athletic trainer.';

/** The suggestion table of §4.2, checked in order. `canSwap` = an upper session is left this week. */
export function suggest(a: Answers, legDay: boolean, canSwap: boolean): Suggestion {
  const painNote = a.pain ? PAIN_NOTE : undefined;
  if (legDay && a.legs === 'very-sore') {
    if (canSwap) return { suggestion: 'swap', reason: 'Legs very sore on a leg day → swap to an upper session', legsReason: true, painNote };
    return { suggestion: 'light', reason: 'Legs very sore on a leg day, and no upper session is left this week → light version', legsReason: true, painNote };
  }
  if (legDay && a.legs === 'bit-sore') return { suggestion: 'light', reason: 'Legs a bit sore on a leg day → light version', legsReason: true, painNote };
  if (legDay && a.soccer === 'full') return { suggestion: 'light', reason: 'Full soccer game in the last 2 days on a leg day → light version', legsReason: true, painNote };
  if (a.sleep === 'under6') return { suggestion: 'light', reason: 'Under 6 h of sleep → light version', legsReason: false, painNote };
  return { suggestion: 'full', reason: 'No reason to hold back → full session', legsReason: false, painNote };
}
