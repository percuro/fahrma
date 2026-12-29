import type { Transfer } from '../lib/types';
import { useT } from '../i18n';
import { useFormat } from './useFormat';
import { useMemberNames } from './useGroupData';
import { useSession } from './useSession';

/** Who pays whom how much, in one sentence, and to oneself as "you". */
export function useTransferText() {
  const s = useT().settlement;
  const f = useFormat();
  const me = useSession();
  const name = useMemberNames();
  return ({ from_user_id: from, to_user_id: to, amount_cents }: Pick<Transfer, 'from_user_id' | 'to_user_id' | 'amount_cents'>) => {
    const amount = f.money(amount_cents);
    if (from === me.id) return s.youPay(name(to), amount);
    if (to === me.id) return s.paysYou(name(from), amount);
    return s.pays(name(from), name(to), amount);
  };
}
