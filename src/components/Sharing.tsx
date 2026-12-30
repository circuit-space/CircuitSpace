import { useEffect, useRef, useState } from 'react';
import { Copy, Globe, Link2, Trash2, Users } from 'lucide-react';
import { cloud, roleIn, useAccount } from '../cloud/account';
import { PROGRAMS, ROLE_NAME, ROLE_NOTE, type Design, type Invite, type Role, type Team } from '../cloud/types';
import { goTo, linkTo, openDesign } from '../nav';
import { useApp, type Front } from '../state/appStore';
import { act, copyText } from './act';
import { Avatar, Me, show, Swatches, Waiting } from './People';
import { schemeOf } from '../theme';
import { Dialog, Logo, Switch } from './bits';

const close = () => show(null);
const program = (id: string) => PROGRAMS.find(p => p.id === id)?.label ?? '';
export const teamLine = (t: Team) => [program(t.program), t.place].filter(Boolean).join(', ');

function InviteLink({ kind, target, title }: { kind: Invite['kind']; target: string; title: string }) {
  const [role, setRole] = useState<Invite['role']>('editor'), [link, setLink] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => setLink(''), [role]);
  const make = async () => {
    setBusy(true);
    const i = await act(a => a.inviteFor(kind, target, title, role));
    setBusy(false);
    if (!i) return;
    const at = linkTo(`/join/${i.code}`);
    setLink(at); await copyText(at, 'Invite link copied. It will work for the next 30 days.');
  };
  return (
    <div className="stack tight">
      <div className="row"><select className="input" style={{ width: 'auto' }} aria-label="Access level" value={role} onChange={e => setRole(e.target.value as Invite['role'])}><option value="editor">Can edit</option><option value="viewer">Can view and leave notes</option></select>
        <button className="btn primary" disabled={busy} onClick={() => void make()}><Link2 />{busy ? 'Creating link' : 'Copy invite link'}</button></div>
      {link && <><input className="input mono" readOnly aria-label="Invite link" value={link} onFocus={e => e.target.select()} /><button className="as-link small" style={{ justifySelf: 'start' }} onClick={() => void act(a => a.stopInvites(kind, target), 'All invite links have been turned off.').then(() => setLink(''))}>Turn off all invite links</button></>}
    </div>
  );
}

function PersonRow({ id, name, role, owner, can, roles, onRole, onRemove, extra, title = ROLE_NAME }: { title?: Record<Role, string>; id: string; name: string; role: Role; owner?: boolean; can: boolean; roles: Role[]; onRole: (r: Role) => void; onRemove: () => void; extra?: React.ReactNode }) {
  const me = useAccount(s => s.me?.id === id);
  return (
    <li className="person">
      <Avatar id={id} name={name} size={32} /><span><b>{name}</b>{me && <small> (you)</small>}</span>
      {can && !owner ? <select className="input" aria-label={`Access level for ${name}`} value={role} onChange={e => onRole(e.target.value as Role)}>{roles.map(r => <option key={r} value={r}>{title[r]}</option>)}</select> : <small>{title[role]}</small>}
      {can && !owner ? <span className="row" style={{ gap: 0 }}>{extra}<button className="icon-btn small" title={`Remove ${name}`} aria-label={`Remove ${name}`} onClick={onRemove}><Trash2 /></button></span> : <span />}
    </li>
  );
}

function Share({ id }: { id: string }) {
  const { me, teams, designs, open } = useAccount();
  const d = open?.id === id ? open : designs.find(x => x.id === id), [names, setNames] = useState<Record<string, string>>({}), [credit, setCredit] = useState(d?.credit ?? '');
  const people = d?.uids.join();
  useEffect(() => { if (d && d.uids.length > 1) void cloud().then(a => a.peopleOf(d)).then(setNames); }, [d?.id, people]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!me) return <Dialog title="Share this design" onClose={close} narrow><p className="lead">Create a free account to share designs and work on them with your team.</p><div className="row" style={{ marginTop: 20 }}><button className="btn primary" onClick={() => show({ kind: 'signin', mode: 'up' })}>Create account</button><button className="btn" onClick={() => show({ kind: 'signin', mode: 'in' })}>Sign in</button></div></Dialog>;
  if (!d) return <Dialog title="Share this design" onClose={close} narrow><p className="lead">Loading</p></Dialog>;
  const runs = roleIn(d) === 'owner', url = linkTo(`/d/${d.id}`), team = teams.find(t => t.id === d.teamId), mine = teams.filter(t => t.roles[me.id] !== 'viewer' || t.id === d.teamId);
  return (
    <Dialog title={`Share ${d.name}`} onClose={close}>
      <section className="part">
        <h3><Users />Team</h3>
        {runs ? <label className="field"><span className="sr">Team</span><select className="input" value={d.teamId ?? ''} onChange={e => void act(a => a.moveDesign(d.id, e.target.value || null), e.target.value ? 'Everyone on the team can now open this design.' : 'This design is no longer shared with the team.')}><option value="">Not shared with a team</option>{mine.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label> : <p>{team ? `Everyone on ${team.name} can open this design.` : 'This design is not shared with a team.'}</p>}
        {runs && !mine.length && <button className="as-link small" onClick={() => show({ kind: 'team' })}>Create a team</button>}
      </section>
      <section className="part">
        <h3><Link2 />People</h3>
        <ul className="people">{d.uids.map(u => <PersonRow key={u} id={u} owner={u === d.ownerId} can={runs} role={d.roles[u]} roles={['editor', 'viewer']} title={{ ...ROLE_NAME, owner: 'Owner' }} name={u === me.id ? me.name : names[u] ?? team?.names[u] ?? 'Unknown member'} onRole={r => void act(a => a.setPersonRole(d, u, r))} onRemove={() => void act(a => a.removePerson(d, u), `${names[u] ?? team?.names[u] ?? 'This person'} no longer has access.`)} />)}</ul>
        {runs ? <InviteLink kind="design" target={d.id} title={d.name} /> : d.uids.includes(me.id) && <button className="btn small" style={{ justifySelf: 'start' }} onClick={() => void act(async a => { await a.leaveDesign(d.id); close(); goTo('mine'); }, 'You left the design.')}>Leave this design</button>}
      </section>
      <section className="part">
        <h3><Globe />Public link</h3>
        <div className="row between"><p>{d.public ? 'Anyone with the link can view this design without an account.' : 'Turn this on to let anyone with the link view this design. They will not be able to change it.'}</p>{runs && <Switch on={d.public} label="Public link" onChange={on => void act(a => a.setPublic(d.id, on))} />}</div>
        {d.public && <div className="row"><input className="input mono" readOnly aria-label="Public link" value={url} onFocus={e => e.target.select()} /><button className="btn primary" onClick={() => void copyText(url, 'Public link copied')}><Copy />Copy</button></div>}
        {d.public && runs && <label className="field"><span>Credit shown to visitors</span><input className="input" maxLength={80} placeholder={team?.name ?? 'Your team or school (optional)'} value={credit} onChange={e => setCredit(e.target.value)} onBlur={() => { if (credit !== d.credit) void act(a => a.setCredit(d.id, credit.trim())); }} /></label>}
      </section>
    </Dialog>
  );
}

function TeamForm({ team, onSave, yes }: { team?: Team; yes: string; onSave: (t: Pick<Team, 'name' | 'program' | 'place' | 'scheme'>) => Promise<unknown> }) {
  const [t, setT] = useState({ name: team?.name ?? '', program: team?.program ?? 'arc', place: team?.place ?? '', scheme: schemeOf(team?.scheme ?? 'blue').id }), [busy, setBusy] = useState(false);
  const same = !!team && t.name === team.name && t.program === team.program && t.place === team.place && t.scheme === team.scheme;
  return (
    <form className="stack" onSubmit={async e => { e.preventDefault(); setBusy(true); await onSave({ ...t, name: t.name.trim(), place: t.place.trim() }); setBusy(false); }}>
      <label className="field"><span>Team name</span><input className="input" data-autofocus={!team || undefined} required maxLength={60} value={t.name} onChange={e => setT({ ...t, name: e.target.value })} /></label>
      <div className="two"><label className="field"><span>Program</span><select className="input" value={t.program} onChange={e => setT({ ...t, program: e.target.value })}>{PROGRAMS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
        <label className="field"><span>School or club</span><input className="input" maxLength={80} placeholder="Optional" value={t.place} onChange={e => setT({ ...t, place: e.target.value })} /></label></div>
      <div className="field"><span>Team color</span><Swatches label="Team color" value={t.scheme} onChange={scheme => setT({ ...t, scheme })} /></div>
      {!same && <button className="btn primary" style={{ justifySelf: 'start' }} disabled={busy || !t.name.trim()}>{yes}</button>}
    </form>
  );
}

function TeamDialog({ id }: { id?: string }) {
  const { me, teams, designs } = useAccount(), team = teams.find(t => t.id === id);
  if (!me) return null;
  if (!id) return <Dialog title="Create a team" onClose={close} narrow><p className="lead" style={{ marginBottom: 20 }}>A team gives your school or club one shared place for its designs. You can invite people after you create it.</p><TeamForm yes="Create team" onSave={t => act(async a => { const at = await a.createTeam(t); goTo(at); show({ kind: 'team', id: at }); })} /></Dialog>;
  if (!team) return <Dialog title="Team" onClose={close} narrow><p className="lead">Loading</p></Dialog>;
  const runs = team.roles[me.id] === 'owner', founder = team.ownerId === me.id, count = designs.filter(d => d.teamId === team.id).length;
  const order: Role[] = ['owner', 'editor', 'viewer'], list = [...team.uids].sort((a, b) => order.indexOf(team.roles[a]) - order.indexOf(team.roles[b]) || team.names[a].localeCompare(team.names[b]));
  return (
    <Dialog title={team.name} onClose={close}>
      <section className="part">
        <h3>Members</h3>
        <ul className="people">{list.map(u => <PersonRow key={u} id={u} name={team.names[u]} role={team.roles[u]} owner={u === team.ownerId} can={runs} roles={order} onRole={r => void act(a => a.setMemberRole(team.id, u, r))} onRemove={() => void act(a => a.removeMember(team, u), `${team.names[u]} has been removed from the team.`)}
          extra={founder && team.roles[u] === 'owner' ? <button className="btn small" onClick={() => show({ kind: 'ask', title: `Make ${team.names[u]} the owner?`, text: `${team.names[u]} will become the owner of ${team.name} and will be the only person who can delete it. You will still be an admin.`, yes: 'Transfer ownership', run: async () => { await act(a => a.handOver(team.id, u)); } })}>Make owner</button> : undefined} />)}</ul>
        <p className="muted small">{order.map(r => `${ROLE_NAME[r]}s ${ROLE_NOTE[r]}.`).join(' ')}</p>
      </section>
      {runs && <section className="part"><h3>Invite people</h3><InviteLink kind="team" target={team.id} title={team.name} /></section>}
      {runs && <section className="part"><h3>Team details</h3><TeamForm key={team.id} team={team} yes="Save changes" onSave={t => act(a => a.updateTeam(team.id, t), 'Team details updated')} /></section>}
      <section className="part">
        {founder ? <button className="btn small" style={{ justifySelf: 'start' }} onClick={() => show({ kind: 'ask', title: `Delete ${team.name}?`, text: count ? 'The team’s designs will not be deleted. Each one will go back to the person who created it.' : 'This permanently deletes the team.', yes: 'Delete team', run: async () => { await act(a => a.deleteTeam(team.id), `${team.name} has been deleted.`); goTo('mine'); } })}><Trash2 />Delete team</button>
          : <button className="btn small" style={{ justifySelf: 'start' }} onClick={() => show({ kind: 'ask', title: `Leave ${team.name}?`, text: 'You will lose access to the team’s designs, and you will need a new invite to join again.', yes: 'Leave team', run: async () => { await act(a => a.leaveTeam(team.id), `You left ${team.name}.`); goTo('mine'); } })}>Leave team</button>}
      </section>
    </Dialog>
  );
}

export const SharingDialogs = ({ f }: { f: Front }) => (f.kind === 'share' ? <Share key={f.id} id={f.id} /> : f.kind === 'team' ? <TeamDialog key={f.id ?? 'new'} id={f.id} /> : null);

/** Where an invite link lands. */
export function JoinPage() {
  const code = useApp(s => s.joinCode), status = useAccount(s => s.status), loaded = useAccount(s => s.loaded);
  const [invite, setInvite] = useState<Invite | null | undefined>(undefined), [busy, setBusy] = useState(false);
  useEffect(() => { let on = true; setInvite(undefined); void cloud().then(a => a.readInvite(code)).then(i => { if (on) setInvite(i && i.expiresAt > Date.now() ? i : null); }, () => { if (on) setInvite(null); }); return () => { on = false; }; }, [code]);
  if (invite === undefined || status === 'off' || status === 'starting') return <Waiting text="Loading your invite" />;
  const join = async () => {
    setBusy(true);
    const ok = await act(async a => { await a.acceptInvite(invite!); return true; });
    setBusy(false);
    if (!ok) return;
    useApp.getState().say(`You joined ${invite!.title}.`);
    if (invite!.kind === 'team') goTo(invite!.target, true); else await openDesign(invite!.target, true);
  };
  return (
    <div className="join">
      <nav className="row between"><a className="logo" href="/" onClick={e => { e.preventDefault(); goTo('mine'); }}><Logo /></a><Me /></nav>
      <main>
        {invite ? (
          <>
            <h1>{invite.byName} invited you to {invite.kind === 'team' ? 'join' : 'work on'} {invite.title}</h1>
            <p>{invite.kind === 'team' ? (invite.role === 'editor' ? 'As a member of this team, you will be able to view and edit all of its designs.' : 'As a member of this team, you will be able to view all of its designs and leave notes.') : invite.role === 'editor' ? 'You will be able to view and edit this design.' : 'You will be able to view this design and leave notes on it.'}</p>
            {status === 'in' ? <button className="btn primary big" disabled={busy || !loaded} onClick={() => void join()}>{invite.kind === 'team' ? 'Join team' : 'Open design'}</button>
              : <div className="row"><button className="btn primary big" onClick={() => show({ kind: 'signin', mode: 'up', why: `Create a free account to accept your invite to ${invite.title}.` })}>Create an account to join</button><button className="btn big" onClick={() => show({ kind: 'signin', mode: 'in', why: `Sign in to accept your invite to ${invite.title}.` })}>Sign in</button></div>}
          </>
        ) : <><h1>This invite is no longer valid</h1><p>Invite links expire after 30 days and can be turned off by a team admin. Please ask the person who invited you for a new link.</p><button className="btn primary big" onClick={() => goTo('mine')}>Go to CircuitSpace</button></>}
      </main>
    </div>
  );
}

/** Where a design link lands when the design cannot be opened. */
export function ShutPage() {
  const shut = useApp(s => s.shut), me = useAccount(s => s.me?.id), before = useRef(me);
  // Signing in may be all it needed
  useEffect(() => { if (me && me !== before.current && shut) void openDesign(shut.id, true); before.current = me; }, [me, shut]);
  if (!shut) return null;
  const again = <button className="btn primary big" onClick={() => void openDesign(shut.id, true)}>Try again</button>, home = (look: string) => <button className={`btn ${look} big`} onClick={() => goTo('mine')}>{me ? 'My designs' : 'Go to CircuitSpace'}</button>;
  return (
    <div className="join">
      <nav className="row between"><a className="logo" href="/" onClick={e => { e.preventDefault(); goTo('mine'); }}><Logo /></a><Me /></nav>
      <main>
        {shut.offline ? <><h1>You are offline</h1><p>This design has not been opened on this device before, so you will need an internet connection to view it.</p><div className="row">{again}{home('ghost')}</div></>
          : me ? <><h1>You do not have access to this design</h1><p>It may have been deleted, or it may not be shared with you. Please ask the person who sent you the link for an invite.</p>{home('onmat')}</>
            : <><h1>This design is private</h1><p>If the design has been shared with you, sign in to open it. Otherwise, please ask the owner to turn on the public link.</p><div className="row"><button className="btn primary big" onClick={() => show({ kind: 'signin', mode: 'in' })}>Sign in</button>{home('ghost')}</div></>}
      </main>
    </div>
  );
}
export type { Design };
