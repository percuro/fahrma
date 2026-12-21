import { addDays } from '../lib/dates';
import { useFormat } from './useFormat';

/** A wall-clock moment as short as today allows: "14:00", "24:00", else "Di., 22.12., 08:00". */
export function useMoment(now: string): (local: string) => string {
  const f = useFormat();
  const today = now.slice(0, 10);
  return (local) => {
    const day = local.slice(0, 10);
    if (day === today) return f.time(local);
    if (day === addDays(today, 1) && local.slice(11, 16) === '00:00') return '24:00';
    return `${f.weekday(local)}, ${f.time(local)}`;
  };
}
