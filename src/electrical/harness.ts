import type { CircuitSheet, ComponentInstance, Wire } from '../types';
import { CATALOG_BY_ID } from '../catalog';
import { bodyOf, pinLocals } from '../catalog/bodies';
import { onSled, type SledSize } from './layout';
import { makeWire, wireRole, type PinRef, type WireRole } from './autowire';

/**
 * Where wires run in space, in millimetres. The 3D view draws these runs and
 * the wiring list measures them, so the cut lengths match what you see.
 *
 * Board frame: x along the sled, y up from its middle, z across.
 * World frame: the same axes with y measured from the mat.
 */
export type V3 = [number, number, number];

/** Height of the board's centre above the mat. */
export const boardHeight = (board: SledSize) => (board.panel ? 10 : 34);

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Which way a wire leaves a pin, on the part itself. */
function pinNormal(definitionId: string, pinId: string): V3 {
  const at = pinLocals(definitionId)[pinId], b = bodyOf(definitionId);
  if (!at) return [0, 1, 0];
  const terminal = b.bits?.some(t => t.t === 'term' && t.pins.includes(pinId));
  if (terminal || Math.abs(at[0]) >= b.w / 2 - 0.6) return [Math.sign(at[0]) || 1, 0, 0];
  if (b.kind !== 'pcb' && at[1] < 6.5 && Math.abs(at[2]) >= b.d / 2 - 0.6) return [0, 0, Math.sign(at[2]) || 1];
  return [0, 1, 0];
}

export function partIsOnBoard(c: ComponentInstance, board: SledSize) {
  return !!c.bench && onSled(c.bench, board);
}

/** Turn a point on a part into the frame the part lives in. */
export function placePoint(c: ComponentInstance, board: SledSize, p: V3, direction = false): V3 {
  const b = c.bench ?? { u: 0, v: 0, rot: 0, side: 1 };
  const a = (-b.rot * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  let x = p[0] * cos + p[2] * sin, y = p[1], z = -p[0] * sin + p[2] * cos;
  const on = partIsOnBoard(c, board);
  if (on && b.side === -1) { y = -y; z = -z; }
  if (direction) return [x, y, z];
  x += b.u; z += b.v;
  if (on) y += (b.side * board.thickness) / 2;
  return [x, y, z];
}

export interface PinSpot { p: V3; n: V3; onBoard: boolean; side: 1 | -1 }
export function pinSpot(c: ComponentInstance, pinId: string, board: SledSize): PinSpot | null {
  const local = pinLocals(c.definitionId)[pinId];
  if (!local) return null;
  return {
    p: placePoint(c, board, local), n: placePoint(c, board, pinNormal(c.definitionId, pinId), true),
    onBoard: partIsOnBoard(c, board), side: c.bench?.side ?? 1,
  };
}

export const boardToWorld = (p: V3, board: SledSize, flipped: boolean): V3 =>
  flipped ? [p[0], boardHeight(board) - p[1], -p[2]] : [p[0], boardHeight(board) + p[1], p[2]];

const bezier = (a: V3, b: V3, c: V3, d: V3, n: number): V3[] => Array.from({ length: n + 1 }, (_, i) => {
  const t = i / n, s = 1 - t, k = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
  return [0, 1, 2].map(j => a[j] * k[0] + b[j] * k[1] + c[j] * k[2] + d[j] * k[3]) as V3;
});

function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0) / 4294967296; }

/** A gentle arc between two pins. */
export function arc(a: PinSpot, b: PinSpot, seed = 0.5, ceiling = Infinity): V3[] {
  const d = dist(a.p, b.p);
  const up = a.side === -1 && a.onBoard ? -1 : 1;
  // No two wires rise to quite the same height, so they pass over each other instead of through
  const lift = Math.min(ceiling, (6 + Math.min(20, d * 0.3)) * (0.82 + seed * 0.5)) * 1.18;
  const lean = (seed - 0.5) * Math.min(9, d * 0.2);
  const reach = (s: PinSpot, side: number): V3 => {
    const flat = Math.abs(s.n[1]) < 0.5;
    const q = add(s.p, s.n, flat ? Math.min(12, 4 + d * 0.16) : lift);
    return [q[0] + lean * side * 0.4, flat ? q[1] + up * lift * 0.72 : q[1], q[2] + lean];
  };
  return bezier(a.p, reach(a, 1), reach(b, -1), b.p, 26);
}

/** From one face of the sled to the other, around the nearer long edge. */
function aroundEdge(a: PinSpot, b: PinSpot, board: SledSize, seed: number): V3[] {
  const edge = board.width / 2 + 2.6, s = a.p[2] + b.p[2] >= 0 ? 1 : -1;
  const x = a.p[0] + (b.p[0] - a.p[0]) * (0.35 + seed * 0.3);
  const knots: V3[] = [a.p, add(a.p, a.n, 5), [x, Math.sign(a.p[1]) * 5, s * (edge - 3)], [x, 0, s * edge], [x, Math.sign(b.p[1]) * 5, s * (edge - 3)], add(b.p, b.n, 5), b.p];
  const out: V3[] = [];
  for (let i = 0; i < knots.length - 1; i++) {
    const p0 = knots[Math.max(0, i - 1)], p1 = knots[i], p2 = knots[i + 1], p3 = knots[Math.min(knots.length - 1, i + 2)];
    for (let k = 0; k < 6; k++) {
      const t = k / 6, t2 = t * t, t3 = t2 * t;
      out.push([0, 1, 2].map(j => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t3)) as V3);
    }
  }
  out.push(b.p);
  return out;
}

export interface Run { wire: Wire; role: WireRole; points: V3[]; lengthMm: number; frame: 'board' | 'world'; from: PinRef; to: PinRef }

export function wireRun(sheet: CircuitSheet, wire: Wire, board: SledSize, flipped = false): Run | null {
  if (!wire.pinA || !wire.pinB) return null;
  const ca = sheet.components.find(c => c.id === wire.pinA!.componentId), cb = sheet.components.find(c => c.id === wire.pinB!.componentId);
  const a = ca && pinSpot(ca, wire.pinA.pinId, board), b = cb && pinSpot(cb, wire.pinB.pinId, board);
  if (!a || !b) return null;
  // Named after its pins, so the same circuit always gets the same wire shapes and cut lengths
  const label = (r?: PinRef) => (r ? `${sheet.components.find(c => c.id === r.componentId)?.refDes ?? r.componentId}:${r.pinId}` : wire.id), seed = hash(`${label(wire.pinA)}>${label(wire.pinB)}`);
  let points: V3[], frame: Run['frame'] = 'board';
  if (a.onBoard && b.onBoard) {
    if (a.side !== b.side) points = aroundEdge(a, b, board, seed);
    else {
      // Stay under the tube wall
      const R = board.panel ? 60 : (board.width + 5) / 2;
      const room = Math.sqrt(Math.max(0, R * R - ((Math.abs(a.p[2]) + Math.abs(b.p[2])) / 2) ** 2)) - 6;
      points = arc(a, b, seed, Math.max(5, room));
    }
  } else {
    frame = 'world';
    const lift = (s: PinSpot): PinSpot => (s.onBoard
      ? { p: boardToWorld(s.p, board, flipped), n: flipped ? [s.n[0], -s.n[1], -s.n[2]] : s.n, onBoard: false, side: 1 } : s);
    points = arc(lift(a), lift(b), seed);
    for (const p of points) p[1] = Math.max(0.8, p[1]);
  }
  let lengthMm = 0;
  for (let i = 1; i < points.length; i++) lengthMm += dist(points[i - 1], points[i]);
  return { wire, role: wireRole(sheet, wire), points, lengthMm, frame, from: wire.pinA, to: wire.pinB };
}

export interface Cut { id: string; from: string; to: string; role: WireRole; cutMm: number; gauge: string }

/** Wires to cut, with 12 mm of slack for stripping and rounded up to 5 mm. */
export function cutList(sheet: CircuitSheet, board: SledSize): Cut[] {
  const name = (r: PinRef) => {
    const c = sheet.components.find(x => x.id === r.componentId);
    const pin = CATALOG_BY_ID[c?.definitionId ?? '']?.pins.find(p => p.id === r.pinId);
    return `${c?.refDes ?? '?'} ${pin?.label ?? r.pinId}`;
  };
  return sheet.wires.flatMap(w => {
    const run = wireRun(sheet, w, board);
    if (!run) return [];
    const heavy = run.role === 'power' || run.role === 'ground';
    return [{ id: w.id, from: name(run.from), to: name(run.to), role: run.role, cutMm: Math.ceil((run.lengthMm + 12) / 5) * 5, gauge: heavy ? '24 AWG' : '28 AWG' }];
  });
}

/**
 * Join the same pins with less wire. Pins that share a net are chained to their
 * nearest neighbours, the way a tidy board is wired, instead of all meeting at the battery.
 */
export function shortenWires(sheet: CircuitSheet, board: SledSize): CircuitSheet {
  const key = (r: PinRef) => `${r.componentId}:${r.pinId}`, nets = new Map<string, Set<PinRef>>(), keep: Wire[] = [];
  for (const w of sheet.wires) {
    if (!w.pinA || !w.pinB) { keep.push(w); continue; }
    const [a, b] = [w.pinA, w.pinB].map(r => {
      const net = nets.get(key(r)) ?? new Set<PinRef>();
      if (![...net].some(x => key(x) === key(r))) net.add(r);
      return net;
    });
    const all = new Set([...a, ...b]);
    for (const r of all) nets.set(key(r), all);
  }
  const spot = (r: PinRef) => { const c = sheet.components.find(x => x.id === r.componentId); return c?.bench ? pinSpot(c, r.pinId, board) : null; };
  for (const net of new Set(nets.values())) {
    const left = [...net].map(r => ({ r, s: spot(r) }));
    if (left.length < 3 || left.some(x => !x.s)) { keep.push(...sheet.wires.filter(w => w.pinA && w.pinB && nets.get(key(w.pinA)) === net)); continue; }
    const done = [left.shift()!];
    while (left.length) {
      let best = { d: Infinity, from: done[0], i: 0 };
      for (const from of done) left.forEach((to, i) => {
        // Going around the edge of the sled takes more wire than it looks
        const d = dist(from.s!.p, to.s!.p) + (from.s!.side !== to.s!.side ? 30 : 0);
        if (d < best.d) best = { d, from, i };
      });
      const [to] = left.splice(best.i, 1);
      done.push(to);
      const same = (w: Wire) => w.pinA && w.pinB && [key(w.pinA), key(w.pinB)].sort().join() === [key(best.from.r), key(to.r)].sort().join();
      keep.push(sheet.wires.find(same) ?? makeWire(best.from.r, to.r));
    }
  }
  return { ...sheet, wires: keep };
}
