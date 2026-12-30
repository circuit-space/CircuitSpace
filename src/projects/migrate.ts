import type { CircuitSheet, Project, RuleSet, Wire } from '../types';
import { CATALOG_BY_ID } from '../catalog';
import { DEFAULT_ROCKET, DEFAULT_SITE, boardOf } from '../rocket/config';
import { MOTOR_BY_ID } from '../rocket/motors';
import { autoLayoutSchematic, autoPlace } from '../electrical/layout';
import { generateId } from '../utils/id';

export const SCHEMA_VERSION = 2;

/**
 * Version 1 templates used part names that never existed in the catalog, so
 * those parts vanished. Map each one to the part it meant.
 */
const RENAMED: Record<string, string> = {
  rp2040_generic: 'rp2040_mcu', esp32_wroom: 'esp32_mcu', teensy41: 'flight_computer',
  lipo_1s_500mah: 'lipo_1s', lipo_1s_1000mah: 'lipo_1s', lipo_2s_800mah: 'lipo_2s', lipo_3s_1500mah: 'lipo_3s',
  mpu6050: 'imu_6dof', bno085: 'imu_9dof', bmp388: 'baro_altimeter', ms5607: 'baro_altimeter',
  microsd_module: 'data_logger', buck_5v: 'buck_regulator', buck_5v_high: 'buck_regulator',
  ublox_neo_m8n: 'gps_gnss', lora_rfm95: 'telemetry_radio', servo_standard: 'standard_servo', servo_micro: 'micro_servo',
};
const RENAMED_PINS: Record<string, string> = { pwr: 'pos', '3v3': 'v3v3', vcc: 'vdd' };

export function newProject(name = 'Untitled design', ruleSet: RuleSet = 'arc2027'): Project {
  const now = new Date().toISOString();
  return {
    id: generateId(), name, description: '', author: '', createdAt: now, modifiedAt: now,
    schemaVersion: SCHEMA_VERSION,
    sheets: [{ id: generateId(), name: 'Main', components: [], wires: [], netLabels: [], junctions: [] }],
    settings: { targetRuntimeHours: 2, batteryReservePercent: 20, nominalBusVoltageV: 3.3, maxMassGrams: ruleSet === 'ground' ? 0 : 120, powerBudgetW: ruleSet === 'ground' ? 60 : 5 },
    ruleSet,
    rocket: { ...DEFAULT_ROCKET },
    site: { ...DEFAULT_SITE },
    flights: [],
    checklist: {},
  };
}

function repairSheet(sheet: CircuitSheet, legacy: boolean): { sheet: CircuitSheet; repaired: boolean } {
  let repaired = false;
  const components = sheet.components.map(c => {
    // The plain resistor used to start at 10 k ohm, so keep that for parts that never set a value
    if (legacy && c.definitionId === 'resistor' && c.properties?.valueOhm == null) return { ...c, properties: { ...c.properties, valueOhm: 10000 } };
    const to = !CATALOG_BY_ID[c.definitionId] ? RENAMED[c.definitionId] : undefined;
    if (!to) return c;
    repaired = true;
    return { ...c, definitionId: to };
  });
  const fixPin = (ref: Wire['pinA']): Wire['pinA'] => {
    const def = CATALOG_BY_ID[components.find(c => c.id === ref?.componentId)?.definitionId ?? ''];
    if (!ref || !def || def.pins.some(p => p.id === ref.pinId)) return ref;
    const swap = RENAMED_PINS[ref.pinId];
    return def.pins.some(p => p.id === swap) ? { ...ref, pinId: swap } : ref;
  };
  const wires = sheet.wires.map(w => ({ ...w, pinA: fixPin(w.pinA), pinB: fixPin(w.pinB) }));
  return { sheet: { ...sheet, components, wires, netLabels: sheet.netLabels ?? [], junctions: sheet.junctions ?? [] }, repaired };
}

/** Numbers from a file only count when they are numbers. */
function numbersOver<T extends object>(base: T, raw: Partial<T> | undefined): T {
  const out = { ...base };
  for (const k of Object.keys(base) as (keyof T)[]) {
    const v = raw?.[k];
    if (typeof v === typeof base[k] && (typeof v !== 'number' || Number.isFinite(v))) out[k] = v as T[keyof T];
  }
  return out;
}

/** Bring any saved or imported project up to the current format. */
export function migrateProject(raw: Partial<Project>): Project {
  if (!raw || !Array.isArray(raw.sheets) || !raw.sheets.length || !raw.sheets.every(s => Array.isArray(s?.components) && Array.isArray(s?.wires))) {
    throw new Error('That file is not a CircuitSpace design.');
  }
  const base = newProject(raw.name || 'Untitled design');
  const legacy = (raw.schemaVersion ?? 1) < 2;
  const project: Project = {
    ...base, ...raw,
    id: raw.id ?? base.id,
    settings: numbersOver(base.settings, raw.settings),
    // Older projects were never written against a rulebook
    ruleSet: raw.ruleSet && ['arc2027', 'sport', 'ground'].includes(raw.ruleSet) ? raw.ruleSet : 'sport',
    rocket: numbersOver(base.rocket, raw.rocket),
    site: numbersOver(base.site, raw.site),
    flights: Array.isArray(raw.flights) ? raw.flights : [],
    checklist: raw.checklist ?? {},
    schemaVersion: SCHEMA_VERSION,
    sheets: (raw.sheets as CircuitSheet[]).map(s => ({ ...s, components: s.components.filter(c => c && c.id && c.definitionId).map(c => ({ ...c, properties: c.properties ?? {} })), wires: s.wires.filter(w => w && w.pinA && w.pinB) })),
  };
  if (!MOTOR_BY_ID[project.rocket.motorId]) project.rocket.motorId = base.rocket.motorId;
  project.sheets = project.sheets.map(s => {
    const { sheet, repaired } = repairSheet(s, legacy);
    const laidOut = legacy && repaired ? autoLayoutSchematic(sheet) : sheet;
    return laidOut.components.every(c => c.bench) ? laidOut : autoPlace(laidOut, boardOf(project), c => !c.bench);
  });
  return project;
}
