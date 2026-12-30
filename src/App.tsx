import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { PanelLeft, PanelRight, X } from 'lucide-react';
import './App.css';
import { useApp, type Mode } from './state/appStore';
import { usePlayback } from './state/flightStore';
import { useSession } from './state/sessionStore';
import { followAddress } from './nav';
import { TEMPLATES } from './templates';
import { CATALOG_BY_ID } from './catalog';
import Dashboard from './components/Dashboard';
import TopBar from './components/TopBar';
import LeftSidebar from './components/LeftSidebar';
import Inspector, { rotate } from './components/Inspector';
import StatusBar from './components/StatusBar';
import BottomPanel from './components/BottomPanel';
import HoverTip from './components/Toolbar';
import CommandPalette from './components/CommandPalette';
import HelpModal from './components/HelpModal';
import { Coach, MissionPicker } from './components/Missions';
import Notes from './components/Notes';
import { PeopleDialogs, Waiting } from './components/People';
import { JoinPage, ShutPage, SharingDialogs } from './components/Sharing';
import { cloud, useAccount } from './cloud/account';
import { openCopy } from './nav';
import { lookOf, themeOf } from './theme';
import { benchThumb } from './export';
import { useGhost } from './components/motion';
import SchematicCanvas from './editor/SchematicCanvas';

// Circuit board textures print text, so the fonts have to be there first
const Stage = lazy(() => document.fonts.load('600 20px "Archivo Variable"').catch(() => null).then(() => import('./scene/Stage')));
const Shots = import.meta.env.DEV ? lazy(() => import('./scene/Shots')) : null;

const canRender3d = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') ?? c.getContext('webgl')); } catch { return false; } };

/** If the graphics driver gives up, keep the project usable in the schematic. */
class StageGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { useApp.getState().set({ flat: true }); useApp.getState().setMode('schematic'); useApp.getState().say('The 3D view stopped working, so we opened the schematic instead.'); }
  render() { return this.state.failed ? null : this.props.children; }
}

function Flat() {
  return <div className="view" style={{ display: 'grid', placeItems: 'center' }}><div className="empty" style={{ maxWidth: 320 }}><p>Your browser does not support 3D graphics. You can still edit the circuit in the schematic, and the checks and simulation will work as usual.</p><button className="btn" onClick={() => useApp.getState().setMode('schematic')}>Open schematic</button></div></div>;
}

function Toast() {
  const toast = useApp(s => s.toast);
  return toast ? <Message key={toast.id} toast={toast} /> : null;
}
function Message({ toast }: { toast: NonNullable<ReturnType<typeof useApp.getState>['toast']> }) {
  const ref = useRef<HTMLDivElement>(null);
  useGhost(ref);
  return <div ref={ref} className="toast" role="status"><p>{toast.text}</p>{toast.action ? <button className="btn small" onClick={() => { toast.action!.run(); useApp.setState({ toast: null }); }}>{toast.action.label}</button> : <span />}</div>;
}

/** For people who opened a design they can only view. */
function Looking() {
  const name = useSession(s => s.project!.name), credit = useAccount(s => s.open?.credit);
  return <section className="looking" aria-label="About this design"><h2>{name}</h2><p>{credit ? `This design was made by ${credit}. ` : ''}You can explore it, turn on the power and run a flight. Make a copy if you would like to edit it.</p><button className="btn primary small" onClick={() => void openCopy()}>Make a copy</button></section>;
}

function View3D() {
  const [drawn, setDrawn] = useState(false), onDrawn = useCallback(() => setDrawn(true), []);
  return <div className="view">{!drawn && <Waiting text="Loading the 3D view" />}<StageGuard><Suspense fallback={null}><Stage onDrawn={onDrawn} /></Suspense></StageGuard></div>;
}

function Workspace() {
  const mode = useApp(s => s.mode), flat = useApp(s => s.flat), sheet = useApp(s => s.sheet), theme = useApp(s => s.theme), mission = useApp(s => s.mission);
  const set = useApp(s => s.set), LEFT = { bench: 'Parts', schematic: 'Parts', rocket: 'Airframe', fly: 'Setup' }[mode], RIGHT = { bench: 'Details', schematic: 'Details', rocket: 'Summary', fly: 'Results' }[mode];
  const readOnly = useSession(s => s.readOnly), notes = useApp(s => s.notes) && mode !== 'rocket' && mode !== 'fly';
  // Keep a picture of the bench for the project list, once things settle
  const parts = useSession(s => s.project?.sheets);
  useEffect(() => {
    if (mode !== 'bench' || flat) return;
    let t = 0, tries = 0;
    const take = () => {
      const pic = useApp.getState().power ? null : benchThumb();
      if (pic) useSession.getState().setThumb(pic); else if (++tries < 6) t = window.setTimeout(take, 1500);
    };
    t = window.setTimeout(take, 2600);
    return () => window.clearTimeout(t);
  }, [mode, flat, parts]);
  return (
    <div className="app">
      <TopBar />
      <div className="space sided">
        {mode === 'schematic' ? <SchematicCanvas /> : flat ? <Flat /> : <View3D />}
        <div className="fade" key={`${mode === 'fly'}${mode === 'schematic'}${theme}`} />
        {readOnly ? <Looking /> : <LeftSidebar key={`l${mode === 'schematic' ? 'bench' : mode}`} />}
        {notes ? <Notes /> : <Inspector />}
        {mission && mission !== 'pick' && <Coach />}
        <StatusBar />
        {mode === 'fly' && <BottomPanel />}
        <nav className="mobile-tabs" aria-label="Panels">
          {!readOnly && <button className={`btn${sheet === 'left' ? ' primary' : ''}`} aria-expanded={sheet === 'left'} onClick={() => set({ sheet: sheet === 'left' ? null : 'left' })}>{sheet === 'left' ? <X /> : <PanelLeft />}{LEFT}</button>}
          <button className={`btn${sheet === 'right' ? ' primary' : ''}`} aria-expanded={sheet === 'right'} onClick={() => set({ sheet: sheet === 'right' ? null : 'right' })}>{sheet === 'right' ? <X /> : <PanelRight />}{notes ? 'Notes' : RIGHT}</button>
        </nav>
      </div>
      <HoverTip />
    </div>
  );
}

function shortcuts(e: KeyboardEvent) {
  const app = useApp.getState(), S = useSession.getState();
  if (app.screen !== 'workspace' || !S.project) return;
  const mod = e.metaKey || e.ctrlKey, key = e.key.toLowerCase();
  if (mod && key === 'k') { e.preventDefault(); app.set({ palette: !app.palette }); return; }
  if (app.palette || app.help || app.mission === 'pick' || app.front) return;
  const el = e.target as HTMLElement, typing = el.closest('input:not([type=range]):not([type=checkbox]),textarea,select,[contenteditable]');
  if (typing) { if (e.key === 'Escape') el.blur(); return; }
  if (mod && key === 'z') { e.preventDefault(); if (e.shiftKey) S.redo(); else S.undo(); return; }
  if (mod && key === 'y') { e.preventDefault(); S.redo(); return; }
  const picked = app.selection.parts, edits = app.mode === 'bench' || app.mode === 'schematic';
  if (mod && key === 'd' && edits) { e.preventDefault(); if (picked.length) app.select(S.duplicate(picked)); return; }
  if (mod && key === 'a' && edits) { e.preventDefault(); app.select(S.project.sheets[0].components.map(c => c.id)); return; }
  if (mod || e.altKey) return;
  const flies = S.project.ruleSet !== 'ground', modes: Mode[] = flies ? ['bench', 'schematic', 'rocket', 'fly'] : ['bench', 'schematic'];
  if (/^[1-4]$/.test(key) && modes[Number(key) - 1]) { app.setMode(modes[Number(key) - 1]); return; }
  switch (key) {
    case 'escape': if (app.placing || app.wiring) app.set({ placing: null, wiring: null }); else if (app.sheet) app.set({ sheet: null }); else app.select([]); break;
    case 'delete': case 'backspace':
      if (!edits || (!picked.length && !app.selection.wires.length)) return;
      e.preventDefault();
      if (picked.length) { const names = picked.map(id => S.project!.sheets[0].components.find(c => c.id === id)).map(c => CATALOG_BY_ID[c?.definitionId ?? '']?.name); S.removeParts(picked); app.say(picked.length === 1 ? `Removed ${names[0] ?? 'part'}` : `Removed ${picked.length} parts`, { label: 'Undo', run: S.undo }); }
      else S.removeWires(app.selection.wires);
      app.select([]);
      break;
    case 'r': if (edits) rotate(picked); break;
    case 'f': if (edits && picked.length) app.move('focus'); break;
    case 'h': app.move('home'); break;
    case 't': if (app.mode === 'bench') app.move('top'); break;
    case 'b': if (app.mode === 'bench' && flies) app.set({ flipped: !app.flipped }); break;
    case 'p': if (app.mode === 'bench') app.setPower(!app.power); break;
    case '?': app.set({ help: true }); break;
    case ' ': if (app.mode === 'fly' && el.tagName !== 'BUTTON') { e.preventDefault(); const f = S.report?.flight, p = usePlayback.getState(); if (f && p.t >= f.durationS - 0.02) p.start(); else p.toggle(); } break;
  }
}

export default function App() {
  const screen = useApp(s => s.screen), theme = useApp(s => s.theme), palette = useApp(s => s.palette), help = useApp(s => s.help), mission = useApp(s => s.mission), project = useSession(s => s.project), mode = useApp(s => s.mode);
  const look = useApp(s => s.look), scheme = useApp(s => s.scheme), front = useApp(s => s.front);
  useEffect(() => {
    Object.assign(document.documentElement.dataset, { theme, look: lookOf(look), scheme });
    document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue(screen === 'join' || screen === 'shut' ? '--mat' : screen === 'workspace' ? '--surface' : '--bg').trim()));
  }, [theme, look, scheme, screen]);
  useEffect(() => {
    const device = matchMedia('(prefers-color-scheme: dark)'), follow = () => { if (useApp.getState().look === 'auto') useApp.setState({ theme: themeOf('auto') }); };
    device.addEventListener('change', follow);
    useSession.setState({ refuse: () => useApp.getState().say('Make a copy to edit this design.', { label: 'Make a copy', run: () => void openCopy() }) });
    return () => device.removeEventListener('change', follow);
  }, []);
  useEffect(() => { document.title = screen === 'workspace' && project ? `${project.name} | CircuitSpace` : 'CircuitSpace | Design and test model rocket electronics in 3D'; }, [screen, project?.name]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!canRender3d()) useApp.setState({ flat: true });
    void followAddress();
    const go = () => void followAddress(), settle = () => useSession.getState().settle();
    window.addEventListener('popstate', go); window.addEventListener('hashchange', go); window.addEventListener('keydown', shortcuts); window.addEventListener('pointerup', settle); window.addEventListener('focusout', settle);
    if (import.meta.env.DEV) Object.assign(window, { app: useApp, session: useSession, playback: usePlayback, templates: TEMPLATES, account: useAccount, cloud });
    return () => { window.removeEventListener('popstate', go); window.removeEventListener('hashchange', go); window.removeEventListener('keydown', shortcuts); window.removeEventListener('pointerup', settle); window.removeEventListener('focusout', settle); };
  }, []);
  // A new flight setup starts from the pad again
  const flight = useSession(s => s.report?.flight);
  useEffect(() => { if (mode === 'fly' && flight && usePlayback.getState().t > flight.durationS) usePlayback.getState().reset(); }, [flight, mode]);

  if (Shots && location.hash === '#shots') return <Suspense fallback={null}><Shots /></Suspense>;
  return (
    <>
      {screen === 'workspace' && project ? <Workspace /> : screen === 'join' ? <JoinPage /> : screen === 'shut' ? <ShutPage /> : screen === 'opening' ? <Waiting text="Loading the design" /> : <Dashboard />}
      {palette && project && <CommandPalette />}
      {help && <HelpModal />}
      {mission === 'pick' && <MissionPicker />}
      {front && <><PeopleDialogs f={front} /><SharingDialogs f={front} /></>}
      <Toast />
    </>
  );
}
