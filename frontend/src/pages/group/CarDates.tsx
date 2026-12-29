import { useState, type FormEvent } from 'react';
import { useFeedback } from '../../components/feedback-context';
import { AlertIcon, ClockIcon, PlusIcon } from '../../components/Icons';
import { MoreFields } from '../../components/MoreFields';
import { SettingGroup, SettingRow } from '../../components/SettingRow';
import { useCarDateText } from '../../hooks/useCarDateText';
import { useFormat } from '../../hooks/useFormat';
import { useGroupMutation } from '../../hooks/useGroupData';
import { useT } from '../../i18n';
import { errorText } from '../../lib/api';
import { DATE_KINDS, usualMonths } from '../../lib/car-dates';
import { parseKm } from '../../lib/format';
import type { Car, CarDate, CarDateWrite, DateKind } from '../../lib/types';

/** What a car needs next: inspection, service, tyres. Everybody in the group may enter it and tick it off. */
export function CarDates({ car, onDate }: { car: Car; onDate: (id?: number) => void }) {
  const c = useT().carDates;
  const text = useCarDateText();
  const dates = car.dates ?? [];
  return (
    <SettingGroup title={c.title}>
      {dates.map((date) => (
        <SettingRow key={date.id} icon={date.state === 'ok' ? <ClockIcon /> : <AlertIcon />} title={text.title(date)} value={text.when(date)}
          badge={date.state === 'due' && <span className="badge accent">{c.due}</span>} onOpen={() => onDate(date.id)} />
      ))}
      <SettingRow icon={<PlusIcon />} title={c.add} value={dates.length === 0 ? c.none : undefined} onOpen={() => onDate()} />
    </SettingGroup>
  );
}

/** One of them: done, or something else about it changes. */
export function CarDateDetails({ car, date, onDone }: { car: Car; date: CarDate; onDone: () => void }) {
  const t = useT();
  const c = t.carDates;
  const text = useCarDateText();
  const { confirm, toast } = useFeedback();
  const [change, setChange] = useState(false);
  const done = useGroupMutation<void, CarDate | null>('POST', () => `/cars/${car.id}/dates/${date.id}/done`, () => ({}));
  const remove = useGroupMutation<void>('DELETE', () => `/cars/${car.id}/dates/${date.id}`);
  if (change) return <CarDateForm car={car} date={date} onDone={onDone} />;
  const tick = () => done.mutate(undefined, {
    onSuccess: (next) => {
      toast(next ? c.next(text.when(next)) : c.over);
      onDone();
    },
  });
  const ask = async () => {
    if (!(await confirm(c.confirmRemove(text.title(date)), { confirmLabel: t.common.delete, danger: true }))) return;
    remove.mutate(undefined, {
      onSuccess: () => {
        toast(t.common.deleted);
        onDone();
      },
    });
  };
  const failed = done.error ?? remove.error;
  return (
    <>
      <p className="m-0">{text.when(date)}</p>
      <p className="hint">{text.repeats(date)}</p>
      {failed && <p className="error" role="alert">{errorText(failed)}</p>}
      <div className="button-row">
        <button type="button" className="button primary" onClick={tick} disabled={done.isPending}>{c.done}</button>
        <button type="button" className="button" onClick={() => setChange(true)}>{c.change}</button>
        <button type="button" className="button danger" onClick={() => void ask()} disabled={remove.isPending}>{t.common.delete}</button>
      </div>
      <p className="hint">{c.doneHint}</p>
    </>
  );
}

const numberOf = (text: string) => (text.trim() ? parseKm(text) : null);

export function CarDateForm({ car, date, onDone }: { car: Car; date?: CarDate; onDone: () => void }) {
  const t = useT();
  const c = t.carDates;
  const f = useFormat();
  const text = useCarDateText();
  const { toast } = useFeedback();
  const [kind, setKind] = useState<DateKind>(date?.kind ?? 'inspection');
  const [label, setLabel] = useState(date?.label ?? '');
  const [dueOn, setDueOn] = useState(date?.due_on ?? '');
  const [dueKm, setDueKm] = useState(date?.due_km ? String(date.due_km) : '');
  // What is usual for the kind, until somebody says otherwise
  const [chosenMonths, setMonths] = useState<string | null>(date ? String(date.repeat_months ?? '') : null);
  const [everyKm, setEveryKm] = useState(date?.repeat_km ? String(date.repeat_km) : '');
  const months = chosenMonths ?? String(usualMonths(kind) ?? '');
  const save = useGroupMutation<CarDateWrite>(date ? 'PUT' : 'POST', () => `/cars/${car.id}/dates${date ? `/${date.id}` : ''}`, (v) => v);
  const [missing, setMissing] = useState(false);
  const repeats = { repeat_months: dueOn ? numberOf(months) : null, repeat_km: dueKm ? numberOf(everyKm) : null };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const km = numberOf(dueKm);
    setMissing(!dueOn && km === null);
    if (!dueOn && km === null) return;
    save.mutate({ kind, label: label.trim() || null, due_on: dueOn || null, due_km: km, ...repeats }, {
      onSuccess: () => {
        toast(t.common.saved);
        onDone();
      },
    });
  };
  return (
    <form className="form" onSubmit={submit}>
      <label className="field">
        <span>{c.kind}</span>
        <select value={kind} onChange={(e) => setKind(e.target.value as DateKind)}>
          {DATE_KINDS.map((key) => <option key={key} value={key}>{c.kinds[key]}</option>)}
        </select>
      </label>
      {(kind === 'other' || label) && (
        <label className="field">
          <span>{c.label}</span>
          <input value={label} onChange={(e) => setLabel(e.target.value)} required={kind === 'other'} maxLength={80} />
        </label>
      )}
      <div className="grid-2">
        <label className="field"><span>{c.dueOn}</span><input type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} /></label>
        <label className="field"><span>{c.dueKm}</span><input inputMode="numeric" value={dueKm} onChange={(e) => setDueKm(e.target.value)} placeholder={f.number(car.last_km)} /></label>
      </div>
      <p className="hint m-0">{c.dueHint}</p>
      <MoreFields title={c.repeat} holds={text.repeats(repeats)}>
        <div className="grid-2">
          <label className="field"><span>{c.everyMonths}</span><input inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value)} disabled={!dueOn} /></label>
          <label className="field"><span>{c.everyKm}</span><input inputMode="numeric" value={everyKm} onChange={(e) => setEveryKm(e.target.value)} disabled={!dueKm} /></label>
        </div>
      </MoreFields>
      {(missing || save.isError) && <p className="error m-0" role="alert">{missing ? c.needsOne : errorText(save.error)}</p>}
      <button type="submit" className="button primary" disabled={save.isPending}>{t.common.save}</button>
    </form>
  );
}
