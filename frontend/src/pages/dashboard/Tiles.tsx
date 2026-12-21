import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import type { Balance, Car } from '../../lib/types';
import { errorText, isNetworkError } from '../../lib/api';
import { addDays, coversDay } from '../../lib/dates';
import { monthKm } from '../../lib/month-km';
import { useBalance, useGroupId, useMemberNames, useMonthTrips, useReservations } from '../../hooks/useGroupData';
import { useSession } from '../../hooks/useSession';
import { useFormat } from '../../hooks/useFormat';
import { useT } from '../../i18n';
import { CalendarIcon, ChartIcon, ChevronRightIcon, ScaleIcon } from '../../components/Icons';
import { LoadError, Loading } from '../../components/Status';

const order = (n: number) => ({ '--n': n }) as CSSProperties;

/** Kilometres of all cars this month, a column per week, and the month before up to the same day. */
export function KmTile({ today }: { today: string }) {
  const t = useT();
  const d = t.dashboard;
  const f = useFormat();
  const gid = useGroupId();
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
    <section className="tile" style={order(1)} aria-label={title}>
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
      <Link className="cover" to={`/g/${gid}/stats`} aria-label={d.toStats} />
    </section>
  );
}

/** The own balance, never anyone else's; everyone's stands on the settlement page. */
export function BalanceTile() {
  const t = useT();
  const d = t.dashboard;
  const gid = useGroupId();
  const balance = useBalance();
  return (
    <section className="tile" style={order(2)} aria-label={d.yourBalance}>
      <h2 className="tile-head"><ScaleIcon />{d.yourBalance}</h2>
      {/* Only ever shown fresh: amounts of money are not kept on the device */}
      {balance.data ? <OwnBalance balance={balance.data} />
        : balance.isError && isNetworkError(balance.error) ? <p className="sub">{t.offline.balanceOffline}</p>
          : balance.isError ? <div className="press"><LoadError error={balance.error} onRetry={() => void balance.refetch()} /></div>
            : <Loading />}
      <Link className="cover" to={`/g/${gid}/settlement`} aria-label={d.toSettlement} />
    </section>
  );
}

function OwnBalance({ balance }: { balance: Balance }) {
  const t = useT();
  const d = t.dashboard;
  const f = useFormat();
  const me = useSession();
  const mine = balance.members.find((m) => m.user_id === me.id);
  const cents = mine?.balance_cents ?? 0;
  const paid = mine?.paid_cents ?? 0;
  const share = paid - cents;
  const most = Math.max(paid, share, 1);
  const amount = `${cents < 0 ? '−' : cents > 0 ? '+' : ''}${f.money(Math.abs(cents))}`;
  const bar = (value: number) => ({ '--value': `${(value / most) * 100}%` }) as CSSProperties;
  return (
    <>
      <div>
        <p className="fig money" style={{ '--chars': amount.length } as CSSProperties}><b>{amount}</b></p>
        <p className="sub">{cents < 0 ? d.youPay : cents > 0 ? d.youGet : d.even}</p>
      </div>
      {(paid > 0 || share > 0) && share >= 0 && (
        <dl className="weighing">
          <div><dt>{d.paid}</dt><dd>{f.money(paid)}</dd><i className="mine" style={bar(paid)} aria-hidden="true" /></div>
          <div><dt>{d.yourShare}</dt><dd>{f.money(share)}</dd><i style={bar(share)} aria-hidden="true" /></div>
        </dl>
      )}
      <p className="sub">{balance.period_start ? d.lastSettled(f.date(addDays(balance.period_start, -1))) : d.neverSettled}</p>
    </>
  );
}

const DAYS = 14;

/** What is reserved now and next, and the two weeks ahead as a row of days. */
export function ReservationsTile({ cars, now }: { cars: Car[]; now: string }) {
  const t = useT();
  const d = t.dashboard;
  const r = t.reservation;
  const f = useFormat();
  const gid = useGroupId();
  const me = useSession();
  const name = useMemberNames();
  const reservations = useReservations();
  const upcoming = (reservations.data ?? []).filter((x) => x.ends_at.slice(0, 16) > now);
  const carName = (id: number) => cars.find((c) => c.id === id)?.name;
  const days = Array.from({ length: DAYS }, (_, i) => addDays(now.slice(0, 10), i)).map((day) => {
    const on = upcoming.filter((x) => coversDay(x.starts_at, x.ends_at, day));
    return { day, state: on.some((x) => x.user_id === me.id) ? 'mine' : on.length > 0 ? 'on' : undefined };
  });
  const taken = days.filter(({ state }) => state);
  return (
    <section className="tile full" style={order(3)}>
      <h2 className="tile-head"><CalendarIcon />{r.upcoming}</h2>
      {reservations.isError && !reservations.data ? <p className="sub">{errorText(reservations.error)}</p>
        : !reservations.data ? <Loading />
          : upcoming.length === 0 ? <p className="sub">{r.noneUpcoming}</p>
            : (
              <>
                <ul className="next-ones">
                  {upcoming.slice(0, 3).map((x) => (
                    <li key={x.id}>
                      <Link className="row" to={`/g/${gid}/reservation/${x.id}`}>
                        <span className="main">
                          <span className="title">{name(x.user_id)}</span>
                          <div className="meta">{[f.span(x.starts_at, x.ends_at), cars.length > 1 ? carName(x.car_id) : null].filter(Boolean).join(' · ')}</div>
                        </span>
                        {x.starts_at.slice(0, 16) <= now && <span className="badge accent">{r.now}</span>}
                        <ChevronRightIcon />
                      </Link>
                    </li>
                  ))}
                </ul>
                <div className="fortnight" aria-hidden="true">
                  {days.map(({ day, state }) => <span key={day}><i className={state} />{f.weekdayLetter(day)}</span>)}
                </div>
                <p className="sr-only">{d.reservedDays(taken.map(({ day }) => f.weekday(day)).join('; '))}</p>
              </>
            )}
      <div className="button-row m-0">
        <Link className="button small" to={`/g/${gid}/reservation/new`}>{r.reserve}</Link>
        <Link className="button small quiet" to={`/g/${gid}/calendar`}>{r.toCalendar}</Link>
      </div>
    </section>
  );
}
