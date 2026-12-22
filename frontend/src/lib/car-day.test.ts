import { describe, expect, it } from 'vitest';
import { carNow, minuteOf, spansOf } from './car-day';
import type { Draft } from './outbox';
import type { Car, Reservation, Trip } from './types';

const NOW = '2026-12-21T10:07';
const car: Car = { id: 1, name: 'Golf', plate: null, start_odometer_km: 0, energy_unit: 'l', archived: false, last_km: 100, open_trip_id: null };
const trip = (over: Partial<Trip> = {}): Trip => ({
  id: 7, car_id: 1, date: '2026-12-21', start_km: 100, end_km: null, km: null, note: null, shares: [{ user_id: 2, weight: 1 }],
  external: [], created_by: 2, settlement_id: null, cost_cents: null, cost_is_estimate: false, ...over,
});
const reservation = (starts_at: string, ends_at: string, over: Partial<Reservation> = {}) =>
  ({ id: 3, car_id: 1, user_id: 5, starts_at, ends_at, note: null, ...over }) as Reservation;
const draft = (over: Partial<Draft>): Draft => ({ id: 'd', userId: 2, groupId: 1, kind: 'trip', entityId: null, body: {}, createdAt: '', ...over }) as Draft;
const known = { trips: [], reservations: [], drafts: [], now: NOW };

describe('what the car is doing now', () => {
  it('an open trip beats an empty calendar and a reservation', () => {
    expect(carNow(car, { ...known, trips: [trip()] }).kind).toBe('out');
    const reserved = [reservation('2026-12-21T08:00', '2026-12-21T12:00')];
    expect(carNow(car, { ...known, trips: [trip()], reservations: reserved }).kind).toBe('out');
    // Even when the reservations could not be loaded
    expect(carNow(car, { ...known, trips: [trip()], reservations: undefined }).kind).toBe('out');
  });

  it('an open trip counts when only the car knows of it', () => {
    expect(carNow({ ...car, open_trip_id: 7 }, { ...known, trips: undefined })).toEqual({ kind: 'out', trip: null });
  });

  it('an open trip older than the listed ones still counts, a finished one does not', () => {
    const listed = [trip({ id: 300, end_km: 130, km: 30 })];
    expect(carNow({ ...car, open_trip_id: 7 }, { ...known, trips: listed })).toEqual({ kind: 'out', trip: null });
    // The car was loaded before the trip ended, the list after it
    expect(carNow({ ...car, open_trip_id: 300 }, { ...known, trips: listed }).kind).toBe('free');
  });

  it('a trip started on this device counts before it is sent', () => {
    const started = draft({ body: { car_id: 1, date: '2026-12-21', start_km: 100, end_km: null, note: null, shares: [], external: [] } });
    expect(carNow(car, { ...known, drafts: [started] })).toMatchObject({ kind: 'started', draftId: 'd' });
    expect(carNow({ ...car, id: 9 }, { ...known, drafts: [started] }).kind).toBe('free');
  });

  it('a trip finished on this device is over, whatever the server still says', () => {
    const finish = draft({ kind: 'finish', entityId: 7, body: { end_km: 120 } });
    expect(carNow(car, { ...known, trips: [trip()], drafts: [finish] }).kind).toBe('returned');
  });

  it('is never called free without knowing', () => {
    expect(carNow(car, { ...known, reservations: undefined }).kind).toBe('unknown');
    expect(carNow(car, { ...known, trips: undefined }).kind).toBe('unknown');
  });

  it('names the reservation that runs, else the next one', () => {
    const later = reservation('2026-12-21T14:00:00', '2026-12-21T18:00:00', { id: 4 });
    const runs = reservation('2026-12-21T10:07:00', '2026-12-21T12:00:00');
    const over = reservation('2026-12-21T08:00:00', '2026-12-21T10:07:00', { id: 5 });
    const other = reservation('2026-12-21T09:00:00', '2026-12-21T12:00:00', { id: 6, car_id: 2 });
    expect(carNow(car, { ...known, reservations: [later, runs, over, other] })).toEqual({ kind: 'reserved', reservation: runs });
    expect(carNow(car, { ...known, reservations: [later, over, other] })).toEqual({ kind: 'free', next: later });
    expect(carNow(car, { ...known, reservations: [over, other] })).toEqual({ kind: 'free', next: null });
  });
});

describe('the day as spans', () => {
  it('cuts moments to the day', () => {
    expect(minuteOf('2026-12-21T08:15:00', '2026-12-21')).toBe(495);
    expect(minuteOf('2026-12-20T23:00', '2026-12-21')).toBe(0);
    expect(minuteOf('2026-12-22T01:00', '2026-12-21')).toBe(1440);
  });

  it('draws a trip from an earlier day up to now, one from today not at all', () => {
    expect(spansOf(car, NOW, trip({ date: '2026-12-19' }), [], 2)).toMatchObject([{ from: 0, to: 607, mine: true, userId: 2 }]);
    expect(spansOf(car, NOW, trip({ date: '2026-12-19', shares: [{ user_id: 5, weight: 1 }] }), [], 2)).toMatchObject([{ mine: false, userId: 5 }]);
    expect(spansOf(car, NOW, trip(), [], 2)).toEqual([]);
  });

  it('keeps the reservations of this car that touch the day', () => {
    const spans = spansOf(car, NOW, null, [
      reservation('2026-12-21T18:00', '2026-12-22T08:00'),
      reservation('2026-12-21T14:00', '2026-12-21T16:00', { id: 4, user_id: 2 }),
      reservation('2026-12-22T14:00', '2026-12-22T16:00', { id: 5 }),
      reservation('2026-12-21T14:00', '2026-12-21T16:00', { id: 6, car_id: 2 }),
    ], 2);
    expect(spans.map(({ key, from, to, mine }) => [key, from, to, mine])).toEqual([['reservation-4', 840, 960, true], ['reservation-3', 1080, 1440, false]]);
  });
});
