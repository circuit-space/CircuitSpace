import type { CircuitSheet, ComponentInstance, FlightRecord, Project, Wire } from '../types';
import { migrateProject, SCHEMA_VERSION } from '../projects/migrate';

/**
 * A design is shared as many small values instead of one document, so two
 * people can work on it at once: moving U2 never undoes someone else's wire.
 * Keys look like `parts/<id>` or `rocket/ballastG`.
 */
export type Flat = Record<string, unknown>;
export interface Patch { set: Flat; drop: string[] }
/** Where each part, wire and flight sits in its list. Lists have no order of their own once shared. */
export type Order = Record<string, number>;

const LISTS = ['parts', 'wires', 'flights'] as const;
const GROUPS = ['settings', 'rocket', 'site', 'checklist'] as const;
const TOP = ['name', 'ruleSet'] as const;
const PLAIN = ['description', 'author', 'createdAt', 'sheetId', 'sheetName', 'extra'] as const;
type List = (typeof LISTS)[number];
const isList = (k: string): k is List => (LISTS as readonly string[]).includes(k);

export const emptyPatch = (p: Patch) => !p.drop.length && !Object.keys(p.set).length;
const split = (key: string): [string, string] => { const i = key.indexOf('/'); return i < 0 ? [key, ''] : [key.slice(0, i), key.slice(i + 1)]; };

/** The same value always gives the same text, whatever order its fields arrive in. */
export function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${JSON.stringify(k)}:${stable(x)}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}
const same = (a: unknown, b: unknown) => a === b || stable(a) === stable(b);

/** Firestore cannot hold `undefined`, and a value read back has to equal the one written. */
const clean = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

type SharedWire = Pick<Wire, 'pinA' | 'pinB'> & Partial<Pick<Wire, 'netId' | 'segments'>>;
const packPart = ({ id: _, ...c }: ComponentInstance) => c;
const packWire = (w: Wire): SharedWire => ({ pinA: w.pinA, pinB: w.pinB, ...(w.netId !== w.id && { netId: w.netId }), ...(w.segments?.length && { segments: w.segments }) });
const packFlight = ({ id: _, ...f }: FlightRecord) => f;
const openPart = (id: string, v: unknown) => ({ ...(v as Omit<ComponentInstance, 'id'>), id });
const openWire = (id: string, v: unknown): Wire => ({ id, netId: id, segments: [], ...(v as SharedWire) });
const openFlight = (id: string, v: unknown) => ({ ...(v as Omit<FlightRecord, 'id'>), id });

// Unchanged parts keep their identity between edits, so most of a flatten is a lookup
const packed = new WeakMap<object, unknown>();
const pack = <T extends object>(x: T, how: (x: T) => object) => { let v = packed.get(x); if (!v) { v = clean(how(x)); packed.set(x, v); } return v; };

export function flatten(p: Project): Flat {
  const sheet = p.sheets[0], out: Flat = { name: p.name, ruleSet: p.ruleSet, description: p.description, author: p.author, createdAt: p.createdAt, sheetId: sheet.id, sheetName: sheet.name };
  if (sheet.netLabels?.length || sheet.junctions?.length || p.sheets.length > 1) out.extra = JSON.stringify({ netLabels: sheet.netLabels, junctions: sheet.junctions, more: p.sheets.slice(1) });
  for (const c of sheet.components) out[`parts/${c.id}`] = pack(c, packPart);
  for (const w of sheet.wires) out[`wires/${w.id}`] = pack(w, packWire);
  for (const f of p.flights) out[`flights/${f.id}`] = pack(f, packFlight);
  for (const g of GROUPS) for (const [k, v] of Object.entries(p[g])) if (v !== undefined) out[`${g}/${k}`] = v;
  return out;
}

export function diff(from: Flat, to: Flat): Patch {
  const set: Flat = {}, drop: string[] = [];
  for (const k of Object.keys(to)) if (!(k in from) || !same(from[k], to[k])) set[k] = to[k];
  for (const k of Object.keys(from)) if (!(k in to)) drop.push(k);
  return { set, drop };
}

export function patchFlat(flat: Flat, patch: Patch): Flat {
  const out = { ...flat, ...patch.set };
  for (const k of patch.drop) delete out[k];
  return out;
}

/** What is left of `patch` once `mine` has had its say. */
export function without(patch: Patch, mine: Patch): Patch {
  const held = new Set([...Object.keys(mine.set), ...mine.drop]);
  return { set: Object.fromEntries(Object.entries(patch.set).filter(([k]) => !held.has(k))), drop: patch.drop.filter(k => !held.has(k)) };
}

function mergeList<T extends { id: string }>(list: T[], name: List, patch: Patch, open: (id: string, v: unknown) => T, order: Order): T[] {
  const set = new Map(Object.entries(patch.set).filter(([k]) => k.startsWith(`${name}/`)).map(([k, v]) => [split(k)[1], v]));
  const drop = new Set(patch.drop.filter(k => k.startsWith(`${name}/`)).map(k => split(k)[1]));
  if (!set.size && !drop.size) return list;
  const kept = list.filter(x => !drop.has(x.id)).map(x => { if (!set.has(x.id)) return x; const v = set.get(x.id); set.delete(x.id); return open(x.id, v); });
  const added = [...set].map(([id, v]) => open(id, v)).sort((a, b) => (order[`${name}/${a.id}`] ?? Infinity) - (order[`${name}/${b.id}`] ?? Infinity) || (a.id < b.id ? -1 : 1));
  return [...kept, ...added];
}

/** Lay someone else's change over a project, touching nothing else in it. */
export function applyPatch(p: Project, patch: Patch, order: Order = {}): Project {
  if (emptyPatch(patch)) return p;
  const sheet = p.sheets[0], next: Project = { ...p };
  const components = mergeList(sheet.components, 'parts', patch, openPart, order).filter(c => c.definitionId);
  let wires = mergeList(sheet.wires, 'wires', patch, openWire, order);
  // A wire can arrive after someone removed the part it ends on
  const here = new Set(components.map(c => c.id));
  if (wires.some(w => !here.has(w.pinA?.componentId ?? '') || !here.has(w.pinB?.componentId ?? ''))) wires = wires.filter(w => here.has(w.pinA?.componentId ?? '') && here.has(w.pinB?.componentId ?? ''));
  const first: CircuitSheet = { ...sheet, components, wires };
  let more = p.sheets.slice(1);
  next.flights = mergeList(p.flights, 'flights', patch, openFlight, order);
  for (const g of GROUPS) {
    const set = Object.entries(patch.set).filter(([k]) => k.startsWith(`${g}/`)), drop = patch.drop.filter(k => k.startsWith(`${g}/`));
    if (!set.length && !drop.length) continue;
    const group: Record<string, unknown> = { ...p[g] };
    for (const [k, v] of set) group[split(k)[1]] = v;
    for (const k of drop) delete group[split(k)[1]];
    Object.assign(next, { [g]: group });
  }
  for (const k of [...TOP, 'description', 'author', 'createdAt']) if (k in patch.set) Object.assign(next, { [k]: patch.set[k] });
  if ('sheetId' in patch.set) first.id = String(patch.set.sheetId);
  if ('sheetName' in patch.set) first.name = String(patch.set.sheetName);
  if ('extra' in patch.set) try { const x = JSON.parse(String(patch.set.extra)); first.netLabels = x.netLabels ?? []; first.junctions = x.junctions ?? []; more = x.more ?? []; } catch { /* keep what we have */ }
  next.sheets = [first, ...more];
  return next;
}

// ── As stored ──

export type Content = Record<string, unknown>;
/** Path of a key inside the stored design. */
export const pathOf = (key: string): string[] => { const [group, id] = split(key); return id ? ['content', group, id] : (TOP as readonly string[]).includes(key) ? [key] : ['content', key]; };
/** Lists carry their position with them. */
export const valueOf = (key: string, v: unknown, order: Order): unknown => (isList(split(key)[0]) ? { ...(v as object), o: order[key] ?? 0 } : v);

/** Give everything new in a list a place after what is already there. */
export function extendOrder(order: Order, keys: string[]): Order {
  const fresh = keys.filter(k => isList(split(k)[0]) && !(k in order));
  if (!fresh.length) return order;
  let last = Object.values(order).reduce((a, b) => Math.max(a, b), 0);
  return { ...order, ...Object.fromEntries(fresh.map(k => [k, ++last])) };
}

export function toContent(flat: Flat, order: Order): Content {
  const out: Content = { v: SCHEMA_VERSION };
  for (const [key, v] of Object.entries(flat)) {
    if ((TOP as readonly string[]).includes(key)) continue;
    const [group, id] = split(key);
    if (id) ((out[group] ??= {}) as Record<string, unknown>)[id] = valueOf(key, v, order);
    else out[key] = v;
  }
  return out;
}

export function fromContent(name: unknown, ruleSet: unknown, content: Content | undefined): { flat: Flat; order: Order } {
  const flat: Flat = {}, order: Order = {};
  if (typeof name === 'string') flat.name = name;
  if (typeof ruleSet === 'string') flat.ruleSet = ruleSet;
  for (const k of PLAIN) if (content && content[k] !== undefined) flat[k] = content[k];
  for (const g of [...LISTS, ...GROUPS]) {
    for (const [id, v] of Object.entries((content?.[g] ?? {}) as Record<string, unknown>)) {
      const key = `${g}/${id}`;
      if (!isList(g)) { flat[key] = v; continue; }
      const { o, ...rest } = v as { o?: number };
      if (g === 'parts' && !(rest as { definitionId?: string }).definitionId) continue;
      flat[key] = rest; order[key] = typeof o === 'number' ? o : 0;
    }
  }
  return { flat, order };
}

export function projectFrom(id: string, flat: Flat, order: Order, modifiedAt: string): Project {
  const blank = { id, name: 'Untitled design', modifiedAt, schemaVersion: SCHEMA_VERSION, flights: [], checklist: {}, sheets: [{ id: `${id}-sheet`, name: 'Main', components: [], wires: [], netLabels: [], junctions: [] }], settings: {}, rocket: {}, site: {} } as unknown as Project;
  return migrateProject({ ...applyPatch(blank, { set: flat, drop: [] }, order), id, modifiedAt });
}
