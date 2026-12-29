import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { queryState } from '../components/queryState';
import { Sheet } from '../components/Sheet';
import { useFormat } from '../hooks/useFormat';
import { useGroupId, useMemberNames } from '../hooks/useGroupData';
import { useT } from '../i18n';
import { apiFetch } from '../lib/api';
import type { PayTo, Transfer } from '../lib/types';

interface PaySheetProps {
  transfer: Transfer;
  onPaid: () => void;
  onClose: () => void;
}

/** What I still owe after a settlement: how to send the money, and then ticking it off. */
export function PaySheet({ transfer, onPaid, onClose }: PaySheetProps) {
  const s = useT().pay;
  const f = useFormat();
  const to = useMemberNames()(transfer.to_user_id);
  return (
    <Sheet name={s.title(to)} title={f.money(transfer.amount_cents)} onClose={onClose}>
      {transfer.payout ? <Details transfer={transfer} /> : <p>{s.noPayout(to)}</p>}
      <section className="form">
        <p className="m-0">{s.afterwards}</p>
        <button type="button" className="button primary" onClick={onPaid}>{s.markPaid}</button>
      </section>
    </Sheet>
  );
}

/** Where the money goes: asked for only now, and kept nowhere on this device. */
function Details({ transfer }: { transfer: Transfer }) {
  const s = useT().pay;
  const f = useFormat();
  const gid = useGroupId();
  const name = useMemberNames();
  const query = useQuery({
    queryKey: ['payout-of', gid, transfer.id],
    queryFn: () => apiFetch<PayTo>(`/v1/groups/${gid}/transfers/${transfer.id}/payout`),
    staleTime: 0,
    gcTime: 0,
  });
  const waiting = queryState([query], !!query.data);
  if (waiting) return waiting;
  const pay = query.data!;
  const amount = f.money(pay.amount_cents);
  // The amount is part of the link unless PayPal does not know the currency
  const complete = pay.paypal_url !== null && new URL(pay.paypal_url).pathname.split('/').length > 2;
  return (
    <>
      {pay.girocode && (
        <figure className="girocode">
          <figcaption>{s.scan}</figcaption>
          <svg viewBox={`-4 -4 ${pay.girocode.size + 8} ${pay.girocode.size + 8}`} role="img" aria-label={s.scanAlt(amount, name(transfer.to_user_id))} shapeRendering="crispEdges">
            <rect x="-4" y="-4" width="100%" height="100%" fill="#fff" />
            <path d={pay.girocode.path} fill="#000" />
          </svg>
        </figure>
      )}
      {pay.iban && (
        <section className="to-copy">
          {pay.girocode && <p className="hint m-0">{s.sameDevice}</p>}
          <dl>
            <CopyLine label={s.iban} shown={pay.iban.replace(/(.{4})(?=.)/g, '$1 ')} value={pay.iban} />
            {pay.holder && <CopyLine label={s.holder} value={pay.holder} />}
            <CopyLine label={s.amount} shown={amount} value={f.moneyInput(pay.amount_cents)} />
            <CopyLine label={s.reference} value={pay.reference} />
          </dl>
          <p className="hint m-0">{s.changed(f.date(pay.updated_at))}</p>
        </section>
      )}
      {pay.paypal_url && (
        <p className="m-0">
          <a className="button wide" href={pay.paypal_url} target="_blank" rel="noopener noreferrer">{s.paypal}</a>
          {!complete && <span className="hint">{s.paypalAmount(amount)}</span>}
        </p>
      )}
    </>
  );
}

/** One of the details, with a button that takes it to the banking app. */
function CopyLine({ label, value, shown = value }: { label: string; value: string; shown?: string }) {
  const { pay: s, common } = useT();
  const [done, setDone] = useState(false);
  const take = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
    } catch {
      // Not allowed: the text can still be selected
    }
  };
  return (
    <div>
      <dt>{label}</dt>
      <dd>{shown}</dd>
      <button type="button" className="button small" onClick={() => void take()} aria-label={s.copyOf(label)}>{done ? common.copied : common.copy}</button>
    </div>
  );
}
