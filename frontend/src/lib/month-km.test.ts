import { describe, expect, it } from 'vitest';
import { monthKm, reachesBack } from './month-km';
import type { Trip } from './types';

const trip = (date: string, km: number | null) => ({ date, km }) as Trip;

describe('kilometres of the month', () => {
  it('sums by calendar week, cut to the month', () => {
    // December 2026 starts on a Tuesday
    const found = monthKm([trip('2026-12-21', null), trip('2026-12-20', 5), trip('2026-12-14', 40), trip('2026-12-06', 30), trip('2026-12-01', 10), trip('2026-11-30', 99)], '2026-12-21', true);
    expect(found.km).toBe(85);
    expect(found.weeks).toEqual([
      { from: '2026-12-01', km: 40, when: 'past' },
      { from: '2026-12-07', km: 0, when: 'past' },
      { from: '2026-12-14', km: 45, when: 'past' },
      { from: '2026-12-21', km: 0, when: 'now' },
      { from: '2026-12-28', km: 0, when: 'ahead' },
    ]);
  });

  it('compares with the same days of the month before', () => {
    const trips = [trip('2026-11-22', 7), trip('2026-11-21', 20), trip('2026-11-01', 3), trip('2026-10-31', 50)];
    expect(monthKm(trips, '2026-12-21', true).before).toEqual({ until: '2026-11-21', km: 23 });
    expect(monthKm(trips, '2026-12-21', false).before).toBeNull();
    // A shorter month ends earlier; January looks at the December before
    expect(monthKm([], '2027-03-31', true).before!.until).toBe('2027-02-28');
    expect(monthKm([], '2027-01-05', true).before!.until).toBe('2026-12-05');
  });

  it('knows when the list is cut', () => {
    const two = [trip('2026-12-01', 1), trip('2026-11-01', 1)];
    expect(reachesBack(two, 200, '2026-12-21')).toBe(true);
    expect(reachesBack(two, 2, '2026-12-21')).toBe(false);
    expect(reachesBack([...two, trip('2026-10-31', 1)], 3, '2026-12-21')).toBe(true);
  });
});
