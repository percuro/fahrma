import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { errorText } from '../lib/api';
import { describeWarning } from '../lib/errors';
import type { Settlement } from '../lib/types';
import { useBalance, useGroup, useGroupId, useGroupMutation, useSettlements } from '../hooks/useGroupData';
import { useFormat } from '../hooks/useFormat';
import { useTransferText } from '../hooks/useTransferText';
import { useT } from '../i18n';
import { BalanceTables } from '../components/BalanceTables';
import { MoreFields } from '../components/MoreFields';
import { useFeedback } from '../components/feedback-context';
import { queryState } from '../components/queryState';
import { ChevronRightIcon } from '../components/Icons';

export function SettlementPage() {
  const group = useGroup();
  const state = queryState([group], !!group.data);
  if (state) return state;
  return <SettlementPreview today={group.data!.today} />;
}

function SettlementPreview({ today }: { today: string }) {
  const t = useT();
  const s = t.settlement;
  const f = useFormat();
  const { confirm, toast } = useFeedback();
  const gid = useGroupId();
  const navigate = useNavigate();
  const sentence = useTransferText();
  // Up to today, unless somebody chooses: at first "today" may be that of the last visit
  const [chosenEnd, setPeriodEnd] = useState<string | null>(null);
  const periodEnd = chosenEnd ?? today;
  const [acceptGaps, setAcceptGaps] = useState(false);
  const balance = useBalance(periodEnd);
  const settlements = useSettlements();
  const create = useGroupMutation<void, Settlement>('POST', () => '/settlements', () => ({ period_end: periodEnd, accept_warnings: acceptGaps }));

  const data = balance.data;
  const blocking = data?.warnings.some((w) => w.blocking) ?? false;
  const hasGaps = data?.warnings.some((w) => w.code === 'km_gap') ?? false;
  const empty = data ? data.trip_count + data.fuel_count + data.expense_count === 0 : true;
  const period = (start: string | null, end: string) => s.period(start ? f.date(start) : null, f.date(end));

  const onCreate = async () => {
    if (!(await confirm(s.confirmSettle(f.date(periodEnd)), { confirmLabel: s.settleNow }))) return;
    create.mutate(undefined, {
      onSuccess: (settlement) => {
        toast(s.created);
        navigate(`/g/${gid}/settlement/${settlement.id}`);
      },
    });
  };

  return (
    <>
      <h1>{s.title}</h1>
      {!data && queryState([balance], false)}
      {data && !empty && (
        <section className="card">
          <h2 className="mt-0">{s.whoPays}</h2>
          {data.transfers.length === 0 && <p className="m-0">{s.allEven}</p>}
          <ul className="list">
            {data.transfers.map((tr) => <li key={`${tr.from_user_id}-${tr.to_user_id}`} className="row"><span className="main">{sentence(tr)}</span></li>)}
          </ul>
          <p className="subtle small m-0">
            {s.summary(period(data.period_start, data.period_end), data.trip_count, data.fuel_count, data.expense_count, f.money(data.total_cost_cents))}
          </p>
        </section>
      )}
      {data && empty && <p className="subtle">{s.nothing}</p>}

      {data?.warnings.map((w) => (
        <div key={`${w.code}-${w.car_id ?? ''}-${w.from_km ?? ''}`} className="notice gap">
          <p className="m-0">{describeWarning(w, f)}{w.code === 'km_gap' && `. ${s.gapHint}`}</p>
          {w.code === 'km_gap' && w.car_id !== null && (
            <Link className="button small" to={`/g/${gid}/trip/new?car=${w.car_id}&from=${w.from_km}&to=${w.to_km}&date=${periodEnd}`}>{s.addTrip}</Link>
          )}
        </div>
      ))}

      <div className="card form">
        <MoreFields title={s.periodEnd} holds={periodEnd === today ? t.holds.today : f.date(periodEnd)} open={periodEnd !== today}>
          <label className="field">
            <span className="sr-only">{s.periodEnd}</span>
            <input type="date" value={periodEnd} max={today} onChange={(e) => setPeriodEnd(e.target.value || null)} />
          </label>
        </MoreFields>
        {data && !empty && (
          <>
            {hasGaps && (
              <label className="check">
                <input type="checkbox" checked={acceptGaps} onChange={(e) => setAcceptGaps(e.target.checked)} />
                {s.acceptGaps}
              </label>
            )}
            {create.isError && <p className="error m-0" role="alert">{errorText(create.error)}</p>}
            <button type="button" className="button primary" onClick={onCreate} disabled={create.isPending || blocking || (hasGaps && !acceptGaps)}>
              {s.settleNow}
            </button>
            {blocking && <p className="subtle small m-0">{s.finishTripsFirst}</p>}
          </>
        )}
      </div>

      {data && !empty && (
        <details>
          <summary>{s.why}</summary>
          <BalanceTables balance={data} />
        </details>
      )}

      <h2>{s.previous}</h2>
      {settlements.data?.length === 0 && <p className="subtle">{s.none}</p>}
      {settlements.isError && queryState([settlements], false)}
      {(settlements.data?.length ?? 0) > 0 && <ul className="group">
        {settlements.data!.map((item) => (
          <li key={item.id}>
            <Link className="row" to={`/g/${gid}/settlement/${item.id}`}>
              <span className="main">
                <span className="title">{period(item.period_start, item.period_end)}</span>
                <div className="meta">{s.totalAmount(f.money(item.total_cost_cents))}</div>
              </span>
              {item.open_transfers > 0 ? <span className="badge accent">{s.open(item.open_transfers)}</span> : <span className="badge">{s.done}</span>}
              <ChevronRightIcon />
            </Link>
          </li>
        ))}
      </ul>}
    </>
  );
}
