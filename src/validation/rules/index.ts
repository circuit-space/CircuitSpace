import type {
  AnalysisResult, CheckGroup, ComponentDefinition, ComponentInstance, FixAction, Net, PinDefinition,
  Project, RuleSet, ValidationIssue, ValidationSeverity,
} from '../../types';
import { CATALOG_BY_ID } from '../../catalog';
import { bodyOf } from '../../catalog/bodies';
import { analyzeCircuit } from '../../electrical/analysisEngine';
import { autoWire } from '../../electrical/autowire';
import { num, pinKey, solveCircuit, supplyPins, type Solution } from '../../electrical/circuit';
import { autoPlace, footprint, onSled } from '../../electrical/layout';
import { buildNetGraph } from '../../electrical/netGraph';
import { stability, type Stability } from '../../rocket/aero';
import { massLimit } from '../../electrical/mass';
import { ARC, FT_PER_M, bayInnerMm, flightInput, massBudget, rocketLengthMm, sledSize } from '../../rocket/config';
import { simulate, type Flight } from '../../rocket/sim';

interface Part { c: ComponentInstance; def: ComponentDefinition; name: string }
interface NetPin { part: Part; pin: PinDefinition }

interface Context {
  project: Project;
  parts: Part[];
  nets: Net[];
  /** Every part and pin on each net with at least two pins */
  joined: { net: Net; pins: NetPin[] }[];
  netOf: Map<string, Net>;
  sol: Solution;
  peak: Solution;
  /** Same circuit with every switch standing open */
  off: Solution;
  analysis: AnalysisResult;
  flight: Flight | null;
  stable: Stability | null;
}

type Finding = {
  severity: Exclude<ValidationSeverity, 'passed'>;
  title: string;
  message: string;
  part?: Part;
  net?: Net;
  fix?: { label: string; action: FixAction };
  key?: string;
};

interface Check {
  id: string;
  group: CheckGroup;
  /** Shown when the check finds nothing wrong */
  pass: string;
  sets?: RuleSet[];
  when?: (x: Context) => boolean;
  run: (x: Context) => Finding[];
}

const v = (n: number) => `${Number(n.toFixed(1))} V`;
const amps = (n: number) => (n >= 1 ? `${Number(n.toFixed(1))} A` : `${Math.round(n * 1000)} mA`);
const list = (xs: string[]) => (xs.length < 2 ? xs[0] ?? '' : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const FLIGHT: RuleSet[] = ['arc2027', 'sport'];

const isWired = (x: Context, p: Part, pinId: string) => (x.netOf.get(pinKey(p.c.id, pinId))?.pins.length ?? 0) > 1;
const supplyV = (s: Solution, p: Part): number | null => {
  const { vin, gnd } = supplyPins(p.def);
  if (!vin || !gnd) return null;
  const a = s.volts(p.c.id, vin.id), b = s.volts(p.c.id, gnd.id);
  return a == null || b == null ? null : a - b;
};
const limits = (def: ComponentDefinition) => def.isRegulator
  ? { min: def.regulatorInputMinV, max: def.regulatorInputMaxV }
  : { min: def.minVoltageV, max: def.maxVoltageV };
const isLoad = (p: Part) => !p.def.isSource && p.def.id !== 'pullup_resistor' && p.def.id !== 'power_dist_module' && !!supplyPins(p.def).vin && !!supplyPins(p.def).gnd;
const LOOSE = new Set(['jl_chute_release']);

const CHECKS: Check[] = [
  // ── Circuit ────────────────────────────────────────────────────────────────
  {
    id: 'ERC001', group: 'Circuit', pass: 'All required pins are connected',
    run: x => x.parts.flatMap(p => {
      const open = p.def.pins.filter(q => q.required && !isWired(x, p, q.id));
      if (!open.length) return [];
      const all = open.length === p.def.pins.filter(q => q.required).length;
      const canFix = autoWire(x.project.sheets[0], p.c.id).length > 0;
      return [{
        severity: 'error', part: p,
        title: all ? `${p.name} is not connected` : `${p.name} is missing a connection`,
        message: `The ${list(open.map(q => q.label))} ${open.length > 1 ? 'pins need' : 'pin needs'} to be connected before this part will work.`,
        fix: canFix ? { label: 'Connect wires', action: { type: 'autowire', componentId: p.c.id } } : undefined,
      }];
    }),
  },
  {
    id: 'ERC002', group: 'Circuit', pass: 'All wires are connected at both ends',
    run: x => {
      const real = (r?: { componentId: string; pinId: string }) => !!r && x.netOf.has(pinKey(r.componentId, r.pinId));
      const loose = x.project.sheets[0].wires.filter(w => !real(w.pinA) || !real(w.pinB)).map(w => w.id);
      return loose.length ? [{
        severity: 'warning', title: loose.length === 1 ? 'One wire is not connected at both ends' : `${loose.length} wires are not connected at both ends`,
        message: 'These wires do not carry any current. Remove them or connect them to the correct pins.',
        fix: { label: 'Remove loose wires', action: { type: 'remove-wires', wireIds: loose } },
      }] : [];
    },
  },
  {
    id: 'ERC004', group: 'Circuit', pass: 'The circuit has a battery',
    run: x => x.parts.some(p => p.def.pins.length && !p.def.isSource) && !x.parts.some(p => p.def.isSource) ? [{
      severity: 'error', title: 'The circuit has no battery', message: 'Add a battery to supply power to the parts in this design.',
      fix: { label: 'Add a battery', action: { type: 'add-part', definitionId: x.project.ruleSet === 'ground' ? 'lipo_3s' : 'lipo_2s_300' } },
    }] : [],
  },
  {
    id: 'ERC005', group: 'Circuit', pass: 'All ground connections lead back to a battery',
    run: x => {
      const home = new Set(x.parts.filter(p => p.def.isSource).map(p => x.netOf.get(pinKey(p.c.id, 'neg'))?.id));
      return x.parts.filter(p => isLoad(p) || p.def.isRegulator).flatMap(p => {
        const { gnd } = supplyPins(p.def);
        if (!gnd || !isWired(x, p, gnd.id) || !home.size) return [];
        return home.has(x.netOf.get(pinKey(p.c.id, gnd.id))!.id) || x.sol.volts(p.c.id, gnd.id) != null ? [] : [{
          severity: 'error' as const, part: p, title: `${p.name} is not grounded`,
          message: 'The ground pin is connected to another part, but that connection does not lead back to the negative terminal of a battery.',
        }];
      });
    },
  },
  {
    id: 'ERC006', group: 'Circuit', pass: 'No short circuits',
    run: x => {
      const out: Finding[] = [];
      for (const { net, pins } of x.joined) {
        const power = pins.find(p => p.pin.type === 'POWER'), ground = pins.find(p => p.pin.type === 'GROUND');
        if (power && ground) out.push({
          severity: 'error', net, part: power.part, key: net.id, title: 'Power is shorted to ground',
          message: `${power.pin.label} on the ${power.part.name} is connected directly to ${ground.pin.label} on the ${ground.part.name}. A LiPo battery that is shorted like this can catch fire.`,
        });
      }
      if (!out.length) for (const p of x.parts.filter(q => q.def.isSource)) {
        const ma = x.sol.sourceMa.get(p.c.id) ?? 0;
        const emf = num(p.c, 'voltageV', p.def.outputVoltageV ?? 0);
        if (ma > (emf / (p.def.internalOhm ?? 0.1)) * 700) out.push({
          severity: 'error', part: p, title: `${p.name} is shorted`,
          message: 'When the switches are on, the positive terminal of this battery connects directly to its negative terminal.',
        });
      }
      return out;
    },
  },
  {
    id: 'ERC008', group: 'Circuit', pass: 'No outputs are connected to each other',
    run: x => x.joined.flatMap(({ net, pins }) => {
      const outs = pins.filter(p => p.pin.type === 'SIGNAL_OUT' && !p.pin.protocol?.startsWith('I2C'));
      if (outs.length < 2) return [];
      const uart = outs.every(p => p.pin.protocol === 'UART_TX');
      return [{
        severity: 'error' as const, net, part: outs[0].part, key: net.id,
        title: uart ? 'Two transmit pins are connected to each other' : 'Two outputs are connected to each other',
        message: uart
          ? `The ${outs[0].part.name} and the ${outs[1].part.name} are both transmitting on the same wire. Connect the TX pin on each part to the RX pin on the other.`
          : `${outs[0].pin.label} on the ${outs[0].part.name} and ${outs[1].pin.label} on the ${outs[1].part.name} are both outputs, so they will conflict with each other and may be damaged.`,
      }];
    }),
  },
  {
    id: 'ERC009', group: 'Circuit', pass: 'Each supply voltage has a single source',
    run: x => x.joined.flatMap(({ net, pins }) => {
      const srcs = pins.filter(p => p.pin.protocol === 'POWER_OUT');
      return srcs.length < 2 ? [] : [{
        severity: 'error' as const, net, part: srcs[0].part, key: net.id, title: 'Two power supplies are connected to each other',
        message: `The ${srcs[0].part.name} and the ${srcs[1].part.name} both supply the same wire, so one of them can push current back into the other.`,
      }];
    }),
  },
  {
    id: 'ERC024', group: 'Circuit', pass: 'All data pins are connected to the correct pins',
    run: x => x.joined.flatMap(({ net, pins }) => {
      const of = (proto: string) => pins.find(p => p.pin.protocol === proto);
      for (const [a, b] of [['I2C_SDA', 'I2C_SCL'], ['SPI_MOSI', 'SPI_MISO'], ['CAN_H', 'CAN_L'], ['SPI_SCK', 'SPI_MOSI'], ['UART_TX', 'I2C_SDA'], ['UART_RX', 'I2C_SDA']]) {
        const p = of(a), q = of(b);
        if (p && q) return [{
          severity: 'error' as const, net, part: q.part, key: net.id, title: `${p.pin.label} is connected to ${q.pin.label}`,
          message: `${p.pin.label} on the ${p.part.name} and ${q.pin.label} on the ${q.part.name} carry different signals, so the two parts will not be able to communicate.`,
        }];
      }
      const signal = pins.find(p => p.pin.type.startsWith('SIGNAL') && p.pin.protocol !== 'GPIO');
      const rail = pins.find(p => p.pin.type === 'POWER' || p.pin.type === 'GROUND');
      return signal && rail && !['rgb_led', 'buzzer', 'led_indicator'].includes(signal.part.def.id) && signal.pin.protocol !== 'SPI_CS' ? [{
        severity: 'error' as const, net, part: signal.part, key: net.id, title: `${signal.pin.label} on the ${signal.part.name} is connected to power or ground`,
        message: `This data pin is connected to ${rail.pin.label} on the ${rail.part.name}. It cannot send or receive data while it is held at a fixed voltage.`,
      }] : [];
    }),
  },
  {
    id: 'ERC020', group: 'Circuit', pass: 'All I2C addresses are unique',
    run: x => x.joined.flatMap(({ net, pins }) => {
      const seen = new Map<string, Part[]>();
      for (const { part, pin } of pins) {
        if (pin.protocol !== 'I2C_SDA' || pin.i2cAddress === undefined) continue;
        const a = String(part.c.properties.i2cAddr ?? `0x${pin.i2cAddress.toString(16)}`).toLowerCase();
        seen.set(a, [...(seen.get(a) ?? []), part]);
      }
      return [...seen].filter(([, ps]) => ps.length > 1).map(([addr, ps]) => {
        const last = ps[ps.length - 1];
        const alt = `0x${(parseInt(addr, 16) ^ 1).toString(16).toUpperCase()}`;
        return {
          severity: 'error' as const, net, part: last, key: `${net.id}${addr}`, title: `Two parts share the I2C address ${addr.replace(/x(.*)/, (_, h) => `x${h.toUpperCase()}`)}`,
          message: `The ${list(ps.map(p => p.name))} use the same address, so the controller cannot tell them apart. Most boards have a jumper that lets you change the address.`,
          fix: seen.has(alt.toLowerCase()) ? undefined : { label: `Change ${last.c.refDes} to ${alt}`, action: { type: 'set-prop' as const, componentId: last.c.id, key: 'i2cAddr', value: alt } },
        };
      });
    }),
  },
  {
    id: 'ERC021', group: 'Circuit', pass: 'All parts have unique labels',
    run: x => {
      const seen = new Set<string>();
      return x.parts.filter(p => seen.has(p.c.refDes) || !seen.add(p.c.refDes)).map(p => ({
        severity: 'warning' as const, part: p, title: `Two parts are labeled ${p.c.refDes}`, message: 'Give each part its own label so that your parts list and wire list are clear.',
        fix: { label: 'Rename part', action: { type: 'rename' as const, componentId: p.c.id } },
      }));
    },
  },
  {
    id: 'ERC023', group: 'Circuit', pass: 'The I2C bus has pull-up resistors',
    run: x => x.joined.flatMap(({ net, pins }) => {
      if (net.pins.length < 2 || !pins.some(p => p.pin.protocol === 'I2C_SDA') || pins.some(p => p.part.def.id === 'pullup_resistor')) return [];
      const host = pins.find(p => p.part.def.category === 'Compute') ?? pins[0];
      return [{
        severity: 'info' as const, net, part: host.part, key: net.id, title: 'The I2C bus has no pull-up resistors',
        message: 'Many breakout boards already include pull-up resistors. If yours do not, connect a 4.7 kΩ resistor from each I2C line to 3.3 V.',
        fix: { label: 'Add pull-up resistors', action: { type: 'add-pullups' as const, componentId: host.part.c.id } },
      }];
    }),
  },
  {
    id: 'ERC025', group: 'Circuit', pass: 'All transistors stay off during startup', when: x => x.parts.some(p => p.def.id === 'mosfet_n'),
    run: x => x.parts.filter(p => p.def.id === 'mosfet_n' && isWired(x, p, 'gate') &&
      !x.netOf.get(pinKey(p.c.id, 'gate'))!.pins.some(q => ['pulldown_resistor', 'resistor'].includes(x.parts.find(r => r.c.id === q.componentId)!.def.id))).map(p => ({
        severity: 'warning' as const, part: p, title: `${p.name} may turn on during startup`,
        message: 'The controller does not drive its pins while it starts up. Add a pull-down resistor from the gate to ground to keep this transistor off.',
      })),
  },
  {
    id: 'ERC026', group: 'Circuit', pass: 'All parts have the correct polarity',
    run: x => x.parts.flatMap(p => {
      const { vin, gnd } = supplyPins(p.def);
      const ends: [string, string] | null = isLoad(p) || p.def.isRegulator ? [vin!.id, gnd!.id]
        : p.def.id === 'led_indicator' ? ['anode', 'cathode']
        : p.def.id === 'capacitor' && String(p.c.properties.type ?? '').toLowerCase().includes('electro') ? ['pos', 'neg'] : null;
      if (!ends) return [];
      const a = x.sol.volts(p.c.id, ends[0]), b = x.sol.volts(p.c.id, ends[1]);
      return a != null && b != null && a - b < -0.5 ? [{
        severity: 'error' as const, part: p, title: `${p.name} is connected backwards`, message: `The positive side is ${v(b - a)} lower than the negative side. Swap the two connections.`,
      }] : [];
    }),
  },
  {
    id: 'ERC031', group: 'Circuit', pass: 'LED current is within its limit', when: x => x.parts.some(p => p.def.id === 'led_indicator'),
    run: x => x.parts.filter(p => p.def.id === 'led_indicator' && (x.sol.through.get(p.c.id) ?? 0) > (p.def.maxCurrentMa ?? 30)).map(p => ({
      severity: 'error' as const, part: p, title: `${p.name} will burn out`,
      message: `About ${amps((x.sol.through.get(p.c.id) ?? 0) / 1000)} would flow through this LED, which is more than it can handle. Add a 220 Ω resistor in series with it.`,
    })),
  },

  // ── Power ──────────────────────────────────────────────────────────────────
  {
    id: 'ERC010', group: 'Power', pass: 'No part is over its maximum voltage',
    run: x => x.parts.filter(p => isLoad(p) || p.def.isRegulator).flatMap(p => {
      const have = supplyV(x.sol, p), { max } = limits(p.def);
      return have != null && max && have > max * 1.002 ? [{
        severity: 'error' as const, part: p, title: `${p.name} is over its maximum voltage`,
        message: `This part is rated for up to ${v(max)}, but it is connected to ${v(have)}. Connect it to a lower supply voltage.`,
      }] : [];
    }),
  },
  {
    id: 'ERC011', group: 'Power', pass: 'All parts receive enough voltage',
    run: x => x.parts.filter(p => isLoad(p) || p.def.isRegulator).flatMap(p => {
      const have = supplyV(x.sol, p), { min } = limits(p.def);
      const { vin, gnd } = supplyPins(p.def);
      if (!min || !isWired(x, p, vin!.id) || !isWired(x, p, gnd!.id)) return [];
      if (have != null && have >= min * 0.97) return [];
      if (have != null && have < -0.5) return [];
      return [{
        severity: 'error' as const, part: p, title: have && have > 0.3 ? `${p.name} does not receive enough voltage` : `${p.name} is not powered`,
        message: have && have > 0.3 ? `This part needs at least ${v(min)}, but it only receives ${v(have)}.` : 'The power pin is not connected to a battery or to a working regulator.',
      }];
    }),
  },
  {
    id: 'ERC012', group: 'Power', pass: 'All logic levels are compatible', when: x => x.parts.some(p => p.def.id === 'arduino_nano'),
    run: x => x.joined.flatMap(({ net, pins }) => {
      const five = pins.find(p => p.part.def.id === 'arduino_nano' && /SIGNAL/.test(p.pin.type) && p.pin.type !== 'SIGNAL_IN');
      const low = five && pins.find(p => p.part !== five.part && /SIGNAL/.test(p.pin.type) && (p.part.def.maxVoltageV ?? 9) <= 3.7);
      return low ? [{
        severity: 'warning' as const, net, part: low.part, key: net.id, title: `${low.part.name} receives a 5 V signal`,
        message: `The Arduino Nano sends 5 V signals from ${five!.pin.label}, but this part is rated for ${v(low.part.def.maxVoltageV!)}. Use a level shifter or choose a 3.3 V controller.`,
      }] : [];
    }),
  },
  {
    id: 'ERC014', group: 'Power', pass: 'All regulators have enough input voltage', when: x => x.analysis.regulators.length > 0,
    run: x => x.analysis.regulators.filter(r => r.headroomV != null && r.inputVoltageV! > 0.5 && r.headroomV < 0 && !r.name.toLowerCase().includes('boost')).map(r => {
      const part = x.parts.find(p => p.c.id === r.componentId)!;
      return {
        severity: 'warning' as const, part, title: `${r.name} cannot maintain ${v(r.outputVoltageV)}`,
        message: `This regulator needs an input of about ${v(r.outputVoltageV + (part.def.regulatorDropoutV ?? 0))}, but it only receives ${v(r.inputVoltageV!)}. Its output voltage will drop as a result.`,
      };
    }),
  },
  {
    id: 'ERC015', group: 'Power', pass: 'All regulators are within their current rating', when: x => x.analysis.regulators.length > 0,
    run: x => x.analysis.regulators.filter(r => r.utilizationPercent > 85).map(r => ({
      severity: r.isOverloaded ? 'error' as const : 'warning' as const, part: x.parts.find(p => p.c.id === r.componentId),
      title: r.isOverloaded ? `${r.name} is overloaded` : `${r.name} is close to its current limit`,
      message: `The parts connected to this regulator can use up to ${amps(((r.utilizationPercent / 100) * r.maxOutputCurrentMa) / 1000)}, and it is rated for ${amps(r.maxOutputCurrentMa / 1000)}.`,
    })),
  },
  {
    id: 'ERC016', group: 'Power', pass: 'Battery voltage stays steady under load',
    run: x => x.parts.filter(p => p.def.isSource).flatMap(p => {
      const emf = num(p.c, 'voltageV', p.def.outputVoltageV ?? 0), ma = x.peak.sourceMa.get(p.c.id) ?? 0;
      const sag = (ma / 1000) * (p.def.internalOhm ?? 0.1);
      const shorted = ma > (emf / (p.def.internalOhm ?? 0.1)) * 700;
      return !shorted && emf > 0 && sag / emf > 0.12 ? [{
        severity: 'warning' as const, part: p, title: `${p.name} loses too much voltage under load`,
        message: `When the circuit draws ${amps(ma / 1000)}, this battery drops from ${v(emf)} to about ${v(emf - sag)}. Choose a LiPo battery with a higher discharge rating.`,
      }] : [];
    }),
  },
  {
    id: 'ERC017', group: 'Power', pass: 'All switches and connectors can handle the current',
    run: x => x.parts.filter(p => p.def.through?.length && p.def.category !== 'Sensors').flatMap(p => {
      const ma = x.peak.through.get(p.c.id) ?? 0;
      const rated = num(p.c, p.def.id === 'polyfuse' ? 'ratingA' : 'maxCurrentA', (p.def.maxCurrentMa ?? 5000) / 1000) * 1000;
      return ma > rated ? [{
        severity: 'error' as const, part: p, title: p.def.id === 'polyfuse' ? `${p.name} will trip` : `${p.name} is over its current rating`,
        message: `This part carries up to ${amps(ma / 1000)}, but it is rated for ${amps(rated / 1000)}.`,
      }] : [];
    }),
  },
  {
    id: 'ERC018', group: 'Power', pass: 'Power use is within your limit', when: x => x.analysis.totalPowerW > 0 && x.project.ruleSet !== 'ground',
    run: x => x.analysis.totalPowerW > x.project.settings.powerBudgetW ? [{
      severity: 'warning', title: 'Power use is over your limit',
      message: `The circuit uses ${x.analysis.totalPowerW.toFixed(1)} W, which is more than the ${x.project.settings.powerBudgetW} W limit you set.`,
    }] : [],
  },
  {
    id: 'ERC019', group: 'Power', pass: 'Battery life meets your requirement', when: x => x.analysis.estimatedRuntimeHours != null,
    run: x => {
      const h = x.analysis.estimatedRuntimeHours!, want = x.project.settings.targetRuntimeHours;
      return h < want ? [{
        severity: 'warning', title: 'The battery may not last long enough',
        message: `The battery will last about ${h < 1 ? `${Math.round(h * 60)} minutes` : `${h.toFixed(1)} hours`} with ${x.project.settings.batteryReservePercent}% held in reserve, but your requirement is ${want} hours. Rockets often wait on the launch pad for a long time.`,
      }] : [];
    },
  },
  {
    id: 'ERC028', group: 'Power', pass: 'Battery specifications are complete', when: x => x.parts.some(p => p.def.isSource),
    run: x => x.parts.filter(p => p.def.isSource && (num(p.c, 'voltageV', p.def.outputVoltageV ?? 0) <= 0 || num(p.c, 'capacityMah', p.def.capacityMah ?? 0) <= 0)).map(p => ({
      severity: 'warning' as const, part: p, title: `${p.name} is missing its specifications`, message: 'Enter the voltage and capacity of this battery so that we can calculate its battery life.',
    })),
  },

  // ── Safety ─────────────────────────────────────────────────────────────────
  {
    id: 'SAF001', group: 'Safety', sets: FLIGHT, pass: 'The electronics have a power switch', when: x => x.parts.some(p => isLoad(p)),
    run: x => {
      const live = x.parts.filter(p => isLoad(p) && x.off.powered.has(p.c.id));
      return live.length ? [{
        severity: 'warning' as const, part: live[0], title: 'The electronics have no power switch',
        message: 'Without a switch, the battery starts to drain as soon as you connect it. Add a switch that you can reach from outside the rocket.',
        fix: { label: 'Add a switch', action: { type: 'insert-switch' as const, componentId: live[0].c.id } },
      }] : [];
    },
  },

  // ── Ground station ─────────────────────────────────────────────────────────
  {
    id: 'GND001', group: 'Circuit', sets: ['ground'], pass: 'The ground station has a radio',
    run: x => x.parts.some(p => p.def.radioReceive) ? [] : [{
      severity: 'warning', title: 'The ground station has no radio', message: 'Add a radio so that the ground station can receive data from the rocket.',
      fix: { label: 'Add a radio', action: { type: 'add-part', definitionId: 'telemetry_radio' } },
    }],
  },
  {
    id: 'GND002', group: 'Safety', sets: ['ground'], pass: 'The battery has a fuse', when: x => x.parts.some(p => p.def.isSource),
    run: x => x.parts.some(p => p.def.id === 'polyfuse') ? [] : [{
      severity: 'warning', title: 'The battery has no fuse', message: 'A large battery can release hundreds of amps if its wires are shorted. Add a fuse close to the battery.',
      fix: { label: 'Add a fuse', action: { type: 'add-part', definitionId: 'polyfuse' } },
    }],
  },
  {
    id: 'GND003', group: 'Circuit', pass: 'All panel lamps light up', when: x => x.parts.some(p => p.def.lamp),
    run: x => x.parts.filter(p => p.def.lamp && isWired(x, p, 'a') && isWired(x, p, 'b') && (x.sol.through.get(p.c.id) ?? 0) < 2).map(p => ({
      severity: 'warning' as const, part: p, title: `${p.name} does not light up`, message: 'Connect the positive pin to the power supply after the switch, and connect the negative pin to ground.',
    })),
  },

  // ── Fit ────────────────────────────────────────────────────────────────────
  {
    id: 'FIT001', group: 'Fit', sets: FLIGHT, pass: 'All parts are mounted on the sled',
    run: x => {
      const sled = sledSize(x.project.rocket);
      const loose = x.parts.filter(p => p.c.bench && !LOOSE.has(p.def.id) && !onSled(p.c.bench, sled));
      if (!loose.length) return [];
      const packed = autoPlace(x.project.sheets[0], sled);
      const fits = x.parts.every(p => LOOSE.has(p.def.id) || onSled(packed.components.find(c => c.id === p.c.id)!.bench!, sled));
      let longer = x.project.rocket.bayLengthMm;
      if (!fits) {
        while (longer < 400) {
          longer += 10;
          const r = { ...x.project.rocket, bayLengthMm: longer }, s = sledSize(r), t = autoPlace(x.project.sheets[0], s);
          if (x.parts.every(p => LOOSE.has(p.def.id) || onSled(t.components.find(c => c.id === p.c.id)!.bench!, s))) break;
        }
      }
      return [{
        severity: 'warning', part: loose[0], title: loose.length === 1 ? `${loose[0].name} is not on the sled` : `${loose.length} parts are not on the sled`,
        message: fits ? 'Move every part onto the sled so that it fits inside the rocket.' : 'This sled does not have enough room for all of your parts. Try a longer electronics bay or smaller parts.',
        fix: fits
          ? { label: 'Arrange parts on the sled', action: { type: 'arrange' } }
          : longer < 400 ? { label: `Extend the bay to ${longer} mm`, action: { type: 'rocket', patch: { bayLengthMm: longer } } } : undefined,
      }];
    },
  },
  {
    id: 'FIT002', group: 'Fit', pass: 'No parts overlap',
    run: x => {
      const out: Finding[] = [];
      for (let i = 0; i < x.parts.length; i++) for (let j = i + 1; j < x.parts.length; j++) {
        const a = x.parts[i].c, b = x.parts[j].c;
        if (!a.bench || !b.bench || a.bench.side !== b.bench.side) continue;
        const fa = footprint(a, a.bench.rot), fb = footprint(b, b.bench.rot);
        if (Math.abs(a.bench.u - b.bench.u) < (fa.w + fb.w) / 2 - 0.5 && Math.abs(a.bench.v - b.bench.v) < (fa.d + fb.d) / 2 - 0.5) out.push({
          severity: 'warning', part: x.parts[j], key: a.id, title: `${x.parts[j].name} overlaps ${x.parts[i].name}`, message: 'Move one of these parts so that they no longer take up the same space.',
          fix: { label: 'Arrange parts', action: { type: 'arrange' } },
        });
      }
      return out.slice(0, 4);
    },
  },
  {
    id: 'FIT003', group: 'Fit', sets: FLIGHT, pass: 'The sled fits inside the tube',
    run: x => {
      const r = x.project.rocket, sled = sledSize(r), R = bayInnerMm(r) / 2;
      return x.parts.flatMap((p): Finding[] => {
        const b = p.c.bench;
        if (!b || LOOSE.has(p.def.id) || !onSled(b, sled)) return [];
        const f = footprint(p.c, b.rot);
        const reach = Math.hypot(Math.abs(b.v) + f.d / 2 - 1, sled.thickness / 2 + bodyOf(p.def.id).h);
        if (reach > R) return [{
          severity: 'error' as const, part: p, title: `${p.name} does not fit inside the tube`,
          message: `This part extends ${reach.toFixed(0)} mm from the center of the tube, and only ${R.toFixed(0)} mm is available. Move it closer to the middle of the sled.`,
          fix: { label: 'Arrange parts', action: { type: 'arrange' as const } },
        }];
        if (Math.abs(b.u) + f.w / 2 > sled.length / 2 + 1.5) return [{ severity: 'warning' as const, part: p, title: `${p.name} extends past the end of the sled`, message: 'Move it toward the middle so that it does not hit the bulkhead.' }];
        return [];
      });
    },
  },
  {
    id: 'FIT007', group: 'Fit', sets: FLIGHT, pass: 'Vent holes are the right size for the bay', when: x => x.parts.some(p => p.def.category === 'Altimeters' || p.def.id === 'baro_altimeter'),
    run: x => {
      const r = x.project.rocket;
      if (r.ventCount === 2) return [{
        severity: 'error', title: 'Two vent holes can cause altitude errors', message: 'Wind blowing across two holes changes the air pressure inside the bay. Use four holes, spaced evenly around the tube.',
        fix: { label: 'Use four vent holes', action: { type: 'rocket', patch: { ventCount: 4 } } },
      }];
      const best = ventSize(r.upperOdMm, r.bayLengthMm, r.ventCount, x.project.ruleSet);
      if (r.ventDiameterIn > best * 2 || r.ventDiameterIn < best * 0.45) return [{
        severity: 'warning', title: r.ventDiameterIn > best ? 'Vent holes are too large' : 'Vent holes are too small',
        message: `A bay of this size needs ${r.ventCount} ${r.ventCount === 1 ? 'hole' : 'holes'} of about ${best.toFixed(3)} in, and yours ${r.ventCount === 1 ? 'is' : 'are'} ${r.ventDiameterIn} in.`,
        fix: { label: `Use ${best.toFixed(3)} in`, action: { type: 'rocket', patch: { ventDiameterIn: Number(best.toFixed(3)) } } },
      }];
      return [];
    },
  },
  {
    id: 'ERC029', group: 'Fit', sets: FLIGHT, pass: 'The electronics are within your mass limit', when: x => x.project.settings.maxMassGrams > 0 && x.parts.length > 0,
    run: x => massLimit(x.analysis.totalMassGrams, x.project.settings.maxMassGrams)?.exceeded ? [{
      severity: 'warning', title: 'The electronics are over your mass limit',
      message: `The electronics weigh ${x.analysis.totalMassGrams.toFixed(0)} g, which is more than the ${x.project.settings.maxMassGrams} g limit you set.`,
    }] : [],
  },

  // ── ARC rulebook ───────────────────────────────────────────────────────────
  {
    id: 'ARC001', group: 'Rules', sets: ['arc2027'], pass: 'Has one approved scoring altimeter (rule 4.6)',
    run: x => {
      const scoring = x.parts.filter(p => p.def.arcScoring);
      if (!scoring.length) return [{
        severity: 'error', title: 'The rocket has no scoring altimeter', message: 'ARC rule 4.6 requires one approved altimeter for scoring. The approved models are the Pnut, FireFly, AltimeterOne and AltimeterTwo.',
        fix: { label: 'Add a Pnut', action: { type: 'add-part', definitionId: 'pf_pnut' } },
      }];
      return scoring.length > 1 ? [{
        severity: 'error', part: scoring[1], title: 'The rocket has more than one scoring altimeter', message: 'ARC rule 4.6 allows only one approved altimeter, so that it is clear which reading counts toward your score.',
        fix: { label: 'Remove the extra altimeter', action: { type: 'remove', componentIds: scoring.slice(1).map(p => p.c.id) } },
      }] : [];
    },
  },
  {
    id: 'ARC003', group: 'Rules', sets: ['arc2027'], pass: 'The rocket cannot be controlled by radio (rule 4.11)',
    run: x => x.parts.filter(p => p.def.radioReceive).map(p => p.def.category === 'Compute' ? {
      severity: 'info' as const, part: p, title: `${p.name} can receive radio signals`, message: 'ARC rule 4.11 allows this as long as the rocket is not controlled from the ground after liftoff. Turn off Wi-Fi and Bluetooth in your code to be safe.',
    } : {
      severity: 'warning' as const, part: p, title: `${p.name} could receive commands during flight`, message: 'ARC rule 4.11 lets you send data from the rocket, but it does not allow the rocket to receive commands after liftoff. Set this radio to transmit only.',
    }),
  },
  {
    id: 'ARC005', group: 'Rules', sets: ['arc2027'], pass: `Liftoff mass is ${ARC.maxMassG} g or less (rule 4.3)`,
    run: x => {
      const m = massBudget(x.project.rocket, x.analysis.totalMassGrams).liftoff;
      return m > ARC.maxMassG ? [{ severity: 'error', title: `The rocket is ${Math.ceil(m - ARC.maxMassG)} g over the mass limit`, message: `The rocket weighs ${m.toFixed(0)} g at liftoff, including the eggs and motor. ARC rule 4.3 sets a limit of ${ARC.maxMassG} g.` }]
        : m > ARC.maxMassG - 10 ? [{ severity: 'warning', title: 'The rocket is close to the mass limit', message: `The rocket weighs ${m.toFixed(0)} g at liftoff, which leaves only ${(ARC.maxMassG - m).toFixed(0)} g for glue, paint and repairs.` }] : [];
    },
  },
  {
    id: 'ARC006', group: 'Rules', sets: ['arc2027'], pass: `The rocket is at least ${ARC.minLengthMm} mm long (rule 4.3)`,
    run: x => {
      const L = rocketLengthMm(x.project.rocket), short = Math.ceil(ARC.minLengthMm - L);
      return short > 0 ? [{
        severity: 'error', title: `The rocket is ${short} mm too short`, message: `The rocket is ${L.toFixed(0)} mm long, and ARC rule 4.3 requires a length of at least ${ARC.minLengthMm} mm.`,
        fix: { label: 'Extend the lower tube', action: { type: 'rocket', patch: { lowerLengthMm: x.project.rocket.lowerLengthMm + short + 5 } } },
      }] : [];
    },
  },
  {
    id: 'ARC007', group: 'Rules', sets: ['arc2027'], pass: 'The body tubes meet the size requirements (rule 4.3)',
    run: x => {
      const r = x.project.rocket, out: Finding[] = [];
      const big = Math.max(r.upperOdMm, r.lowerOdMm), bigL = r.upperOdMm >= r.lowerOdMm ? r.upperLengthMm : r.lowerLengthMm;
      if (big < ARC.minBigTubeOdMm) out.push({ severity: 'error', key: 'od', title: 'The large body tube is too narrow', message: `ARC rule 4.3 requires one tube to be at least ${ARC.minBigTubeOdMm} mm in diameter, and your largest tube is ${big} mm.`, fix: { label: `Change it to ${ARC.minBigTubeOdMm} mm`, action: { type: 'rocket', patch: { upperOdMm: ARC.minBigTubeOdMm } } } });
      if (bigL < ARC.minBigTubeLengthMm) out.push({ severity: 'error', key: 'len', title: 'The large body tube is too short', message: `ARC rule 4.3 requires the large tube to be at least ${ARC.minBigTubeLengthMm} mm long, and yours is ${bigL} mm.`, fix: { label: `Change it to ${ARC.minBigTubeLengthMm} mm`, action: { type: 'rocket', patch: r.upperOdMm >= r.lowerOdMm ? { upperLengthMm: ARC.minBigTubeLengthMm } : { lowerLengthMm: ARC.minBigTubeLengthMm } } } });
      if (Math.abs(r.upperOdMm - r.lowerOdMm) < ARC.minTubeDifferenceMm) out.push({ severity: 'error', key: 'diff', title: 'The body tubes are too similar in size', message: `ARC rule 4.3 requires the diameters of the two tubes to differ by at least ${ARC.minTubeDifferenceMm} mm.`, fix: { label: `Change the lower tube to ${r.upperOdMm - 10} mm`, action: { type: 'rocket', patch: { lowerOdMm: r.upperOdMm - 10 } } } });
      return out;
    },
  },
  {
    id: 'ARC009', group: 'Rules', sets: ['arc2027'], pass: 'The rocket carries two eggs of the correct mass (rule 4.4)',
    run: x => {
      const r = x.project.rocket;
      if (r.eggCount !== ARC.eggs) return [{ severity: 'error', title: r.eggCount === 0 ? 'The rocket has no eggs' : `The rocket has ${r.eggCount} ${r.eggCount === 1 ? 'egg' : 'eggs'} instead of two`, message: 'ARC rule 4.4 requires the rocket to carry two raw hen eggs for the 2027 season.', fix: { label: 'Use two eggs', action: { type: 'rocket', patch: { eggCount: ARC.eggs } } } }];
      return r.eggMassG < ARC.eggMinG || r.eggMassG > ARC.eggMaxG ? [{ severity: 'error', title: 'The eggs are not the correct mass', message: `ARC rule 4.4 requires each egg to weigh between ${ARC.eggMinG} and ${ARC.eggMaxG} g.`, fix: { label: 'Use 59 g', action: { type: 'rocket', patch: { eggMassG: 59 } } } }] : [];
    },
  },

  // ── Flight safety ──────────────────────────────────────────────────────────
  {
    id: 'FLT001', group: 'Safety', sets: FLIGHT, pass: 'The rocket is stable', when: x => !!x.stable,
    run: x => {
      const c = x.stable!.calibers;
      if (c < 1) return [{ severity: 'error', title: c < 0 ? 'The rocket is unstable' : 'The rocket is not stable enough', message: `The stability margin is ${c.toFixed(1)} calibers. It should be at least 1 and ideally close to 2. Add mass near the nose or use larger fins.` }];
      if (c < 1.5) return [{ severity: 'warning', title: 'The stability margin is low', message: `The stability margin is ${c.toFixed(1)} calibers. A margin of about 2 is recommended.` }];
      return c > 4 ? [{ severity: 'info', title: 'The rocket is overstable', message: `With a stability margin of ${c.toFixed(1)} calibers, the rocket will turn into the wind and lose altitude. Smaller fins will help on windy days.` }] : [];
    },
  },
  {
    id: 'FLT002', group: 'Safety', sets: FLIGHT, pass: 'The rocket leaves the launch rail fast enough', when: x => !!x.flight,
    run: x => {
      const fps = x.flight!.railExitMs * FT_PER_M;
      return fps < 40 ? [{ severity: fps < 30 ? 'error' : 'warning', title: 'The rocket leaves the launch rail too slowly', message: `The rocket leaves the rail at ${fps.toFixed(0)} ft/s, and the fins need about 40 ft/s to keep it straight. Use a longer rail or a motor with more initial thrust.` }] : [];
    },
  },
  {
    id: 'FLT004', group: 'Safety', sets: FLIGHT, pass: 'The parachute opens near the highest point', when: x => !!x.flight,
    run: x => {
      const f = x.flight!;
      return f.ejectionSpeedMs > 18 ? [{
        severity: 'warning', title: 'The parachute opens at the wrong time', message: `The parachute opens while the rocket is moving at ${(f.ejectionSpeedMs * FT_PER_M).toFixed(0)} ft/s, which can tear it. A delay of about ${f.idealDelayS.toFixed(0)} seconds would be a better choice for this motor.`,
      }] : [];
    },
  },
  {
    id: 'SPT001', group: 'Rules', sets: ['sport'], pass: 'The rocket is within the NAR model rocket limits',
    run: x => {
      const m = massBudget(x.project.rocket, x.analysis.totalMassGrams).liftoff;
      return m > 1500 ? [{ severity: 'warning', title: 'This is a high-power rocket', message: `The rocket weighs ${m.toFixed(0)} g, which is over the 1500 g limit for model rockets. You will need certification and an FAA waiver to fly it.` }] : [];
    },
  },
];

/** Vent hole diameter in inches for a bay. */
export function ventSize(odMm: number, bayMm: number, count: number, ruleSet: RuleSet): number {
  // The ARC handbook gives one answer for ARC-sized bays
  if (ruleSet === 'arc2027') return 0.02 * Math.sqrt(4 / Math.max(1, count));
  // PerfectFlite: a single port is D squared times L times 0.0016. Several ports share that area
  const D = (odMm - 3.4) / 25.4, L = bayMm / 25.4;
  return Math.max(0.02, (D * D * L * 0.0016) / (count > 1 ? Math.sqrt(count) : 1));
}

export interface CheckReport {
  issues: ValidationIssue[];
  passed: { id: string; group: CheckGroup; title: string }[];
  analysis: AnalysisResult;
  flight: Flight | null;
  stable: Stability | null;
  nets: Net[];
}

const RANK: Record<ValidationSeverity, number> = { error: 0, warning: 1, info: 2, passed: 3 };

export function runChecks(project: Project): CheckReport {
  const sheet = project.sheets[0];
  const parts: Part[] = sheet.components.flatMap(c => {
    const def = CATALOG_BY_ID[c.definitionId];
    return def ? [{ c, def, name: String(c.properties.label || def.name) }] : [];
  });
  const sol = solveCircuit(sheet);
  const peak = solveCircuit(sheet, { peak: true });
  const off = solveCircuit(sheet, { open: new Set(parts.filter(p => p.def.switchKind).map(p => p.c.id)) });
  const nets = [...buildNetGraph(sheet, sol).values()];
  const netOf = new Map<string, Net>();
  for (const net of nets) for (const p of net.pins) netOf.set(pinKey(p.componentId, p.pinId), net);
  const byId = new Map(parts.map(p => [p.c.id, p]));
  const joined = nets.filter(n => n.pins.length > 1).map(net => ({
    net, pins: net.pins.map(p => ({ part: byId.get(p.componentId)!, pin: byId.get(p.componentId)!.def.pins.find(q => q.id === p.pinId)! })),
  }));
  const analysis = analyzeCircuit(sheet, project.settings);
  const flies = project.ruleSet !== 'ground';
  const x: Context = {
    project, parts, nets, joined, netOf, sol, peak, off, analysis,
    flight: flies ? simulate(flightInput(project)) : null,
    stable: flies ? stability(project.rocket, analysis.totalMassGrams) : null,
  };

  const issues: ValidationIssue[] = [];
  const passed: CheckReport['passed'] = [];
  for (const check of CHECKS) {
    if (check.sets && !check.sets.includes(project.ruleSet)) continue;
    if (check.when && !check.when(x)) continue;
    const found = check.run(x);
    if (!found.length) passed.push({ id: check.id, group: check.group, title: check.pass });
    for (const f of found) {
      const key = f.key ?? f.part?.c.id ?? '';
      issues.push({
        id: `${check.id}:${f.part?.c.id ?? ''}:${key}`, ruleId: check.id, group: check.group, severity: f.severity,
        title: f.title, message: f.message, componentId: f.part?.c.id, netId: f.net?.id, fix: f.fix,
      });
    }
  }
  issues.sort((a, b) => RANK[a.severity] - RANK[b.severity]);
  analysis.errorCount = issues.filter(i => i.severity === 'error').length;
  analysis.warningCount = issues.filter(i => i.severity === 'warning').length;
  return { issues, passed, analysis, flight: x.flight, stable: x.stable, nets };
}
