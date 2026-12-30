import type { CircuitSheet, ComponentInstance, Project, RocketConfig, RuleSet } from '../types';
import { CATALOG_BY_ID } from '../catalog';
import { newProject } from '../projects/migrate';
import { autoWireAll, makeWire } from '../electrical/autowire';
import { autoLayoutSchematic, autoPlace } from '../electrical/layout';
import { shortenWires } from '../electrical/harness';
import { boardOf, flightInput } from '../rocket/config';
import { tune } from '../rocket/sim';
import { generateId, generateRefDes } from '../utils/id';

type PartSpec = [key: string, definitionId: string, props?: ComponentInstance['properties']];

export interface Template {
  id: string;
  name: string;
  description: string;
  ruleSet: RuleSet;
  /** Shown on the card */
  forWhom: string;
  parts: PartSpec[];
  /** Explicit wires as 'part.pin>part.pin'. Everything else is auto-wired */
  wires?: string[];
  rocket?: Partial<RocketConfig>;
  /** Electronics mass budget, when the usual 120 g is too tight */
  maxMassG?: number;
  /** Hand-placed parts, in millimetres on the sled. The rest are packed around them */
  place?: Record<string, [u: number, v: number, rot?: 0 | 90 | 180 | 270, side?: 1 | -1]>;
  create: () => Project;
}

function build(t: Omit<Template, 'create'>): Template {
  return {
    ...t,
    create: () => {
      const p = newProject(t.name, t.ruleSet);
      p.description = t.description;
      p.rocket = { ...p.rocket, ...t.rocket };
      if (t.maxMassG) p.settings = { ...p.settings, maxMassGrams: t.maxMassG };
      const byKey = new Map<string, ComponentInstance>();
      const refs: string[] = [];
      for (const [key, definitionId, properties = {}] of t.parts) {
        const refDes = generateRefDes(CATALOG_BY_ID[definitionId].refPrefix, refs);
        refs.push(refDes);
        const at = t.place?.[key];
        byKey.set(key, {
          id: generateId(), definitionId, refDes, x: 0, y: 0, rotation: 0, properties,
          ...(at && { bench: { u: at[0], v: at[1], rot: at[2] ?? 0, side: at[3] ?? 1 } }),
        });
      }
      const ref = (s: string) => { const [k, pinId] = s.split('.'); return { componentId: byKey.get(k)!.id, pinId }; };
      let sheet: CircuitSheet = {
        ...p.sheets[0],
        components: [...byKey.values()],
        wires: (t.wires ?? []).map(w => { const [a, b] = w.split('>'); return makeWire(ref(a), ref(b)); }),
      };
      sheet = autoLayoutSchematic(shortenWires(autoPlace(autoWireAll(sheet), boardOf(p), t.place && (c => !c.bench)), boardOf(p)));
      p.sheets = [sheet];
      if (t.ruleSet === 'arc2027') {
        // Start close to 800 ft and 38.5 s, so the first simulation makes sense
        const fit = tune(flightInput(p));
        if (fit.ok) p.rocket = { ...p.rocket, ballastG: fit.ballastG, motorDelayS: fit.motorDelayS, chuteDiameterCm: fit.chuteDiameterCm };
      }
      return p;
    },
  };
}

export const TEMPLATES: Template[] = [
  build({
    id: 'tpl-arc-scoring', name: 'ARC Starter', ruleSet: 'arc2027', forWhom: 'A simple ARC setup with a scoring altimeter and a Chute Release',
    description: 'A simple setup for a first ARC season, with an approved scoring altimeter and a Chute Release. It needs no soldering and meets the 2027 electronics rules.',
    parts: [['alt', 'pf_pnut'], ['cr', 'jl_chute_release']],
  }),
  build({
    id: 'tpl-basic-logger', name: 'ARC Flight Recorder', ruleSet: 'arc2027', forWhom: 'Records altitude and motion alongside the scoring altimeter',
    description: 'A student-built flight recorder that flies alongside the scoring altimeter. It logs altitude and motion so that you can compare each flight with your simulation.',
    parts: [['alt', 'jl_alt2'], ['bt', 'lipo_1s'], ['sw', 'screw_switch'], ['ldo', 'ldo_3v3'], ['mcu', 'rp2040_mcu'], ['baro', 'baro_altimeter'], ['imu', 'imu_6dof'], ['sd', 'data_logger'], ['r1', 'pullup_resistor'], ['r2', 'pullup_resistor']],
    wires: ['bt.pos>sw.a', 'sw.b>ldo.vin', 'r1.top>ldo.vout', 'r1.sig>mcu.sda', 'r2.top>ldo.vout', 'r2.sig>mcu.scl'],
  }),
  build({
    id: 'tpl-airbrake', name: 'ARC Airbrake', ruleSet: 'arc2027', forWhom: 'Uses a servo to add drag and stop closer to 800 feet',
    description: 'This design measures altitude and speed, then moves a servo to add drag. ARC rule 4.11 allows it because the system works on its own without any signal from the ground.',
    parts: [['alt', 'pf_firefly'], ['bt', 'lipo_2s_300'], ['sw', 'screw_switch'], ['buck', 'buck_regulator'], ['ldo', 'ldo_3v3'], ['mcu', 'rp2040_mcu'], ['baro', 'baro_altimeter'], ['imu', 'imu_6dof'], ['servo', 'micro_servo'], ['r1', 'pullup_resistor'], ['r2', 'pullup_resistor']],
    wires: ['bt.pos>sw.a', 'sw.b>buck.vin', 'buck.vout>ldo.vin', 'buck.vout>servo.pwr', 'r1.top>ldo.vout', 'r1.sig>mcu.sda', 'r2.top>ldo.vout', 'r2.sig>mcu.scl'],
  }),
  build({
    id: 'tpl-dual-sensor', name: 'Dual-Sensor Recorder', ruleSet: 'sport', forWhom: 'Compares two motion sensors and a barometer on one flight',
    description: 'This recorder saves motion data from two different sensors along with altitude from a barometer, so you can compare the sensors after each flight.',
    parts: [['bt', 'lipo_1s'], ['sw', 'screw_switch'], ['ldo', 'ldo_3v3'], ['mcu', 'rp2040_mcu'], ['imu', 'imu_9dof'], ['acc', 'accelerometer'], ['baro', 'baro_altimeter'], ['sd', 'data_logger'], ['r1', 'pullup_resistor'], ['r2', 'pullup_resistor']],
    wires: ['bt.pos>sw.a', 'sw.b>ldo.vin', 'r1.top>ldo.vout', 'r1.sig>mcu.sda', 'r2.top>ldo.vout', 'r2.sig>mcu.scl'],
    rocket: { eggCount: 0, ballastG: 60, ventDiameterIn: 0.033 },
  }),
  build({
    id: 'tpl-power-bus', name: 'Shared Power Bus', ruleSet: 'sport', forWhom: 'Powers a controller, a radio and a servo from one battery',
    description: 'A single battery powers a controller, a radio and a servo through a fuse and a 5 V regulator, and a sensor measures how much current they use.',
    parts: [['bt', 'lipo_2s'], ['f', 'polyfuse'], ['sw', 'screw_switch'], ['cur', 'current_sensor'], ['buck', 'buck_regulator'], ['pdb', 'power_dist_module'], ['ldo', 'ldo_3v3'], ['mcu', 'rp2040_mcu'], ['rf', 'telemetry_radio'], ['servo', 'micro_servo'], ['r1', 'pullup_resistor'], ['r2', 'pullup_resistor']],
    wires: ['bt.pos>f.a', 'f.b>sw.a', 'sw.b>buck.vin', 'buck.vout>cur.in_plus', 'cur.in_minus>pdb.vin', 'pdb.out1>ldo.vin', 'pdb.out2>rf.vcc', 'pdb.out3>servo.pwr', 'ldo.vout>cur.vcc', 'r1.top>ldo.vout', 'r1.sig>mcu.sda', 'r2.top>ldo.vout', 'r2.sig>mcu.scl'],
    maxMassG: 160,
    rocket: { upperOdMm: 79, bayLengthMm: 190, eggCount: 0, lowerOdMm: 66, airframeMassG: 460, ventDiameterIn: 0.053, finSpanMm: 82, finRootMm: 110, ballastG: 60, motorId: 'F67W', chuteDiameterCm: 75 },
  }),
  build({
    id: 'tpl-gps-logger', name: 'GPS Tracker', ruleSet: 'sport', forWhom: 'Helps you find the rocket after it lands',
    description: 'A GPS tracker with its own battery helps you find the rocket after it lands. A pull-pin switch keeps it off until the rocket is on the launch pad.',
    parts: [['bt', 'lipo_1s'], ['sw', 'pullpin_switch'], ['gps', 'fw_gps']],
    wires: ['bt.pos>sw.a', 'sw.b>gps.batp'],
    rocket: { eggCount: 0, ballastG: 60 },
  }),
  build({
    id: 'tpl-imu-telemetry', name: 'Live Telemetry', ruleSet: 'sport', forWhom: 'Sends altitude and motion to the ground during the flight',
    description: 'This design sends altitude and motion data to the ground by radio during the flight and keeps a copy on the flight computer.',
    parts: [['bt', 'lipo_2s_300'], ['sw', 'screw_switch'], ['buck', 'buck_regulator'], ['ldo', 'ldo_3v3'], ['fc', 'flight_computer'], ['imu', 'imu_9dof'], ['baro', 'baro_altimeter'], ['rf', 'telemetry_radio'], ['r1', 'pullup_resistor'], ['r2', 'pullup_resistor']],
    wires: ['bt.pos>sw.a', 'sw.b>buck.vin', 'buck.vout>fc.vcc', 'buck.vout>rf.vcc', 'buck.vout>ldo.vin', 'r1.top>ldo.vout', 'r1.sig>fc.sda', 'r2.top>ldo.vout', 'r2.sig>fc.scl'],
    rocket: { eggCount: 0, ballastG: 60, ventDiameterIn: 0.033 },
    place: { bt: [-46, -20], sw: [6, -22], buck: [6, -5], ldo: [0, 13], fc: [-40, 7], imu: [33, 13], baro: [33, -20], rf: [58, 0, 90], r1: [11.5, 14, 270], r2: [16.5, 14, 270] },
  }),
  build({
    id: 'tpl-ground-station', name: 'Ground Station', ruleSet: 'ground', forWhom: 'Receives and saves telemetry from the rocket',
    description: 'This panel receives telemetry from the rocket, saves it to a memory card and sounds a buzzer. It only listens and never sends commands to the rocket.',
    parts: [['bt', 'lipo_3s'], ['f', 'polyfuse'], ['sw', 'power_switch'], ['lamp', 'panel_lamp'], ['buck', 'buck_regulator'], ['ldo', 'ldo_3v3'], ['mcu', 'rp2040_mcu'], ['rf', 'telemetry_radio'], ['sd', 'data_logger'], ['bz', 'buzzer']],
    wires: ['bt.pos>f.a', 'f.b>sw.in', 'sw.out>buck.vin', 'lamp.a>sw.out', 'lamp.b>bt.neg', 'buck.vout>rf.vcc', 'buck.vout>ldo.vin'],
    place: { bt: [-28, -30], f: [64, -34], sw: [64, -14], lamp: [64, 12], buck: [34, 2], ldo: [34, 27], mcu: [-10, 4], sd: [-6, 33], rf: [-60, 10], bz: [-50, 36] },
  }),
];
