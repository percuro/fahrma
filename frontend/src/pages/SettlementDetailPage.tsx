import { Link, useNavigate, useParams } from 'react-router-dom';
import { errorText } from '../lib/api';
import { passOn } from '../lib/pass-on';
import type { Transfer } from '../lib/types';
import { useGroup, useGroupId, useGroupMutation, useMemberNames, useSettlement } from '../hooks/useGroupData';
import { useOpenSheet } from '../hooks/useOpenSheet';
import { usePayout } from '../hooks/usePayout';
import { useSession } from '../hooks/useSession';
import { useTransferText } from '../hooks/useTransferText';
import { useFormat } from '../hooks/useFormat';
import { useT } from '../i18n';
import { BalanceTables } from '../components/BalanceTables';
import { useFeedback } from '../components/feedback-context';
import { queryState } from '../components/queryState';
import { PaySheet } from './PaySheet';

export function SettlementDetailPage() {
  const t = useT();
  const s = t.settlement;
  const f = useFormat();
  const { confirm, toast } = useFeedback();
  const { settlementId } = useParams();
  const gid = useGroupId();
  const me = useSession();
  const navigate = useNavigate();
  const name = useMemberNames();
  const sentence = useTransferText();
  const [open, show] = useOpenSheet();
  const group = useGroup();
  const settlement = useSettlement(Number(settlementId));
  const markPaid = useGroupMutation<{ id: number }>('POST', ({ id }) => `/transfers/${id}/paid`);
  const markUnpaid = useGroupMutation<{ id: number }>('DELETE', ({ id }) => `/transfers/${id}/paid`);
  const remove = useGroupMutation<void>('DELETE', () => `/settlements/${settlementId}`);

  const state = queryState([settlement, group], !!(settlement.data && group.data));
  if (state) return state;
  const item = settlement.data!;
  const isAdmin = group.data!.my_role === 'admin';
  const period = s.period(item.period_start ? f.date(item.period_start) : null, f.date(item.period_end));

  // A reminder leads here: /g/1/settlement/7?open=pay-12
  const paying = item.transfers.find((tr) => open === `pay-${tr.id}` && tr.from_user_id === me.id && tr.paid_at === null);
  const tick = (tr: Transfer, paid: boolean) => (paid ? markPaid : markUnpaid).mutate({ id: tr.id! }, { onSuccess: () => { if (paid) toast(s.ticked); } });

  const onRemove = async () => {
    if (!(await confirm(s.confirmUndo, { confirmLabel: s.undo, danger: true }))) return;
    remove.mutate(undefined, {
      onSuccess: () => {
        toast(s.undone);
        navigate(`/g/${gid}/settlement`);
      },
    });
  };

  return (
    <>
      <h1>{s.detailTitle(period)}</h1>
      <p className="subtle">{s.createdBy(f.date(item.created_at), name(item.created_by), f.money(item.result.total_cost_cents))}</p>

      <section className="card">
        <h2 className="mt-0">{s.transfers}</h2>
        {item.transfers.length === 0 && <p className="subtle">{s.allEven}</p>}
        <ul className="list">
          {item.transfers.map((tr) => {
            const mine = me.id === tr.from_user_id;
            const forMe = me.id === tr.to_user_id;
            return (
              <li key={tr.id} className="transfer">
                <span className="who">
                  {sentence(tr)}
                  {tr.paid_at !== null && <div className="subtle small">{s.paidOn(f.date(tr.paid_at))}</div>}
                </span>
                {(mine || forMe || isAdmin) && (
                  <span className="button-row m-0">
                    {tr.paid_at !== null ? (
                      <button type="button" className="button small" onClick={() => tick(tr, false)}>{s.undoPaid}</button>
                    ) : (
                      <>
                        {mine && <button type="button" className="button small primary" onClick={() => show(`pay-${tr.id}`)}>{s.payNow}</button>}
                        {forMe && <Remind transfer={tr} />}
                        <button type="button" className="button small" onClick={() => tick(tr, true)}>{forMe ? s.received : s.markPaid}</button>
                      </>
                    )}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        {item.transfers.some((tr) => tr.to_user_id === me.id && tr.paid_at === null) && <OwnPayout />}
        {(markPaid.isError || markUnpaid.isError) && <p className="error" role="alert">{errorText(markPaid.error ?? markUnpaid.error)}</p>}
      </section>

      <details>
        <summary>{s.why}</summary>
        <BalanceTables balance={item.result} />
      </details>

      {isAdmin && item.is_latest && (
        <div className="button-row">
          <button type="button" className="button danger" onClick={onRemove} disabled={remove.isPending}>{s.undo}</button>
          {remove.isError && <p className="error" role="alert">{errorText(remove.error)}</p>}
        </div>
      )}
      {paying && <PaySheet transfer={paying} onClose={() => show(null)} onPaid={() => { tick(paying, true); show(null); }} />}
    </>
  );
}

/** A message to send on oneself: the app never asks anybody for money by itself. */
function Remind({ transfer }: { transfer: Transfer }) {
  const p = useT().pay;
  const f = useFormat();
  const { toast } = useFeedback();
  const { settlementId } = useParams();
  const group = useGroup().data;
  const from = group?.members.find((m) => m.user_id === transfer.from_user_id);
  if (!group || !from || from.deleted) return null;
  const words = p.reminder(from.display_name, group.name, f.money(transfer.amount_cents));
  // Without an account there is nothing to open
  const text = from.placeholder || !from.active ? words : `${words} ${p.reminderLink} ${window.location.origin}/g/${group.id}/settlement/${settlementId}?open=pay-${transfer.id}`;
  const remind = async () => {
    if ((await passOn(text)) === 'copied') toast(p.reminderCopied);
  };
  return <button type="button" className="button small" onClick={() => void remind()} aria-label={p.remindOf(from.display_name)}>{p.remind}</button>;
}

/** Whoever is owed money makes it easier for the others by saying where it should go. */
function OwnPayout() {
  const p = useT().pay;
  const own = usePayout().data;
  if (!own || own.iban || own.paypal) return null;
  return <p className="small">{p.ownPayout} <Link to="/profile?open=payout">{p.toPayout}</Link></p>;
}
