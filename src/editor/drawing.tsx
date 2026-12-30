import type { ReactNode } from 'react';
import type { CircuitSheet, ComponentDefinition, ComponentInstance, PinDefinition, Wire } from '../types';
import { CATALOG_BY_ID } from '../catalog';
import { WIRE_COLORS, wireRole, type PinRef, type WireRole } from '../electrical/autowire';

/** Shared by the editor on screen and by the SVG and PDF exports. */
export interface Ink { paper: string; ink: string; soft: string; body: string; label: string }
export const SCREEN: Ink = { paper: 'var(--surface)', ink: 'var(--ink)', soft: 'var(--ink-3)', body: 'var(--sunk)', label: 'var(--ink-2)' };
export const PRINT: Ink = { paper: '#ffffff', ink: '#14201c', soft: '#64736d', body: '#f2f6f4', label: '#4a5a54' };

type Pt = [number, number];
const DIR: Record<string, Pt> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };

export function pinPoint(c: ComponentInstance, def: ComponentDefinition, pin: PinDefinition): { p: Pt; d: Pt } {
  let x = pin.x - def.width / 2, y = pin.y - def.height / 2, [dx, dy] = DIR[pin.direction ?? 'left'];
  for (let i = 0; i < ((c.rotation / 90) % 4 + 4) % 4; i++) { [x, y] = [-y, x]; [dx, dy] = [-dy, dx]; }
  return { p: [c.x + def.width / 2 + x, c.y + def.height / 2 + y], d: [dx, dy] };
}
export const boxOf = (c: ComponentInstance, def: ComponentDefinition) => {
  const turned = c.rotation % 180 !== 0, w = turned ? def.height : def.width, h = turned ? def.width : def.height;
  const cx = c.x + def.width / 2, cy = c.y + def.height / 2;
  return { x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 };
};
type Rect = ReturnType<typeof boxOf>;

function partBounds(sheet: CircuitSheet): Rect {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const c of sheet.components) {
    const def = CATALOG_BY_ID[c.definitionId]; if (!def) continue;
    const r = boxOf(c, def);
    b.x0 = Math.min(b.x0, r.x0 - 30); b.y0 = Math.min(b.y0, r.y0 - 40); b.x1 = Math.max(b.x1, r.x1 + 30); b.y1 = Math.max(b.y1, r.y1 + 34);
  }
  return Number.isFinite(b.x0) ? b : { x0: -200, y0: -120, x1: 200, y1: 120 };
}
/** The space the whole drawing needs. Wires can run further out than the parts they join. */
export function bounds(sheet: CircuitSheet, routes: Routed[] = routeAll(sheet)): Rect {
  const b = partBounds(sheet), at = routes.flatMap(r => r.path), edge = 14;
  if (!at.length) return b;
  const xs = at.map(p => p[0]), ys = at.map(p => p[1]);
  return { x0: Math.min(b.x0, Math.min(...xs) - edge), y0: Math.min(b.y0, Math.min(...ys) - edge), x1: Math.max(b.x1, Math.max(...xs) + edge), y1: Math.max(b.y1, Math.max(...ys) + edge) };
}

const crosses = (a: Pt, b: Pt, r: Rect, pad: number) =>
  Math.max(a[0], b[0]) > r.x0 - pad && Math.min(a[0], b[0]) < r.x1 + pad && Math.max(a[1], b[1]) > r.y0 - pad && Math.min(a[1], b[1]) < r.y1 + pad;

export interface Routed { wire: Wire; role: WireRole; path: Pt[]; from: { p: Pt; d: Pt }; to: { p: Pt; d: Pt } }

/** Where a part's designator and name are printed. */
function labelsOf(c: ComponentInstance, def: ComponentDefinition): Rect[] {
  const b = boxOf(c, def), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  const wide = (s: string, size: number) => s.length * size * 0.5, name = wide(String(c.properties.label || def.name), 9.5), ref = wide(c.refDes, 11);
  if (besideOf(def)) return [{ x0: b.x1 + 4, y0: cy - 11, x1: b.x1 + 4 + Math.max(name, ref), y1: cy + 13 }];
  return [{ x0: cx - ref / 2, y0: b.y0 - 17, x1: cx + ref / 2, y1: b.y0 - 7 }, { x0: cx - name / 2, y0: b.y1 + 6, x1: cx + name / 2, y1: b.y1 + 17 }];
}
const besideOf = (def: ComponentDefinition) => def.symbolStyle === 'battery' || def.symbolStyle === 'capacitor';

/** Square-cornered routes that go around parts and their names, and keep apart from each other. */
export function routeAll(sheet: CircuitSheet): Routed[] {
  const boxes = sheet.components.flatMap(c => { const d = CATALOG_BY_ID[c.definitionId]; return d ? [boxOf(c, d)] : []; });
  const names = sheet.components.flatMap(c => { const d = CATALOG_BY_ID[c.definitionId]; return d ? labelsOf(c, d) : []; });
  const used: { a: Pt; b: Pt; pins: string[] }[] = [];
  const end = (r?: PinRef) => {
    const c = sheet.components.find(x => x.id === r?.componentId), def = c && CATALOG_BY_ID[c.definitionId], pin = def?.pins.find(p => p.id === r!.pinId);
    return c && def && pin ? pinPoint(c, def, pin) : null;
  };
  const out: Routed[] = [];
  for (const wire of sheet.wires) {
    const from = end(wire.pinA), to = end(wire.pinB);
    if (!from || !to) continue;
    const role = wireRole(sheet, wire);
    if (role === 'ground') { out.push({ wire, role, path: [from.p, to.p], from, to }); continue; }
    const s: Pt = [from.p[0] + from.d[0] * 14, from.p[1] + from.d[1] * 14], e: Pt = [to.p[0] + to.d[0] * 14, to.p[1] + to.d[1] * 14];
    const xs = [(s[0] + e[0]) / 2, s[0], e[0]], ys = [(s[1] + e[1]) / 2, s[1], e[1]];
    for (const b of boxes) { xs.push(b.x0 - 16, b.x1 + 16); ys.push(b.y0 - 24, b.y1 + 24); }
    for (const k of [-30, -20, -10, 10, 20, 30]) { xs.push((s[0] + e[0]) / 2 + k, s[0] + k, e[0] + k); ys.push((s[1] + e[1]) / 2 + k); }
    const tries: Pt[][] = [];
    for (const x of new Set(xs.map(n => Math.round(n)))) tries.push([s, [x, s[1]], [x, e[1]], e]);
    for (const y of new Set(ys.map(n => Math.round(n)))) tries.push([s, [s[0], y], [e[0], y], e]);
    const pins = [`${wire.pinA!.componentId}.${wire.pinA!.pinId}`, `${wire.pinB!.componentId}.${wire.pinB!.pinId}`];
    let best = tries[0], low = Infinity;
    for (const t of tries) {
      let cost = 0;
      for (let i = 1; i < t.length; i++) {
        const [a, b] = [t[i - 1], t[i]], len = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
        cost += len + (len > 1 ? 14 : 0);
        for (const r of boxes) if (len > 1 && crosses(a, b, r, 5)) cost += 400;
        for (const r of names) if (len > 1 && crosses(a, b, r, 1)) cost += 130;
        for (const u of used) {
          if (u.pins.some(p => pins.includes(p))) continue;
          const flat = Math.abs(a[1] - b[1]) < 1, uflat = Math.abs(u.a[1] - u.b[1]) < 1;
          if (flat !== uflat || len < 1) continue;
          const gap = flat ? Math.abs(a[1] - u.a[1]) : Math.abs(a[0] - u.a[0]);
          const lap = flat ? Math.min(Math.max(a[0], b[0]), Math.max(u.a[0], u.b[0])) - Math.max(Math.min(a[0], b[0]), Math.min(u.a[0], u.b[0])) : Math.min(Math.max(a[1], b[1]), Math.max(u.a[1], u.b[1])) - Math.max(Math.min(a[1], b[1]), Math.min(u.a[1], u.b[1]));
          if (gap < 7 && lap > 0) cost += 90 + lap;
        }
      }
      // Do not double back into the pin
      if ((t[1][0] - s[0]) * from.d[0] + (t[1][1] - s[1]) * from.d[1] < -1) cost += 160;
      if ((t[2][0] - e[0]) * to.d[0] + (t[2][1] - e[1]) * to.d[1] < -1) cost += 160;
      if (cost < low) { low = cost; best = t; }
    }
    for (let i = 1; i < best.length; i++) used.push({ a: best[i - 1], b: best[i], pins });
    out.push({ wire, role, path: [from.p, ...best, to.p], from, to });
  }
  return out;
}

/** Rounded corners make long routes easier to follow. */
export function pathData(pts: Pt[], r = 5): string {
  const p = pts.filter((q, i) => !i || Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) > 0.5);
  if (p.length < 2) return '';
  let d = `M${p[0].join(' ')}`;
  for (let i = 1; i < p.length - 1; i++) {
    const [a, b, c] = [p[i - 1], p[i], p[i + 1]];
    const la = Math.hypot(b[0] - a[0], b[1] - a[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), k = Math.min(r, la / 2, lc / 2);
    d += `L${b[0] - ((b[0] - a[0]) / la) * k} ${b[1] - ((b[1] - a[1]) / la) * k}Q${b.join(' ')} ${b[0] + ((c[0] - b[0]) / lc) * k} ${b[1] + ((c[1] - b[1]) / lc) * k}`;
  }
  return `${d}L${p[p.length - 1].join(' ')}`;
}

export function WirePath({ r, active, ink }: { r: Routed; active?: boolean; ink: Ink }) {
  if (r.role === 'ground') {
    return (
      <g stroke={active ? '#f2541b' : ink.ink} strokeWidth={1.5} fill="none" strokeLinecap="round">
        {[r.from, r.to].map((e, i) => {
          const x = e.p[0] + e.d[0] * 14, y = e.p[1] + e.d[1] * 14, drop = e.d[1] < 0 ? -1 : 1;
          return <g key={i}><path d={`M${e.p.join(' ')}L${x} ${y}${e.d[1] ? '' : `v${6 * drop}`}`} /><path d={[7, 4.4, 1.8].map((w, k) => `M${x - w} ${y + (e.d[1] ? 0 : 6 * drop) + k * 3 * drop}h${w * 2}`).join('')} /></g>;
        })}
        {active && <path d={`M${r.from.p.join(' ')}L${r.to.p.join(' ')}`} strokeDasharray="4 5" />}
      </g>
    );
  }
  const color = r.role === 'rx' ? '#8d9b96' : WIRE_COLORS[r.role];
  return <path d={pathData(r.path)} fill="none" stroke={active ? '#f2541b' : color} strokeWidth={active ? 2.6 : 1.8} strokeLinejoin="round" strokeLinecap="round" />;
}

function glyph(def: ComponentDefinition, ink: Ink, closed: boolean): ReactNode {
  const s = { stroke: ink.ink, strokeWidth: 1.6, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const { width: w, height: h } = def, m = h / 2;
  if (def.symbolStyle === 'battery') return <g {...s}><path d="M30 0V33M30 47V80M12 33H48M20 38.5H40M12 41.5H48M20 47H40" /><path d="M42 22h8M46 18v8" strokeWidth={1.3} /></g>;
  if (def.switchKind || def.id === 'power_switch') {
    const y = def.pins[0].y;
    return <g {...s}><path d={`M0 ${y}H${w * 0.3}M${w * 0.72} ${y}H${w}M${w * 0.33} ${y}L${closed ? w * 0.7 : w * 0.66} ${closed ? y - 2 : y - 13}`} /><circle cx={w * 0.3} cy={y} r={2.4} fill={ink.paper} /><circle cx={w * 0.72} cy={y} r={2.4} fill={ink.paper} /></g>;
  }
  if (def.symbolStyle === 'resistor') return <g {...s}><path d={`M0 12H12l3-6 6 12 6-12 6 12 6-12 6 12 3-6H60`} /></g>;
  if (def.symbolStyle === 'capacitor') return <g {...s}><path d="M15 0V17M15 23V40M4 17H26M4 23H26" /></g>;
  if (def.symbolStyle === 'diode') {
    const y = def.pins[0].y, x = w / 2;
    return <g {...s}><path d={`M0 ${y}H${x - 8}M${x + 8} ${y}H${w}M${x + 8} ${y - 8}v16`} /><path d={`M${x - 8} ${y - 8}L${x + 8} ${y}L${x - 8} ${y + 8}Z`} fill={ink.body} />{(def.lamp || def.id.includes('led')) && <path d={`M${x + 2} ${y - 11}l5-6m-1 5l5-6`} strokeWidth={1.3} />}</g>;
  }
  if (def.symbolStyle === 'transistor') return <g {...s}><circle cx={28} cy={30} r={19} fill={ink.body} /><path d={def.id === 'mosfet_n' ? 'M0 30H18V18V42M24 16V24M24 27V33M24 36V44M24 20H50V10M24 40H50V50M24 30H36V40' : 'M0 30H20M20 17V43M20 25L50 10M20 35L50 50M32 46l8 0-4-7'} /></g>;
  if (def.id === 'polyfuse') return <g {...s}><path d={`M0 ${m}H9M41 ${m}H50`} /><rect x={9} y={m - 7} width={32} height={14} rx={3} fill={ink.body} /><path d={`M9 ${m}q8-7 16 0t16 0`} /></g>;
  return null;
}

export function PartSymbol({ c, ink, selected, closed = true, volts }: { c: ComponentInstance; ink: Ink; selected?: boolean; closed?: boolean; volts?: (pin: string) => number | null | undefined }) {
  const def = CATALOG_BY_ID[c.definitionId];
  if (!def) return null;
  const shape = glyph(def, ink, closed), b = boxOf(c, def), cx = c.x + def.width / 2, cy = c.y + def.height / 2, name = String(c.properties.label || def.name);
  const font = { fontFamily: '"Archivo Variable",Archivo,Helvetica,Arial,sans-serif' };
  // A halo keeps names readable where a wire passes behind them
  const halo = { stroke: ink.paper, strokeWidth: 3, strokeLinejoin: 'round' as const, paintOrder: 'stroke' };
  return (
    <g>
      {selected && <rect x={b.x0 - 8} y={b.y0 - 8} width={b.x1 - b.x0 + 16} height={b.y1 - b.y0 + 16} rx={10} fill="#f2541b" fillOpacity={0.07} stroke="#f2541b" strokeWidth={1.5} />}
      <g transform={`rotate(${c.rotation} ${cx} ${cy}) translate(${c.x} ${c.y})`}>
        {shape ?? <rect width={def.width} height={def.height} rx={7} fill={ink.body} stroke={ink.ink} strokeWidth={1.6} />}
      </g>
      {!shape && def.pins.map(p => {
        const { p: at, d } = pinPoint(c, def, p);
        return <text key={p.id} {...font} x={at[0] - d[0] * 7} y={at[1] - d[1] * 9 + 3} fontSize={8.5} fill={ink.label} textAnchor={d[0] < 0 ? 'start' : d[0] > 0 ? 'end' : 'middle'}>{p.label}</text>;
      })}
      {besideOf(def)
        ? <><text {...font} {...halo} x={b.x1 + 4} y={cy - 2} fontSize={11} fontWeight={600} fill={ink.ink}>{c.refDes}</text><text {...font} {...halo} x={b.x1 + 4} y={cy + 11} fontSize={9.5} fill={ink.soft}>{name}</text></>
        : <><text {...font} {...halo} x={cx} y={b.y0 - 8} fontSize={11} fontWeight={600} fill={ink.ink} textAnchor="middle">{c.refDes}</text><text {...font} {...halo} x={cx} y={b.y1 + 14} fontSize={9.5} fill={ink.soft} textAnchor="middle">{name}</text></>}
      {volts && def.pins.map(p => { const v = volts(p.id); if (v == null || p.type === 'GROUND') return null; const { p: at, d } = pinPoint(c, def, p); return <text key={p.id} {...font} x={at[0] + d[0] * 4} y={at[1] - 5} fontSize={8} fontWeight={600} fill="#cb3f0d" textAnchor={d[0] < 0 ? 'end' : 'start'}>{Number(v.toFixed(1))} V</text>; })}
    </g>
  );
}

/** Dots where three or more wires share a pin. */
export function Joints({ routes, ink }: { routes: Routed[]; ink: Ink }) {
  const seen = new Map<string, number>();
  for (const r of routes) if (r.role !== 'ground') for (const e of [r.from, r.to]) seen.set(e.p.join(), (seen.get(e.p.join()) ?? 0) + 1);
  return <>{[...seen].filter(([, n]) => n > 1).map(([k]) => { const [x, y] = k.split(',').map(Number); return <circle key={k} cx={x} cy={y} r={2.8} fill={ink.ink} />; })}</>;
}

export function SchematicDrawing({ sheet, ink = PRINT, width, height }: { sheet: CircuitSheet; ink?: Ink; width?: number; height?: number }) {
  const routes = routeAll(sheet), b = bounds(sheet, routes), w = b.x1 - b.x0, h = b.y1 - b.y0;
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`${b.x0} ${b.y0} ${w} ${h}`} width={width ?? w * 1.5} height={height ?? h * 1.5}>
      <rect x={b.x0} y={b.y0} width={w} height={h} fill={ink.paper} />
      {routes.map(r => <WirePath key={r.wire.id} r={r} ink={ink} />)}
      <Joints routes={routes} ink={ink} />
      {sheet.components.map(c => <PartSymbol key={c.id} c={c} ink={ink} />)}
    </svg>
  );
}
