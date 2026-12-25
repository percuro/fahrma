import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { AlertIcon, LinkIcon, PlusIcon, ShieldIcon, UserIcon, UsersIcon } from '../components/Icons';
import { queryState } from '../components/queryState';
import { SettingGroup, SettingRow } from '../components/SettingRow';
import { Sheet } from '../components/Sheet';
import { useAdminGroups, useInvitations, useUsers } from '../hooks/useAdmin';
import { useDescribePlan } from '../hooks/useAdminPlans';
import { useFormat } from '../hooks/useFormat';
import { useOpenSheet } from '../hooks/useOpenSheet';
import { useSession } from '../hooks/useSession';
import { useT, type Messages } from '../i18n';
import type { AdminGroup, AdminUser, InvitationRead } from '../lib/types';
import { GroupDetails } from './admin/Groups';
import { InvitationDetails, InviteForm } from './admin/Invitations';
import { PersonDetails } from './admin/PersonDetails';
import { AdminSecurityLog } from './SecurityLog';

/** Instance administration: accounts, groups with their plans, and invitations; never what a group keeps. */
export function AdminPage() {
  const me = useSession();
  return me.role === 'admin' ? <Administration /> : <Navigate to="/profile" replace />;
}

function Administration() {
  const t = useT();
  const a = t.admin;
  const f = useFormat();
  const [open, show] = useOpenSheet();
  const users = useUsers();
  const groups = useAdminGroups();
  const invitations = useInvitations();
  const describePlan = useDescribePlan();
  const state = queryState([users, groups, invitations], !!users.data && !!groups.data && !!invitations.data);
  return (
    <>
      <h1>{a.title}</h1>
      <p className="subtle">{a.intro}</p>
      {state ?? (
        <div className="settings">
          <div>
            <SettingGroup
              title={a.people}
              action={<button type="button" className="button small quiet" onClick={() => show('invite')}><PlusIcon />{a.invite}</button>}
            >
              {users.data!.map((user) => (
                <SettingRow
                  key={user.id}
                  icon={<UserIcon />}
                  title={user.display_name}
                  value={`@${user.username} · ${user.last_seen_at ? a.lastSeen(f.date(user.last_seen_at)) : a.neverSeen}`}
                  badge={<Standing user={user} />}
                  onOpen={() => show(`person-${user.id}`)}
                />
              ))}
            </SettingGroup>
          </div>
          <div>
            {groups.data!.length > 0 && (
              <SettingGroup title={a.groupsTitle}>
                {groups.data!.map((group) => (
                  <SettingRow
                    key={group.id}
                    icon={<UsersIcon />}
                    title={group.name}
                    value={describePlan(group) ?? a.groupSize(group.usage.members_per_group, group.usage.cars_per_group)}
                    onOpen={() => show(`group-${group.id}`)}
                  />
                ))}
              </SettingGroup>
            )}
            {invitations.data!.length > 0 && (
              <SettingGroup title={a.openInvitations}>
                {invitations.data!.map((invitation) => (
                  <SettingRow
                    key={invitation.id}
                    icon={<LinkIcon />}
                    title={purpose(a, invitation)}
                    value={[invitation.email, a.validUntil(f.date(invitation.expires_at))].filter(Boolean).join(' · ')}
                    badge={invitation.role === 'admin' && <span className="badge">{a.adminRole}</span>}
                    onOpen={() => show(`invitation-${invitation.id}`)}
                  />
                ))}
              </SettingGroup>
            )}
            <SettingGroup title={a.security}>
              <SettingRow icon={<ShieldIcon />} title={t.security.title} value={a.securityShort} onOpen={() => show('log')} />
            </SettingGroup>
          </div>
        </div>
      )}
      {open && !state && <OpenSheet name={open} users={users.data!} groups={groups.data!} invitations={invitations.data!} onClose={() => show(null)} />}
    </>
  );
}

/** Only what is out of the ordinary. */
function Standing({ user }: { user: AdminUser }) {
  const a = useT().admin;
  if (user.deletion_due) return <span className="badge warn"><AlertIcon />{a.unused}</span>;
  if (!user.is_active) return <span className="badge warn">{a.inactive}</span>;
  return user.role === 'admin' ? <span className="badge">{a.adminRole}</span> : null;
}

const purpose = (a: Messages['admin'], invitation: InvitationRead) =>
  invitation.purpose === 'password_reset' ? a.resetFor(invitation.target_username ?? '?') : (invitation.note ?? a.signup);

interface OpenSheetProps {
  name: string;
  users: AdminUser[];
  groups: AdminGroup[];
  invitations: InvitationRead[];
  onClose: () => void;
}

/** The sheet of that name; nothing for one that is not there (any more). */
function OpenSheet({ name, users, groups, invitations, onClose }: OpenSheetProps) {
  const t = useT();
  const a = t.admin;
  const [kind, id] = name.split('-');
  const sheet = (row: string, title: string, children: ReactNode, more: { text?: string; fields?: boolean } = {}) => (
    <Sheet key={name} name={row} title={title} onClose={onClose} {...more}>{children}</Sheet>
  );
  switch (kind) {
    case 'invite':
      return sheet(a.invite, a.inviteTitle, <InviteForm />, { text: a.invitationsHint, fields: true });
    case 'log':
      return sheet(a.security, t.security.title, <AdminSecurityLog />);
    case 'person': {
      const user = users.find((entry) => String(entry.id) === id);
      return user ? sheet(`@${user.username}`, user.display_name, <PersonDetails user={user} onGone={onClose} />) : null;
    }
    case 'group': {
      const group = groups.find((entry) => String(entry.id) === id);
      return group ? sheet(a.groupNumber(group.id), group.name, <GroupDetails group={group} onDone={onClose} />, { text: a.groupsHint }) : null;
    }
    case 'invitation': {
      const invitation = invitations.find((entry) => String(entry.id) === id);
      return invitation ? sheet(a.openInvitation, purpose(a, invitation), <InvitationDetails invitation={invitation} onGone={onClose} />) : null;
    }
    default:
      return null;
  }
}
