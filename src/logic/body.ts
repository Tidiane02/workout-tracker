// Bodyweight, protein and creatine (V2 spec §5). Pure functions — the screen is screens/Body.tsx.
import type { BodyLog, Profile } from '../types';
import { addDays, daysBetween } from '../util';

export const DEFAULT_PROFILE: Profile = {
  id: 'me',
  proteinMinG: 130,
  proteinMaxG: 145,
  gainMinLbPerMonth: 1.5,
  gainMaxLbPerMonth: 3,
  creatineStart: '2026-12-12',
};

/** The first weigh-in (§5), added once. */
export const FIRST_ENTRY: BodyLog = { date: '2026-12-14', weightLb: 143, note: 'Weighed in the afternoon' };

/** Creatine loading: the first 4 weeks, where part of the gain is water (§5). */
export const CREATINE_WEEKS = 4;
export const STALL_DAYS = 21;
const DAYS_PER_MONTH = 30.44;
/** Days of data needed after the creatine weeks before the gain rate is compared with the target. */
const MIN_COMPARE_DAYS = 14;

export interface WeightPoint {
  date: string;
  weight: number;
  /** Average of the weigh-ins in the 7 days ending on this date (this one included). */
  avg: number;
  note?: string;
}

export function weightSeries(logs: BodyLog[]): WeightPoint[] {
  const w = logs.filter((l) => l.weightLb != null).sort((a, b) => a.date.localeCompare(b.date));
  return w.map((l, i) => {
    const from = addDays(l.date, -6);
    const win = w.slice(0, i + 1).filter((x) => x.date >= from);
    const avg = win.reduce((s, x) => s + x.weightLb!, 0) / win.length;
    return { date: l.date, weight: l.weightLb!, avg: Math.round(avg * 100) / 100, note: l.note };
  });
}

/** The 7-day average at the last weigh-in on or before `date`. */
export function avgAt(series: WeightPoint[], date: string): WeightPoint | undefined {
  let p: WeightPoint | undefined;
  for (const x of series) if (x.date <= date) p = x;
  return p;
}

export const creatineEnd = (p: Profile): string | undefined => (p.creatineStart ? addDays(p.creatineStart, CREATINE_WEEKS * 7) : undefined);

export type GainStatus =
  | { kind: 'none' }
  | { kind: 'creatine'; from: string } // still in the creatine weeks: no comparison yet
  | { kind: 'waiting'; from: string } // after them, but not enough days yet
  | { kind: 'rate'; lbPerMonth: number; verdict: 'below' | 'in' | 'above'; since: string };

/** Gain per month compared with the target — only after the creatine weeks (§5). */
export function gainStatus(series: WeightPoint[], p: Profile, today: string): GainStatus {
  if (!series.length) return { kind: 'none' };
  const end = creatineEnd(p);
  if (end && today < end) return { kind: 'creatine', from: end };
  const startDate = end && end > series[0].date ? end : series[0].date;
  const base = series.find((x) => x.date >= startDate);
  const last = series[series.length - 1];
  if (!base || daysBetween(base.date, last.date) < MIN_COMPARE_DAYS) return { kind: 'waiting', from: addDays(startDate, MIN_COMPARE_DAYS) };
  const lbPerMonth = Math.round(((last.avg - base.avg) / daysBetween(base.date, last.date)) * DAYS_PER_MONTH * 10) / 10;
  const verdict = lbPerMonth < p.gainMinLbPerMonth ? 'below' : lbPerMonth > p.gainMaxLbPerMonth ? 'above' : 'in';
  return { kind: 'rate', lbPerMonth, verdict, since: base.date };
}

/**
 * "If the average has not gone up in 3 weeks: suggest eating about 200–300 more calories a day" (§5).
 * Compares the latest 7-day average with the one 3 weeks earlier.
 */
export function stalled(series: WeightPoint[], today: string): { from: number; to: number } | undefined {
  if (!series.length) return undefined;
  const last = series[series.length - 1];
  if (daysBetween(last.date, today) > 7) return undefined; // no recent weigh-in: nothing to say
  const before = avgAt(series, addDays(last.date, -STALL_DAYS));
  if (!before || daysBetween(before.date, last.date) < STALL_DAYS) return undefined;
  return last.avg <= before.avg ? { from: before.avg, to: last.avg } : undefined;
}
