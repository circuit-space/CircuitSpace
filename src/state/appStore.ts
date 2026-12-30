import { create } from 'zustand';
import { useMemo } from 'react';
import type { PinRef } from '../electrical/autowire';
import { solveCircuit, type Solution } from '../electrical/circuit';
import { CATALOG_BY_ID } from '../catalog';
import { isLook, schemeOf, themeOf, type Look } from '../theme';
import { useSession } from './sessionStore';

export type Mode = 'bench' | 'schematic' | 'rocket' | 'fly';
export type SideTab = 'part' | 'checks' | 'power' | 'wiring' | 'list';
export type FlyTab = 'simulate' | 'motors' | 'preflight' | 'log';
export type Shell = 'xray' | 'solid' | 'open';
export type FlightCamera = 'ground' | 'follow' | 'onboard';
export type CameraMove = 'home' | 'top' | 'focus';

/** What is up in front of everything else. */
export type Front =
  | { kind: 'signin'; mode?: 'in' | 'up'; why?: string; /** What to carry on with once signed in */ then?: () => void | Promise<void> }
  | { kind: 'account' }
  | { kind: 'share'; id: string }
  | { kind: 'team'; id?: string }
  | { kind: 'colors' }
  | { kind: 'privacy' }
  | { kind: 'rename'; name: string; run: (name: string) => void | Promise<void> }
  | { kind: 'ask'; title: string; text: string; yes: string; run: () => void | Promise<void> };

interface App {
  screen: 'home' | 'workspace' | 'join' | 'opening' | 'shut';
  /** Which shelf of the workshop is showing: `mine`, `shared` or a team */
  shelf: string;
  joinCode: string;
  /** The design that would not open, when the screen is `shut` */
  shut: { id: string; offline: boolean } | null;
  front: Front | null;
  /** The notes panel is open */
  notes: boolean;
  /** `auto` until someone picks a theme */
  look: Look | 'auto';
  scheme: string;
  /** Change colors. Kept in this browser, and by the caller in the account */
  paint: (to: { look?: string; scheme?: string }) => void;
  mode: Mode;
  theme: 'light' | 'dark';
  /** Set when the browser cannot run WebGL */
  flat: boolean;

  tab: SideTab;
  flyTab: FlyTab;
  /** Which floating panel is up on small screens */
  sheet: 'left' | 'right' | null;
  palette: boolean;
  help: boolean;
  toast: { id: number; text: string; action?: { label: string; run: () => void } } | null;

  selection: { parts: string[]; wires: string[] };
  hoverPart: string | null;
  hoverPin: PinRef | null;
  hoverWire: string | null;
  wiring: PinRef | null;
  /** Part being dragged out of the library */
  placing: string | null;
  dragging: string | null;
  flipped: boolean;
  camera: { move: CameraMove; n: number };

  power: boolean;
  open: ReadonlySet<string>;

  shell: Shell;
  flightCamera: FlightCamera;
  mission: string | null;

  set: (patch: Partial<App>) => void;
  setMode: (mode: Mode) => void;
  select: (parts: string[], wires?: string[], reveal?: boolean) => void;
  move: (move: CameraMove) => void;
  say: (text: string, action?: { label: string; run: () => void }) => void;
  setPower: (on: boolean) => void;
  toggle: (key: 'open', id: string, on?: boolean) => void;
}

const stored = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const keep = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* private mode */ } };
const startLook = (): Look | 'auto' => { const t = stored('cs-theme'); return t === 'light' ? 'white' : isLook(t) ? t : 'auto'; };
const startScheme = () => schemeOf(stored('cs-scheme') ?? '').id;

const EMPTY: ReadonlySet<string> = new Set();
let toastTimer = 0;

export const useApp = create<App>((set, get) => ({
  screen: 'home', shelf: 'mine', joinCode: '', shut: null, front: null, notes: false, look: startLook(), scheme: startScheme(), mode: 'bench', theme: themeOf(startLook()), flat: false,
  tab: 'checks', flyTab: 'simulate', sheet: null, palette: false, help: false, toast: null,
  selection: { parts: [], wires: [] }, hoverPart: null, hoverPin: null, hoverWire: null,
  wiring: null, placing: null, dragging: null, flipped: false, camera: { move: 'home', n: 0 },
  power: false, open: EMPTY,
  shell: 'xray', flightCamera: 'ground', mission: null,

  set,
  setMode: mode => set({ mode, wiring: null, placing: null, hoverPart: null, hoverPin: null, hoverWire: null, sheet: null, ...(mode !== 'bench' && { power: false }) }),
  select: (parts, wires = [], reveal = true) => set(s => ({
    selection: { parts, wires },
    tab: parts.length && reveal ? 'part' : wires.length && reveal ? 'wiring' : s.tab === 'part' ? 'checks' : s.tab,
  })),
  move: move => set(s => ({ camera: { move, n: s.camera.n + 1 } })),
  say: (text, action) => {
    window.clearTimeout(toastTimer);
    set({ toast: { id: Date.now(), text, action } });
    toastTimer = window.setTimeout(() => set({ toast: null }), action ? 6000 : 3200);
  },
  setPower: on => {
    // Flight switches start open, the way a rocket reaches the pad
    const parts = useSession.getState().project?.sheets[0].components ?? [];
    const switches = parts.filter(c => ['latching', 'pull-pin'].includes(CATALOG_BY_ID[c.definitionId]?.switchKind ?? '')).map(c => c.id);
    set({ power: on, open: on ? new Set(switches) : EMPTY, wiring: null });
  },
  toggle: (key, id, on) => {
    const next = new Set(get()[key]);
    if (on ?? !next.has(id)) next.add(id); else next.delete(id);
    set({ [key]: next } as Partial<App>);
  },
  paint: to => {
    if (isLook(to.look)) { keep('cs-theme', to.look); set({ look: to.look, theme: themeOf(to.look) }); }
    if (to.scheme) { const scheme = schemeOf(to.scheme).id; keep('cs-scheme', scheme); set({ scheme }); }
  },
}));

/** The circuit as it stands: everything off, or powered with the switches where you left them. */
export function useSolution(): Solution | null {
  const sheet = useSession(s => s.project?.sheets[0]);
  const power = useApp(s => s.power), open = useApp(s => s.open);
  return useMemo(() => (sheet && power ? solveCircuit(sheet, { open }) : null), [sheet, power, open]);
}
