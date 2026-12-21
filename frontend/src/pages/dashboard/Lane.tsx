import type { Car, Reservation, Trip } from '../../lib/types';
import { minuteOf, spansOf } from '../../lib/car-day';
import { useMemberNames } from '../../hooks/useGroupData';
import { useSession } from '../../hooks/useSession';
import { useFormat } from '../../hooks/useFormat';
import { useMoment } from '../../hooks/useMoment';
import { useT } from '../../i18n';

const QUARTERS = 96;
const at = (minute: number) => 3 + (minute / 1440) * 384;

/**
 * The day of one car in quarters of an hour: your time in amber, the others' in the colour of the
 * text, the long mark is now – amber too while the car is out. Everything in it is written below.
 */
export function Lane({ car, now, trip, out, reservations, scale }: {
  car: Car; now: string; trip: Trip | null; out: boolean; reservations: Reservation[]; scale: boolean;
}) {
  const t = useT();
  const d = t.dashboard;
  const f = useFormat();
  const me = useSession();
  const name = useMemberNames();
  const moment = useMoment(now);
  const day = now.slice(0, 10);
  const spans = spansOf(car, now, trip, reservations, me.id);
  const when = (x: Reservation) => {
    if (x.starts_at.slice(0, 10) < day) return d.until(moment(x.ends_at));
    if (x.ends_at.slice(0, 10) > day) return d.from(f.time(x.starts_at));
    return `${f.time(x.starts_at)}–${f.time(x.ends_at)}`;
  };
  const x = at(minuteOf(now, day));
  return (
    <div className="day-lane">
      <div className="lane">
        <svg viewBox="0 0 390 40" preserveAspectRatio="none" aria-hidden="true">
          {Array.from({ length: QUARTERS + 1 }, (_, index) => {
            const minute = index * 15;
            const hit = spans.filter((span) => span.from <= minute && minute <= span.to);
            return <line key={index} className={hit.some((span) => span.mine) ? 'mine' : hit.length > 0 ? 'theirs' : undefined} x1={at(minute)} x2={at(minute)} y1={index % 24 ? 14 : 8} y2="32" />;
          })}
          <line className={out ? 'time out' : 'time'} x1={x} x2={x} y1="0" y2="40" />
        </svg>
      </div>
      {scale && <div className="scale" aria-hidden="true"><span>{f.time(`${day}T00:00`)}</span><span>{f.time(`${day}T12:00`)}</span><span>24:00</span></div>}
      {spans.length > 0 && (
        <ul className="legend-of-lanes">
          {spans.map((span) => (
            <li key={span.key} className={span.mine ? 'mine' : undefined}>
              {span.userId === me.id ? d.you : name(span.userId)}, {span.reservation ? when(span.reservation) : d.stillOut}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
