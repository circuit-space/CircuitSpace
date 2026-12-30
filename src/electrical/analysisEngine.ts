import type {
  CircuitSheet, Net, AnalysisResult, PowerSourceAnalysis, RegulatorAnalysis,
  LoadAnalysis, MassBreakdown, ProjectSettings, ComponentCategory,
} from '../types';
import { CATALOG_BY_ID } from '../catalog';
import { buildNetGraph } from './netGraph';
import { num, pinKey, solveCircuit, supplyPins } from './circuit';

/** Power, run time and mass for a whole sheet with every switch closed. */
export function analyzeCircuit(sheet: CircuitSheet, settings: ProjectSettings): AnalysisResult {
  const nominal = solveCircuit(sheet);
  const peak = solveCircuit(sheet, { peak: true });
  const nets = buildNetGraph(sheet, nominal);
  const netByPin = new Map<string, Net>();
  for (const net of nets.values()) for (const p of net.pins) netByPin.set(pinKey(p.componentId, p.pinId), net);

  const powerSources: PowerSourceAnalysis[] = [];
  const regulators: RegulatorAnalysis[] = [];
  const loads: LoadAnalysis[] = [];
  const mass = new Map<ComponentCategory, MassBreakdown>();
  let totalMassGrams = 0, connectedPinCount = 0, unconnectedRequiredPinCount = 0;

  for (const c of sheet.components) {
    const def = CATALOG_BY_ID[c.definitionId];
    if (!def) continue;
    const name = (c.properties.label as string) || def.name;

    totalMassGrams += def.massGrams;
    const entry = mass.get(def.category) ?? { category: def.category, massGrams: 0, componentCount: 0 };
    entry.massGrams += def.massGrams;
    entry.componentCount++;
    mass.set(def.category, entry);

    for (const pin of def.pins) {
      const joined = (netByPin.get(pinKey(c.id, pin.id))?.pins.length ?? 0) > 1;
      if (joined) connectedPinCount++;
      else if (pin.required) unconnectedRequiredPinCount++;
    }

    const { vin, gnd } = supplyPins(def);
    if (def.isSource) {
      const capacityMah = num(c, 'capacityMah', def.capacityMah ?? 0) || null;
      const ma = Math.max(0, nominal.sourceMa.get(c.id) ?? 0);
      powerSources.push({
        componentId: c.id, refDes: c.refDes, name,
        voltageV: num(c, 'voltageV', def.outputVoltageV ?? 0),
        capacityMah, nominalCurrentMa: ma,
        peakCurrentMa: Math.max(ma, peak.sourceMa.get(c.id) ?? 0),
        utilizationPercent: capacityMah ? (ma / capacityMah) * 100 : 0,
      });
    } else if (def.isRegulator) {
      const out = num(c, 'outputVoltageV', def.regulatorOutputV ?? 0);
      const max = num(c, 'outputCurrentMa', def.outputCurrentMa ?? 1000);
      const ma = nominal.regulatorMa.get(c.id) ?? 0;
      const vi = vin ? nominal.volts(c.id, vin.id) : null;
      const wired = vin && (netByPin.get(pinKey(c.id, vin.id))?.pins.length ?? 0) > 1;
      const peakMa = Math.max(ma, peak.regulatorMa.get(c.id) ?? 0);
      regulators.push({
        componentId: c.id, refDes: c.refDes, name,
        inputVoltageV: wired ? vi : null, outputVoltageV: out,
        nominalOutputCurrentMa: ma, maxOutputCurrentMa: max,
        utilizationPercent: max > 0 ? (peakMa / max) * 100 : 0,
        efficiencyPercent: def.id.startsWith('ldo') && vi ? Math.min(100, (out / vi) * 100) : (def.regulatorEfficiency ?? 0.85) * 100,
        headroomV: wired && vi != null ? vi - out - (def.regulatorDropoutV ?? 0) : null,
        isOverloaded: peakMa > max,
      });
    } else if (vin && gnd && (def.nominalCurrentMa ?? 0) > 0) {
      loads.push({
        componentId: c.id, refDes: c.refDes, name, category: def.category,
        nominalCurrentMa: nominal.loadMa.get(c.id) ?? 0,
        peakCurrentMa: peak.loadMa.get(c.id) ?? 0,
        supplyVoltageV: nominal.volts(c.id, vin.id),
      });
    }
  }

  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const totalNominalCurrentMa = sum(powerSources.map(s => s.nominalCurrentMa));
  const totalPeakCurrentMa = sum(powerSources.map(s => s.peakCurrentMa));
  const totalPowerW = sum(powerSources.map(s => (s.voltageV * s.nominalCurrentMa) / 1000));

  // The design runs for as long as its shortest-lived battery
  const usable = 1 - settings.batteryReservePercent / 100;
  const runtimes = powerSources
    .filter(s => s.capacityMah && s.nominalCurrentMa > 0.05)
    .map(s => ({ s, h: (s.capacityMah! * usable) / s.nominalCurrentMa }))
    .sort((a, b) => a.h - b.h);
  const worst = runtimes[0];
  const left = worst
    ? Math.max(0, 100 - (worst.s.nominalCurrentMa * settings.targetRuntimeHours * 100) / worst.s.capacityMah!)
    : 100;

  return {
    timestamp: Date.now(),
    powerSources, regulators, loads,
    totalNominalCurrentMa, totalPeakCurrentMa, totalPowerW,
    estimatedRuntimeHours: worst?.h ?? null,
    batteryCapacityMah: sum(powerSources.map(s => s.capacityMah ?? 0)),
    batteryReservePercent: left,
    totalMassGrams,
    massByCategory: [...mass.values()].sort((a, b) => b.massGrams - a.massGrams),
    componentCount: sheet.components.length,
    netCount: [...nets.values()].filter(x => x.pins.length > 1).length,
    connectedPinCount, unconnectedRequiredPinCount,
    warningCount: 0, errorCount: 0,
    isValid: powerSources.length > 0,
    notes: [],
  };
}

export const getNets = (sheet: CircuitSheet): Map<string, Net> => buildNetGraph(sheet);
