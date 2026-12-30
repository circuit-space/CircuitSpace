import { copyName } from '../projects/copyName';
import { create } from 'zustand';
import type { BenchPlacement, CircuitSheet, ComponentInstance, FixAction, Project } from '../types';
import { runChecks, type CheckReport } from '../validation/rules';
import { addPart, applyFix, removeParts } from '../validation/fixes';
import { autoLayoutSchematic, autoPlace } from '../electrical/layout';
import { makeWire, type PinRef } from '../electrical/autowire';
import { boardOf } from '../rocket/config';
import { CATALOG_BY_ID } from '../catalog';
import { applyPatch, type Order, type Patch } from '../cloud/patch';
import type { CloudLink } from '../cloud/types';
import { generateId, generateRefDes } from '../utils/id';

const HISTORY = 100;

interface Session {
  project: Project | null;
  report: CheckReport | null;
  past: Project[];
  future: Project[];
  saved: 'saved' | 'saving' | 'failed' | 'offline';
  /** The copy in the account that this project follows */
  link: CloudLink | null;
  /** Opened to look at, not to change */
  readOnly: boolean;
  /** Called when someone tries to change a design they may only look at */
  refuse: () => void;

  open: (project: Project, how?: { link?: CloudLink | null; readOnly?: boolean }) => void;
  /** Lay a teammate's change over the project and its undo history, so undo only takes back your own work */
  receive: (patch: Patch, order: Order) => void;
  close: () => Promise<void>;
  /**
   * Change the project. Edits that share a `merge` key (a drag, a slider)
   * collapse into one undo step until `settle` is called.
   */
  edit: (change: (p: Project) => Project, merge?: string) => void;
  settle: () => void;
  undo: () => void;
  redo: () => void;

  addPart: (definitionId: string, bench?: BenchPlacement, wire?: boolean) => string;
  removeParts: (ids: string[]) => void;
  duplicate: (ids: string[]) => string[];
  place: (id: string, bench: BenchPlacement, merge?: string) => void;
  moveSchematic: (moves: Record<string, { x: number; y: number }>, merge?: string) => void;
  patchPart: (id: string, patch: Partial<ComponentInstance>) => void;
  setProp: (id: string, key: string, value: string | number | boolean) => void;
  connect: (a: PinRef, b: PinRef) => boolean;
  removeWires: (ids: string[]) => void;
  fix: (action: FixAction) => void;
  arrange: () => void;
  setThumb: (thumb: string) => void;
  tidySchematic: () => void;
}

const sheetOf = (p: Project) => p.sheets[0];
const withSheet = (p: Project, change: (s: CircuitSheet) => CircuitSheet): Project => ({ ...p, sheets: [change(p.sheets[0]), ...p.sheets.slice(1)] });

let mergeKey: string | null = null;
let checkTimer = 0;

export const useSession = create<Session>((set, get) => {
  const recheck = () => {
    window.clearTimeout(checkTimer);
    checkTimer = window.setTimeout(() => {
      const { project } = get();
      if (project) set({ report: runChecks(project) });
    }, 50);
  };

  const save = () => get().link?.changed();

  const travel = (from: 'past' | 'future') => {
    const s = get();
    const stack = s[from];
    if (!s.project || !stack.length || s.readOnly) return;
    mergeKey = null;
    const project = stack[stack.length - 1];
    set(from === 'past'
      ? { project, past: stack.slice(0, -1), future: [...s.future, s.project] }
      : { project, future: stack.slice(0, -1), past: [...s.past, s.project] });
    recheck(); save();
  };

  if (typeof window !== 'undefined') {
    // Never lose the last edit when the tab is closed or put away
    window.addEventListener('pagehide', () => void get().link?.flush());
    document.addEventListener('visibilitychange', () => { if (document.hidden) void get().link?.flush(); });
  }

  return {
    project: null, report: null, past: [], future: [], saved: 'saved', link: null, readOnly: false, refuse: () => undefined,

    open: (project, { link = null, readOnly = false } = {}) => {
      mergeKey = null;
      set({ project, report: runChecks(project), past: [], future: [], saved: 'saved', link, readOnly });
    },
    receive: (patch, order) => {
      const s = get();
      if (!s.project) return;
      const lay = (p: Project) => applyPatch(p, patch, order);
      set({ project: lay(s.project), past: s.past.map(lay), future: s.future.map(lay) });
      recheck();
    },
    close: async () => {
      const { link } = get();
      if (link) { await link.flush(); link.close(); }
      set({ project: null, report: null, past: [], future: [], link: null, readOnly: false });
    },

    edit: (change, merge) => {
      const { project, past, readOnly } = get();
      if (!project) return;
      const next = change(project);
      if (next === project) return;
      if (readOnly) { get().refuse(); return; }
      const joins = !!merge && merge === mergeKey;
      mergeKey = merge ?? null;
      set({ project: { ...next, modifiedAt: new Date().toISOString() }, future: [], past: joins ? past : [...past.slice(1 - HISTORY), project] });
      recheck(); save();
    },
    settle: () => { mergeKey = null; },
    undo: () => travel('past'),
    redo: () => travel('future'),

    addPart: (definitionId, bench, wire = true) => {
      let id = '';
      get().edit(p => { const r = addPart(p, definitionId, bench, wire); id = r.id; return r.project; });
      return id;
    },
    removeParts: ids => { if (ids.length) get().edit(p => removeParts(p, ids)); },
    duplicate: ids => {
      const made: string[] = [];
      get().edit(p => {
        let next = p;
        for (const id of ids) {
          const from = sheetOf(next).components.find(c => c.id === id);
          if (!from) continue;
          const r = addPart(next, from.definitionId, undefined, false);
          made.push(r.id);
          next = withSheet(r.project, s => ({
            ...s, components: s.components.map(c => (c.id === r.id ? { ...c, properties: { ...from.properties }, x: from.x + 30, y: from.y + 30, rotation: from.rotation } : c)),
          }));
        }
        return next;
      });
      return made;
    },
    place: (id, bench, merge) => get().edit(p => withSheet(p, s => ({ ...s, components: s.components.map(c => (c.id === id ? { ...c, bench } : c)) })), merge),
    moveSchematic: (moves, merge) => get().edit(p => withSheet(p, s => ({ ...s, components: s.components.map(c => (moves[c.id] ? { ...c, ...moves[c.id] } : c)) })), merge),
    patchPart: (id, patch) => get().edit(p => withSheet(p, s => ({ ...s, components: s.components.map(c => (c.id === id ? { ...c, ...patch } : c)) }))),
    setProp: (id, key, value) => get().edit(p => withSheet(p, s => ({
      ...s, components: s.components.map(c => (c.id === id ? { ...c, properties: { ...c.properties, [key]: value } } : c)),
    })), `prop:${id}:${key}`),
    connect: (a, b) => {
      const { project } = get();
      if (!project || (a.componentId === b.componentId && a.pinId === b.pinId)) return false;
      const same = (x?: PinRef, y?: PinRef) => x?.componentId === y?.componentId && x?.pinId === y?.pinId;
      if (sheetOf(project).wires.some(w => (same(w.pinA, a) && same(w.pinB, b)) || (same(w.pinA, b) && same(w.pinB, a)))) return false;
      get().edit(p => withSheet(p, s => ({ ...s, wires: [...s.wires, makeWire(a, b)] })));
      return true;
    },
    removeWires: ids => { if (ids.length) get().edit(p => withSheet(p, s => ({ ...s, wires: s.wires.filter(w => !ids.includes(w.id)) }))); },
    fix: action => get().edit(p => applyFix(p, action)),
    setThumb: thumb => {
      const { project, link, readOnly } = get();
      if (!project || readOnly || project.thumb === thumb) return;
      set({ project: { ...project, thumb } });
      link?.thumb(thumb);
    },
    arrange: () => get().edit(p => withSheet(p, s => autoPlace(s, boardOf(p)))),
    tidySchematic: () => get().edit(p => withSheet(p, autoLayoutSchematic)),
  };
});

/** A fresh copy of a project under a new id, for duplicating and importing. */
export function copyProject(p: Project, name = copyName(p.name, [])): Project {
  const now = new Date().toISOString();
  return { ...structuredClone(p), id: generateId(), name, createdAt: now, modifiedAt: now };
}

export const nextRef = (sheet: CircuitSheet, definitionId: string) =>
  generateRefDes(CATALOG_BY_ID[definitionId].refPrefix, sheet.components.map(c => c.refDes));
