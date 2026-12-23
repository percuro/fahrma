import { useFormat } from '../../hooks/useFormat';
import { useGroupMutation } from '../../hooks/useGroupData';
import { useMeta } from '../../hooks/useMeta';
import { useT } from '../../i18n';
import { errorText } from '../../lib/api';
import type { Group, GroupPlan } from '../../lib/types';

/** What counts against the group's plan, and the way to another one where the instance sells them. */
export function PlanDetails({ group, plan }: { group: Group; plan: GroupPlan }) {
  const g = useT().group;
  const f = useFormat();
  const meta = useMeta().data;
  const link = useGroupMutation<void, { url: string }>('POST', () => '/billing-link');
  const { usage } = plan;
  const counted = (used: number, max: number | null) => (max === null ? `${g.planUsage(used, null)} · ${g.planUnlimited}` : g.planUsage(used, max));
  // Storage for receipt photos, in MB: only where photos are on
  const storage = meta?.receipts && usage.receipt_mb_per_group !== undefined
    ? { used: usage.receipt_mb_per_group, max: plan.receipt_mb_per_group ?? null }
    : null;
  return (
    <>
      <dl className="particulars">
        <dt>{g.planMembers}</dt>
        <dd>{counted(usage.members_per_group, plan.members_per_group)}<Full used={usage.members_per_group} max={plan.members_per_group} /></dd>
        <dt>{g.planCars}</dt>
        <dd>{counted(usage.cars_per_group, plan.cars_per_group)}<Full used={usage.cars_per_group} max={plan.cars_per_group} /></dd>
        {storage && (
          <>
            <dt>{g.planReceipts}</dt>
            <dd>
              {storage.max === null
                ? `${f.megabytes(storage.used)} · ${g.planUnlimited}`
                : g.planUsage(f.megabytes(storage.used), f.megabytes(storage.max))}
              <Full used={storage.used} max={storage.max} />
            </dd>
          </>
        )}
      </dl>
      <p className="hint">{g.planHint}</p>
      {meta?.billing && (group.my_role === 'admin' ? (
        <div className="form">
          <button
            type="button"
            className="button wide"
            onClick={() => link.mutate(undefined, { onSuccess: ({ url }) => window.location.assign(url) })}
            disabled={link.isPending}
            aria-describedby="plan-change-hint"
          >
            {g.planChange}
          </button>
          <p id="plan-change-hint" className="hint m-0">{g.planChangeHint}</p>
        </div>
      ) : (
        <p className="hint">{g.planAdminsOnly}</p>
      ))}
      {link.isError && <p className="error" role="alert">{errorText(link.error)}</p>}
    </>
  );
}

function Full({ used, max }: { used: number; max: number | null }) {
  const g = useT().group;
  return max !== null && used >= max ? <strong> · {g.planFull}</strong> : null;
}
