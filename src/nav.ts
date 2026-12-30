import type { Project, RuleSet } from './types';
import { useApp } from './state/appStore';
import { usePlayback } from './state/flightStore';
import { copyProject, useSession } from './state/sessionStore';
import { listProjects, deleteProject } from './projects/db';
import { newProject } from './projects/migrate';
import { TEMPLATES } from './templates';
import { cloud, useAccount, wasSignedIn } from './cloud/account';
import type { CloudLink } from './cloud/types';

/**
 * Addresses
 *   /            the front page, or the workshop once signed in
 *   /shared      designs other people shared with you
 *   /team/<id>   a team's designs
 *   /d/<id>      a design, also its public link
 *   /p/<id>      an old project from before accounts existed
 *   /new/<what>  a fresh start that has not been changed yet
 *   /join/<code> an invite
 */
const go = (path: string, replace = false) => { if (location.pathname + location.hash !== path) history[replace ? 'replaceState' : 'pushState'](null, '', path); };
export const linkTo = (path: string) => `${location.origin}${path}`;

/** Signed in, or about to be once Firebase has loaded. */
async function signedIn() {
  if (useAccount.getState().status === 'off' && !wasSignedIn()) return false;
  const api = await cloud().catch(() => null);
  if (!api) return false;
  await api.known;
  return useAccount.getState().status === 'in';
}

/**
 * Making, changing and copying designs needs an account. Signed out, the
 * sign-up window opens first and the same action carries on afterwards.
 */
export async function withAccount(run: () => void | Promise<void>, why?: string) {
  if (await signedIn()) await run();
  else useApp.getState().set({ front: { kind: 'signin', mode: 'up', why, then: run } });
}

function show(project: Project, path: string, how: { link?: CloudLink | null; readOnly?: boolean }, replace = false) {
  const app = useApp.getState();
  usePlayback.getState().reset();
  useSession.getState().open(project, how);
  app.setMode(app.flat ? 'schematic' : 'bench');
  app.select([]);
  app.set({ screen: 'workspace', tab: 'checks', flyTab: 'simulate', shell: 'xray', flipped: false, power: false, front: null });
  go(path, replace);
}

/** Open a project that is new here. A `fresh` one is only saved once it changes. */
export const openProject = (project: Project, { fresh = false, teamId = null as string | null, key = project.ruleSet as string, replace = false, then = () => {} } = {}) => withAccount(async () => {
  if (useSession.getState().project) await useSession.getState().close();
  const link = (await cloud()).startDraft(project, teamId);
  show(project, fresh ? `/new/${key}` : `/d/${project.id}`, { link }, replace);
  if (!fresh) await link.flush(true);
  then();
});
const shelfTeam = () => { const { shelf } = useApp.getState(), t = useAccount.getState().teams.find(x => x.id === shelf); const me = useAccount.getState().me; return t && me && t.roles[me.id] !== 'viewer' ? t.id : null; };
export const openTemplate = (id: string) => { const t = TEMPLATES.find(x => x.id === id); return t ? openProject(t.create(), { fresh: true, key: id, teamId: shelfTeam() }) : Promise.resolve(); };
export const openBlank = (ruleSet: RuleSet = 'arc2027') => openProject(newProject(undefined, ruleSet), { fresh: true, key: ruleSet, teamId: shelfTeam() });

export async function openDesign(id: string, replace = false) {
  const app = useApp.getState();
  if (useSession.getState().project) await useSession.getState().close();
  app.set({ screen: 'opening' });
  try {
    const { project, link, readOnly } = await (await cloud()).openShared(id);
    show(project, `/d/${id}`, { link, readOnly }, replace);
  } catch (e) {
    app.set({ screen: 'shut', shut: { id, offline: (e as { code?: string })?.code === 'unavailable' } });
    go(`/d/${id}`, replace);
  }
}

/** The design that was open got deleted, or its owner stopped sharing it. */
export async function leaveShut(id: string) {
  await useSession.getState().close();
  useApp.getState().set({ screen: 'shut', shut: { id, offline: false }, mission: null, palette: false, help: false, wiring: null, notes: false, front: null });
}

/** Move a project from before accounts existed into the account, then open it. */
const openOld = (p: Project) => withAccount(async () => {
  const api = await cloud();
  try { await api.createDesign(p); } catch (e) { useApp.getState().say(api.explain(e) ?? 'The project could not be moved to your account.'); return; }
  await deleteProject(p.id); await openDesign(p.id, true);
}, 'This project was saved in your browser. Create a free account to open it and keep it safe.');

/** Keep your own copy of what is open. */
export async function openCopy() {
  const { project } = useSession.getState();
  if (!project) return;
  await openProject(copyProject(project), { then: () => useApp.getState().say('This is your own copy, so you can change anything you like.') });
}

/** The home page, on one of its shelves. */
export function goTo(shelf: string, replace = false) {
  useApp.getState().set({ screen: 'home', shelf, mission: null, palette: false, help: false, wiring: null, notes: false });
  go(shelf === 'mine' ? '/' : shelf === 'shared' ? '/shared' : `/team/${shelf}`, replace);
}
export async function goHome() {
  await useSession.getState().close();
  goTo(useApp.getState().shelf);
}

export async function followAddress() {
  if (import.meta.env.DEV && location.hash === '#shots') return;
  const old = location.hash.match(/^#\/p\/(.+)$/)?.[1];
  if (old) history.replaceState(null, '', `/p/${old}`);
  const [, at = '', id = ''] = location.pathname.split('/'), open = useSession.getState();
  if ((at === 'p' || at === 'd') && open.project?.id === id) return;
  if (at === 'd' && id) { await openDesign(id, true); return; }
  if (at === 'new' && id) {
    const t = TEMPLATES.find(x => x.id === id);
    if (!await signedIn()) goTo('mine', true);
    await openProject(t ? t.create() : newProject(undefined, (['arc2027', 'sport', 'ground'] as const).find(r => r === id)), { fresh: true, key: id, replace: true });
    return;
  }
  if (open.project) await open.close();
  if (at === 'join' && id) { useApp.getState().set({ screen: 'join', joinCode: id }); void cloud(); return; }
  if (at === 'p' && id) {
    const found = (await listProjects().catch(() => [])).find(p => p.id === id);
    goTo('mine', true);
    if (found) await openOld(found); else useApp.getState().say('We could not find that project in this browser.');
    return;
  }
  goTo(at === 'shared' ? 'shared' : at === 'team' && id ? id : 'mine', true);
  if (wasSignedIn()) void cloud();
}
