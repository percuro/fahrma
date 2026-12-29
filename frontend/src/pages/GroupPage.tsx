import type { ReactNode } from 'react';
import { AlertIcon, CarIcon, ClockIcon, DownloadIcon, ListIcon, PencilIcon, PlusIcon, ReceiptIcon, ScaleIcon, TrashIcon, UserIcon } from '../components/Icons';
import { queryState } from '../components/queryState';
import { SettingGroup, SettingRow } from '../components/SettingRow';
import { Sheet } from '../components/Sheet';
import { useFormat } from '../hooks/useFormat';
import { useCars, useGroup } from '../hooks/useGroupData';
import { useMeta } from '../hooks/useMeta';
import { useOpenSheet } from '../hooks/useOpenSheet';
import { useI18n, useT } from '../i18n';
import { planName } from '../lib/plans';
import type { Group, GroupPlan, Member } from '../lib/types';
import { CarDateDetails, CarDateForm } from './group/CarDates';
import { CarDetails, CarForm } from './group/Cars';
import { AuditLog, DeleteGroup, Downloads } from './group/Data';
import { InviteToGroup } from './group/GroupLink';
import { AddPerson, LinkCreator, MemberDetails, RenameMember } from './group/Members';
import { PlanDetails } from './group/Plan';
import { Currency, GroupName, Timezone } from './group/Settings';

/** Who shares the cars, which cars, and what is set for everyone. */
export function GroupPage() {
  const group = useGroup();
  return queryState([group], !!group.data) ?? <Overview group={group.data!} />;
}

function Overview({ group }: { group: Group }) {
  const [open, show] = useOpenSheet();
  const isAdmin = group.my_role === 'admin';
  return (
    <>
      <h1>{group.name}</h1>
      <div className="settings">
        <div>
          <Members group={group} isAdmin={isAdmin} show={show} />
          <Cars isAdmin={isAdmin} show={show} />
        </div>
        <div>
          <Settings group={group} isAdmin={isAdmin} show={show} />
          <Data isAdmin={isAdmin} show={show} />
        </div>
      </div>
      {open && <OpenSheet name={open} group={group} isAdmin={isAdmin} show={show} />}
    </>
  );
}

interface Show {
  show: (sheet: string | null) => void;
}

function Members({ group, isAdmin, show }: { group: Group; isAdmin: boolean } & Show) {
  const g = useT().group;
  const f = useFormat();
  const describe = (m: Member) =>
    m.deleted
      ? g.deletedAccount
      : [
          m.placeholder ? g.withoutAccount : `@${m.username}`,
          m.role === 'admin' && g.admin,
          !m.active && g.left,
          m.link_expires_at && g.linkOpen(f.date(m.link_expires_at)),
        ].filter(Boolean).join(' · ');
  return (
    <SettingGroup title={g.members}>
      {group.members.map((m) => (
        <SettingRow key={m.user_id} icon={<UserIcon />} title={m.display_name} value={describe(m)} onOpen={() => show(`member-${m.user_id}`)} />
      ))}
      {isAdmin && (
        <>
          <SettingRow icon={<PlusIcon />} title={g.invite} value={g.inviteShort} onOpen={() => show('invite')} />
          <SettingRow icon={<PlusIcon />} title={g.addPerson} value={g.addPersonShort} onOpen={() => show('person')} />
        </>
      )}
    </SettingGroup>
  );
}

function Cars({ isAdmin, show }: { isAdmin: boolean } & Show) {
  const g = useT().group;
  const f = useFormat();
  const cars = useCars();
  if (cars.isError && !cars.data) return queryState([cars], false);
  const none = cars.data?.length === 0;
  // Nothing to say yet, and nothing this person could do about it: a sentence instead of an empty group
  if (none && !isAdmin) return <p className="subtle">{g.noCars}</p>;
  return (
    <SettingGroup title={g.cars}>
      {cars.data?.map((car) => (
        <SettingRow
          key={car.id}
          icon={<CarIcon />}
          title={car.name}
          value={[car.plate, g.current(f.km(car.last_km))].filter(Boolean).join(' · ')}
          badge={car.archived && <span className="badge">{g.archived}</span>}
          onOpen={() => show(`car-${car.id}`)}
        />
      ))}
      {isAdmin && <SettingRow icon={<PlusIcon />} title={g.addCar} value={none ? g.noCars : undefined} onOpen={() => show('car-new')} />}
    </SettingGroup>
  );
}

/** The group's plan, only on instances with plans. */
function usePlan(group: Group): GroupPlan | null {
  const meta = useMeta().data;
  return meta?.plans ? (group.plan ?? null) : null;
}

function isFull(plan: GroupPlan): boolean {
  const { usage } = plan;
  const reached = (used: number | undefined, max: number | null | undefined) => used !== undefined && typeof max === 'number' && used >= max;
  return reached(usage.members_per_group, plan.members_per_group)
    || reached(usage.cars_per_group, plan.cars_per_group)
    || reached(usage.receipt_mb_per_group, plan.receipt_mb_per_group);
}

function Settings({ group, isAdmin, show }: { group: Group; isAdmin: boolean } & Show) {
  const g = useT().group;
  const { lang } = useI18n();
  const plan = usePlan(group);
  const zone = group.effective_timezone.replace(/_/g, ' ');
  if (!isAdmin && !plan) return null;
  return (
    <SettingGroup title={g.settings}>
      {isAdmin && (
        <>
          <SettingRow icon={<PencilIcon />} title={g.rename} value={group.name} onOpen={() => show('name')} />
          <SettingRow icon={<ScaleIcon />} title={g.currency} value={group.currency} onOpen={() => show('currency')} />
          <SettingRow icon={<ClockIcon />} title={g.timezone} value={group.timezone ? zone : g.timezoneDefault(zone)} onOpen={() => show('timezone')} />
        </>
      )}
      {plan && (
        <SettingRow
          icon={<ReceiptIcon />}
          title={g.plan}
          value={planName(plan.name, lang)}
          badge={isFull(plan) && <span className="badge warn"><AlertIcon />{g.planFull}</span>}
          onOpen={() => show('plan')}
        />
      )}
    </SettingGroup>
  );
}

function Data({ isAdmin, show }: { isAdmin: boolean } & Show) {
  const g = useT().group;
  return (
    <SettingGroup title={g.data}>
      <SettingRow icon={<DownloadIcon />} title={g.download} value={g.dataShort} onOpen={() => show('data')} />
      <SettingRow icon={<ListIcon />} title={g.audit} value={g.auditShort} onOpen={() => show('log')} />
      {isAdmin && <SettingRow icon={<TrashIcon />} title={g.deleteTitle} danger onOpen={() => show('delete')} />}
    </SettingGroup>
  );
}

interface OpenSheetProps extends Show {
  name: string;
  group: Group;
  isAdmin: boolean;
}

/** The sheet of that name; nothing for one that is not there (any more) or not for this person. */
function OpenSheet({ name, group, isAdmin, show }: OpenSheetProps) {
  const t = useT();
  const g = t.group;
  const f = useFormat();
  const { lang } = useI18n();
  const plan = usePlan(group);
  const cars = useCars().data;
  const close = () => show(null);
  // "member-3-link" is a step of the sheet "member-3"
  const [kind, id, part] = name.split('-');
  const sheet = (row: string, title: string, children: ReactNode, more: { text?: string; fields?: boolean } = {}) => (
    <Sheet key={id ? `${kind}-${id}` : kind} step={name} name={row} title={title} onClose={close} {...more}>{children}</Sheet>
  );
  if (kind === 'member') {
    const member = group.members.find((m) => String(m.user_id) === id);
    if (!member) return null;
    if (part && isAdmin && member.placeholder) {
      if (part === 'link') {
        return sheet(member.display_name, g.personalLink, <LinkCreator path={`/members/${member.user_id}/invite`} label={g.personalLink} />, {
          text: g.personalLinkHint(member.display_name),
        });
      }
      return sheet(member.display_name, g.renameMember, <RenameMember member={member} onDone={() => show(`member-${id}`)} />, { fields: true });
    }
    return sheet(
      member.deleted ? g.members : member.placeholder ? g.withoutAccount : `@${member.username}`,
      member.display_name,
      <MemberDetails member={member} isAdmin={isAdmin} onLink={() => show(`member-${id}-link`)} onRename={() => show(`member-${id}-name`)} />,
    );
  }
  if (kind === 'car') {
    if (id === 'new') return isAdmin ? sheet(g.addCar, g.addCarTitle, <CarForm onDone={close} />, { fields: true }) : null;
    const car = cars?.find((entry) => String(entry.id) === id);
    if (!car) return null;
    const back = () => show(`car-${id}`);
    if (part === 'edit' && isAdmin) return sheet(car.name, t.car.edit, <CarForm car={car} onDone={back} />, { fields: true });
    if (part === 'date') return sheet(car.name, t.carDates.add, <CarDateForm car={car} onDone={back} />, { fields: true });
    const date = part && car.dates?.find((entry) => `date${entry.id}` === part);
    if (date) return sheet(car.name, date.label || t.carDates.kinds[date.kind], <CarDateDetails key={date.id} car={car} date={date} onDone={back} />);
    return sheet(g.cars, car.name, <CarDetails car={car} onEdit={isAdmin ? () => show(`car-${id}-edit`) : undefined} onDate={(entry) => show(`car-${id}-date${entry ?? ''}`)} />);
  }
  if (kind === 'plan') {
    return plan && sheet(g.plan, planName(plan.name, lang), <PlanDetails group={group} plan={plan} />, {
      text: plan.until ? g.planUntil(f.date(plan.until)) : undefined,
    });
  }
  if (kind === 'data') return sheet(g.data, g.dataTitle, <Downloads group={group} />);
  if (kind === 'log') return sheet(g.data, g.audit, <AuditLog />);
  if (!isAdmin) return null;
  switch (kind) {
    case 'invite':
      return sheet(g.members, g.inviteTitle, <InviteToGroup group={group} />, { text: g.groupLinkHint });
    case 'person':
      return sheet(g.members, g.addPersonTitle, <AddPerson onDone={close} />, { text: g.addPersonHint, fields: true });
    case 'name':
      return sheet(g.settings, g.nameTitle, <GroupName group={group} onDone={close} />, { fields: true });
    case 'currency':
      return sheet(g.currency, g.currencyTitle, <Currency group={group} onDone={close} />, { text: g.currencyLocked });
    case 'timezone':
      return sheet(g.timezone, g.timezoneTitle, <Timezone group={group} onDone={close} />, { text: g.timezoneHint });
    case 'delete':
      return sheet(g.deleteTitle, g.deleteQuestion(group.name), <DeleteGroup group={group} />, { text: g.deleteIntro, fields: true });
    default:
      return null;
  }
}
