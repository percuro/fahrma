import { Fragment, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { errorText } from '../lib/api';
import { draftError, removeDraft, retryDraft, type Draft } from '../lib/outbox';
import { useDrafts } from '../hooks/useDrafts';
import { energyKind } from '../lib/cars';
import { isMine } from '../lib/car-day';
import type { Car, Group, Trip } from '../lib/types';
import {
  isValidGroupId,
  useCars,
  useGroup,
  useGroupId,
  useTrips,
} from '../hooks/useGroupData';
import { useNow } from '../hooks/useNow';
import { useSession } from '../hooks/useSession';
import { useFormat } from '../hooks/useFormat';
import { useT } from '../i18n';
import { BoltIcon, CalendarIcon, CarIcon, FuelIcon, ReceiptIcon } from '../components/Icons';
import { useFeedback } from '../components/feedback-context';
import { queryState } from '../components/queryState';
import { GroupNotFound } from '../components/GroupNotFound';
import { writeLastGroup } from '../lib/storage';
import { CarNow } from './dashboard/CarNow';
import { Glance } from './dashboard/Glance';

export function DashboardPage() {
  const gid = useGroupId();
  const group = useGroup();
  const cars = useCars();

  useEffect(() => {
    if (group.data) writeLastGroup(gid);
  }, [gid, group.data]);

  // What people come for most: ready before it is tapped, also when the connection is gone by then
  useEffect(() => {
    import('./TripFormPage').catch(() => undefined);
  }, []);

  if (!isValidGroupId(gid)) return <GroupNotFound />;
  // Group and cars may come from the offline cache; the balance is only ever shown fresh
  const state = queryState([group, cars], !!(group.data && cars.data));
  if (state) return state;
  return <Dashboard group={group.data!} cars={cars.data!} />;
}

/** Where the car is, what can be entered next to it, and what else there is to know in a line each. */
function Dashboard({ group, cars }: { group: Group; cars: Car[] }) {
  const t = useT();
  const d = t.dashboard;
  const gid = useGroupId();
  const me = useSession();
  const trips = useTrips();
  const now = useNow(group.effective_timezone);
  const drafts = useDrafts(gid);
  const activeCars = cars.filter((c) => !c.archived);
  // An archived car whose trip was never ended still shows until it is
  const shownCars = cars.filter((c) => !c.archived || trips.data?.some((trip) => trip.car_id === c.id && trip.end_km === null));
  const kind = energyKind(cars);
  // The one lit button of the page: ending the own trip while it runs, otherwise a new one
  const onTheRoad = (trips.data ?? []).some((trip) => trip.end_km === null && isMine(trip, me.id) && !drafts.some((x) => x.kind === 'finish' && x.entityId === trip.id));

  return (
    <>
      <h1>{group.name}</h1>

      {activeCars.length === 0 && (
        <div className="notice">
          <p>{d.noCar}{' '}
            {group.my_role === 'admin' ? <Link to={`/g/${gid}/group?open=car-new`}>{d.addCarNow}</Link> : d.askAdmin}</p>
        </div>
      )}

      {shownCars.length > 0 && <CarNow cars={shownCars} now={now} />}

      {activeCars.length > 0 && (
        <div className="quick-actions">
          <Link className={onTheRoad ? 'button' : 'button primary'} to={`/g/${gid}/trip/new`}><CarIcon />{d.trip}</Link>
          <Link className="button" to={`/g/${gid}/fuel/new`}>
            {kind === 'charge' ? <BoltIcon /> : <FuelIcon />}
            <span>{kind === 'fuel' ? d.fuel : kind === 'charge' ? d.charge : <Breakable text={d.fuelOrCharge} />}</span>
          </Link>
          <Link className="button" to={`/g/${gid}/expense/new`}><ReceiptIcon />{d.expense}</Link>
          <Link className="button" to={`/g/${gid}/reservation/new`}><CalendarIcon />{t.reservation.reserve}</Link>
        </div>
      )}

      <Drafts trips={trips.data ?? []} />

      <Glance cars={cars} now={now} />
    </>
  );
}

/** "Fuel/charge" may break after the stroke on a very narrow screen */
const Breakable = ({ text }: { text: string }) => text.split('/').map((part, index) => <Fragment key={part}>{index > 0 && <>/<wbr /></>}{part}</Fragment>);

/** Entries saved on this device that have not reached the server yet. */
function Drafts({ trips }: { trips: Trip[] }) {
  const t = useT();
  const o = t.offline;
  const f = useFormat();
  const gid = useGroupId();
  const cars = useCars();
  const drafts = useDrafts(gid);
  if (drafts.length === 0) return null;
  const carName = (id: number | null | undefined) => cars.data?.find((c) => c.id === id)?.name ?? t.common.car;

  const describe = (draft: Draft): { title: string; meta: string; to: string | null } => {
    const open = (kind: string) => `/g/${gid}/${kind}/new?draft=${draft.id}`;
    switch (draft.kind) {
      case 'trip': {
        const body = (draft as Draft<'trip'>).body;
        const km = body.end_km === null ? t.trip.running(f.km(body.start_km)) : f.km(body.end_km - body.start_km);
        return { title: draft.entityId ? o.tripChange : o.trip, meta: [f.date(body.date), carName(body.car_id), km].join(' · '), to: open('trip') };
      }
      case 'fuel': {
        const body = (draft as Draft<'fuel'>).body;
        return { title: draft.entityId ? o.fuelChange : o.fuel, meta: [f.date(body.date), carName(body.car_id), f.money(body.amount_cents)].join(' · '), to: open('fuel') };
      }
      case 'expense': {
        const body = (draft as Draft<'expense'>).body;
        return { title: draft.entityId ? o.expenseChange : o.expense, meta: [f.date(body.date), t.expense.categories[body.category], f.money(body.amount_cents)].join(' · '), to: open('expense') };
      }
      case 'finish': {
        const trip = trips.find((x) => x.id === draft.entityId);
        const end = (draft as Draft<'finish'>).body.end_km;
        return { title: o.finish, meta: [trip && carName(trip.car_id), o.finishAt(f.km(end))].filter(Boolean).join(' · '), to: null };
      }
    }
  };

  return (
    <section className="card highlight" aria-labelledby="drafts-title">
      <h2 id="drafts-title" className="mt-0">{o.draftsTitle(drafts.length)}</h2>
      <p className="subtle small m-0">{o.draftsHint}</p>
      <ul className="list">
        {drafts.map((draft) => {
          const { title, meta, to } = describe(draft);
          const error = draftError(draft);
          const content = (
            <span className="main">
              <span className="title">{title}</span>
              <div className="meta">{meta}</div>
              {error && <div className="error small">{o.refused(errorText(error))}</div>}
            </span>
          );
          return (
            <li key={draft.id} className="draft-row">
              {to ? <Link className="row" to={to}>{content}</Link> : <div className="row">{content}</div>}
              <span className="badge">{error ? o.stateRefused : o.stateWaiting}</span>
              {error && draft.kind === 'finish' && (
                <span className="button-row">
                  <button type="button" className="button small" onClick={() => retryDraft(draft.id)}>{o.retry}</button>
                  <DiscardDraft draft={draft} />
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function DiscardDraft({ draft }: { draft: Draft }) {
  const t = useT();
  const { toast, confirm } = useFeedback();
  const discard = async () => {
    if (!(await confirm(t.offline.confirmDiscard, { confirmLabel: t.offline.discard, danger: true }))) return;
    removeDraft(draft.id);
    toast(t.offline.discarded);
  };
  return <button type="button" className="button small danger" onClick={discard}>{t.offline.discard}</button>;
}
