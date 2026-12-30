import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import { FolderOpen, Plus, Settings2, UserPlus } from 'lucide-react';
import type { Project } from '../types';
import { copyName } from '../projects/copyName';
import { listProjects } from '../projects/db';
import { nameOf, roleIn, useAccount, wasSignedIn } from '../cloud/account';
import type { Design } from '../cloud/types';
import { goTo, openBlank, openDesign, openProject } from '../nav';
import { useApp } from '../state/appStore';
import { copyProject } from '../state/sessionStore';
import { exportProjectJson, readProjectFile } from '../export';
import { schemeOf } from '../theme';
import { act } from './act';
import { Designs, type Item } from './Designs';
import FrontPage, { Foot } from './FrontPage';
import { Avatar, Me, show, Waiting } from './People';
import { teamLine } from './Sharing';
import { Templates } from './Templates';
import { Logo, plural } from './bits';

const cloudItem = (d: Design, shelf: string): Item => ({
  id: d.id, name: d.name, ruleSet: d.ruleSet, parts: d.parts, problems: d.problems, thumb: d.thumb, at: d.updatedAt, by: nameOf(d.updatedBy, d), public: d.public, project: d.project,
  team: d.teamId && d.teamId !== shelf ? useAccount.getState().teams.find(t => t.id === d.teamId)?.name : undefined,
  open: () => void openDesign(d.id), duplicate: () => void act(a => a.createDesign(copyProject({ ...d.project(), thumb: d.thumb }, copyName(d.name, useAccount.getState().designs)), roleIn(d) === 'viewer' ? null : d.teamId), 'Design duplicated'), download: () => exportProjectJson(d.project()), share: () => show({ kind: 'share', id: d.id }),
  rename: roleIn(d) !== 'viewer' ? () => show({ kind: 'rename', name: d.name, run: async name => { await act(a => a.renameDesign(d.id, name), `Renamed to ${name}`); } }) : undefined,
  remove: roleIn(d) === 'owner' ? () => show({ kind: 'ask', title: `Delete ${d.name}?`, text: d.teamId || d.uids.length > 1 ? 'This permanently deletes the design for you and everyone it is shared with.' : 'This permanently deletes the design. You cannot undo this.', yes: 'Delete design', run: async () => { await act(a => a.removeDesign(d.id), `Deleted ${d.name}`); } }) : undefined,
});

/** The dashboard: everything you and your teams are working on. */
function Workshop({ local, refresh, pickFile }: { local: Project[]; refresh: () => void; pickFile: () => void }) {
  const { me, teams, designs, loaded } = useAccount(), at = useApp(s => s.shelf), [busy, setBusy] = useState(false);
  if (!me) return null;
  const team = teams.find(t => t.id === at), shelf = team ? team.id : at === 'shared' ? 'shared' : 'mine';
  const on = { mine: designs.filter(d => d.ownerId === me.id), shared: designs.filter(d => d.ownerId !== me.id && d.uids.includes(me.id)) };
  const list = team ? designs.filter(d => d.teamId === team.id) : on[shelf as 'mine' | 'shared'], can = !team || team.roles[me.id] !== 'viewer';
  const bring = async () => { setBusy(true); const n = await act(a => a.bringLocal()); setBusy(false); refresh(); if (n) useApp.getState().say(`${plural(n, 'design')} moved to your account`); };
  return (
    <>
      <nav className="shop-nav" aria-label="Main"><a className="logo" href="/" onClick={e => { e.preventDefault(); goTo('mine'); }}><Logo /></a><span style={{ flex: 1 }} /><button className="btn quiet hide-xs" onClick={pickFile}><FolderOpen />Open file</button>{can && <button className="btn primary" onClick={() => void openBlank()}><Plus />New design</button>}<Me /></nav>
      <div className="shop">
        <nav className="shelves" aria-label="Your designs">
          <button aria-current={shelf === 'mine' ? 'page' : undefined} onClick={() => goTo('mine')}>My designs<small>{on.mine.length || ''}</small></button>
          <button aria-current={shelf === 'shared' ? 'page' : undefined} onClick={() => goTo('shared')}>Shared with me<small>{on.shared.length || ''}</small></button>
          <h2>Teams</h2>
          {teams.map(t => <button key={t.id} aria-current={shelf === t.id ? 'page' : undefined} onClick={() => goTo(t.id)}><i style={{ background: schemeOf(t.scheme).mat }} /><span>{t.name}</span><small>{designs.filter(d => d.teamId === t.id).length || ''}</small></button>)}
          <button className="add" onClick={() => show({ kind: 'team' })}><Plus />Create a team</button>
        </nav>
        <main>
          {team ? (
            <header className="team-head" data-scheme={schemeOf(team.scheme).id}>
              <div><h1>{team.name}</h1><p>{teamLine(team)}</p></div>
              <div className="row"><button className="faces" aria-label={`${plural(team.uids.length, 'person', 'people')} in the team`} onClick={() => show({ kind: 'team', id: team.id })}>{team.uids.slice(0, 5).map(u => <Avatar key={u} id={u} name={team.names[u]} size={32} />)}{team.uids.length > 5 && <span>and {team.uids.length - 5} more</span>}</button>
                <button className="btn invert" onClick={() => show({ kind: 'team', id: team.id })}>{team.roles[me.id] === 'owner' ? <><UserPlus />Manage team</> : <><Settings2 />Team details</>}</button></div>
            </header>
          ) : <h1>{shelf === 'shared' ? 'Shared with me' : 'My designs'}</h1>}
          {shelf === 'mine' && local.length > 0 && <div className="offer"><p>You have {plural(local.length, 'design')} saved in this browser that {local.length === 1 ? 'is' : 'are'} not in your account yet.</p><button className="btn small" disabled={busy} onClick={() => void bring()}>{busy ? 'Moving' : 'Move to my account'}</button></div>}
          {list.length ? <Designs items={list.map(d => cloudItem(d, shelf))} /> : !loaded ? <ul className="designs" role="status" aria-label="Loading your designs">{Array.from({ length: 6 }, (_, i) => <li key={i} className="ghost-card" style={{ '--i': i } as React.CSSProperties}><i /><b /><b /></li>)}</ul>
            : <p className="nothing">{shelf === 'shared' ? 'Designs that other people share with you will appear here. You can find your team’s designs on the team page.' : team ? (can ? 'This team does not have any designs yet. Choose a template below to create the first one, or open one of your own designs and share it with the team.' : 'This team does not have any designs yet.') : 'You do not have any designs yet. Choose a template below to get started and your work will be saved here automatically.'}</p>}
          {can && shelf !== 'shared' && <section className="start"><h2>{team ? 'Create a design for the team' : 'Start from a template'}</h2><Templates /></section>}
        </main>
      </div>
      <Foot />
    </>
  );
}

export default function Dashboard() {
  const say = useApp(s => s.say), status = useAccount(s => s.status), me = useAccount(s => s.me);
  const [local, setLocal] = useState<Project[]>([]), [over, setOver] = useState(false), file = useRef<HTMLInputElement>(null);
  const refresh = useCallback(() => listProjects().then(setLocal).catch(() => setLocal([])), []);
  useEffect(() => { void refresh(); }, [refresh]);
  const load = async (f?: File) => { if (!f) return; try { await openProject(await readProjectFile(f)); } catch (e) { say(e instanceof Error ? e.message : 'We could not open that file.'); } };
  const pickFile = () => file.current?.click();
  if (!me && wasSignedIn() && status !== 'out') return <Waiting text="Loading your designs" />;
  return (
    <div className="home" onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }} onDragLeave={e => { if (e.currentTarget === e.target) setOver(false); }} onDrop={e => { e.preventDefault(); setOver(false); void load(e.dataTransfer.files[0]); }} style={over ? { boxShadow: 'inset 0 0 0 3px var(--live)' } : undefined}>
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={e => { void load(e.target.files?.[0]); e.target.value = ''; }} />
      {me ? <Workshop local={local} refresh={() => void refresh()} pickFile={pickFile} /> : (
        <FrontPage>{local.length > 0 && <div className="wrap"><div className="offer"><p>You have {plural(local.length, 'design')} saved in this browser. Create a free account to keep working on {local.length === 1 ? 'it' : 'them'}.</p><button className="btn small" onClick={() => show({ kind: 'signin', mode: 'up' })}>Create account</button></div></div>}</FrontPage>
      )}
    </div>
  );
}
