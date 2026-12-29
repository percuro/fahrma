import { useState, type FormEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { errorText } from '../lib/api';
import { parseKm, parseMoney } from '../lib/format';
import type { Car, Group, Share, Trip, TripWrite } from '../lib/types';
import { draftLastKm, type Draft } from '../lib/outbox';
import { nowIn, todayIn } from '../lib/dates';
import { isUnlikely } from '../lib/unlikely';
import { useDrafts, useEntrySave, useOpenedDraft } from '../hooks/useDrafts';
import { DiscardDraftButton, DraftNotice } from '../components/DraftNotice';
import {
  useCars,
  useGroup,
  useGroupId,
  useGroupMutation,
  useMemberNames,
  useReservations,
  useTrip,
  useTrips,
} from '../hooks/useGroupData';
import { defaultCarId } from '../lib/cars';
import { useSession } from '../hooks/useSession';
import { useFormat } from '../hooks/useFormat';
import { useT } from '../i18n';
import { ShareEditor } from '../components/ShareEditor';
import { ExternalEditor, type ExternalDraft } from '../components/ExternalEditor';
import { newDraftKey } from '../lib/drafts';
import { CarSelect } from '../components/CarSelect';
import { MoreFields } from '../components/MoreFields';
import { useFeedback } from '../components/feedback-context';
import { queryState } from '../components/queryState';

export function TripFormPage() {
  const { tripId } = useParams();
  // A draft from this device (?draft=…) brings its own values, also for changes to an existing trip
  const { draft, key } = useOpenedDraft<'trip'>();
  const id = draft ? null : tripId ? Number(tripId) : null;
  const group = useGroup();
  const cars = useCars();
  const trip = useTrip(id);
  // Recent trips decide which car to preselect for a new trip
  const trips = useTrips();
  const queries = id ? [group, cars, trip] : [group, cars, trips];
  const state = queryState(queries, !!(group.data && cars.data && (id ? trip.data : trips.data)));
  if (state) return state;
  return (
    <TripForm key={key ?? tripId ?? 'new'} group={group.data!} cars={cars.data!} trip={trip.data}
      recentTrips={trips.data} draft={draft} />
  );
}

/** A trip that is missing, handed over by the settlement: ?car=…&from=…&to=…&date=… */
function useAskedFor() {
  const [params] = useSearchParams();
  const number = (name: string) => (/^\d+$/.test(params.get(name) ?? '') ? params.get(name)! : null);
  const date = params.get('date');
  return { car: number('car'), from: number('from'), to: number('to'), date: date && /^\d{4}-\d\d-\d\d$/.test(date) ? date : null };
}

function TripForm({ group, cars, trip, recentTrips, draft }: {
  group: Group; cars: Car[]; trip?: Trip; recentTrips?: Trip[]; draft?: Draft<'trip'>;
}) {
  const t = useT();
  const f = useFormat();
  const { toast, confirm } = useFeedback();
  const me = useSession();
  const gid = useGroupId();
  const navigate = useNavigate();
  const drafts = useDrafts(gid);
  const initial: TripWrite | undefined = draft?.body ?? trip;
  const entityId = draft ? draft.entityId : (trip?.id ?? null);
  const editing = entityId !== null;
  // Odometer after the last trip, including trips that are still drafts on this device
  const lastKm = (c: Car) => Math.max(c.last_km, draftLastKm(drafts.filter((d) => d.id !== draft?.id), c.id, recentTrips));
  // Car, day and odometer follow what is known until somebody chooses: at first that may be the state of the last visit
  const asked = useAskedFor();
  const today = todayIn(group.effective_timezone, group.today);
  const [chosenCar, setCarId] = useState<number | null>(initial?.car_id ?? (asked.car && cars.some((c) => c.id === Number(asked.car)) ? Number(asked.car) : null));
  const carId = chosenCar ?? defaultCarId(cars, recentTrips, me.id);
  const car = cars.find((c) => c.id === carId);
  const [chosenDate, setDate] = useState(initial?.date ?? asked.date);
  const date = chosenDate ?? today;
  const [typedStart, setStartKm] = useState(initial ? String(initial.start_km) : asked.from);
  const startKm = typedStart ?? (car ? String(lastKm(car)) : '');
  const [endKm, setEndKm] = useState(initial ? (initial.end_km !== null ? String(initial.end_km) : '') : (asked.to ?? ''));
  /** Who drove what is missing before this trip; null: nobody knows */
  const [gapDriver, setGapDriver] = useState<number | null>(null);
  const [note, setNote] = useState(initial?.note ?? '');
  const [shares, setShares] = useState<Share[]>(initial?.shares ?? [{ user_id: me.id, weight: 1 }]);
  const [external, setExternal] = useState<ExternalDraft[]>(
    initial?.external.map((e) => ({
      key: newDraftKey(),
      payer_name: e.payer_name,
      amount: f.moneyInput(e.amount_cents),
      received_by_user_id: e.received_by_user_id,
    })) ?? [],
  );
  const [localError, setLocalError] = useState('');
  const readOnly = !draft && trip?.settlement_id != null;

  const save = useEntrySave('trip', entityId, draft);
  const fill = useEntrySave('trip', null);
  const remove = useGroupMutation<void>('DELETE', () => `/trips/${trip?.id}`);

  const start = parseKm(startKm);
  const end = parseKm(endKm);
  const km = start !== null && end !== null ? end - start : null;
  const gap = !editing && car && start !== null && start > lastKm(car) ? start - lastKm(car) : 0;
  const starting = !endKm.trim() && !editing;

  const chooseCar = (id: number | null) => {
    setCarId(id);
    if (!editing) setStartKm(null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const e = t.trip.errors;
    if (carId === null) return setLocalError(e.car);
    if (start === null) return setLocalError(e.start);
    if (endKm.trim() && end === null) return setLocalError(e.endNotNumber);
    if (end !== null && end < start) return setLocalError(e.endBeforeStart);
    if (shares.length === 0) return setLocalError(e.noShares);
    const ext = external.map((row) => ({ ...row, cents: parseMoney(row.amount) }));
    if (ext.some((row) => row.cents === null || row.cents <= 0 || !row.payer_name.trim())) return setLocalError(e.external);
    setLocalError('');
    if (isUnlikely(gap) && !(await confirm(t.trip.unlikelyGap(f.km(gap)), { confirmLabel: t.trip.thatIsRight }))) return;
    if (isUnlikely(km) && !(await confirm(t.trip.unlikely(f.km(km!)), { confirmLabel: t.trip.thatIsRight }))) return;
    const missing = gap > 0 && gapDriver !== null ? { start_km: start - gap, end_km: start, shares: [{ user_id: gapDriver, weight: 1 }] } : null;
    const outcome = await save
      .mutateAsync({
        car_id: carId,
        date,
        start_km: start,
        end_km: end,
        note: note.trim() || null,
        shares,
        external: ext.map((row) => ({ payer_name: row.payer_name.trim(), amount_cents: row.cents!, received_by_user_id: row.received_by_user_id })),
      })
      .catch(() => null);
    // Refused: the reason stands below the form
    if (outcome === null) return;
    const filled = !missing || (await fill.mutateAsync({ car_id: carId, date, note: null, external: [], ...missing }).then(() => true, () => false));
    toast(!filled ? t.trip.gapNotSaved : outcome === 'draft' ? t.offline.savedAsDraft : starting ? t.trip.started : t.common.saved);
    navigate(asked.from ? `/g/${gid}/settlement` : `/g/${gid}`);
  };

  const onDelete = async () => {
    if (!(await confirm(t.trip.confirmDelete, { confirmLabel: t.common.delete, danger: true }))) return;
    remove.mutate(undefined, {
      onSuccess: () => {
        toast(t.common.deleted);
        navigate(`/g/${gid}/history`);
      },
    });
  };

  const error = localError || (save.isError ? errorText(save.error) : remove.isError ? errorText(remove.error) : '');

  return (
    <>
      <h1>{editing ? t.trip.title : t.trip.newTitle}</h1>
      {!editing && carId !== null && <ReservedNow group={group} carId={carId} shares={shares} />}
      {draft && <DraftNotice draft={draft} />}
      {readOnly && <div className="notice">{t.trip.settledNotice}</div>}
      <form className="card form" onSubmit={(event) => void submit(event)} aria-describedby={error ? 'trip-error' : undefined}>
        <fieldset disabled={readOnly} className="form plain">
          <CarSelect cars={cars} value={carId} onChange={chooseCar} />
          <div className="grid-2">
            <label className="field">
              <span>{t.trip.startKm}</span>
              <input inputMode="numeric" value={startKm} onChange={(e) => setStartKm(e.target.value)} required />
            </label>
            <label className="field">
              <span>{t.trip.endKm}</span>
              <input inputMode="numeric" value={endKm} onChange={(e) => setEndKm(e.target.value)}
                placeholder={t.trip.endKmPlaceholder} autoFocus={!editing} />
            </label>
          </div>
          {km !== null && km >= 0 && <p className="driven"><b>{f.number(km)}</b> {t.trip.drivenKm}</p>}
          {gap > 0 && car && (
            <fieldset className="notice gap">
              <legend className="sr-only">{t.trip.whoDrove}</legend>
              <p className="m-0">{t.trip.gap(f.km(lastKm(car)), f.km(gap))}</p>
              <div className="chips">
                {group.members.filter((m) => m.active).map((m) => (
                  <button key={m.user_id} type="button" className="chip" aria-pressed={gapDriver === m.user_id} onClick={() => setGapDriver(m.user_id)}>{m.display_name}</button>
                ))}
                <button type="button" className="chip" aria-pressed={gapDriver === null} onClick={() => setGapDriver(null)}>{t.trip.nobodyKnows}</button>
              </div>
              {gapDriver !== null && <p className="small m-0">{t.trip.gapHint}</p>}
            </fieldset>
          )}
          {starting && <p className="subtle small m-0">{t.trip.startHint}</p>}
          <ShareEditor members={group.members} value={shares} onChange={setShares} />
        </fieldset>
        <MoreFields title={t.common.more} open={date !== today || external.length > 0 || note !== ''}
          holds={[date === today ? t.holds.today : f.date(date), external.length > 0 ? t.holds.passengers(external.length) : t.holds.noPassengers, note.trim() || t.holds.noNote].join(' · ')}>
          <fieldset disabled={readOnly} className="form plain">
            <label className="field">
              <span>{t.common.date}</span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </label>
            <ExternalEditor members={group.members} defaultReceiver={me.id} value={external} onChange={setExternal} />
            <label className="field">
              <span>{t.common.note} <span className="hint">{t.common.optional}</span></span>
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder={t.trip.notePlaceholder} />
            </label>
          </fieldset>
        </MoreFields>
        {!draft && trip?.cost_cents != null && <p className="subtle m-0">{t.trip.cost(f.money(trip.cost_cents), trip.cost_is_estimate)}</p>}
        {error && <p id="trip-error" className="error" role="alert">{error}</p>}
        <div className="button-row">
          {!readOnly && (
            <button type="submit" className="button primary" disabled={save.isPending || fill.isPending}>
              {starting ? t.trip.start : t.common.save}
            </button>
          )}
          <button type="button" className="button" onClick={() => navigate(-1)}>{t.common.cancel}</button>
          {draft && <DiscardDraftButton draft={draft} />}
          {!draft && trip && !readOnly && (
            <button type="button" className="button danger push-end" onClick={onDelete} disabled={remove.isPending}>{t.common.delete}</button>
          )}
        </div>
      </form>
    </>
  );
}

/** A trip does not need a reservation, but whoever starts one should know when someone else has the car booked. */
function ReservedNow({ group, carId, shares }: { group: Group; carId: number; shares: Share[] }) {
  const t = useT();
  const f = useFormat();
  const name = useMemberNames();
  // Without a connection there is simply no hint; the trip works as before
  const reservations = useReservations();
  const now = nowIn(group.effective_timezone);
  const other = reservations.data?.find(
    (x) =>
      x.car_id === carId &&
      x.starts_at.slice(0, 16) <= now &&
      now < x.ends_at.slice(0, 16) &&
      !shares.some((s) => s.user_id === x.user_id),
  );
  if (!other) return null;
  const until = other.ends_at.slice(0, 10) === now.slice(0, 10) ? f.time(other.ends_at) : f.dateTime(other.ends_at);
  return <div className="notice" role="status">{t.reservation.reservedNow(name(other.user_id), until)}</div>;
}
