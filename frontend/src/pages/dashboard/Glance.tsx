import type { Car, Transfer } from '../../lib/types';
import { errorText, isNetworkError } from '../../lib/api';
import { useBalance, useGroupId, useMemberNames, useOpenTransfers, useReservations } from '../../hooks/useGroupData';
import { useCarDateText } from '../../hooks/useCarDateText';
import { useSession } from '../../hooks/useSession';
import { useFormat } from '../../hooks/useFormat';
import { useT } from '../../i18n';
import { AlertIcon, CalendarIcon, ReceiptIcon, ScaleIcon } from '../../components/Icons';
import { SettingRow } from '../../components/SettingRow';

/**
 * What else there is to know, a line each: what is to be paid, how one stands, who has reserved, what the car
 * needs. A line that has nothing to say is not there; everything about it is one tap further.
 */
export function Glance({ cars, now }: { cars: Car[]; now: string }) {
  const t = useT();
  const active = cars.filter((car) => !car.archived);
  return (
    <section aria-label={t.dashboard.glance}>
      <ul className="group glance">
        <ToPay />
        <OwnBalance />
        {active.length > 0 && <Reservations now={now} />}
        <CarDates cars={active} />
      </ul>
    </section>
  );
}

/** Transfers of completed settlements the person has a part in; everyone's stand on the settlement. */
function ToPay() {
  const t = useT();
  const f = useFormat();
  const gid = useGroupId();
  const me = useSession();
  const name = useMemberNames();
  const open = (useOpenTransfers().data ?? []).filter((x) => x.from_user_id === me.id || x.to_user_id === me.id);
  const sentence = (x: Transfer) =>
    x.from_user_id === me.id ? t.settlement.youPay(name(x.to_user_id), f.money(x.amount_cents)) : t.settlement.paysYou(name(x.from_user_id), f.money(x.amount_cents));
  return open.map((x) => (
    <SettingRow key={x.id} icon={<ReceiptIcon />} title={sentence(x)} value={t.dashboard.openTransfer} to={`/g/${gid}/settlement/${x.settlement_id}`} />
  ));
}

/** The own balance, never anyone else's, and only ever fresh: amounts of money are not kept on the device. */
function OwnBalance() {
  const t = useT();
  const d = t.dashboard;
  const f = useFormat();
  const gid = useGroupId();
  const me = useSession();
  const balance = useBalance();
  const cents = balance.data?.members.find((m) => m.user_id === me.id)?.balance_cents ?? 0;
  const value = balance.data ? (cents < 0 ? d.youPay : cents > 0 ? d.youGet : d.even)
    : !balance.isError ? t.common.loading
      : isNetworkError(balance.error) ? t.offline.balanceOffline : errorText(balance.error);
  return (
    <SettingRow icon={<ScaleIcon />} title={d.yourBalance} value={value} to={`/g/${gid}/settlement`}
      badge={balance.data && cents !== 0 && <strong className={`num ${cents < 0 ? 'minus' : 'plus'}`}>{f.signedMoney(cents)}</strong>} />
  );
}

/** The card above names the next reservation of the car: this line says who else has one. */
function Reservations({ now }: { now: string }) {
  const t = useT();
  const f = useFormat();
  const gid = useGroupId();
  const name = useMemberNames();
  const upcoming = (useReservations().data ?? []).filter((x) => x.ends_at.slice(0, 16) > now);
  if (upcoming.length === 0) return null;
  const shown = upcoming.slice(0, 2).map((x) => `${name(x.user_id)}, ${f.span(x.starts_at, x.ends_at)}`);
  return (
    <SettingRow icon={<CalendarIcon />} title={t.dashboard.reservations(upcoming.length)} to={`/g/${gid}/calendar`}
      value={upcoming.length > shown.length ? `${shown.join(' · ')} · …` : shown.join(' · ')} />
  );
}

/** Inspection, service and the like, as soon as they come near. */
function CarDates({ cars }: { cars: Car[] }) {
  const t = useT();
  const gid = useGroupId();
  const text = useCarDateText();
  return cars.flatMap((car) =>
    (car.dates ?? []).filter((date) => date.state !== 'ok').map((date) => (
      <SettingRow key={date.id} icon={<AlertIcon />} title={cars.length > 1 ? `${text.title(date)} · ${car.name}` : text.title(date)} value={text.when(date)}
        badge={date.state === 'due' && <span className="badge accent">{t.carDates.due}</span>} to={`/g/${gid}/group?open=car-${car.id}-date${date.id}`} />
    )),
  );
}
