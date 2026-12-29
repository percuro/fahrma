import { Link } from 'react-router-dom';
import type { Trip } from '../lib/types';
import { useCars, useGroupId, useMemberNames } from '../hooks/useGroupData';
import { useFormat } from '../hooks/useFormat';
import { useT } from '../i18n';

/** A trip in a list: who drove, when, how far, and what it cost. */
export function TripRow({ trip }: { trip: Trip }) {
  const t = useT();
  const f = useFormat();
  const gid = useGroupId();
  const name = useMemberNames();
  const cars = useCars();
  const carName = cars.data && cars.data.length > 1 ? cars.data.find((c) => c.id === trip.car_id)?.name : null;
  const passengers = trip.external.reduce((sum, e) => sum + e.amount_cents, 0);
  const meta = [
    f.date(trip.date),
    carName,
    trip.end_km === null ? t.trip.running(f.km(trip.start_km)) : f.km(trip.km),
    trip.external.length > 0 && t.trip.passengers(f.money(passengers)),
    trip.note,
  ].filter(Boolean);
  return (
    <Link className="row" to={`/g/${gid}/trip/${trip.id}`}>
      <span className="main">
        <span className="title">{trip.shares.map((s) => name(s.user_id)).join(' + ')}</span>
        <div className="meta">{meta.join(' · ')}</div>
      </span>
      <span className="row-end">
        <span className="num">
          {trip.cost_cents !== null ? `${trip.cost_is_estimate ? '≈ ' : ''}${f.money(trip.cost_cents)}` : ''}
        </span>
        {trip.settlement_id !== null && <span className="badge">{t.common.settled}</span>}
      </span>
    </Link>
  );
}
