/** Kilometres of the running month by week, and how far the month before was on the same day. */
import { addDays, weekStart } from './dates';
import type { Trip } from './types';

export interface MonthKm {
  /** "2026-12" */
  month: string;
  km: number;
  /** Calendar weeks (from Monday), cut to the month; `from` is the first day in it */
  weeks: { from: string; km: number; when: 'past' | 'now' | 'ahead' }[];
  /** The month before up to the same day; null: its trips are not all loaded */
  before: { until: string; km: number } | null;
}

const lastDayOf = (month: string) => addDays(`${addDays(`${month}-28`, 4).slice(0, 7)}-01`, -1);

export const monthBefore = (day: string) => addDays(`${day.slice(0, 7)}-01`, -1).slice(0, 7);

/**
 * Whether a list of the newest `limit` trips reaches back over the whole month before.
 * Trips arrive newest first.
 */
export function reachesBack(trips: Trip[], limit: number, today: string): boolean {
  return trips.length < limit || trips[trips.length - 1].date < `${monthBefore(today)}-01`;
}

export function monthKm(trips: Trip[], today: string, complete: boolean): MonthKm {
  const month = today.slice(0, 7);
  const last = lastDayOf(month);
  const sum = (from: string, to: string) =>
    trips.reduce((total, trip) => (trip.km !== null && trip.date >= from && trip.date <= to ? total + trip.km : total), 0);

  const weeks: MonthKm['weeks'] = [];
  for (let from = `${month}-01`; from <= last; from = addDays(weekStart(from), 7)) {
    const sunday = addDays(weekStart(from), 6);
    const to = sunday < last ? sunday : last;
    weeks.push({ from, km: sum(from, to), when: today < from ? 'ahead' : today > to ? 'past' : 'now' });
  }
  const previous = monthBefore(today);
  const sameDay = `${previous}-${today.slice(8, 10)}`;
  const until = sameDay < lastDayOf(previous) ? sameDay : lastDayOf(previous);
  return { month, km: sum(`${month}-01`, last), weeks, before: complete ? { until, km: sum(`${previous}-01`, until) } : null };
}
