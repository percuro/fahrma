import type { CarDate, CarDateWrite } from '../lib/types';
import { useT } from '../i18n';
import { useFormat } from './useFormat';

/** What is due for a car, in words: its name, and when. */
export function useCarDateText() {
  const c = useT().carDates;
  const f = useFormat();
  return {
    title: (date: CarDate) => date.label || c.kinds[date.kind],
    /** "until 12/01/2027 or at 42,000 km", "overdue since …" */
    when: (date: CarDate) => {
      const parts = [
        date.due_on && ((date.days_left ?? 0) < 0 ? c.since(f.date(date.due_on)) : c.until(f.date(date.due_on))),
        date.due_km !== null && c.atKm(f.km(date.due_km)),
      ].filter(Boolean) as string[];
      return parts.join(c.or);
    },
    /** "then every 12 months or every 15,000 km" */
    repeats: ({ repeat_months: months, repeat_km: km }: Pick<CarDateWrite, 'repeat_months' | 'repeat_km'>) => {
      const parts = [months !== null && c.months(months), km !== null && c.every(f.km(km))].filter(Boolean) as string[];
      return parts.length > 0 ? c.then(parts.join(c.or)) : c.once;
    },
  };
}
