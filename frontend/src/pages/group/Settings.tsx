import { useMemo, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useFeedback } from '../../components/feedback-context';
import { useGroupMutation } from '../../hooks/useGroupData';
import { ME_KEY } from '../../hooks/useMe';
import { useI18n, useT } from '../../i18n';
import { errorText } from '../../lib/api';
import type { Group } from '../../lib/types';

type Change = Partial<Pick<Group, 'name' | 'currency' | 'timezone'>>;

/** Sends only what was changed; the name stands in the profile as well, which is loaded again. */
function useChangeGroup(onDone: () => void) {
  const t = useT();
  const { toast } = useFeedback();
  const queryClient = useQueryClient();
  const save = useGroupMutation<Change>('PATCH', () => '', (change) => change);
  const change = (body: Change) =>
    save.mutate(body, {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: ME_KEY });
        toast(t.common.saved);
        onDone();
      },
    });
  return { save, change };
}

interface FormProps {
  group: Group;
  onDone: () => void;
}

export function GroupName({ group, onDone }: FormProps) {
  const t = useT();
  const [name, setName] = useState(group.name);
  const { save, change } = useChangeGroup(onDone);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    change({ name: name.trim() });
  };
  return (
    <form className="form" onSubmit={submit}>
      <label className="field">
        <span>{t.group.rename}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
      </label>
      {save.isError && <p className="error m-0" role="alert">{errorText(save.error)}</p>}
      <button type="submit" className="button primary" disabled={save.isPending || !name.trim() || name.trim() === group.name}>{t.common.save}</button>
    </form>
  );
}

const COMMON_CURRENCIES = ['EUR', 'CHF', 'GBP', 'USD', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF'];

export function Currency({ group, onDone }: FormProps) {
  const t = useT();
  const { lang } = useI18n();
  const [currency, setCurrency] = useState(group.currency);
  const { save, change } = useChangeGroup(onDone);
  const names = useMemo(() => new Intl.DisplayNames([lang], { type: 'currency' }), [lang]);
  const currencies = COMMON_CURRENCIES.includes(group.currency) ? COMMON_CURRENCIES : [group.currency, ...COMMON_CURRENCIES];
  const submit = (event: FormEvent) => {
    event.preventDefault();
    change({ currency });
  };
  return (
    <form className="form" onSubmit={submit}>
      <label className="field">
        <span>{t.group.currency}</span>
        <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
          {currencies.map((code) => <option key={code} value={code}>{code} · {names.of(code)}</option>)}
        </select>
      </label>
      {save.isError && <p className="error m-0" role="alert">{errorText(save.error)}</p>}
      <button type="submit" className="button primary" disabled={save.isPending || currency === group.currency}>{t.common.save}</button>
    </form>
  );
}

/** All IANA zones the browser knows; the current value is always offered. */
function useTimezones(current: string | null): string[] {
  return useMemo(() => {
    const supported = (Intl as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.('timeZone') ?? [];
    const zones = new Set(supported);
    if (current) zones.add(current);
    return [...zones].sort();
  }, [current]);
}

export function Timezone({ group, onDone }: FormProps) {
  const t = useT();
  const g = t.group;
  const [timezone, setTimezone] = useState(group.timezone ?? '');
  const zones = useTimezones(group.timezone);
  const { save, change } = useChangeGroup(onDone);
  // The default label shows the server's zone only while the group uses it
  const serverZone = group.timezone ? '…' : group.effective_timezone;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    change({ timezone: timezone || null });
  };
  return (
    <form className="form" onSubmit={submit}>
      <label className="field">
        <span>{g.timezone}</span>
        <select value={timezone} onChange={(e) => setTimezone(e.target.value)}>
          <option value="">{g.timezoneDefault(serverZone)}</option>
          {zones.map((zone) => <option key={zone} value={zone}>{zone.replace(/_/g, ' ')}</option>)}
        </select>
      </label>
      {save.isError && <p className="error m-0" role="alert">{errorText(save.error)}</p>}
      <button type="submit" className="button primary" disabled={save.isPending || (timezone || null) === group.timezone}>{t.common.save}</button>
    </form>
  );
}
