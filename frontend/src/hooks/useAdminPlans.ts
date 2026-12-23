import { useFormat } from './useFormat';
import { useMeta } from './useMeta';
import { useI18n, useT } from '../i18n';
import { planName } from '../lib/plans';
import type { AdminGroup } from '../lib/types';

/** What to say about a group's plan: which one is in force, until when, and whether its own has run out. */
export function useDescribePlan(): (group: AdminGroup) => string | null {
  const t = useT();
  const a = t.admin;
  const f = useFormat();
  const { lang } = useI18n();
  const plans = useMeta().data?.plans;
  const name = (id: string) => planName(plans?.find((p) => p.id === id)?.name, lang) || id;
  return (group) => {
    if (!plans) return null;
    if (group.plan && !plans.some((p) => p.id === group.plan)) return a.planUnknown(group.plan);
    if (group.plan && group.plan !== group.effective_plan && group.plan_until) {
      return `${name(group.effective_plan)} (${a.planExpired(name(group.plan), f.date(group.plan_until))})`;
    }
    return group.plan_until ? `${name(group.effective_plan)} · ${t.group.planUntil(f.date(group.plan_until))}` : name(group.effective_plan);
  };
}
