import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Car, Reservation, Trip } from '../../lib/types';
import { errorText } from '../../lib/api';
import { parseKm } from '../../lib/format';
import { carNow, isMine, type CarNow as Now } from '../../lib/car-day';
import { isUnlikely } from '../../lib/unlikely';
import { useDrafts, useEntrySave } from '../../hooks/useDrafts';
import { useGroupId, useMemberNames, useReservations, useTrips } from '../../hooks/useGroupData';
import { useMoment } from '../../hooks/useMoment';
import { useSession } from '../../hooks/useSession';
import { useFormat } from '../../hooks/useFormat';
import { useT } from '../../i18n';
import { useFeedback } from '../../components/feedback-context';
import { CarIcon, ChevronRightIcon } from '../../components/Icons';
import { Loading } from '../../components/Status';
import { Lane } from './Lane';

const isOut = (now: Now) => now.kind === 'out' || now.kind === 'started';

/**
 * The first thing on the page: where the car is. While a trip runs it is the dark card with the
 * odometer and the field that ends the trip, otherwise a pane that says until when the car is free.
 * Every active car has a lane with its day; the ones that are out come first.
 */
export function CarNow({ cars, now }: { cars: Car[]; now: string }) {
  const t = useT();
  const gid = useGroupId();
  const me = useSession();
  const trips = useTrips();
  const reservations = useReservations();
  const drafts = useDrafts(gid);
  const known = { trips: trips.data, reservations: reservations.data, drafts, now };
  const states = cars.map((car) => ({ car, state: carNow(car, known) }));
  const rank = ({ state }: { state: Now }) => (!isOut(state) ? 2 : state.kind === 'out' && state.trip && !isMine(state.trip, me.id) ? 1 : 0);
  states.sort((a, b) => rank(a) - rank(b));
  const anyOut = states.some(({ state }) => isOut(state));
  const several = cars.length > 1;

  if (!anyOut && (trips.isPending || reservations.isPending) && !trips.isError && !reservations.isError && trips.fetchStatus !== 'paused' && reservations.fetchStatus !== 'paused') {
    return <section className="tile full car-now" aria-label={t.dashboard.carNow}><Loading /></section>;
  }
  return (
    <section className={anyOut ? 'card feature car-now' : 'tile full car-now'} aria-label={t.dashboard.carNow}>
      {states.map(({ car, state }, index) => (
        <div key={car.id} className={several && !isOut(state) ? 'one-car small' : 'one-car'}>
          {isOut(state)
            ? <Out car={car} state={state} />
            : <In car={car} state={state} now={now} short={several} />}
          <Lane car={car} now={now} trip={state.kind === 'out' ? state.trip : null} out={isOut(state)} reservations={reservations.data ?? []}
            scale={index === states.length - 1} />
        </div>
      ))}
      {!anyOut && <Link className="cover" to={`/g/${gid}/calendar`} aria-label={t.dashboard.toCalendar} />}
    </section>
  );
}

/** A car that is not out: free, reserved, or what this device knows of it. */
function In({ car, state, now, short }: { car: Car; state: Now; now: string; short: boolean }) {
  const t = useT();
  const d = t.dashboard;
  const me = useSession();
  const name = useMemberNames();
  const moment = useMoment(now);
  const { title, hint } = ((): { title: string; hint?: string } => {
    switch (state.kind) {
      case 'reserved': {
        const x: Reservation = state.reservation;
        return { title: x.user_id === me.id ? d.reservedForYou(moment(x.ends_at)) : d.reservedFor(name(x.user_id), moment(x.ends_at)) };
      }
      case 'free': {
        const next = state.next;
        if (!next) return { title: d.free, hint: t.reservation.noneUpcoming };
        const who = next.user_id === me.id ? d.you : name(next.user_id);
        return next.starts_at.slice(0, 10) === now.slice(0, 10)
          ? { title: d.freeUntil(moment(next.starts_at)), hint: d.thenReserved(who, moment(next.ends_at)) }
          : { title: d.free, hint: d.nextReserved(who, moment(next.starts_at)) };
      }
      case 'returned':
        return { title: d.returned };
      default:
        return { title: d.unknown, hint: d.unknownHint };
    }
  })();
  // One of several cars: name and state on one line; what comes next stands under its lane
  if (short && state.kind !== 'unknown') {
    return <div className="headline"><h2 className="tile-head"><CarIcon />{car.name}</h2><p className="txt">{title}</p></div>;
  }
  return (
    <>
      <h2 className="tile-head"><CarIcon />{car.name}</h2>
      <div>
        <p className="txt">{title}</p>
        {hint && <p className="sub">{hint}</p>}
      </div>
    </>
  );
}

function Out({ car, state }: { car: Car; state: Now }) {
  const t = useT();
  const d = t.dashboard;
  const f = useFormat();
  const gid = useGroupId();
  if (state.kind === 'started') {
    const { trip, draftId } = state;
    return (
      <>
        <Head car={car} />
        <Reading km={trip.start_km} text={`${f.date(trip.date)}, ${d.startedHere}`} />
        <p className="m-0"><Link className="button" to={`/g/${gid}/trip/new?draft=${draftId}`}>{d.openTrip}<ChevronRightIcon /></Link></p>
      </>
    );
  }
  if (state.kind !== 'out') return null;
  if (state.trip) return <Running key={state.trip.id} trip={state.trip} car={car} />;
  return (
    <>
      <Head car={car} />
      <p className="m-0"><Link className="button" to={`/g/${gid}/trip/${car.open_trip_id}`}>{d.openTrip}<ChevronRightIcon /></Link></p>
    </>
  );
}

function Head({ car }: { car: Car }) {
  const d = useT().dashboard;
  return <h2 className="tile-head"><CarIcon />{d.carOnTheRoad(car.name)}<span className="badge accent">{d.running}</span></h2>;
}

/** The odometer at departure: the figure of the card */
function Reading({ km, text }: { km: number; text: string }) {
  const f = useFormat();
  return (
    <div>
      <p className="fig"><b>{f.number(km)}</b> <small>km</small></p>
      <p className="sub">{text}</p>
    </div>
  );
}

function Running({ trip, car }: { trip: Trip; car: Car }) {
  const t = useT();
  const d = t.dashboard;
  const f = useFormat();
  const me = useSession();
  const name = useMemberNames();
  // Someone else's trip: the field comes after a tap, so nobody ends it by accident
  const [open, setOpen] = useState(isMine(trip, me.id));
  const head = (
    <>
      <Head car={car} />
      <Reading km={trip.start_km} text={d.startedBy(trip.shares.map((s) => name(s.user_id)).join(' + '), f.date(trip.date))} />
    </>
  );
  if (open) return <Finish trip={trip} takeFocus={!isMine(trip, me.id)}>{head}</Finish>;
  return (
    <>
      {head}
      <p className="m-0"><button type="button" className="button" onClick={() => setOpen(true)}>{d.finishTrip}</button></p>
    </>
  );
}

function Finish({ trip, takeFocus, children }: { trip: Trip; takeFocus: boolean; children: ReactNode }) {
  const t = useT();
  const d = t.dashboard;
  const f = useFormat();
  const { toast, confirm } = useFeedback();
  const [endKm, setEndKm] = useState('');
  const finish = useEntrySave('finish', trip.id);
  const parsed = parseKm(endKm);
  const valid = parsed !== null && parsed >= trip.start_km;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    const km = parsed - trip.start_km;
    if (isUnlikely(km) && !(await confirm(t.trip.unlikely(f.km(km)), { confirmLabel: t.trip.thatIsRight }))) return;
    finish.mutate({ end_km: parsed }, {
      onSuccess: (outcome) => toast(outcome === 'draft' ? t.offline.savedAsDraft : d.tripFinished),
    });
  };
  const errorId = `finish-${trip.id}-error`;
  return (
    <form className="form" onSubmit={(event) => void submit(event)}>
      {children}
      <div className="finish-row">
        <label className="field">
          <span>{d.odometerNow}</span>
          <input inputMode="numeric" value={endKm} onChange={(e) => setEndKm(e.target.value)} required autoFocus={takeFocus}
            aria-invalid={finish.isError} aria-describedby={finish.isError ? errorId : undefined} />
        </label>
        <button type="submit" className="button primary" disabled={finish.isPending || !valid}>
          {valid ? d.finishTripKm(f.km(parsed - trip.start_km)) : d.finishTrip}
        </button>
      </div>
      {finish.isError && <p id={errorId} className="error" role="alert">{errorText(finish.error)}</p>}
    </form>
  );
}
