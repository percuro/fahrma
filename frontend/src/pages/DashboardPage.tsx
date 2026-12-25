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
  useBalance,
  useCars,
  useGroup,
  useGroupId,
  useMemberNames,
  useOpenTransfers,
  useTrips,
} from '../hooks/useGroupData';
import { useNow } from '../hooks/useNow';
import { useSession } from '../hooks/useSession';
import { useFormat } from '../hooks/useFormat';
import { useT } from '../i18n';
import { BoltIcon, CarIcon, ChevronRightIcon, FuelIcon, ReceiptIcon } from '../components/Icons';
import { useFeedback } from '../components/feedback-context';
import { queryState } from '../components/queryState';
import { GroupNotFound } from '../components/GroupNotFound';
import { writeLastGroup } from '../lib/storage';
import { CarNow } from './dashboard/CarNow';
import { BalanceTile, KmTile, ReservationsTile } from './dashboard/Tiles';

export function DashboardPage() {
  const gid = useGroupId();
  const group = useGroup();
  const cars = useCars();

  useEffect(() => {
    if (group.data) writeLastGroup(gid);
  }, [gid, group.data]);

  if (!isValidGroupId(gid)) return <GroupNotFound />;
  // Group and cars may come from the offline cache; the balance is only ever shown fresh
  const state = queryState([group, cars], !!(group.data && cars.data));
  if (state) return state;
  return <Dashboard group={group.data!} cars={cars.data!} />;
}

function Dashboard({ group, cars }: { group: Group; cars: Car[] }) {
  const t = useT();
  const d = t.dashboard;
  const f = useFormat();
  const gid = useGroupId();
  const me = useSession();
  const trips = useTrips();
  const openTransfers = useOpenTransfers();
  const name = useMemberNames();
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
        </div>
      )}

      <Drafts trips={trips.data ?? []} />

      <div className="tiles">
        <KmTile today={now.slice(0, 10)} />
        <BalanceTile />
        {activeCars.length > 0 && <ReservationsTile cars={activeCars} now={now} />}
      </div>

      {(openTransfers.data?.length ?? 0) > 0 && (
        <section>
          <h2>{d.openTransfers}</h2>
          <ul className="group">
            {openTransfers.data!.map((tr) => (
              <li key={tr.id}>
                <Link className="row" to={`/g/${gid}/settlement/${tr.settlement_id}`}>
                  <span className="main"><span className="title">{name(tr.from_user_id)} → {name(tr.to_user_id)}</span></span>
                  <span className="num">{f.money(tr.amount_cents)}</span>
                  <ChevronRightIcon />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2>{d.recentTrips}</h2>
        {trips.isError ? (
          queryState([trips], false)
        ) : trips.data?.length === 0 ? (
          <p className="subtle">{d.noTrips}</p>
        ) : (
          <ul className="group">
            {(trips.data ?? []).slice(0, 5).map((trip) => (
              <li key={trip.id}><TripRow trip={trip} /></li>
            ))}
          </ul>
        )}
        <p className="link-row">
          <Link to={`/g/${gid}/history`}>{d.allEntries}</Link>
          {cars.length > 0 && <Link to={`/g/${gid}/stats`}>{t.stats.link}</Link>}
        </p>
      </section>

      <Rates activeCars={activeCars} />
    </>
  );
}

/** "Fuel/charge" may break after the stroke on a very narrow screen */
const Breakable = ({ text }: { text: string }) => text.split('/').map((part, index) => <Fragment key={part}>{index > 0 && <>/<wbr /></>}{part}</Fragment>);

/** What a kilometre costs with each car; the row leads to its statistics. */
function Rates({ activeCars }: { activeCars: Car[] }) {
  const d = useT().dashboard;
  const f = useFormat();
  const gid = useGroupId();
  const cars = useBalance().data?.cars.filter((c) => activeCars.some((a) => a.id === c.car_id)) ?? [];
  if (cars.length === 0) return null;
  return (
    <section>
      <h2>{d.carsTitle}</h2>
      <ul className="group">
        {cars.map((c) => (
          <li key={c.car_id}>
            <Link className="row" to={`/g/${gid}/stats?car=${c.car_id}`}>
              <span className="main">
                {/* The name of the link contains what is visible, and says where it leads */}
                <span className="sr-only">{d.carStats(c.name)}: </span>
                <span className="title">{c.name}</span>
                <span className="meta">
                  {c.rate_cents_per_km !== null ? d.rateEstimate : c.last_rate_cents_per_km !== null ? d.rateLast : d.rateNone}
                </span>
              </span>
              <span className="num">{f.rate(c.rate_cents_per_km ?? c.last_rate_cents_per_km)}</span>
              <ChevronRightIcon />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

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
