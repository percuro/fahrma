import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useFeedback } from '../../components/feedback-context';
import { CheckIcon, LinkIcon, LogoutIcon, PencilIcon, SlidersIcon } from '../../components/Icons';
import { LinkBox } from '../../components/LinkBox';
import { SettingRow } from '../../components/SettingRow';
import { useFormat } from '../../hooks/useFormat';
import { useGroupMutation } from '../../hooks/useGroupData';
import { useMeta } from '../../hooks/useMeta';
import { useSession } from '../../hooks/useSession';
import { useT } from '../../i18n';
import { errorText } from '../../lib/api';
import type { GroupInviteCreated, Member } from '../../lib/types';

interface MemberDetailsProps {
  member: Member;
  /** Whether the person looking may change members */
  isAdmin: boolean;
  onLink: () => void;
  onRename: () => void;
}

/** Someone of the group: their part in it, and what an admin can do about it. */
export function MemberDetails({ member, isAdmin, onLink, onRename }: MemberDetailsProps) {
  const g = useT().group;
  const f = useFormat();
  const isMe = useSession().id === member.user_id;
  return (
    <>
      <dl className="particulars">
        <dt>{g.role}</dt>
        <dd>{member.role === 'admin' ? g.roleAdmin : g.roleMember}</dd>
        {!member.active && <><dt>{g.state}</dt><dd>{member.deleted ? g.deletedAccount : g.left}</dd></>}
        {member.link_expires_at && <><dt>{g.personalLink}</dt><dd>{g.linkOpen(f.date(member.link_expires_at))}</dd></>}
      </dl>
      {isMe && <p className="hint">{g.yourself} <Link to="/profile">{g.toProfile}</Link></p>}
      {isAdmin && !isMe && !member.deleted && <MemberActions member={member} onLink={onLink} onRename={onRename} />}
    </>
  );
}

function MemberActions({ member, onLink, onRename }: Omit<MemberDetailsProps, 'isAdmin'>) {
  const t = useT();
  const g = t.group;
  const { confirm, toast } = useFeedback();
  const update = useGroupMutation<{ role?: string; active?: boolean }>('PATCH', () => `/members/${member.user_id}`, (change) => change);
  const change = (body: { role?: string; active?: boolean }) => update.mutate(body, { onSuccess: () => toast(t.common.saved) });
  const remove = async () => {
    if (await confirm(g.confirmRemove(member.display_name), { confirmLabel: g.removeMember, danger: true })) change({ active: false });
  };
  const busy = update.isPending;
  return (
    <>
      {update.isError && <p className="error" role="alert">{errorText(update.error)}</p>}
      <ul className="group">
        {member.placeholder && member.active && <SettingRow icon={<LinkIcon />} title={g.personalLink} value={g.personalLinkShort} onOpen={onLink} />}
        {member.placeholder ? (
          <SettingRow icon={<PencilIcon />} title={g.renameMember} onOpen={onRename} />
        ) : (
          <SettingRow
            icon={<SlidersIcon />}
            title={member.role === 'admin' ? g.revokeAdmin : g.makeAdmin}
            value={member.role === 'admin' ? undefined : g.makeAdminHint}
            onAct={() => change({ role: member.role === 'admin' ? 'member' : 'admin' })}
            disabled={busy}
          />
        )}
        {member.active ? (
          <SettingRow icon={<LogoutIcon />} title={g.removeMember} value={g.removeHint} danger onAct={() => void remove()} disabled={busy} />
        ) : (
          <SettingRow icon={<CheckIcon />} title={g.readdMember} onAct={() => change({ active: true })} disabled={busy} />
        )}
      </ul>
    </>
  );
}

/**
 * A link for one person, by e-mail as well where the instance can: into the group, or into the place of a member.
 * `second`: something else in the view comes first.
 */
export function LinkCreator({ path, label, second }: { path: string; label: string; second?: boolean }) {
  const g = useT().group;
  const mail = useMeta().data?.mail;
  const [email, setEmail] = useState('');
  const create = useGroupMutation<{ email: string | null }, GroupInviteCreated>('POST', () => path, (v) => v);
  if (create.data) {
    return (
      <LinkBox
        url={create.data.url}
        expiresAt={create.data.expires_at}
        sentTo={create.data.email_sent ? create.variables?.email : null}
        label={label}
        onNew={() => {
          create.reset();
          setEmail('');
        }}
      />
    );
  }
  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate({ email: email.trim() || null });
  };
  return (
    <form className="form" onSubmit={submit}>
      {mail && (
        <label className="field">
          <span>{g.sendTo}</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} autoComplete="off" />
        </label>
      )}
      {create.isError && <p className="error m-0" role="alert">{errorText(create.error)}</p>}
      <button type="submit" className={second ? 'button' : 'button primary'} disabled={create.isPending}>{g.createInvite}</button>
    </form>
  );
}

export function RenameMember({ member, onDone }: { member: Member; onDone: () => void }) {
  const t = useT();
  const { toast } = useFeedback();
  const [name, setName] = useState(member.display_name);
  const rename = useGroupMutation<string>('PATCH', () => `/members/${member.user_id}`, (display_name) => ({ display_name }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    rename.mutate(name.trim(), {
      onSuccess: () => {
        toast(t.common.saved);
        onDone();
      },
    });
  };
  return (
    <form className="form" onSubmit={submit}>
      <label className="field">
        <span>{t.common.name}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
      </label>
      {rename.isError && <p className="error m-0" role="alert">{errorText(rename.error)}</p>}
      <div className="button-row">
        <button type="submit" className="button primary" disabled={rename.isPending || !name.trim()}>{t.common.save}</button>
        <button type="button" className="button quiet" onClick={onDone}>{t.common.cancel}</button>
      </div>
    </form>
  );
}

/** A member without an account: someone who enters nothing. */
export function AddPerson({ onDone }: { onDone: () => void }) {
  const t = useT();
  const { toast } = useFeedback();
  const [name, setName] = useState('');
  const add = useGroupMutation<string>('POST', () => '/members', (display_name) => ({ display_name }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    add.mutate(name.trim(), {
      onSuccess: () => {
        toast(t.common.saved);
        onDone();
      },
    });
  };
  return (
    <form className="form" onSubmit={submit}>
      <label className="field">
        <span>{t.common.name}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
      </label>
      {add.isError && <p className="error m-0" role="alert">{errorText(add.error)}</p>}
      <button type="submit" className="button primary" disabled={add.isPending || !name.trim()}>{t.group.add}</button>
    </form>
  );
}
