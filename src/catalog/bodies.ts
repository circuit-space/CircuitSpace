import type { ComponentDefinition } from '../types';
import { CATALOG_BY_ID } from './index';

/** Physical shape of a part in millimetres. x runs along w, z along d, y is up. */
export type Bit =
  | { t: 'chip'; x: number; z: number; w: number; d: number; h?: number; /** What is printed on it */ mark?: string }
  | { t: 'can'; x: number; z: number; w: number; d: number; h?: number }
  | { t: 'patch'; x: number; z: number; w: number }
  | { t: 'usb'; x: number; z: number; r?: number }
  | { t: 'term'; pins: string[]; x: number; z: number; axis: 'x' | 'z' }
  | { t: 'led'; x: number; z: number; c: string }
  | { t: 'cap'; x: number; z: number; r: number; h: number }
  | { t: 'coil'; x: number; z: number; w: number }
  | { t: 'buzz'; x: number; z: number; r: number }
  | { t: 'btn'; x: number; z: number }
  | { t: 'sd'; x: number; z: number }
  | { t: 'ant'; x: number; z: number; len: number }
  | { t: 'baro'; x: number; z: number }
  | { t: 'cell'; x: number; z: number; r: number };

export type BodyKind =
  | 'pcb' | 'lipo' | '9v' | 'cell' | 'servo' | 'buzzer' | 'led' | 'axial' | 'radial'
  | 'to92' | 'to220' | 'slide' | 'screw' | 'pullpin' | 'lamp' | 'fuse'
  | 'terminal' | 'jst' | 'header' | 'barrel' | 'usb'
  | 'alticase' | 'chuterelease';

export interface Body {
  kind: BodyKind;
  w: number;
  d: number;
  /** Overall height above the mounting surface */
  h: number;
  /** Solder mask or case colour */
  color?: string;
  bits?: Bit[];
  silk?: string;
  pins?: Record<string, [number, number, number]>;
}

export const BOARD_LIFT = 2.6;
export const BOARD_THICKNESS = 1.6;
export const BOARD_TOP = BOARD_LIFT + BOARD_THICKNESS;

const PURPLE = '#4a2f73', BLUE = '#1f4f8f', GREEN = '#1d6b46', BLACK = '#23272b', RED = '#a32a2c', TEAL = '#16616b';

const breakout = (silk: string, color: string, chip = 3.2, extra: Bit[] = []): Body => ({
  kind: 'pcb', w: 25.4, d: 17.8, h: 8, color, silk, bits: [{ t: 'chip', x: 0, z: 0, w: chip, d: chip }, ...extra],
});
const reg = (silk: string, w = 20, d = 15): Body => ({
  kind: 'pcb', w, d, h: 9, color: BLUE, silk,
  bits: [{ t: 'coil', x: 2.5, z: 0, w: 6 }, { t: 'chip', x: -5, z: 0, w: 4, d: 3.4 }],
});
const ldo = (silk: string): Body => ({ kind: 'pcb', w: 15, d: 11, h: 7, color: BLUE, silk, bits: [{ t: 'chip', x: 0, z: 0, w: 5, d: 3.4, h: 1.7 }] });

const altimeter = (w: number, d: number, color: string, silk: string, withSwitch: boolean, extra: Bit[]): Body => ({
  kind: 'pcb', w, d, h: 13, color, silk,
  bits: [
    { t: 'term', pins: withSwitch ? ['batp', 'batn', 'sw1', 'sw2'] : ['batp', 'batn'], x: -w / 2 + 4.2, z: 0, axis: 'z' },
    { t: 'term', pins: ['nc1', 'nc2', 'nc3', 'nc4'], x: w / 2 - 4.2, z: 0, axis: 'z' },
    ...extra,
  ],
});

export const BODIES: Record<string, Body> = {
  // Altimeters and tracking
  pf_pnut: { kind: 'pcb', w: 51, d: 15.5, h: 13, color: BLUE, silk: 'Pnut', bits: [{ t: 'baro', x: 14, z: 0 }, { t: 'buzz', x: -17, z: 0, r: 5.2 }, { t: 'chip', x: 3, z: 0, w: 7, d: 7 }, { t: 'btn', x: 21, z: 0 }] },
  pf_firefly: { kind: 'pcb', w: 29, d: 15, h: 9, color: BLACK, silk: 'FireFly', bits: [{ t: 'cell', x: -6, z: 0, r: 6 }, { t: 'baro', x: 7, z: 2 }, { t: 'led', x: 11.5, z: -4, c: '#ff5a36' }] },
  jl_alt1: { kind: 'alticase', w: 49, d: 18, h: 14.5, color: '#d9482b', silk: 'One' },
  jl_alt2: { kind: 'alticase', w: 49, d: 18, h: 14.5, color: '#2a63b8', silk: 'Two' },
  mw_rrc3: altimeter(65, 25.5, RED, 'RRC3', true, [{ t: 'baro', x: 9, z: 5 }, { t: 'chip', x: -5, z: 1, w: 8, d: 8 }, { t: 'buzz', x: 14, z: -5, r: 4.5 }, { t: 'cap', x: -16, z: -6, r: 3, h: 7 }]),
  pf_stratologger: altimeter(50.8, 22, BLUE, 'StratoLogger', true, [{ t: 'baro', x: 6, z: 4 }, { t: 'chip', x: -4, z: 1, w: 7, d: 7 }, { t: 'buzz', x: 11, z: -4, r: 4.2 }]),
  et_quark: altimeter(44, 17.75, GREEN, 'Quark', false, [{ t: 'baro', x: 5, z: 3 }, { t: 'chip', x: -5, z: 0, w: 9, d: 6, h: 2.6 }, { t: 'buzz', x: 9, z: -3, r: 3.6 }]),
  am_easymini: altimeter(38.1, 20.3, GREEN, 'EasyMini', true, [{ t: 'baro', x: 4, z: 3 }, { t: 'chip', x: -3, z: 0, w: 6, d: 6 }, { t: 'led', x: 5, z: -5, c: '#4be07a' }]),
  am_telemetrum: altimeter(69.9, 25.4, GREEN, 'TeleMetrum', true, [{ t: 'patch', x: 12, z: 0, w: 15 }, { t: 'chip', x: -6, z: 2, w: 7, d: 7 }, { t: 'baro', x: -16, z: 5 }, { t: 'ant', x: -4, z: -11, len: 55 }]),
  fw_gps: { kind: 'pcb', w: 42.4, d: 20.3, h: 10, color: BLACK, silk: 'GPS tracker', bits: [{ t: 'patch', x: 8, z: 0, w: 15 }, { t: 'can', x: -9, z: 0, w: 12, d: 11 }, { t: 'ant', x: -20, z: 0, len: 45 }] },

  // Recovery
  jl_chute_release: { kind: 'chuterelease', w: 54, d: 31, h: 11.5, color: '#2b3034', silk: 'Chute Release' },

  // Power
  alkaline_9v: { kind: '9v', w: 48.5, d: 26.5, h: 17.5, pins: { pos: [27, 8.8, 6.3], neg: [27, 8.8, -6.3] } },
  lipo_1s: { kind: 'lipo', w: 36, d: 20, h: 7, color: '#9aa7ad', silk: '1S 500 mAh', pins: { pos: [28, 3, -1.4], neg: [28, 3, 1.4] } },
  lipo_1s_150: { kind: 'lipo', w: 25, d: 12, h: 5.5, color: '#9aa7ad', silk: '1S 150 mAh', pins: { pos: [22, 2.6, -1.4], neg: [22, 2.6, 1.4] } },
  lipo_2s_300: { kind: 'lipo', w: 46, d: 17, h: 13, color: '#2458a6', silk: '2S 300 mAh', pins: { pos: [33, 4, -1.6], neg: [33, 4, 1.6] } },
  lipo_2s: { kind: 'lipo', w: 70, d: 35, h: 14, color: '#2458a6', silk: '2S 1000 mAh', pins: { pos: [47, 5, -1.8], neg: [47, 5, 1.8] } },
  lipo_3s: { kind: 'lipo', w: 105, d: 34, h: 24, color: '#2458a6', silk: '3S 2200 mAh', pins: { pos: [66, 8, -2], neg: [66, 8, 2] } },
  liion_cell: { kind: 'cell', w: 65, d: 18.5, h: 18.5, color: '#3f8f6c', pins: { pos: [33.4, 9.2, 0], neg: [-33, 9.2, 0] } },
  buck_regulator: reg('5V buck'),
  boost_regulator: reg('Boost'),
  ldo_3v3: ldo('3V3'),
  ldo_5v: ldo('5V'),
  power_switch: { kind: 'slide', w: 20, d: 8, h: 11, pins: { in: [-8, 3, 4.4], out: [8, 3, 4.4] } },
  screw_switch: { kind: 'screw', w: 20, d: 12, h: 11, pins: { a: [-8, 5, 0], b: [8, 5, 0] } },
  pullpin_switch: { kind: 'pullpin', w: 24, d: 14, h: 12, pins: { a: [-9.5, 4, 7.4], b: [9.5, 4, 7.4] } },
  polyfuse: { kind: 'fuse', w: 26, d: 8, h: 9, pins: { a: [-12, 4.5, 0], b: [12, 4.5, 0] } },
  power_dist_module: { kind: 'pcb', w: 38, d: 26, h: 12, color: BLACK, silk: 'Power bus', bits: [{ t: 'cap', x: -8, z: 0, r: 4, h: 9 }, { t: 'led', x: 6, z: 0, c: '#4be07a' }] },

  // Compute
  arduino_nano: { kind: 'pcb', w: 45, d: 18, h: 8, color: BLUE, silk: 'Nano', bits: [{ t: 'chip', x: 2, z: 0, w: 7, d: 7, mark: 'ATMEGA328P' }, { t: 'usb', x: -20, z: 0 }, { t: 'btn', x: 11, z: 0 }, { t: 'led', x: 16, z: 0, c: '#ffb340' }] },
  rp2040_mcu: { kind: 'pcb', w: 51, d: 21, h: 8, color: GREEN, silk: 'Pico', bits: [{ t: 'chip', x: 3, z: 0, w: 7, d: 7, mark: 'RP2040' }, { t: 'usb', x: -23, z: 0 }, { t: 'btn', x: -10, z: -3 }, { t: 'led', x: -16, z: 6, c: '#4be07a' }, { t: 'chip', x: -5, z: 3, w: 4, d: 3 }] },
  esp32_mcu: { kind: 'pcb', w: 51, d: 25.5, h: 9, color: BLACK, silk: 'ESP32', bits: [{ t: 'can', x: 13, z: 0, w: 18, d: 16, h: 3.2 }, { t: 'usb', x: -23, z: 0 }, { t: 'chip', x: -8, z: 0, w: 5, d: 5 }, { t: 'btn', x: -15, z: 6 }, { t: 'btn', x: -15, z: -6 }] },
  flight_computer: { kind: 'pcb', w: 58, d: 30, h: 11, color: PURPLE, silk: 'Flight computer', bits: [{ t: 'chip', x: 0, z: 0, w: 10, d: 10, mark: 'CORTEX-M4' }, { t: 'baro', x: 14, z: 5 }, { t: 'chip', x: 14, z: -4, w: 4, d: 4 }, { t: 'buzz', x: -17, z: 3, r: 4.5 }, { t: 'usb', x: -26.5, z: -4 }, { t: 'led', x: 22, z: 0, c: '#4be07a' }] },
  data_logger: { kind: 'pcb', w: 28, d: 24, h: 8, color: BLUE, silk: 'microSD', bits: [{ t: 'sd', x: 2, z: 0 }] },
  sensor_hub: breakout('I2C mux', BLACK, 5),

  // Sensors
  baro_altimeter: breakout('Baro', PURPLE, 2.6, [{ t: 'baro', x: 0, z: 0 }]),
  accelerometer: breakout('Accel', PURPLE),
  gyroscope: breakout('Gyro', PURPLE, 4),
  imu_6dof: breakout('IMU 6', PURPLE, 4),
  imu_9dof: breakout('IMU 9', PURPLE, 4.6),
  magnetometer: breakout('Mag', PURPLE, 3),
  gps_gnss: { kind: 'pcb', w: 28, d: 28, h: 12, color: TEAL, silk: 'GPS', bits: [{ t: 'patch', x: 0, z: 0, w: 18 }] },
  temp_sensor: breakout('Temp', TEAL, 2.6),
  current_sensor: breakout('Current', TEAL, 5),
  voltage_monitor: breakout('Volts', TEAL, 3),
  pressure_sensor: breakout('Pressure', TEAL, 3, [{ t: 'baro', x: 0, z: 0 }]),
  light_sensor: breakout('Light', TEAL, 2.4),
  airspeed_sensor: breakout('Airspeed', TEAL, 6, [{ t: 'cap', x: -4, z: 0, r: 1.4, h: 6 }, { t: 'cap', x: 4, z: 0, r: 1.4, h: 6 }]),

  // Communications
  telemetry_radio: { kind: 'pcb', w: 42, d: 22, h: 10, color: GREEN, silk: 'Radio', bits: [{ t: 'can', x: -2, z: 0, w: 17, d: 13 }, { t: 'ant', x: 19, z: 0, len: 48 }, { t: 'led', x: 12, z: 5, c: '#4be07a' }] },
  uart_device: breakout('UART', GREEN, 4),
  i2c_device: breakout('I2C', GREEN, 4),
  spi_device: breakout('SPI', GREEN, 5),
  can_transceiver: breakout('CAN', GREEN, 4),
  serial_adapter: { ...breakout('USB serial', RED, 4), bits: [{ t: 'chip', x: 3, z: 0, w: 5, d: 5 }, { t: 'usb', x: -10.5, z: 0 }] },

  // Actuation. Servos lie on their side, the way they are strapped to a sled
  micro_servo: { kind: 'servo', w: 32, d: 27, h: 12.2, color: '#2f6fd0' },
  standard_servo: { kind: 'servo', w: 54, d: 38, h: 20, color: '#2b2f33' },
  hitorque_servo: { kind: 'servo', w: 54, d: 40, h: 20, color: '#8c2f2f' },
  buzzer: { kind: 'buzzer', w: 14, d: 14, h: 9.5, pins: { pos: [-3.8, 1, 7.4], neg: [3.8, 1, 7.4] } },
  led_indicator: { kind: 'led', w: 8, d: 8, h: 11, color: '#ff5a36', pins: { anode: [-1.3, 0.8, 3.4], cathode: [1.3, 0.8, 3.4] } },
  rgb_led: { kind: 'led', w: 9, d: 8, h: 11, color: '#e8ecee', pins: { r: [-3, 0.8, 3.4], g: [-1, 0.8, 3.4], b: [1, 0.8, 3.4], gnd: [3, 0.8, 3.4] } },

  // Connectivity
  terminal_block_2: { kind: 'terminal', w: 10.4, d: 8, h: 10, pins: { t1: [-2.6, 6, 4.2], t2: [2.6, 6, 4.2] } },
  terminal_block_4: { kind: 'terminal', w: 20.6, d: 8, h: 10, pins: { t1: [-7.6, 6, 4.2], t2: [-2.6, 6, 4.2], t3: [2.6, 6, 4.2], t4: [7.6, 6, 4.2] } },
  jst_connector: { kind: 'jst', w: 9, d: 7, h: 7, pins: { pos: [-1.3, 4, 3.8], neg: [1.3, 4, 3.8] } },
  pin_header: { kind: 'header', w: 14, d: 3.4, h: 9, pins: { p1: [-5.1, 8, 0], p2: [-2.5, 8, 0], p3: [0, 8, 0], p4: [2.5, 8, 0], p5: [5.1, 8, 0] } },
  barrel_connector: { kind: 'barrel', w: 14, d: 9, h: 11, pins: { tip: [-7, 3, -2], sleeve: [-7, 3, 2] } },
  usb_connector: { kind: 'usb', w: 14, d: 12, h: 5, pins: { vbus: [6, 1.6, -4], gnd: [6, 1.6, 4], dp: [6, 1.6, -1.4], dm: [6, 1.6, 1.4] } },

  // Passives
  resistor: { kind: 'axial', w: 16, d: 4, h: 4, color: '#d8bd8e', pins: { a: [-8, 1.4, 0], b: [8, 1.4, 0] } },
  pullup_resistor: { kind: 'axial', w: 16, d: 4, h: 4, color: '#8fc0d8', pins: { top: [-8, 1.4, 0], sig: [8, 1.4, 0] } },
  pulldown_resistor: { kind: 'axial', w: 16, d: 4, h: 4, color: '#8fc0d8', pins: { sig: [-8, 1.4, 0], gnd: [8, 1.4, 0] } },
  capacitor: { kind: 'radial', w: 8, d: 8, h: 12, color: '#243a63', pins: { pos: [-1.3, 0.8, 4], neg: [1.3, 0.8, 4] } },
  diode: { kind: 'axial', w: 16, d: 4, h: 4, color: '#22262a', pins: { anode: [-8, 1.4, 0], cathode: [8, 1.4, 0] } },
  schottky_diode: { kind: 'axial', w: 16, d: 4, h: 4, color: '#22262a', pins: { anode: [-8, 1.4, 0], cathode: [8, 1.4, 0] } },
  transistor_npn: { kind: 'to92', w: 6, d: 6, h: 9, pins: { base: [0, 0.8, 3], collector: [1.6, 0.8, 3], emitter: [-1.6, 0.8, 3] } },
  mosfet_n: { kind: 'to220', w: 11, d: 7, h: 20, pins: { gate: [-2.5, 0.8, 3.4], drain: [0, 0.8, 3.4], source: [2.5, 0.8, 3.4] } },

  // Ground station
  panel_lamp: { kind: 'lamp', w: 12, d: 12, h: 13, color: '#4be07a', pins: { a: [-3, 2, 6], b: [3, 2, 6] } },
};

const FALLBACK: Body = { kind: 'pcb', w: 25.4, d: 17.8, h: 8, color: GREEN, bits: [] };

export const bodyOf = (definitionId: string): Body => BODIES[definitionId] ?? FALLBACK;

const pinCache = new Map<string, Record<string, [number, number, number]>>();

/** Where each pin sits on the part, in millimetres from the centre of its base. */
export function pinLocals(definitionId: string): Record<string, [number, number, number]> {
  const hit = pinCache.get(definitionId);
  if (hit) return hit;
  const def: ComponentDefinition | undefined = CATALOG_BY_ID[definitionId];
  const body = bodyOf(definitionId);
  const out: Record<string, [number, number, number]> = { ...body.pins };
  for (const bit of body.bits ?? []) {
    if (bit.t !== 'term') continue;
    const pitch = Math.min(4.4, (body.d - 3) / bit.pins.length);
    bit.pins.forEach((id, i) => {
      const off = (i - (bit.pins.length - 1) / 2) * pitch;
      const outward = Math.sign(bit.x) * 3.2;
      out[id] = [bit.x + outward, BOARD_TOP + 3.2, bit.z + off];
    });
  }
  if (body.kind === 'servo') {
    const x = -body.w / 2 - 4;
    out.pwr = [x, 3, 0]; out.gnd = [x, 3, 2.6]; out.sig = [x, 3, -2.6];
  }
  const rest = (def?.pins ?? []).filter(p => !out[p.id]);
  for (const edge of ['left', 'right'] as const) {
    const row = rest.filter(p => (p.direction === 'right' ? 'right' : 'left') === edge);
    const pitch = row.length > 1 ? Math.min(5.08, (body.w - 5) / (row.length - 1)) : 0;
    row.forEach((p, i) => {
      out[p.id] = [(i - (row.length - 1) / 2) * pitch, BOARD_TOP, (edge === 'left' ? 1 : -1) * (body.d / 2 - 1.8)];
    });
  }
  pinCache.set(definitionId, out);
  return out;
}
