/**
 * What a car is doing now, and its day in quarters of an hour. A car is only called free when
 * nothing says otherwise: a trip that is open – on the server or as a draft on this device –
 * always counts more than an empty calendar, and without the reservations nobody knows.
 */
import type { Draft } from './outbox';
import type { Car, Reservation, Trip, TripWrite } from './types';

export type CarNow =
  /** A trip is open; null: the server says so, but the trip is not among the loaded ones */
  | { kind: 'out'; trip: Trip | null }
  /** Started on this device, not sent yet */
  | { kind: 'started'; draftId: string; trip: TripWrite }
  /** Finished on this device, not sent yet */
  | { kind: 'returned' }
  | { kind: 'reserved'; reservation: Reservation }
  | { kind: 'free'; next: Reservation | null }
  | { kind: 'unknown' };

interface Known {
  /** undefined: not loaded */
  trips: Trip[] | undefined;
  reservations: Reservation[] | undefined;
  drafts: Draft[];
  /** Wall-clock time in the group's time zone, "2026-12-01T08:07" */
  now: string;
}

const minute = (moment: string) => moment.slice(0, 16);

export function carNow(car: Car, { trips, reservations, drafts, now }: Known): CarNow {
  const trip = trips?.find((x) => x.car_id === car.id && x.end_km === null) ?? null;
  const openId = trip?.id ?? car.open_trip_id;
  if (openId !== null && drafts.some((d) => d.kind === 'finish' && d.entityId === openId)) return { kind: 'returned' };
  if (trip) return { kind: 'out', trip };
  const started = drafts.find((d): d is Draft<'trip'> => {
    if (d.kind !== 'trip') return false;
    const body = d.body as TripWrite;
    return d.entityId === null && body.car_id === car.id && body.end_km === null;
  });
  if (started) return { kind: 'started', draftId: started.id, trip: started.body };
  // The list holds only the newest trips: an open one that is not in it is still open
  if (car.open_trip_id !== null && !trips?.some((x) => x.id === car.open_trip_id)) return { kind: 'out', trip: null };
  if (!trips) return { kind: 'unknown' };
  if (!reservations) return { kind: 'unknown' };
  const own = reservations
    .filter((x) => x.car_id === car.id && minute(x.ends_at) > now)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const current = own.find((x) => minute(x.starts_at) <= now);
  return current ? { kind: 'reserved', reservation: current } : { kind: 'free', next: own[0] ?? null };
}

/** Whether a trip is this person's to end: they share its cost or entered it (someone else may pay for it). */
export const isMine = (trip: Pick<Trip, 'shares'> & { created_by?: number }, userId: number) =>
  trip.created_by === userId || trip.shares.some((s) => s.user_id === userId);

export interface Span {
  key: string;
  /** Minutes of the day, 0 to 1440 */
  from: number;
  to: number;
  mine: boolean;
  userId: number;
  /** undefined: a trip from an earlier day, still out */
  reservation?: Reservation;
}

/** Minutes of `day` at a wall-clock moment, cut to the day */
export function minuteOf(moment: string, day: string): number {
  const date = moment.slice(0, 10);
  if (date !== day) return date < day ? 0 : 1440;
  return Number(moment.slice(11, 13)) * 60 + Number(moment.slice(14, 16));
}

/**
 * Who has the car when on this day. Trips have a day but no time: one from an earlier day has been
 * out since midnight; of one that began today only "now" is known, which the mark of the time shows.
 */
export function spansOf(car: Car, now: string, trip: Trip | null, reservations: Reservation[], userId: number): Span[] {
  const day = now.slice(0, 10);
  const spans: Span[] = [];
  if (trip && trip.date < day) {
    const mine = trip.shares.some((s) => s.user_id === userId);
    spans.push({ key: `trip-${trip.id}`, from: 0, to: minuteOf(now, day), mine, userId: mine ? userId : (trip.shares[0]?.user_id ?? trip.created_by) });
  }
  for (const x of reservations) {
    if (x.car_id !== car.id) continue;
    spans.push({ key: `reservation-${x.id}`, from: minuteOf(x.starts_at, day), to: minuteOf(x.ends_at, day), mine: x.user_id === userId, userId: x.user_id, reservation: x });
  }
  return spans.filter((span) => span.to > span.from).sort((a, b) => a.from - b.from);
}
