import type { CSSProperties } from 'react';
import { monthKm } from '../../lib/month-km';
import { useMonthTrips } from '../../hooks/useGroupData';
import { useFormat } from '../../hooks/useFormat';
import { useT } from '../../i18n';
import { ChartIcon } from '../../components/Icons';
import { Loading } from '../../components/Status';

/** Kilometres of all cars this month, a column per week, and the month before up to the same day. */
export function MonthTile({ today }: { today: string }) {
  const d = useT().stats;
  const f = useFormat();
  const { trips, complete } = useMonthTrips(today);
  const found = trips && monthKm(trips, today, complete);
  const title = d.inMonth(f.month(today));
  const compare = () => {
    if (!found?.before) return null;
    const { km, until } = found.before;
    const day = f.dayMonth(until);
    if (km === 0) return found.km > 0 ? d.noneBefore(day) : null;
    if (km === found.km) return d.sameAs(day);
    return found.km > km ? d.moreThan(f.km(found.km - km), day) : d.lessThan(f.km(km - found.km), day);
  };
  const most = Math.max(1, ...(found?.weeks.map((week) => week.km) ?? []));
  return (
    <section className="tile full" aria-label={title}>
      <h2 className="tile-head"><ChartIcon />{title}</h2>
      {found ? (
        <>
          <div>
            <p className="fig"><b>{f.number(found.km)}</b> <small>km</small></p>
            <p className="sub">{compare()}</p>
          </div>
          <div className="week-columns" aria-hidden="true">
            {found.weeks.map((week) => <i key={week.from} className={week.km === 0 && week.when === 'past' ? 'ahead' : week.when} style={{ '--v': week.km / most } as CSSProperties} />)}
          </div>
          <p className="sr-only">{d.weeksChart(found.weeks.filter((week) => week.when !== 'ahead').map((week) => d.weekKm(f.weekday(week.from), f.km(week.km))).join('; '))}</p>
        </>
      ) : <Loading />}
    </section>
  );
}
