import type { CircuitSheet, ComponentInstance, FixAction, Project } from '../types';
import { CATALOG_BY_ID } from '../catalog';
import { autoWire, makeWire } from '../electrical/autowire';
import { autoPlace, findSpot } from '../electrical/layout';
import { boardOf } from '../rocket/config';
import { generateId, generateRefDes } from '../utils/id';

const withSheet = (p: Project, sheet: CircuitSheet): Project => ({ ...p, sheets: [sheet, ...p.sheets.slice(1)] });

export function newPart(project: Project, definitionId: string): ComponentInstance {
  const def = CATALOG_BY_ID[definitionId];
  const sheet = project.sheets[0];
  const xs = sheet.components.map(c => c.x + (CATALOG_BY_ID[c.definitionId]?.width ?? 80));
  const ys = sheet.components.map(c => c.y);
  return {
    id: generateId(), definitionId, refDes: generateRefDes(def.refPrefix, sheet.components.map(c => c.refDes)),
    x: Math.round((xs.length ? Math.max(...xs) + 60 : 0) / 10) * 10,
    y: Math.round((ys.length ? Math.min(...ys) + (sheet.components.length % 4) * 60 : 0) / 10) * 10,
    rotation: 0, properties: {},
  };
}

export function addPart(project: Project, definitionId: string, bench?: ComponentInstance['bench'], wire = true): { project: Project; id: string } {
  const part = newPart(project, definitionId);
  part.bench = bench ?? findSpot(project.sheets[0], boardOf(project), part);
  let sheet: CircuitSheet = { ...project.sheets[0], components: [...project.sheets[0].components, part] };
  if (wire) sheet = { ...sheet, wires: [...sheet.wires, ...autoWire(sheet, part.id)] };
  return { project: withSheet(project, sheet), id: part.id };
}

export function removeParts(project: Project, ids: string[]): Project {
  const gone = new Set(ids), s = project.sheets[0];
  return withSheet(project, {
    ...s,
    components: s.components.filter(c => !gone.has(c.id)),
    wires: s.wires.filter(w => !(w.pinA && gone.has(w.pinA.componentId)) && !(w.pinB && gone.has(w.pinB.componentId))),
  });
}

export function applyFix(project: Project, fix: FixAction): Project {
  const sheet = project.sheets[0];
  switch (fix.type) {
    case 'autowire': return withSheet(project, { ...sheet, wires: [...sheet.wires, ...autoWire(sheet, fix.componentId)] });
    case 'remove': return removeParts(project, fix.componentIds);
    case 'remove-wires': return withSheet(project, { ...sheet, wires: sheet.wires.filter(w => !fix.wireIds.includes(w.id)) });
    case 'add-part': return addPart(project, fix.definitionId).project;
    case 'rocket': {
      const next = { ...project, rocket: { ...project.rocket, ...fix.patch } };
      return fix.patch.bayLengthMm || fix.patch.upperOdMm ? withSheet(next, autoPlace(sheet, boardOf(next))) : next;
    }
    case 'arrange': return withSheet(project, autoPlace(sheet, boardOf(project)));
    case 'set-prop': return withSheet(project, {
      ...sheet, components: sheet.components.map(c => (c.id === fix.componentId ? { ...c, properties: { ...c.properties, [fix.key]: fix.value } } : c)),
    });
    case 'rename': return withSheet(project, {
      ...sheet, components: sheet.components.map(c => (c.id === fix.componentId
        ? { ...c, refDes: generateRefDes(CATALOG_BY_ID[c.definitionId]?.refPrefix ?? 'U', sheet.components.map(o => o.refDes)) } : c)),
    });
    case 'add-pullups': {
      const host = sheet.components.find(c => c.id === fix.componentId);
      const pins = CATALOG_BY_ID[host?.definitionId ?? '']?.pins ?? [];
      const sda = pins.find(p => p.protocol === 'I2C_SDA'), scl = pins.find(p => p.protocol === 'I2C_SCL');
      const rail = sheet.components.find(c => c.definitionId === 'ldo_3v3');
      if (!host || !sda || !scl) return project;
      let next = project;
      for (const pin of [sda, scl]) {
        const added = addPart(next, 'pullup_resistor', undefined, false);
        const s = added.project.sheets[0];
        const wires = [...s.wires, makeWire({ componentId: added.id, pinId: 'sig' }, { componentId: host.id, pinId: pin.id })];
        if (rail) wires.push(makeWire({ componentId: added.id, pinId: 'top' }, { componentId: rail.id, pinId: 'vout' }));
        next = withSheet(added.project, { ...s, wires });
        if (!rail) next = withSheet(next, { ...next.sheets[0], wires: [...next.sheets[0].wires, ...autoWire(next.sheets[0], added.id)] });
      }
      return next;
    }
    case 'insert-switch': {
      const comp = sheet.components.find(c => c.id === fix.componentId);
      const def = CATALOG_BY_ID[comp?.definitionId ?? ''];
      if (!comp || !def) return project;
      // Altimeters with switch terminals take the switch there, replacing any jumper
      if (def.enablePins) {
        const sense = new Set(def.enablePins);
        const cleared = withSheet(project, {
          ...sheet,
          wires: sheet.wires.filter(w => ![w.pinA, w.pinB].some(p => p?.componentId === comp.id && sense.has(p.pinId))),
        });
        const added = addPart(cleared, 'screw_switch', undefined, false), s = added.project.sheets[0];
        return withSheet(added.project, {
          ...s, wires: [...s.wires,
            makeWire({ componentId: comp.id, pinId: def.enablePins[0] }, { componentId: added.id, pinId: 'a' }),
            makeWire({ componentId: comp.id, pinId: def.enablePins[1] }, { componentId: added.id, pinId: 'b' })],
        });
      }
      // Otherwise it goes in the battery's positive lead
      const battery = sheet.components.find(c => CATALOG_BY_ID[c.definitionId]?.isSource &&
        sheet.wires.some(w => [w.pinA, w.pinB].some(p => p?.componentId === c.id && p.pinId === 'pos')));
      if (!battery) return project;
      const added = addPart(project, 'screw_switch', undefined, false), s = added.project.sheets[0];
      const swap = (p?: { componentId: string; pinId: string }) => (p?.componentId === battery.id && p.pinId === 'pos' ? { componentId: added.id, pinId: 'b' } : p);
      return withSheet(added.project, {
        ...s, wires: [...s.wires.map(w => ({ ...w, pinA: swap(w.pinA), pinB: swap(w.pinB) })),
          makeWire({ componentId: battery.id, pinId: 'pos' }, { componentId: added.id, pinId: 'a' })],
      });
    }
  }
}
