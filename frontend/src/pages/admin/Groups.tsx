import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useFeedback } from '../../components/feedback-context';
import { GROUPS_KEY } from '../../hooks/useAdmin';
import { useDescribePlan } from '../../hooks/useAdminPlans';
import { useFormat } from '../../hooks/useFormat';
import { useMeta } from '../../hooks/useMeta';
import { useI18n, useT } from '../../i18n';
import { apiFetch, errorText } from '../../lib/api';
import { planName } from '../../lib/plans';
import type { AdminGroup, PlanInfo } from '../../lib/types';

/** A group as the operator sees it: size, who runs it and its plan. Never entries or amounts. */
export function GroupDetails({ group, onDone }: { group: AdminGroup; onDone: () => void }) {
  const a = useT().admin;
  const f = useFormat();
  const plans = useMeta().data?.plans;
  const plan = useDescribePlan()(group);
  return (
    <>
      <dl className="particulars">
        <dt>{a.size}</dt>
        <dd>{a.groupSize(group.usage.members_per_group, group.usage.cars_per_group)}</dd>
        <dt>{a.managedBy}</dt>
        <dd>{group.admins.map((admin) => admin.display_name).join(', ') || a.nobody}</dd>
        {group.last_activity_at && <><dt>{a.lastChange}</dt><dd>{f.date(group.last_activity_at)}</dd></>}
        {plan && <><dt>{a.plan}</dt><dd>{plan}</dd></>}
        {group.plan_note && <><dt>{a.noteShort}</dt><dd>{group.plan_note}</dd></>}
      </dl>
      {plans && <PlanForm group={group} plans={plans} onDone={onDone} />}
    </>
  );
}

function PlanForm({ group, plans, onDone }: { group: AdminGroup; plans: PlanInfo[]; onDone: () => void }) {
  const t = useT();
  const a = t.admin;
  const { lang } = useI18n();
  const { toast } = useFeedback();
  const queryClient = useQueryClient();
  const defaultId = useMeta().data?.default_plan;
  const defaultPlan = plans.find((p) => p.id === defaultId);
  const known = group.plan !== null && group.plan !== defaultPlan?.id && plans.some((p) => p.id === group.plan);
  const [plan, setPlan] = useState(known ? group.plan! : '');
  const [until, setUntil] = useState(group.plan_until ?? '');
  const [note, setNote] = useState(group.plan_note ?? '');
  const save = useMutation({
    mutationFn: () =>
      apiFetch<AdminGroup>(`/v1/admin/groups/${group.id}/plan`, {
        method: 'PUT',
        body: JSON.stringify({ plan: plan || null, until: plan && until ? until : null, note: note.trim() || null }),
      }),
    onSuccess: () => {
      toast(t.common.saved);
      void queryClient.invalidateQueries({ queryKey: GROUPS_KEY });
      onDone();
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };
  return (
    <form className="aside form" onSubmit={submit}>
      <h3>{a.planEdit}</h3>
      <label className="field">
        <span>{a.plan}</span>
        <select value={plan} onChange={(e) => setPlan(e.target.value)}>
          <option value="">{a.planDefault(planName(defaultPlan?.name, lang) || '…')}</option>
          {/* The default plan is the first option: a group without its own plan follows it */}
          {plans.filter((p) => p.id !== defaultPlan?.id).map((p) => <option key={p.id} value={p.id}>{planName(p.name, lang)}</option>)}
        </select>
      </label>
      <label className="field">
        <span>{a.planUntil}</span>
        <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} disabled={!plan} aria-describedby="plan-until-hint" />
        <span id="plan-until-hint" className="hint">{a.planUntilHint}</span>
      </label>
      <label className="field">
        <span>{a.planNote}</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
      </label>
      {save.isError && <p className="error m-0" role="alert">{errorText(save.error)}</p>}
      <button type="submit" className="button primary" disabled={save.isPending}>{t.common.save}</button>
    </form>
  );
}
