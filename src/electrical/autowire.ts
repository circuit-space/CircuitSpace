import type { CircuitSheet, ComponentDefinition, ComponentInstance, PinDefinition, Wire } from '../types';
import { CATALOG_BY_ID } from '../catalog';
import { generateId } from '../utils/id';
import { num, pinKey, solveCircuit, supplyPins } from './circuit';

export type PinRef = { componentId: string; pinId: string };

export const makeWire = (a: PinRef, b: PinRef): Wire => {
  const id = generateId();
  return { id, netId: id, segments: [], pinA: a, pinB: b };
};

const defOf = (c: ComponentInstance): ComponentDefinition | undefined => CATALOG_BY_ID[c.definitionId];
const pinOf = (c: ComponentInstance, pinId: string): PinDefinition | undefined => defOf(c)?.pins.find(p => p.id === pinId);

export function wiredPins(sheet: CircuitSheet): Set<string> {
  const used = new Set<string>();
  for (const w of sheet.wires) for (const p of [w.pinA, w.pinB]) if (p) used.add(pinKey(p.componentId, p.pinId));
  return used;
}

const isController = (def: ComponentDefinition) => def.category === 'Compute' && def.id !== 'data_logger' && def.id !== 'sensor_hub';

const MATE: Record<string, string[]> = {
  I2C_SDA: ['I2C_SDA'], I2C_SCL: ['I2C_SCL'],
  UART_TX: ['UART_RX'], UART_RX: ['UART_TX'],
  SPI_MOSI: ['SPI_MOSI'], SPI_MISO: ['SPI_MISO'], SPI_SCK: ['SPI_SCK'],
  CAN_H: ['CAN_H'], CAN_L: ['CAN_L'],
  PWM: ['PWM', 'GPIO'], SPI_CS: ['SPI_CS', 'GPIO', 'PWM'],
};
const SHARED = new Set(['I2C_SDA', 'I2C_SCL', 'SPI_MOSI', 'SPI_MISO', 'SPI_SCK', 'CAN_H', 'CAN_L']);

/**
 * Work out sensible wires for one part's empty pins: power from a rail in range,
 * ground to the battery, data pins to the matching pins on the controller.
 */
export function autoWire(sheet: CircuitSheet, componentId: string): Wire[] {
  const comp = sheet.components.find(c => c.id === componentId);
  const def = comp && defOf(comp);
  if (!comp || !def || def.standalone) return [];
  const used = wiredPins(sheet);
  const free = (c: ComponentInstance, id: string) => !used.has(pinKey(c.id, id));
  const added: Wire[] = [];
  const join = (pinId: string, to: PinRef | null | undefined) => {
    if (!to || !free(comp, pinId)) return false;
    added.push(makeWire({ componentId: comp.id, pinId }, to));
    used.add(pinKey(comp.id, pinId));
    used.add(pinKey(to.componentId, to.pinId));
    return true;
  };
  const others = sheet.components.filter(c => c.id !== comp.id);
  const solved = solveCircuit(sheet);

  // ── Ground ──
  const battery = others.find(c => defOf(c)?.isSource && c.id !== comp.id);
  for (const p of def.pins) {
    if (p.type === 'GROUND' && battery && !def.isSource) join(p.id, { componentId: battery.id, pinId: 'neg' });
  }

  // ── Power ──
  const rails: { ref: PinRef; v: number; rank: number }[] = [];
  for (const c of others) {
    const d = defOf(c)!;
    if (!d) continue;
    const { out } = supplyPins(d);
    if (d.isRegulator && out) rails.push({ ref: { componentId: c.id, pinId: out.id }, v: num(c, 'outputVoltageV', d.regulatorOutputV ?? 0), rank: 3 });
    else if (d.isSource && out) rails.push({ ref: { componentId: c.id, pinId: out.id }, v: num(c, 'voltageV', d.outputVoltageV ?? 0), rank: 0 });
    else if (d.through) {
      for (const t of d.through) {
        const v = solved.volts(c.id, t.b);
        if (v != null && v > 1) rails.push({ ref: { componentId: c.id, pinId: t.b }, v, rank: free(c, t.b) ? 2 : 1 });
      }
    }
  }
  const { vin } = supplyPins(def);
  if (vin && free(comp, vin.id)) {
    let min = def.minVoltageV ?? 1.8, max = def.maxVoltageV ?? 30, want = def.nominalVoltageV ?? min;
    if (def.isRegulator) { min = def.regulatorInputMinV ?? 3; max = def.regulatorInputMaxV ?? 30; want = max; }
    if (def.id === 'power_dist_module' || def.id === 'pullup_resistor') { min = 1; max = 30; want = def.id === 'pullup_resistor' ? 3.3 : 12; }
    const pick = rails
      .filter(r => r.v >= min * 0.99 && r.v <= max * 1.001 && !(def.isRegulator && r.rank === 3))
      // A switch drops a few millivolts, so near-equal rails count as equal and the switched one wins
      .sort((a, b) => Math.round((Math.abs(a.v - want) - Math.abs(b.v - want)) * 10) || b.rank - a.rank)[0];
    join(vin.id, pick?.ref);
  }

  // ── A battery with an empty lead goes to a waiting switch ──
  if (def.isSource) {
    const waiting = others.find(c => { const d = defOf(c); return d?.switchKind && free(c, d.through![0].a) && free(c, d.through![0].b); });
    if (waiting) join('pos', { componentId: waiting.id, pinId: defOf(waiting)!.through![0].a });
    const orphan = others.map(c => ({ c, g: defOf(c)?.pins.find(p => p.type === 'GROUND') })).find(x => x.g && free(x.c, x.g.id));
    if (orphan?.g) join('neg', { componentId: orphan.c.id, pinId: orphan.g.id });
  }

  // ── Switches: an altimeter's switch terminals first, otherwise the battery lead ──
  if (def.switchKind && def.through) {
    const { a, b } = def.through[0];
    const altimeter = others.find(c => { const d = defOf(c); return d?.enablePins && d.enablePins.every(p => free(c, p)); });
    if (altimeter && free(comp, a) && free(comp, b)) {
      const [p, q] = defOf(altimeter)!.enablePins!;
      join(a, { componentId: altimeter.id, pinId: p });
      join(b, { componentId: altimeter.id, pinId: q });
    } else if (battery && free(battery, 'pos')) join(a, { componentId: battery.id, pinId: 'pos' });
  }
  if (def.enablePins?.every(p => free(comp, p))) {
    const sw = others.find(c => { const d = defOf(c); return d?.switchKind && free(c, d.through![0].a) && free(c, d.through![0].b); });
    if (sw) {
      const t = defOf(sw)!.through![0];
      join(def.enablePins[0], { componentId: sw.id, pinId: t.a });
      join(def.enablePins[1], { componentId: sw.id, pinId: t.b });
    }
  }

  // ── Data pins ──
  const self = isController(def);
  const peers = others.filter(c => { const d = defOf(c); return d && (self ? !isController(d) : isController(d)); });
  // A sensor joined over I2C does not need chip select, and a controller has few to spare
  const unused = (d: ComponentDefinition, q: PinDefinition) => q.protocol === 'SPI_CS' && !isController(d) && d.pins.some(x => x.protocol === 'I2C_SDA');
  for (const p of def.pins) {
    if (!free(comp, p.id) || unused(def, p)) continue;
    let wants = p.protocol ? MATE[p.protocol] : undefined;
    if (p.type === 'SIGNAL_IN' && p.protocol === 'GPIO' && ['led_indicator', 'buzzer', 'mosfet_n', 'transistor_npn'].includes(def.id)) wants = ['GPIO', 'PWM'];
    if (def.id === 'can_transceiver' && p.protocol?.startsWith('UART')) wants = [p.protocol];
    if (!wants) continue;
    for (const proto of wants) {
      let hit: PinRef | null = null;
      for (const c of peers) {
        const match = defOf(c)!.pins.find(q => q.protocol === proto && q.id !== 'scl_in' && !unused(defOf(c)!, q) &&
          (SHARED.has(proto) || free(c, q.id)) &&
          (proto === 'GPIO' || proto === 'PWM' ? (self ? q.type === 'SIGNAL_IN' && !!q.required : q.type === 'SIGNAL_OUT') : true) &&
          (!self || !!q.required || !SHARED.has(proto) || free(c, q.id)));
        if (match) { hit = { componentId: c.id, pinId: match.id }; break; }
      }
      if (hit && join(p.id, hit)) break;
    }
  }
  return added;
}

export function autoWireAll(sheet: CircuitSheet): CircuitSheet {
  let next = sheet;
  const order = (c: ComponentInstance) => {
    const d = defOf(c);
    if (!d) return 9;
    if (d.switchKind || d.id === 'polyfuse') return 0;
    if (d.isRegulator) return 1;
    if (isController(d)) return 2;
    return d.isSource ? 5 : 3;
  };
  for (const c of [...sheet.components].sort((a, b) => order(a) - order(b))) {
    const wires = autoWire(next, c.id);
    if (wires.length) next = { ...next, wires: [...next.wires, ...wires] };
  }
  return next;
}

export type Match = 'good' | 'ok' | 'bad';

/** How well two pins go together. Drives the coloured hints while wiring. */
export function pinMatch(sheet: CircuitSheet, a: PinRef, b: PinRef): Match {
  const ca = sheet.components.find(c => c.id === a.componentId), cb = sheet.components.find(c => c.id === b.componentId);
  const pa = ca && pinOf(ca, a.pinId), pb = cb && pinOf(cb, b.pinId);
  if (!pa || !pb) return 'bad';
  if (pa.type === 'PASSIVE' || pb.type === 'PASSIVE') return 'ok';
  if (pa.type === 'GROUND' || pb.type === 'GROUND') return pa.type === pb.type ? 'good' : 'bad';
  if (pa.type === 'POWER' || pb.type === 'POWER') {
    if (pa.type !== pb.type) return 'bad';
    if (pa.protocol === 'POWER_OUT' && pb.protocol === 'POWER_OUT') return 'bad';
    const [src, dst, dstDef] = pa.protocol === 'POWER_OUT' ? [ca!, cb!, defOf(cb!)!] : [cb!, ca!, defOf(ca!)!];
    const srcDef = defOf(src)!;
    const v = srcDef.isRegulator ? num(src, 'outputVoltageV', srcDef.regulatorOutputV ?? 0) : num(src, 'voltageV', srcDef.outputVoltageV ?? 0);
    const max = dstDef.isRegulator ? dstDef.regulatorInputMaxV : dstDef.maxVoltageV;
    const min = dstDef.isRegulator ? dstDef.regulatorInputMinV : dstDef.minVoltageV;
    void dst;
    if (pa.protocol === pb.protocol) return 'ok';
    return (max && v > max * 1.001) || (min && v < min * 0.97) ? 'bad' : 'good';
  }
  const mates = pa.protocol ? MATE[pa.protocol] : undefined;
  if (mates && pb.protocol) return mates.includes(pb.protocol) ? 'good' : pb.protocol === 'GPIO' || pa.protocol === 'GPIO' ? 'ok' : 'bad';
  if (pa.type === 'SIGNAL_OUT' && pb.type === 'SIGNAL_OUT') return 'bad';
  return 'ok';
}

export type WireRole = 'power' | 'ground' | 'sda' | 'scl' | 'tx' | 'rx' | 'spi' | 'pwm' | 'signal';
export const WIRE_COLORS: Record<WireRole, string> = {
  power: '#d8352a', ground: '#23282b', sda: '#2f73c9', scl: '#e8b71d', tx: '#2f9e5f', rx: '#eef1f0',
  spi: '#8a56c2', pwm: '#f08a24', signal: '#7a9aa8',
};
export const WIRE_NAMES: Record<WireRole, string> = {
  power: 'Red', ground: 'Black', sda: 'Blue', scl: 'Yellow', tx: 'Green', rx: 'White', spi: 'Purple', pwm: 'Orange', signal: 'Grey',
};

export function wireRole(sheet: CircuitSheet, w: Wire): WireRole {
  const roles = [w.pinA, w.pinB].map(ref => {
    const c = ref && sheet.components.find(x => x.id === ref.componentId);
    return { def: c && defOf(c), pin: c && pinOf(c, ref!.pinId) };
  });
  if (roles.some(r => r.pin?.type === 'GROUND')) return 'ground';
  if (roles.some(r => r.pin?.type === 'POWER') || roles.some(r => r.def?.switchKind || r.def?.id === 'polyfuse')) return 'power';
  for (const r of roles) {
    switch (r.pin?.protocol) {
      case 'I2C_SDA': return 'sda';
      case 'I2C_SCL': return 'scl';
      case 'UART_TX': return 'tx';
      case 'UART_RX': return 'rx';
      case 'SPI_MOSI': case 'SPI_MISO': case 'SPI_SCK': case 'SPI_CS': return 'spi';
      case 'PWM': return 'pwm';
    }
  }
  return 'signal';
}
