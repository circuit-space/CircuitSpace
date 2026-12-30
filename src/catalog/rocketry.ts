import type { ComponentDefinition, PinDefinition, SpecSource } from '../types';
import { prop } from './helpers';

const published = (label: string, url: string): SpecSource => ({ kind: 'published', label, url });
const typical = (label = 'Typical values. Check them against your part'): SpecSource => ({ kind: 'typical', label });

/**
 * Battery and switch terminals of the commercial flight altimeters. They are
 * modelled as recorders only: CircuitSpace has no deployment or firing circuits.
 */
function recorderPins(withSwitch: boolean): PinDefinition[] {
  const pins: PinDefinition[] = [
    { id: 'batp', label: 'BAT+', type: 'POWER', protocol: 'POWER_IN', x: 0, y: 20, direction: 'left', required: true },
    { id: 'batn', label: 'BAT-', type: 'GROUND', protocol: 'GND', x: 0, y: 40, direction: 'left', required: true },
  ];
  if (withSwitch) {
    pins.push(
      { id: 'sw1', label: 'SW1', type: 'PASSIVE', protocol: 'NONE', x: 0, y: 60, direction: 'left', required: true },
      { id: 'sw2', label: 'SW2', type: 'PASSIVE', protocol: 'NONE', x: 0, y: 80, direction: 'left', required: true },
    );
  }
  return pins;
}

const RECORDER = 'CircuitSpace uses it as a recorder, so its deployment outputs are not shown.';

function battery(id: string, name: string, v: number, min: number, max: number, mah: number, grams: number, cost: number, ohm: number, description: string): ComponentDefinition {
  return {
    id, name, description, category: 'Power', subcategory: 'Battery', refPrefix: 'BT',
    width: 60, height: 80, isSource: true, symbolStyle: 'battery',
    nominalVoltageV: v, outputVoltageV: v, minVoltageV: min, maxVoltageV: max,
    capacityMah: mah, massGrams: grams, costUsd: cost, internalOhm: ohm,
    tags: ['battery', 'power', `${v}v`, 'small'],
    specSource: typical(),
    pins: [
      { id: 'pos', label: '+', type: 'POWER', protocol: 'POWER_OUT', x: 30, y: 0, direction: 'up', required: true },
      { id: 'neg', label: '-', type: 'GROUND', protocol: 'GND', x: 30, y: 80, direction: 'down', required: true },
    ],
    editableProps: [
      prop('label', 'Label', 'text', name),
      prop('voltageV', 'Voltage', 'number', v, 'V', { min: 0, max: 30, step: 0.1 }),
      prop('capacityMah', 'Capacity', 'number', mah, 'mAh', { min: 1, max: 20000 }),
    ],
  };
}

const twoPin = (labelA = 'A', labelB = 'B'): PinDefinition[] => [
  { id: 'a', label: labelA, type: 'PASSIVE', protocol: 'NONE', x: 0, y: 20, direction: 'left', required: true },
  { id: 'b', label: labelB, type: 'PASSIVE', protocol: 'NONE', x: 70, y: 20, direction: 'right', required: true },
];

export const ROCKETRY_PARTS: ComponentDefinition[] = [
  // ── Scoring altimeters: sealed units with their own cell ───────────────────
  {
    id: 'pf_pnut', name: 'PerfectFlite Pnut', category: 'Altimeters', subcategory: 'ARC scoring', refPrefix: 'ALT',
    description: 'Reports peak altitude with a series of beeps after landing. It turns on with a small plug that should be taped in place, and its battery must read at least 3.7 V.',
    width: 100, height: 50, massGrams: 7.5, costUsd: 50, pins: [], standalone: true, arcScoring: true,
    tags: ['altimeter', 'scoring', 'arc', 'pnut', 'perfectflite', 'barometric'], symbolStyle: 'ic',
    specSource: typical('Size and mass are typical. Weigh yours'),
    editableProps: [prop('label', 'Label', 'text', 'Pnut')],
  },
  {
    id: 'pf_firefly', name: 'PerfectFlite FireFly', category: 'Altimeters', subcategory: 'ARC scoring', refPrefix: 'ALT',
    description: 'Reports peak altitude by flashing an LED. It is the smallest altimeter approved for ARC scoring.',
    width: 80, height: 50, massGrams: 5, costUsd: 30, pins: [], standalone: true, arcScoring: true,
    tags: ['altimeter', 'scoring', 'arc', 'firefly', 'perfectflite', 'barometric'], symbolStyle: 'ic',
    specSource: typical('Size and mass are typical. Weigh yours'),
    editableProps: [prop('label', 'Label', 'text', 'FireFly')],
  },
  {
    id: 'jl_alt1', name: 'Jolly Logic AltimeterOne', category: 'Altimeters', subcategory: 'ARC scoring', refPrefix: 'ALT',
    description: 'Shows peak altitude on its built-in screen. Remember to erase earlier flights before a scored flight.',
    width: 100, height: 50, massGrams: 9.9, costUsd: 50, pins: [], standalone: true, arcScoring: true,
    tags: ['altimeter', 'scoring', 'arc', 'jolly logic', 'barometric'], symbolStyle: 'ic',
    specSource: typical('Assumes the AltimeterTwo case size'),
    editableProps: [prop('label', 'Label', 'text', 'AltimeterOne')],
  },
  {
    id: 'jl_alt2', name: 'Jolly Logic AltimeterTwo', category: 'Altimeters', subcategory: 'ARC scoring', refPrefix: 'ALT',
    description: 'Shows altitude, speed, acceleration and flight times on its built-in screen. Remember to erase earlier flights before a scored flight.',
    width: 100, height: 50, massGrams: 9.9, costUsd: 70, pins: [], standalone: true, arcScoring: true,
    tags: ['altimeter', 'scoring', 'arc', 'jolly logic', 'barometric'], symbolStyle: 'ic',
    specSource: published('Jolly Logic', 'https://jollylogic.com/products/altimetertwo/'),
    editableProps: [prop('label', 'Label', 'text', 'AltimeterTwo')],
  },

  // ── Recording altimeters ───────────────────────────────────────────────────
  {
    id: 'mw_rrc3', name: 'Missile Works RRC3', category: 'Altimeters', subcategory: 'Recording', refPrefix: 'FC',
    description: `A barometric altimeter that records altitude and speed throughout the flight. ${RECORDER}`,
    width: 110, height: 100, minVoltageV: 3.5, maxVoltageV: 10, nominalVoltageV: 9, nominalCurrentMa: 6, maxCurrentMa: 35,
    massGrams: 14, costUsd: 80, pins: recorderPins(true), enablePins: ['sw1', 'sw2'],
    tags: ['altimeter', 'recorder', 'rrc3', 'missile works'], symbolStyle: 'ic',
    specSource: published('Missile Works', 'https://www.missileworks.com/rrc3/'),
    editableProps: [prop('label', 'Label', 'text', 'RRC3')],
  },
  {
    id: 'pf_stratologger', name: 'PerfectFlite StratoLoggerCF', category: 'Altimeters', subcategory: 'Recording', refPrefix: 'FC',
    description: `A barometric altimeter that runs on any supply between 4 and 16 V. ${RECORDER}`,
    width: 110, height: 100, minVoltageV: 4, maxVoltageV: 16, nominalVoltageV: 9, nominalCurrentMa: 1.5, maxCurrentMa: 5,
    massGrams: 11, costUsd: 70, pins: recorderPins(true), enablePins: ['sw1', 'sw2'],
    tags: ['altimeter', 'recorder', 'stratologger', 'perfectflite'], symbolStyle: 'ic',
    specSource: published('PerfectFlite manual (voltage). Size and draw are typical', 'http://www.perfectflite.com/SLCF.html'),
    editableProps: [prop('label', 'Label', 'text', 'StratoLogger')],
  },
  {
    id: 'et_quark', name: 'Eggtimer Quark', category: 'Altimeters', subcategory: 'Recording', refPrefix: 'FC',
    description: `A very small altimeter kit that you solder yourself. It has no switch terminals, so the switch goes between the battery and the board. ${RECORDER}`,
    width: 110, height: 100, minVoltageV: 6, maxVoltageV: 15, nominalVoltageV: 7.4, nominalCurrentMa: 10, maxCurrentMa: 25,
    massGrams: 7, costUsd: 20, pins: recorderPins(false),
    tags: ['altimeter', 'recorder', 'quark', 'eggtimer', 'kit'], symbolStyle: 'ic',
    specSource: published('Eggtimer Rocketry (size, mass, voltage). Draw is typical', 'http://eggtimerrocketry.com/eggtimer-quark/'),
    editableProps: [prop('label', 'Label', 'text', 'Quark')],
  },
  {
    id: 'am_easymini', name: 'Altus Metrum EasyMini', category: 'Altimeters', subcategory: 'Recording', refPrefix: 'FC',
    description: `A barometric altimeter that fits inside a 24 mm coupler and runs on 3.7 to 12 V. ${RECORDER}`,
    width: 110, height: 100, minVoltageV: 3.7, maxVoltageV: 12, nominalVoltageV: 3.7, nominalCurrentMa: 10, maxCurrentMa: 25,
    massGrams: 6.5, costUsd: 80, pins: recorderPins(true), enablePins: ['sw1', 'sw2'],
    tags: ['altimeter', 'recorder', 'easymini', 'altus metrum'], symbolStyle: 'ic',
    specSource: published('Altus Metrum (size, mass, voltage). Draw is typical', 'https://altusmetrum.org/EasyMini/'),
    editableProps: [prop('label', 'Label', 'text', 'EasyMini')],
  },
  {
    id: 'am_telemetrum', name: 'Altus Metrum TeleMetrum', category: 'Altimeters', subcategory: 'Recording', refPrefix: 'FC',
    description: `A flight computer with GPS and a 70 cm band radio link. ${RECORDER}`,
    width: 110, height: 100, minVoltageV: 3.6, maxVoltageV: 4.3, nominalVoltageV: 3.7, nominalCurrentMa: 80, maxCurrentMa: 160,
    massGrams: 20, costUsd: 300, pins: recorderPins(true), enablePins: ['sw1', 'sw2'], radioTransmit: true,
    tags: ['altimeter', 'recorder', 'gps', 'telemetry', 'telemetrum', 'altus metrum'], symbolStyle: 'ic',
    specSource: published('Altus Metrum (size). Mass and draw are typical', 'https://altusmetrum.org/TeleMetrum/'),
    editableProps: [prop('label', 'Label', 'text', 'TeleMetrum')],
  },
  {
    id: 'fw_gps', name: 'Featherweight GPS tracker', category: 'Altimeters', subcategory: 'Tracking', refPrefix: 'GPS',
    description: 'Sends its position to a ground station so that you can find the rocket after it lands. A 400 mAh battery lasts about 16 hours.',
    width: 90, height: 60, minVoltageV: 3.4, maxVoltageV: 4.3, nominalVoltageV: 3.7, nominalCurrentMa: 25, maxCurrentMa: 120,
    massGrams: 12, costUsd: 165, radioTransmit: true,
    pins: [
      { id: 'batp', label: 'BAT+', type: 'POWER', protocol: 'POWER_IN', x: 0, y: 20, direction: 'left', required: true },
      { id: 'batn', label: 'BAT-', type: 'GROUND', protocol: 'GND', x: 0, y: 40, direction: 'left', required: true },
    ],
    tags: ['gps', 'tracker', 'radio', 'featherweight', 'lora'], symbolStyle: 'ic',
    specSource: published('Featherweight (size, run time). Mass is typical', 'https://www.featherweightaltimeters.com/original-gps-tracker.html'),
    editableProps: [prop('label', 'Label', 'text', 'GPS tracker')],
  },

  // ── Recovery ───────────────────────────────────────────────────────────────
  {
    id: 'jl_chute_release', name: 'Jolly Logic Chute Release', category: 'Recovery', subcategory: 'Release', refPrefix: 'CR',
    description: 'Holds the parachute closed with a rubber band and releases it at the altitude you choose. It is allowed in ARC.',
    width: 100, height: 60, massGrams: 17.5, costUsd: 130, pins: [], standalone: true,
    tags: ['chute release', 'jolly logic', 'parachute', 'arc', 'servo'], symbolStyle: 'ic',
    specSource: published('Jolly Logic', 'https://jollylogic.com/products/chuterelease/'),
    editableProps: [prop('label', 'Label', 'text', 'Chute Release')],
  },

  // ── Small batteries and switches ───────────────────────────────────────────
  battery('lipo_1s_150', '1S LiPo, 150 mAh', 3.7, 3.0, 4.2, 150, 4.5, 6, 0.25, 'Coin-pocket cell for a tracker or a small altimeter.'),
  battery('lipo_2s_300', '2S LiPo, 300 mAh', 7.4, 6.0, 8.4, 300, 20, 10, 0.12, 'Light pack that still delivers enough current for a servo.'),
  {
    id: 'screw_switch', name: 'Screw switch', category: 'Power', subcategory: 'Switch', refPrefix: 'SW',
    description: 'You turn this switch with a screwdriver through a hole in the airframe. It cannot come loose from vibration once it is tightened.',
    width: 70, height: 40, massGrams: 3, costUsd: 5, maxCurrentMa: 10000, pins: twoPin('IN', 'OUT'),
    switchKind: 'latching', through: [{ a: 'a', b: 'b', ohm: 0.01 }],
    tags: ['switch', 'power', 'screw switch', 'av-bay'], symbolStyle: 'connector', specSource: typical(),
    editableProps: [prop('label', 'Label', 'text', 'Power switch'), prop('maxCurrentA', 'Max current', 'number', 10, 'A')],
  },
  {
    id: 'pullpin_switch', name: 'Pull-pin switch', category: 'Power', subcategory: 'Switch', refPrefix: 'SW',
    description: 'Stays off while the pin is inserted and turns on when you pull the pin at the launch pad.',
    width: 70, height: 40, massGrams: 6, costUsd: 9, maxCurrentMa: 5000, pins: twoPin('IN', 'OUT'),
    switchKind: 'pull-pin', through: [{ a: 'a', b: 'b', ohm: 0.02 }],
    tags: ['switch', 'power', 'pull pin', 'remove before flight', 'av-bay'], symbolStyle: 'connector', specSource: typical(),
    editableProps: [prop('label', 'Label', 'text', 'Power pin'), prop('maxCurrentA', 'Max current', 'number', 5, 'A')],
  },

  // ── Panel parts ────────────────────────────────────────────────────────────
  {
    id: 'panel_lamp', name: 'Panel lamp', category: 'Actuation', subcategory: 'Indicator', refPrefix: 'DS',
    description: 'A bright panel light with a built-in resistor. Connect it after the switch to show when the power is on.',
    width: 70, height: 40, massGrams: 5, costUsd: 2, pins: twoPin('+', '-'), lamp: { a: 'a', b: 'b', vf: 2, ohm: 680 },
    tags: ['led', 'indicator', 'panel', 'ground station'], symbolStyle: 'diode', specSource: typical(),
    editableProps: [prop('label', 'Label', 'text', 'Power lamp')],
  },
];
