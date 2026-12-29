import { APP_NAME } from '../../app/brand';
import { useFeedback } from '../../components/feedback-context';
import { MoreFields } from '../../components/MoreFields';
import { queryState } from '../../components/queryState';
import { ShareLink } from '../../components/ShareLink';
import { useFormat } from '../../hooks/useFormat';
import { useGroupLink, useGroupMutation } from '../../hooks/useGroupData';
import { useMeta } from '../../hooks/useMeta';
import { useT } from '../../i18n';
import { errorText } from '../../lib/api';
import type { Group, GroupLink as Link } from '../../lib/types';
import { LinkCreator } from './Members';

/** One link for the chat of the group, and below it the one that works for a single person. */
export function InviteToGroup({ group }: { group: Group }) {
  const g = useT().group;
  const mail = useMeta().data?.mail;
  const link = useGroupLink();
  const waiting = queryState([link], !!link.data);
  if (waiting) return waiting;
  return (
    <>
      <GroupLink link={link.data!} />
      {group.members.some((member) => member.placeholder && member.active) && <p className="hint">{g.linkForPlaces}</p>}
      <MoreFields title={g.inviteOne} holds={mail ? g.inviteOneMail : g.inviteOneShort}>
        <p className="hint m-0">{g.inviteHint}</p>
        <LinkCreator path="/invites" label={g.inviteLink} second />
      </MoreFields>
    </>
  );
}

function GroupLink({ link }: { link: Link }) {
  const t = useT();
  const g = t.group;
  const f = useFormat();
  const { confirm, toast } = useFeedback();
  const create = useGroupMutation<void>('POST', () => '/link');
  const withdraw = useGroupMutation<void>('DELETE', () => '/link');
  const remove = async () => {
    if (await confirm(g.confirmWithdraw, { confirmLabel: g.withdraw, danger: true })) withdraw.mutate(undefined, { onSuccess: () => toast(g.withdrawn) });
  };
  const failed = create.error ?? withdraw.error;
  const error = failed && <p className="error" role="alert">{errorText(failed)}</p>;
  if (!link.url || !link.expires_at) {
    return (
      <>
        {error}
        <button type="button" className="button primary" onClick={() => create.mutate()} disabled={create.isPending}>{g.createGroupLink}</button>
      </>
    );
  }
  return (
    <div className="notice key-box">
      <p className="m-0" role="status">{g.groupLinkHolds(f.date(link.expires_at), link.max_uses - (link.uses ?? 0))}</p>
      {error}
      <ShareLink url={link.url} label={g.groupLink} title={g.shareTitle(APP_NAME)} words={t.common.link}>
        <button type="button" className="button quiet" onClick={() => void remove()} disabled={withdraw.isPending}>{g.withdraw}</button>
      </ShareLink>
    </div>
  );
}
