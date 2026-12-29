import { useState, type FormEvent } from 'react';
import { useFeedback } from '../../components/feedback-context';
import { useFormat } from '../../hooks/useFormat';
import { useGroupMutation } from '../../hooks/useGroupData';
import { useT } from '../../i18n';
import { errorText } from '../../lib/api';
import { parseKm } from '../../lib/format';
import type { Car, EnergyUnit } from '../../lib/types';
import { CarDates } from './CarDates';

interface CarDetailsProps {
  car: Car;
  /** Admins only */
  onEdit?: () => void;
  /** Opens one of the dates, or a new one */
  onDate: (id?: number) => void;
}

/** A car as every member sees it, with what it needs next. */
export function CarDetails({ car, onEdit, onDate }: CarDetailsProps) {
  const { group: g, car: c } = useT();
  const f = useFormat();
  return (
    <>
    <dl className="particulars">
      {car.plate && <><dt>{c.plate}</dt><dd>{car.plate}</dd></>}
      <dt>{c.energy}</dt>
      <dd>{car.energy_unit === 'kWh' ? c.electric : c.combustion}</dd>
      <dt>{g.mileage}</dt>
      <dd>{f.km(car.last_km)}</dd>
      <dt>{g.start}</dt>
      <dd>{f.km(car.start_odometer_km)}</dd>
      {car.archived && <><dt>{g.state}</dt><dd>{g.archived}</dd></>}
    </dl>
    {!car.archived && <CarDates car={car} onDate={onDate} />}
    {onEdit && <button type="button" className="button wide" onClick={onEdit}>{c.edit}</button>}
    </>
  );
}

/** Admins: a new car, or changing one. */
export function CarForm({ car, onDone }: { car?: Car; onDone: () => void }) {
  const t = useT();
  const c = t.car;
  const { toast } = useFeedback();
  const [name, setName] = useState(car?.name ?? '');
  const [plate, setPlate] = useState(car?.plate ?? '');
  const [startKm, setStartKm] = useState(car ? String(car.start_odometer_km) : '');
  const [energy, setEnergy] = useState<EnergyUnit>(car?.energy_unit ?? 'l');
  const [archived, setArchived] = useState(car?.archived ?? false);
  const save = useGroupMutation<Record<string, unknown>>(car ? 'PUT' : 'POST', () => (car ? `/cars/${car.id}` : '/cars'), (v) => v);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate(
      {
        name: name.trim(),
        plate: plate.trim() || null,
        start_odometer_km: parseKm(startKm) ?? 0,
        energy_unit: energy,
        ...(car ? { archived } : {}),
      },
      {
        onSuccess: () => {
          toast(car ? t.common.saved : t.group.carAdded);
          onDone();
        },
      },
    );
  };
  return (
    <form className="form" onSubmit={submit}>
      <div className="grid-2">
        <label className="field"><span>{c.name}</span><input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} /></label>
        <label className="field"><span>{c.plate}</span><input value={plate} onChange={(e) => setPlate(e.target.value)} maxLength={20} /></label>
      </div>
      <label className="field">
        <span>{c.energy}</span>
        <select value={energy} onChange={(e) => setEnergy(e.target.value as EnergyUnit)}>
          <option value="l">{c.combustion}</option>
          <option value="kWh">{c.electric}</option>
        </select>
      </label>
      <label className="field">
        <span>{c.startKm}</span>
        <input inputMode="numeric" value={startKm} onChange={(e) => setStartKm(e.target.value)} required />
      </label>
      {car && (
        <label className="check"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} />{c.archived}</label>
      )}
      {save.isError && <p className="error m-0" role="alert">{errorText(save.error)}</p>}
      <button type="submit" className="button primary" disabled={save.isPending}>{car ? t.common.save : t.group.add}</button>
    </form>
  );
}
