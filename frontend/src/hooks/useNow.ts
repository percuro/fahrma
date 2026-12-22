import { useEffect, useState } from 'react';
import { nowIn } from '../lib/dates';

/** Wall-clock time in a time zone, to the minute; stays right on a page that is left open. */
export function useNow(timezone: string): string {
  const [now, setNow] = useState(() => nowIn(timezone));
  useEffect(() => {
    const update = () => setNow(nowIn(timezone));
    update();
    const timer = setInterval(update, 15_000);
    // A phone stops timers in the background
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [timezone]);
  return now;
}
