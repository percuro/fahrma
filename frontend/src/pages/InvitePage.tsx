import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, errorText } from '../lib/api';
import type { InvitationInfo, Me, Place } from '../lib/types';
import { ME_KEY, useMe } from '../hooks/useMe';
import { useI18n, useT } from '../i18n';
import { PlusIcon, UserIcon } from '../components/Icons';
import { SettingRow } from '../components/SettingRow';
import { Loading } from '../components/Status';
import { LegalLinks } from '../components/LegalLinks';
import { AccountFields } from '../components/AccountFields';
import { useAccountForm, type AccountForm } from '../components/account-form';
import { OidcButton } from '../components/OidcButton';
import { useMeta } from '../hooks/useMeta';
import { useOidcLabel } from '../hooks/useOidcLabel';
import { LoginPage } from './LoginPage';

interface Accepted {
  kind: InvitationInfo['kind'];
  group_id: number | null;
}

/**
 * One page for every one-time link: PUBLIC_URL/invite#<token>.
 * The token is in the URL fragment, which browsers never send to the server.
 */
export function InvitePage() {
  const t = useT();
  const { hash } = useLocation();
  const token = decodeURIComponent(hash.replace(/^#/, ''));
  const me = useMe();
  const [haveAccount, setHaveAccount] = useState(false);
  const [who, setWho] = useState<Place | 'new' | null>(null);
  // Whoever logs in on this page may be in the group already: the link is asked about again
  const loggedInHere = haveAccount && !!me.data;
  const info = useQuery({
    queryKey: ['invite', token, loggedInHere],
    queryFn: () => apiFetch<InvitationInfo>('/v1/invites/inspect', { method: 'POST', body: JSON.stringify({ token }) }),
    enabled: token.length > 0,
    retry: false,
    staleTime: Infinity,
  });

  if (token && (info.isPending || me.isPending)) return <main className="center"><Loading /></main>;
  if (!token || info.isError || !info.data) {
    return (
      <main className="center">
        <h1>{t.invite.title}</h1>
        <p role="alert">{info.isError ? errorText(info.error) : t.invite.invalid}</p>
        <Link to="/" className="button">{t.app.toStart}</Link>
      </main>
    );
  }
  const invitation = info.data;
  if (invitation.kind === 'password_reset') return <SetPassword token={token} username={invitation.username ?? ''} />;
  if (invitation.kind === 'signup') return <NewAccount token={token} title={t.invite.signupTitle} intro={t.invite.signupIntro} submit={t.invite.signupSubmit} />;
  if (invitation.kind === 'verify_email') return <VerifyEmail token={token} info={invitation} />;
  if (invitation.kind === 'registration') return <FinishRegistration token={token} info={invitation} />;
  const groupName = invitation.group_name ?? '';
  if (invitation.group_id) return <Navigate to={`/g/${invitation.group_id}`} replace />;
  // The link for everybody: the others may have entered this person already
  const places = invitation.places ?? [];
  if (places.length > 0 && !who) return <WhoAreYou groupName={groupName} places={places} onChoose={setWho} />;
  const place = who === 'new' ? null : who;
  // Such a place is taken over, or the one a personal link is for
  const member = place?.name ?? invitation.member_name ?? null;
  const somebodyElse = places.length > 0 ? () => {
    setWho(null);
    void info.refetch();
  } : undefined;
  if (me.data) return <Join token={token} groupName={groupName} member={member} place={place?.user_id} me={me.data} onSomebodyElse={somebodyElse} />;
  if (haveAccount) return <LoginPage title={t.invite.loginToJoin(groupName)} />;
  return (
    <NewAccount token={token}
      title={member ? t.invite.titleAs(groupName, member) : t.invite.titleFor(groupName)}
      intro={member ? t.invite.createAccountAs(member) : t.invite.createAccount}
      submit={member ? t.invite.takeOverSubmit : t.invite.submit}
      initialName={member ?? ''}
      place={place?.user_id}
      onSomebodyElse={somebodyElse}
      onHaveAccount={() => setHaveAccount(true)} />
  );
}

function useAccept(token: string, stay = false) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (fields: Record<string, unknown>) =>
      apiFetch<Accepted>('/v1/invites/accept', { method: 'POST', body: JSON.stringify({ token, ...fields }) }),
    onSuccess: async ({ group_id }) => {
      // Leave the page first: asking about the used-up link again would count as a wrong token
      if (!stay) navigate(group_id ? `/g/${group_id}` : '/', { replace: true });
      await queryClient.invalidateQueries({ queryKey: ME_KEY });
      if (!stay) queryClient.removeQueries({ queryKey: ['invite', token] });
    },
  });
}

/** Some names of the group have no account yet: whoever is one of them takes over what is entered for it. */
function WhoAreYou({ groupName, places, onChoose }: { groupName: string; places: Place[]; onChoose: (who: Place | 'new') => void }) {
  const t = useT();
  return (
    <main className="center">
      <div className="card login">
        <h1>{t.invite.whoTitle(groupName)}</h1>
        <p className="subtle m-0">{t.invite.whoIntro}</p>
        <ul className="group">
          {places.map((place) => (
            <SettingRow key={place.user_id} icon={<UserIcon />} title={place.name} onOpen={() => onChoose(place)} />
          ))}
          <SettingRow icon={<PlusIcon />} title={t.invite.whoNew} onOpen={() => onChoose('new')} />
        </ul>
      </div>
    </main>
  );
}

interface JoinProps {
  token: string;
  groupName: string;
  /** Whose place is taken over, by a personal link or because it was chosen (then with its id) */
  member: string | null;
  place?: number;
  me: Me;
  onSomebodyElse?: () => void;
}

function Join({ token, groupName, member, place, me, onSomebodyElse }: JoinProps) {
  const t = useT();
  const accept = useAccept(token);
  return (
    <main className="center">
      <div className="card login">
        <h1>{member ? t.invite.titleAs(groupName, member) : t.invite.title}</h1>
        <p>{member ? t.invite.takeOverQuestion(me.display_name, groupName, member) : t.invite.joinQuestion(me.display_name, groupName)}</p>
        {accept.isError && <p className="error" role="alert">{errorText(accept.error)}</p>}
        <button type="button" className="button primary" onClick={() => accept.mutate({ member_id: place })} disabled={accept.isPending}>
          {member ? t.invite.takeOver : t.invite.join}
        </button>
        {onSomebodyElse && <button type="button" className="link-button" onClick={onSomebodyElse}>{t.invite.somebodyElse}</button>}
      </div>
    </main>
  );
}

/** Confirms an address; works without being logged in (the link itself is the proof). */
function VerifyEmail({ token, info }: { token: string; info: InvitationInfo }) {
  const t = useT();
  const accept = useAccept(token, true);
  return (
    <main className="center">
      <div className="card login">
        <h1>{t.invite.verifyTitle}</h1>
        {accept.isSuccess ? (
          <>
            <p className="m-0" role="status">{t.invite.verified(info.email ?? '')}</p>
            <Link to="/" className="button">{t.app.toStart}</Link>
          </>
        ) : (
          <>
            <p className="m-0">{t.invite.verifyIntro(info.email ?? '', info.username ?? '')}</p>
            {accept.isError && <p className="error" role="alert">{errorText(accept.error)}</p>}
            <button type="button" className="button primary" onClick={() => accept.mutate({})} disabled={accept.isPending}>
              {t.invite.verifySubmit}
            </button>
          </>
        )}
      </div>
    </main>
  );
}

function FinishRegistration({ token, info }: { token: string; info: InvitationInfo }) {
  const t = useT();
  const accept = useAccept(token);
  return (
    <main className="center">
      <div className="card login">
        <h1>{t.invite.registrationTitle}</h1>
        <p className="m-0">{t.invite.registrationIntro(info.username ?? '', info.email ?? '')}</p>
        {accept.isError && <p className="error" role="alert">{errorText(accept.error)}</p>}
        <button type="button" className="button primary" onClick={() => accept.mutate({})} disabled={accept.isPending}>
          {t.invite.registrationSubmit}
        </button>
        <LegalLinks />
      </div>
    </main>
  );
}

function NewAccount({ token, title, intro, submit, initialName = '', place, onSomebodyElse, onHaveAccount }: {
  token: string;
  title: string;
  intro: string;
  submit: string;
  initialName?: string;
  /** The chosen place in the group, taken over with the new account */
  place?: number;
  onSomebodyElse?: () => void;
  onHaveAccount?: () => void;
}) {
  const t = useT();
  const { lang } = useI18n();
  const meta = useMeta();
  const form = useAccountForm(initialName);
  const accept = useAccept(token);
  const passwords = meta.data?.password_login !== false;
  const oidc = !!meta.data?.oidc;
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (form.validate()) accept.mutate({ ...form.body(), locale: lang, member_id: place });
  };
  const error = form.error || (accept.isError ? errorText(accept.error) : '');
  return (
    <main className="center">
      <form className="card login" onSubmit={onSubmit}>
        <h1>{title}</h1>
        <p className="subtle m-0">{intro}</p>
        <AccountFields form={form} withoutPassword={!passwords} />
        {error && <p className="error" role="alert">{error}</p>}
        {passwords && <button type="submit" className="button primary" disabled={accept.isPending}>{submit}</button>}
        {oidc && passwords && <p className="subtle divider">{t.oidc.or}</p>}
        {oidc && <ProviderAccount token={token} form={form} place={place} primary={!passwords} />}
        {onSomebodyElse && <button type="button" className="link-button" onClick={onSomebodyElse}>{t.invite.somebodyElse}</button>}
        {onHaveAccount && <button type="button" className="link-button" onClick={onHaveAccount}>{t.invite.haveAccount}</button>}
        <LegalLinks />
      </form>
    </main>
  );
}

/** "Continue with …": the same name and username, no password; the account is created after the provider. */
function ProviderAccount({ token, form, place, primary }: { token: string; form: AccountForm; place?: number; primary: boolean }) {
  const { lang } = useI18n();
  const body = () => {
    if (!form.validate({ withoutPassword: true })) return null;
    const { username, display_name } = form.body();
    return { token, username, display_name, locale: lang, member_id: place };
  };
  return <OidcButton action="continue" path="/v1/invites/oidc" primary={primary} body={body} />;
}

function SetPassword({ token, username }: { token: string; username: string }) {
  const t = useT();
  const meta = useMeta();
  const provider = useOidcLabel();
  const passwords = meta.data?.password_login !== false;
  const oidc = !!meta.data?.oidc;
  const form = useAccountForm();
  const accept = useAccept(token);
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (form.validate({ passwordOnly: true })) accept.mutate({ password: form.values.password });
  };
  const error = form.error || (accept.isError ? errorText(accept.error) : '');
  return (
    <main className="center">
      <form className="card login" onSubmit={onSubmit}>
        <h1>{t.invite.resetTitle}</h1>
        <p className="subtle m-0">{t.invite.resetIntro(username)}</p>
        {passwords && <>
          <input type="text" name="username" value={username} autoComplete="username" readOnly hidden />
          <AccountFields form={form} passwordOnly passwordLabel={t.invite.newPassword} />
          {error && <p className="error" role="alert">{error}</p>}
          <button type="submit" className="button primary" disabled={accept.isPending}>{t.invite.resetSubmit}</button>
        </>}
        {oidc && <p className="subtle m-0">{t.oidc.linkInstead(provider)}</p>}
        {oidc && <OidcButton action="link" path="/v1/invites/oidc" primary={!passwords} body={() => ({ token })} />}
      </form>
    </main>
  );
}

/** Links before 0.4 carried the token in the path (/invite/<token>, /einladung/<token>). */
export function LegacyInviteRedirect() {
  const { token } = useParams();
  return <Navigate to={{ pathname: '/invite', hash: token ?? '' }} replace />;
}
