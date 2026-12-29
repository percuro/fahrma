import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useFeedback } from '../../components/feedback-context';
import { queryState } from '../../components/queryState';
import { DEVICES_KEY } from '../../hooks/useDevices';
import { PAYOUT_KEY, usePayout } from '../../hooks/usePayout';
import { useSession } from '../../hooks/useSession';
import { useT } from '../../i18n';
import { apiFetch, errorText } from '../../lib/api';
import type { Payout } from '../../lib/types';
import { Refusal } from './Reauth';

/** IBAN and PayPal name: whoever owes money sees them and nobody else, so changing them asks who it is. */
export function PayoutForm({ onDone }: { onDone: () => void }) {
  const payout = usePayout();
  return queryState([payout], !!payout.data) ?? <Fields stored={payout.data!} onDone={onDone} />;
}

function Fields({ stored, onDone }: { stored: Payout; onDone: () => void }) {
  const t = useT();
  const p = t.payout;
  const me = useSession();
  const { confirm, toast } = useFeedback();
  const queryClient = useQueryClient();
  const [iban, setIban] = useState(stored.iban ?? '');
  const [holder, setHolder] = useState(stored.holder ?? '');
  const [paypal, setPaypal] = useState(stored.paypal ?? '');
  const [password, setPassword] = useState('');
  const hasPassword = me.has_password !== false;
  const done = (message: string) => {
    toast(message);
    void queryClient.invalidateQueries({ queryKey: PAYOUT_KEY });
    void queryClient.invalidateQueries({ queryKey: DEVICES_KEY });
    onDone();
  };
  const save = useMutation({
    mutationFn: () =>
      apiFetch<Payout>('/v1/account/payout', {
        method: 'PUT',
        body: JSON.stringify({
          iban: iban.trim() || null, holder: holder.trim() || null, paypal: paypal.trim() || null, password: hasPassword ? password : null,
        }),
      }),
    onSuccess: () => done(p.saved),
  });
  const remove = useMutation({
    mutationFn: () => apiFetch<void>('/v1/account/payout', { method: 'DELETE' }),
    onSuccess: () => done(p.removed),
    onError: (error) => toast(errorText(error)),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };
  const ask = async () => {
    if (await confirm(p.confirmRemove, { confirmLabel: t.common.delete, danger: true })) remove.mutate();
  };
  return (
    <form className="form" onSubmit={submit}>
      {stored.unreadable && <p className="notice m-0">{p.unreadable}</p>}
      <label className="field">
        <span>{p.iban}</span>
        <input value={iban} onChange={(e) => setIban(e.target.value)} maxLength={60} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
      </label>
      <label className="field">
        <span>{p.holder}</span>
        <input value={holder} onChange={(e) => setHolder(e.target.value)} maxLength={70} autoComplete="name" required={!!iban.trim()} />
        <span className="hint">{p.holderHint}</span>
      </label>
      <label className="field">
        <span>{p.paypal}</span>
        <input value={paypal} onChange={(e) => setPaypal(e.target.value)} maxLength={80} autoComplete="off" autoCapitalize="none" spellCheck={false} />
        <span className="hint">{p.paypalHint}</span>
      </label>
      {hasPassword && (
        <label className="field">
          <span>{p.password}</span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
          <span className="hint">{p.passwordHint}</span>
        </label>
      )}
      <Refusal error={save.error} />
      <div className="button-row mt-0">
        <button type="submit" className="button primary" disabled={save.isPending || (!iban.trim() && !paypal.trim())}>{t.common.save}</button>
        {(stored.iban || stored.paypal || stored.unreadable) && (
          <button type="button" className="button danger" onClick={() => void ask()} disabled={remove.isPending}>{p.remove}</button>
        )}
      </div>
    </form>
  );
}
