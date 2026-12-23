import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useFeedback } from '../../components/feedback-context';
import { queryState } from '../../components/queryState';
import { useFormat } from '../../hooks/useFormat';
import { useAudit, useMemberNames } from '../../hooks/useGroupData';
import { ME_KEY } from '../../hooks/useMe';
import { useMeta } from '../../hooks/useMeta';
import { useI18n, useT } from '../../i18n';
import { apiFetch, apiUrl, errorText } from '../../lib/api';
import { receiptsZipUrl } from '../../lib/receipts';
import type { Group } from '../../lib/types';

/** Everything the group keeps, to take along; the photos only where the instance has them. */
export function Downloads({ group }: { group: Group }) {
  const g = useT().group;
  const { lang } = useI18n();
  const receipts = useMeta().data?.receipts;
  const path = `/v1/groups/${group.id}`;
  return (
    <div className="form">
      <a className="button wide" href={apiUrl(`${path}/export.csv?lang=${lang}`)} download>{g.csv}</a>
      <a className="button wide" href={apiUrl(`${path}/export.json`)} download aria-describedby="json-hint">{g.json}</a>
      <p id="json-hint" className="hint m-0">{g.jsonHint}</p>
      {receipts && (
        <>
          <a className="button wide" href={receiptsZipUrl(group.id)} download aria-describedby="zip-hint">{g.receiptsZip}</a>
          <p id="zip-hint" className="hint m-0">{g.receiptsZipHint}</p>
        </>
      )}
    </div>
  );
}

export function AuditLog() {
  const g = useT().group;
  const f = useFormat();
  const audit = useAudit();
  const name = useMemberNames();
  return queryState([audit], !!audit.data) ?? (
    <ul className="list">
      {audit.data!.map((entry) => (
        <li key={entry.id} className="row">
          <span className="main">
            <span className="title">{g.auditEntry(g.entities[entry.entity] ?? entry.entity, g.actions[entry.action] ?? entry.action)}</span>
            <span className="meta">{`${name(entry.user_id)} · ${f.date(entry.created_at)}`}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function DeleteGroup({ group }: { group: Group }) {
  const g = useT().group;
  const { toast } = useFeedback();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  // Not useGroupMutation: refetching the deleted group would flash "not found"
  const remove = useMutation({
    mutationFn: () => apiFetch<void>(`/v1/groups/${group.id}`, { method: 'DELETE', body: JSON.stringify({ name }) }),
    onSuccess: async () => {
      toast(g.deleted);
      navigate('/', { replace: true });
      queryClient.removeQueries({ queryKey: ['group', group.id] });
      await queryClient.invalidateQueries({ queryKey: ME_KEY });
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    remove.mutate();
  };
  return (
    <form className="form" onSubmit={submit}>
      <label className="field">
        <span>{g.deleteConfirmName(group.name)}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} required autoComplete="off" />
      </label>
      {remove.isError && <p className="error m-0" role="alert">{errorText(remove.error)}</p>}
      <button type="submit" className="button primary danger" disabled={remove.isPending || name.trim() !== group.name.trim()}>
        {g.deleteSubmit}
      </button>
    </form>
  );
}
