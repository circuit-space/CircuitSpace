import type { BenchPlacement, CircuitSheet, ComponentInstance } from '../types';
import { CATALOG_BY_ID } from '../catalog';
import { bodyOf } from '../catalog/bodies';

export interface SledSize { length: number; width: number; thickness: number; /** A control panel, with no tube around it */ panel?: boolean }

/** Footprint in the bench axes after rotation. */
export function footprint(c: Pick<ComponentInstance, 'definitionId'>, rot: number): { w: number; d: number; h: number } {
  const b = bodyOf(c.definitionId);
  return rot % 180 === 0 ? { w: b.w, d: b.d, h: b.h } : { w: b.d, d: b.w, h: b.h };
}

export const onSled = (p: BenchPlacement, sled: SledSize) =>
  Math.abs(p.u) <= sled.length / 2 && Math.abs(p.v) <= sled.width / 2;

const order = (c: ComponentInstance) => {
  const d = CATALOG_BY_ID[c.definitionId];
  if (!d) return 99;
  if (d.isSource) return 0;
  return ['Altimeters', 'Compute', 'Power', 'Sensors', 'Communications', 'Actuation', 'Recovery', 'Connectivity', 'Passives'].indexOf(d.category) + 1;
};

const LOOSE = new Set(['jl_chute_release']);

type Box = { u: number; v: number; w: number; d: number; h: number };

/** Pack parts onto the sled so they clear the tube, spilling to the underside and then to the mat. */
export function autoPlace(sheet: CircuitSheet, sled: SledSize, only?: (c: ComponentInstance) => boolean): CircuitSheet {
  const gap = 4;
  const tubeR = sled.panel ? 1e4 : (sled.width + 5) / 2;
  const taken: Record<string, Box[]> = { '1': [], '-1': [] };
  let matU = -sled.length / 2, matRow = sled.width / 2 + 20, rowDepth = 0;
  const placed = new Map<string, BenchPlacement>();
  const fresh = new Set<string>();

  for (const c of sheet.components) {
    if (only && !only(c) && c.bench) {
      const f = footprint(c, c.bench.rot);
      if (onSled(c.bench, sled)) taken[String(c.bench.side)].push({ u: c.bench.u, v: c.bench.v, ...f });
      else { matU = Math.max(matU, c.bench.u + f.w / 2 + 14); }
      placed.set(c.id, c.bench);
    }
  }
  const queue = sheet.components.filter(c => !placed.has(c.id)).sort((a, b) => order(a) - order(b) || bodyOf(b.definitionId).w - bodyOf(a.definitionId).w);

  for (const c of queue) {
    const def = CATALOG_BY_ID[c.definitionId];
    let spot: BenchPlacement | null = null;
    if (def && !LOOSE.has(def.id)) {
      // A part you just added should be in plain view, not tucked behind a battery
      const tries = only ? [[1, true], [1, false], [-1, false]] as const : [[1, false], [-1, false]] as const;
      search: for (const [side, inView] of tries) {
        if (sled.panel && side === -1) continue;
        for (const rot of [0, 90] as const) {
          const f = footprint(c, rot);
          if (f.w > sled.length - 2 || f.d > sled.width) continue;
          // How far off centre the part can sit before a corner meets the tube
          const reach = tubeR ** 2 - (sled.thickness / 2 + f.h) ** 2;
          const vMax = Math.min(sled.width / 2 - f.d / 2, Math.sqrt(Math.max(0, reach)) - f.d / 2 + 0.5);
          if (reach <= 0 || vMax < 0) continue;
          const vs: number[] = [];
          for (let v = -vMax; v <= vMax + 0.01; v += 1.5) vs.push(v);
          // Wide parts sit on the centreline, small ones share a row
          if (f.d > sled.width * 0.42) { vs.push(0); vs.sort((x, y) => Math.abs(x) - Math.abs(y)); }
          for (let u = -sled.length / 2 + f.w / 2 + 2; u <= sled.length / 2 - f.w / 2 - 2; u += 2) {
            for (const v of vs) {
              const clash = taken[String(side)].some(t => Math.abs(t.u - u) < (t.w + f.w) / 2 + gap && Math.abs(t.v - v) < (t.d + f.d) / 2 + gap - 1);
              const hidden = inView && taken['1'].some(t => t.h > f.h + 3 && t.v > v && Math.abs(t.u - u) < (t.w + f.w) / 2 - 2);
              if (!clash && !hidden) {
                spot = { u: Math.round(u), v: Math.round(v), rot, side };
                taken[String(side)].push({ u, v, ...f });
                fresh.add(c.id);
                break search;
              }
            }
          }
        }
      }
    }
    if (!spot) {
      const f = footprint(c, 0);
      if (matU + f.w > sled.length / 2 + 30) { matU = -sled.length / 2; matRow += rowDepth + 12; rowDepth = 0; }
      spot = { u: Math.round(matU + f.w / 2), v: Math.round(matRow + f.d / 2), rot: 0, side: 1 };
      matU += f.w + 18;
      rowDepth = Math.max(rowDepth, f.d);
    }
    placed.set(c.id, spot);
  }

  // A full repack ends up flush left, so centre it along the sled
  if (!only) {
    for (const side of [1, -1] as const) {
      const row = sheet.components.filter(c => fresh.has(c.id) && placed.get(c.id)!.side === side);
      if (!row.length) continue;
      const edge = (c: ComponentInstance, dir: 1 | -1) => placed.get(c.id)!.u + (dir * footprint(c, placed.get(c.id)!.rot).w) / 2;
      const shift = Math.round(-(Math.min(...row.map(c => edge(c, -1))) + Math.max(...row.map(c => edge(c, 1)))) / 2);
      const side_ = (c: ComponentInstance, dir: 1 | -1) => placed.get(c.id)!.v + (dir * footprint(c, placed.get(c.id)!.rot).d) / 2;
      const across = Math.round(-(Math.min(...row.map(c => side_(c, -1))) + Math.max(...row.map(c => side_(c, 1)))) / 2);
      const clears = row.every(c => {
        const f = footprint(c, placed.get(c.id)!.rot);
        return Math.hypot(Math.abs(placed.get(c.id)!.v + across) + f.d / 2 - 1, sled.thickness / 2 + f.h) <= tubeR;
      });
      for (const c of row) {
        const p = placed.get(c.id)!;
        placed.set(c.id, { ...p, u: p.u + shift, v: p.v + (clears ? across : 0) });
      }
    }
  }
  return { ...sheet, components: sheet.components.map(c => ({ ...c, bench: placed.get(c.id)! })) };
}

/** Open a spot for one new part without moving anything else. */
export function findSpot(sheet: CircuitSheet, sled: SledSize, comp: ComponentInstance): BenchPlacement {
  const next = autoPlace({ ...sheet, components: [...sheet.components, { ...comp, bench: undefined }] }, sled, c => !c.bench);
  return next.components.find(c => c.id === comp.id)!.bench!;
}

/** Lay the schematic out left to right: supply, switching, regulation, control, peripherals. */
export function autoLayoutSchematic(sheet: CircuitSheet): CircuitSheet {
  const column = (c: ComponentInstance): number => {
    const d = CATALOG_BY_ID[c.definitionId];
    if (!d) return 4;
    if (d.isSource) return 0;
    if (d.switchKind || d.id === 'polyfuse' || d.category === 'Connectivity') return 1;
    if (d.isRegulator || d.id === 'power_dist_module') return 2;
    if ((d.category === 'Compute' && d.id !== 'data_logger' && d.id !== 'sensor_hub') || (d.category === 'Altimeters' && d.pins.length > 0)) return 3;
    if (d.lamp || d.category === 'Actuation') return 5;
    if (d.standalone) return 6;
    return 4;
  };
  const cols = new Map<number, ComponentInstance[]>();
  const wired = new Set(sheet.wires.flatMap(w => [w.pinA?.componentId, w.pinB?.componentId]));
  const aside = sheet.components.filter(c => !wired.has(c.id));
  for (const c of sheet.components) if (wired.has(c.id)) cols.set(column(c), [...(cols.get(column(c)) ?? []), c]);
  const pos = new Map<string, { x: number; y: number }>();
  let x = 0, low = -Infinity;
  for (const key of [...cols.keys()].sort()) {
    const list = cols.get(key)!;
    const sizes = list.map(c => CATALOG_BY_ID[c.definitionId] ?? { width: 60, height: 60 });
    const total = sizes.reduce((s, d) => s + d.height + 60, -60);
    let y = -total / 2;
    const w = Math.max(...sizes.map(d => d.width));
    list.forEach((c, i) => {
      pos.set(c.id, { x: Math.round((x + (w - sizes[i].width) / 2) / 10) * 10, y: Math.round(y / 10) * 10 });
      y += sizes[i].height + 60;
    });
    low = Math.max(low, y - 60);
    x += w + (key === 0 || key === 1 ? 70 : 90);
  }
  // Parts with no wires sit in a row underneath
  let ax = 0;
  for (const c of aside) {
    pos.set(c.id, { x: ax, y: low > -Infinity ? Math.round(low / 10) * 10 + 80 : 0 });
    ax += (CATALOG_BY_ID[c.definitionId]?.width ?? 60) + 90;
  }
  return { ...sheet, components: sheet.components.map(c => ({ ...c, ...pos.get(c.id)! })) };
}
