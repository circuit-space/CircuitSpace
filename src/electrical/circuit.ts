import type { CircuitSheet, ComponentDefinition, ComponentInstance } from '../types';
import { CATALOG_BY_ID } from '../catalog';

/**
 * DC operating-point solver.
 *
 * Every wire group becomes a node, every part becomes conductances and current
 * sources between nodes, and nodal analysis gives the voltages. Diodes, LEDs,
 * transistors and regulators depend on the answer, so it repeats until settled.
 */

export interface SolveOptions {
  /** Switches standing open */
  open?: ReadonlySet<string>;
  /** Use each load's peak draw */
  peak?: boolean;
}

export interface Solution {
  nodeOf: Map<string, number>;
  /** Volts at a pin, or null when nothing drives that part of the circuit */
  volts: (componentId: string, pinId: string) => number | null;
  /** Milliamps through a switch, fuse, lamp or LED */
  through: Map<string, number>;
  /** Milliamps out of each battery */
  sourceMa: Map<string, number>;
  /** Milliamps out of each regulator */
  regulatorMa: Map<string, number>;
  /** Milliamps drawn by each load */
  loadMa: Map<string, number>;
  /** Parts currently running */
  powered: Set<string>;
}

export const pinKey = (componentId: string, pinId: string) => `${componentId}::${pinId}`;

export const num = (c: ComponentInstance, key: string, fallback: number): number => {
  const v = Number(c.properties[key]);
  return c.properties[key] !== undefined && Number.isFinite(v) ? v : fallback;
};

export function supplyPins(def: ComponentDefinition) {
  const inputs = def.pins.filter(p => p.type === 'POWER' && p.protocol === 'POWER_IN');
  return {
    vin: inputs.find(p => p.required) ?? inputs[0],
    alt: inputs.filter(p => !p.required),
    gnd: def.pins.find(p => p.type === 'GROUND'),
    out: def.pins.find(p => p.type === 'POWER' && p.protocol === 'POWER_OUT'),
  };
}

function gaussSolve(G: Float64Array[], I: Float64Array): Float64Array {
  const n = I.length;
  for (let k = 0; k < n; k++) {
    let p = k;
    for (let r = k + 1; r < n; r++) if (Math.abs(G[r][k]) > Math.abs(G[p][k])) p = r;
    if (p !== k) {
      [G[p], G[k]] = [G[k], G[p]];
      const t = I[p]; I[p] = I[k]; I[k] = t;
    }
    const d = G[k][k];
    if (Math.abs(d) < 1e-18) continue;
    for (let r = k + 1; r < n; r++) {
      const f = G[r][k] / d;
      if (f === 0) continue;
      for (let c = k; c < n; c++) G[r][c] -= f * G[k][c];
      I[r] -= f * I[k];
    }
  }
  const x = new Float64Array(n);
  for (let k = n - 1; k >= 0; k--) {
    let s = I[k];
    for (let c = k + 1; c < n; c++) s -= G[k][c] * x[c];
    x[k] = Math.abs(G[k][k]) < 1e-18 ? 0 : s / G[k][k];
  }
  return x;
}

export function solveCircuit(sheet: CircuitSheet, options: SolveOptions = {}): Solution {
  const { open, peak } = options;

  // ── Nodes: union pins joined by wires ──
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(k, r);
    return r;
  };
  const parts = sheet.components
    .map(c => ({ c, def: CATALOG_BY_ID[c.definitionId] }))
    .filter((p): p is { c: ComponentInstance; def: ComponentDefinition } => !!p.def);
  for (const { c, def } of parts) for (const p of def.pins) parent.set(pinKey(c.id, p.id), pinKey(c.id, p.id));
  for (const w of sheet.wires) {
    if (!w.pinA || !w.pinB) continue;
    const a = pinKey(w.pinA.componentId, w.pinA.pinId);
    const b = pinKey(w.pinB.componentId, w.pinB.pinId);
    if (parent.has(a) && parent.has(b)) parent.set(find(a), find(b));
  }
  const nodeOf = new Map<string, number>();
  const rootIndex = new Map<string, number>();
  for (const k of parent.keys()) {
    const r = find(k);
    if (!rootIndex.has(r)) rootIndex.set(r, rootIndex.size);
    nodeOf.set(k, rootIndex.get(r)!);
  }
  const n = rootIndex.size;
  const node = (c: ComponentInstance, pin: string) => nodeOf.get(pinKey(c.id, pin)) ?? -1;

  const groundCount = new Float64Array(n);
  const signalDriven = new Set<number>();
  for (const { c, def } of parts) {
    for (const p of def.pins) {
      if (p.type === 'GROUND') groundCount[node(c, p.id)]++;
      if ((def.id === 'led_indicator' && p.id === 'anode') || (def.id === 'buzzer' && p.id === 'pos') ||
          (def.id === 'rgb_led' && p.type === 'SIGNAL_IN') || p.id === 'gate' || p.id === 'base') {
        signalDriven.add(node(c, p.id));
      }
    }
  }

  let V: Float64Array = new Float64Array(n);
  const powered = new Set<string>();
  const regIn = new Map<string, number>();
  const regOn = new Set<string>();
  const conducting = new Set<string>();
  const through = new Map<string, number>();
  const sourceMa = new Map<string, number>();
  const regulatorMa = new Map<string, number>();
  const loadMa = new Map<string, number>();
  let island = new Int32Array(n);
  let liveIsland = new Set<number>();

  const isClosed = (c: ComponentInstance) => !open?.has(c.id);

  for (let iter = 0; iter < 24; iter++) {
    const G = Array.from({ length: n }, () => new Float64Array(n));
    const I = new Float64Array(n);
    const link = Array.from({ length: n }, (_, i) => i);
    const root = (i: number) => { while (link[i] !== i) i = link[i]; return i; };

    const conduct = (a: number, b: number, g: number) => {
      if (a < 0 || b < 0 || a === b) return;
      G[a][a] += g; G[b][b] += g; G[a][b] -= g; G[b][a] -= g;
      if (g > 1e-7) link[root(a)] = root(b);
    };
    const source = (from: number, to: number, amps: number) => {
      if (from < 0 || to < 0) return;
      I[to] += amps; I[from] -= amps;
    };
    const taps: { id: string; run: (v: Float64Array) => void }[] = [];

    for (const { c, def } of parts) {
      const { vin, alt, gnd, out } = supplyPins(def);

      // Battery: ideal source behind its internal resistance
      if (def.isSource && out && gnd) {
        const p = node(c, out.id), m = node(c, gnd.id);
        const emf = num(c, 'voltageV', def.outputVoltageV ?? 0);
        const r = def.internalOhm ?? 0.1;
        conduct(p, m, 1 / r);
        source(m, p, emf / r);
        taps.push({ id: c.id, run: v => sourceMa.set(c.id, p === m ? (emf / r) * 1000 : ((emf - (v[p] - v[m])) / r) * 1000) });
        continue;
      }

      // Regulator: stiff output, and an input draw taken from the last pass
      if (def.isRegulator && vin && gnd && out) {
        const vi = node(c, vin.id), g = node(c, gnd.id), vo = node(c, out.id);
        const target = num(c, 'outputVoltageV', def.regulatorOutputV ?? 0);
        for (const extra of def.pins) if (extra.type === 'GROUND' && extra.id !== gnd.id) conduct(node(c, extra.id), g, 100);
        const drop = V[vi] - V[g];
        const linear = def.id.startsWith('ldo');
        const eff = linear ? 1 : def.regulatorEfficiency ?? 0.85;
        if (regOn.has(c.id)) {
          const level = linear ? Math.min(target, Math.max(0, drop - (def.regulatorDropoutV ?? 0.2))) : target;
          const r = 0.03;
          conduct(vo, g, 1 / r);
          source(g, vo, level / r);
          const draw = Math.max(0, regIn.get(c.id) ?? 0);
          conduct(vi, g, draw / 1000 / Math.max(drop, 0.5));
          taps.push({ id: c.id, run: v => {
            const outMa = Math.max(0, ((level - (v[vo] - v[g])) / r) * 1000);
            regulatorMa.set(c.id, outMa);
            const vinNow = Math.max(0.5, v[vi] - v[g]);
            const want = linear ? outMa : (outMa * level) / (vinNow * eff);
            regIn.set(c.id, (regIn.get(c.id) ?? 0) * 0.4 + (want + (def.nominalCurrentMa ?? 5)) * 0.6);
          } });
        } else {
          conduct(vi, g, 1e-6);
          regulatorMa.set(c.id, 0);
        }
        continue;
      }

      // Switches, fuses, shunts and distribution boards
      if (def.through?.length) {
        const closed = !def.switchKind || isClosed(c);
        for (const t of def.through) {
          const a = node(c, t.a), b = node(c, t.b);
          if (closed) conduct(a, b, 1 / t.ohm);
          taps.push({ id: c.id, run: v => {
            const ma = closed && a !== b ? Math.abs((v[a] - v[b]) / t.ohm) * 1000 : 0;
            through.set(c.id, def.through!.length > 1 ? (through.get(c.id) ?? 0) + ma : ma);
          } });
        }
      }

      const diode = (id: string, a: number, b: number, vf: number, r: number, report = true) => {
        const key = `${c.id}:${id}`;
        if (conducting.has(key)) { conduct(a, b, 1 / r); source(b, a, vf / r); }
        else conduct(a, b, 1e-8);
        taps.push({ id: key, run: v => {
          const x = v[a] - v[b];
          const ma = conducting.has(key) ? Math.max(0, ((x - vf) / r) * 1000) : 0;
          if (report) through.set(c.id, (id === 'g' || id === 'b' ? through.get(c.id) ?? 0 : 0) + ma);
        } });
      };
      if (def.lamp) { diode('d', node(c, def.lamp.a), node(c, def.lamp.b), def.lamp.vf, def.lamp.ohm); continue; }

      switch (def.id) {
        case 'led_indicator': diode('d', node(c, 'anode'), node(c, 'cathode'), num(c, 'forwardVoltageV', 2), 12); continue;
        case 'rgb_led':
          for (const ch of ['r', 'g', 'b']) diode(ch, node(c, ch), node(c, 'gnd'), ch === 'r' ? 1.9 : 2.9, 12);
          continue;
        case 'diode': diode('d', node(c, 'anode'), node(c, 'cathode'), num(c, 'forwardVoltageV', 0.7), 0.05); continue;
        case 'schottky_diode': diode('d', node(c, 'anode'), node(c, 'cathode'), num(c, 'forwardVoltageV', 0.3), 0.04); continue;
        case 'resistor': conduct(node(c, 'a'), node(c, 'b'), 1 / Math.max(0.01, num(c, 'valueOhm', 330))); continue;
        case 'pullup_resistor': conduct(node(c, 'top'), node(c, 'sig'), 1 / Math.max(1, num(c, 'valueOhm', 4700))); continue;
        case 'pulldown_resistor': conduct(node(c, 'sig'), node(c, 'gnd'), 1 / Math.max(1, num(c, 'valueOhm', 10000))); continue;
        case 'mosfet_n': {
          const on = V[node(c, 'gate')] - V[node(c, 'source')] > num(c, 'vgsthV', 2);
          conduct(node(c, 'drain'), node(c, 'source'), on ? 20 : 1e-8);
          continue;
        }
        case 'transistor_npn': {
          const on = V[node(c, 'base')] - V[node(c, 'emitter')] > 0.6;
          conduct(node(c, 'collector'), node(c, 'emitter'), on ? 5 : 1e-8);
          conduct(node(c, 'base'), node(c, 'emitter'), 1e-4);
          continue;
        }
        case 'buzzer': {
          const a = node(c, 'pos'), b = node(c, 'neg');
          conduct(a, b, 0.005);
          taps.push({ id: c.id, run: v => through.set(c.id, Math.max(0, (v[a] - v[b]) * 5)) });
          continue;
        }
      }

      // Everything else with a supply pin is a load
      if (vin && gnd) {
        const g = node(c, gnd.id);
        const feed = [vin, ...alt].map(p => node(c, p.id)).find(i => i >= 0 && V[i] - V[g] > 0.5) ?? node(c, vin.id);
        for (const extra of def.pins) if (extra.type === 'GROUND' && extra.id !== gnd.id) conduct(node(c, extra.id), g, 100);

        let enabled = true;
        if (def.enablePins) {
          const [a, b] = def.enablePins.map(p => node(c, p));
          // The switch loop is sensed with a weak pull-up inside the altimeter
          enabled = a === b || loopClosed(c, a, b);
        }
        const nominal = num(c, 'nominalCurrentMa', def.nominalCurrentMa ?? 0);
        const ma = peak ? def.maxCurrentMa ?? nominal * 1.5 : nominal;
        const ref = def.nominalVoltageV ?? def.maxVoltageV ?? 5;
        const on = enabled && powered.has(c.id);
        conduct(feed, g, on ? ma / 1000 / ref + 1e-6 : 1e-7);
        taps.push({ id: c.id, run: v => loadMa.set(c.id, on ? Math.max(0, v[feed] - v[g]) * (ma / ref) : 0) });
        if (!enabled) powered.delete(c.id);

        if (on) {
          for (const p of def.pins) {
            if ((p.protocol === 'PWM' || p.protocol === 'GPIO') && p.type === 'SIGNAL_OUT' && signalDriven.has(node(c, p.id))) {
              const o = node(c, p.id);
              conduct(o, g, 1 / 50);
              source(g, o, Math.max(0, V[feed] - V[g]) / 50);
            }
          }
        }
      }
    }

    // One reference per island so nothing floats
    const best = new Map<number, number>();
    for (let i = 0; i < n; i++) {
      const r = root(i);
      island[i] = r;
      const cur = best.get(r);
      if (cur === undefined || groundCount[i] > groundCount[cur]) best.set(r, i);
    }
    for (const ref of best.values()) G[ref][ref] += 1;
    for (let i = 0; i < n; i++) G[i][i] += 1e-10;

    const next = gaussSolve(G, I);
    through.clear(); sourceMa.clear(); regulatorMa.clear(); loadMa.clear();
    for (const t of taps) t.run(next);

    // ── Update everything that depends on the voltages ──
    let moved = 0;
    for (let i = 0; i < n; i++) moved = Math.max(moved, Math.abs(next[i] - V[i]));
    let flipped = false;
    const flip = (set: Set<string>, key: string, on: boolean) => {
      if (set.has(key) !== on) { flipped = true; if (on) set.add(key); else set.delete(key); }
    };
    for (const { c, def } of parts) {
      const { vin, alt, gnd } = supplyPins(def);
      if (def.isRegulator && vin && gnd) {
        const drop = next[node(c, vin.id)] - next[node(c, gnd.id)];
        const min = Math.max(1, (def.regulatorInputMinV ?? 2) * 0.75);
        flip(regOn, c.id, drop > min);
        flip(powered, c.id, drop > min);
      } else if (!def.isSource && vin && gnd && def.id !== 'pullup_resistor') {
        const g = next[node(c, gnd.id)];
        const drop = Math.max(...[vin, ...alt].map(p => next[node(c, p.id)] - g));
        let ok = drop >= (def.minVoltageV ?? 1.8) * 0.97;
        if (ok && def.enablePins) {
          const [a, b] = def.enablePins.map(p => node(c, p));
          ok = a === b || loopClosed(c, a, b);
        }
        flip(powered, c.id, ok);
      }
      const diodes: [string, number, number, number][] = def.lamp
        ? [['d', node(c, def.lamp.a), node(c, def.lamp.b), def.lamp.vf]]
        : def.id === 'led_indicator' ? [['d', node(c, 'anode'), node(c, 'cathode'), num(c, 'forwardVoltageV', 2)]]
        : def.id === 'rgb_led' ? ['r', 'g', 'b'].map(ch => [ch, node(c, ch), node(c, 'gnd'), ch === 'r' ? 1.9 : 2.9])
        : def.id === 'diode' ? [['d', node(c, 'anode'), node(c, 'cathode'), num(c, 'forwardVoltageV', 0.7)]]
        : def.id === 'schottky_diode' ? [['d', node(c, 'anode'), node(c, 'cathode'), num(c, 'forwardVoltageV', 0.3)]]
        : [];
      for (const [id, a, b, vf] of diodes) flip(conducting, `${c.id}:${id}`, next[a] - next[b] > vf - 1e-6);
    }
    V = next;
    liveIsland = new Set();
    for (const { c, def } of parts) {
      const { out } = supplyPins(def);
      if (def.isSource && out) liveIsland.add(island[node(c, out.id)]);
    }
    if (iter > 3 && !flipped && moved < 1e-4) break;
  }

  /** True when a closed switch joins the two sense terminals. */
  function loopClosed(self: ComponentInstance, a: number, b: number): boolean {
    const seen = new Set([a]);
    const queue = [a];
    while (queue.length) {
      const at = queue.pop()!;
      for (const { c, def } of parts) {
        if (c.id === self.id || !def.through || (def.switchKind && !isClosed(c))) continue;
        for (const t of def.through) {
          const x = node(c, t.a), y = node(c, t.b);
          const other = x === at ? y : y === at ? x : -1;
          if (other >= 0 && !seen.has(other)) { if (other === b) return true; seen.add(other); queue.push(other); }
        }
      }
    }
    return false;
  }

  return {
    nodeOf,
    volts: (componentId, pinId) => {
      const i = nodeOf.get(pinKey(componentId, pinId));
      if (i === undefined || !liveIsland.has(island[i])) return null;
      return Math.abs(V[i]) < 1e-3 ? 0 : V[i];
    },
    through, sourceMa, regulatorMa, loadMa, powered,
  };
}
