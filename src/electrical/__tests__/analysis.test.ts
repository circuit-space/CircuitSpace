import { describe, expect, it } from 'vitest';
import type { CircuitSheet, ComponentInstance, Project } from '../../types';
import { CATALOG, CATALOG_BY_ID } from '../../catalog';
import { pinLocals } from '../../catalog/bodies';
import { TEMPLATES } from '../../templates';
import { migrateProject, newProject } from '../../projects/migrate';
import { boardOf } from '../../rocket/config';
import { runChecks } from '../../validation/rules';
import { addPart, applyFix } from '../../validation/fixes';
import { analyzeCircuit } from '../analysisEngine';
import { autoWire, makeWire, pinMatch } from '../autowire';
import { solveCircuit } from '../circuit';
import { footprint } from '../layout';

const settings = newProject().settings;
const part = (id: string, definitionId: string, properties: ComponentInstance['properties'] = {}): ComponentInstance =>
  ({ id, definitionId, refDes: id, x: 0, y: 0, rotation: 0, properties });
const sheet = (parts: ComponentInstance[], wires: string[]): CircuitSheet => ({
  id: 's', name: 's', netLabels: [], junctions: [], components: parts,
  wires: wires.map(w => {
    const [a, b] = w.split('>').map(e => { const [componentId, pinId] = e.split('.'); return { componentId, pinId }; });
    return makeWire(a, b);
  }),
});
const template = (id: string) => TEMPLATES.find(t => t.id === id)!.create();
const ids = (p: Project) => runChecks(p).issues.map(i => i.ruleId);

describe('circuit solver', () => {
  it('carries voltage through a closed switch and drops it when open', () => {
    const s = sheet([part('b', 'lipo_1s'), part('sw', 'screw_switch'), part('g', 'fw_gps')], ['b.pos>sw.a', 'sw.b>g.batp', 'b.neg>g.batn']);
    expect(solveCircuit(s).volts('g', 'batp')).toBeCloseTo(3.7, 1);
    expect(solveCircuit(s).powered.has('g')).toBe(true);
    const open = solveCircuit(s, { open: new Set(['sw']) });
    expect(open.powered.has('g')).toBe(false);
  });

  it('charges a regulator only for its own load', () => {
    const s = sheet(
      [part('b', 'lipo_2s'), part('r', 'buck_regulator'), part('m', 'micro_servo'), part('fc', 'et_quark')],
      ['b.pos>r.vin', 'b.neg>r.gnd', 'r.vout>m.pwr', 'r.gnd2>m.gnd', 'b.pos>fc.batp', 'b.neg>fc.batn'],
    );
    const a = analyzeCircuit(s, settings);
    // The servo draws 100 mA at 5 V. The altimeter runs from the battery and must not count
    expect(a.regulators[0].nominalOutputCurrentMa).toBeGreaterThan(80);
    expect(a.regulators[0].nominalOutputCurrentMa).toBeLessThan(125);
    // Converted down to the 7.4 V side, plus the altimeter and the regulator's own draw
    expect(a.powerSources[0].nominalCurrentMa).toBeGreaterThan(75);
    expect(a.powerSources[0].nominalCurrentMa).toBeLessThan(115);
  });

  it('lights a lamp only after the switch', () => {
    const s = template('tpl-ground-station').sheets[0], id = (d: string) => s.components.find(c => c.definitionId === d)!.id;
    expect(solveCircuit(s).through.get(id('panel_lamp'))).toBeGreaterThan(5);
    expect(solveCircuit(s, { open: new Set([id('power_switch')]) }).through.get(id('panel_lamp'))).toBeLessThan(0.1);
  });

  it('works out run time from the battery that dies first', () => {
    const s = sheet([part('b', 'lipo_1s_150'), part('g', 'fw_gps')], ['b.pos>g.batp', 'b.neg>g.batn']);
    // 150 mAh less 20% over 25 mA
    expect(analyzeCircuit(s, settings).estimatedRuntimeHours).toBeCloseTo(4.8, 1);
  });
});

describe('mass', () => {
  it('is zero for an empty sheet', () => {
    const r = analyzeCircuit(sheet([], []), settings);
    expect([r.totalMassGrams, r.componentCount, r.netCount]).toEqual([0, 0, 0]);
  });

  it('adds up the parts', () => {
    const r = analyzeCircuit(sheet([part('b1', 'lipo_1s'), part('u1', 'arduino_nano')], []), settings);
    expect(r.totalMassGrams).toBe(CATALOG_BY_ID.lipo_1s.massGrams + CATALOG_BY_ID.arduino_nano.massGrams);
    expect(r.componentCount).toBe(2);
  });
});

describe('templates', () => {
  for (const t of TEMPLATES) {
    it(`${t.name} is built from real parts and passes every check`, () => {
      const p = t.create();
      for (const c of p.sheets[0].components) expect(CATALOG_BY_ID[c.definitionId], c.definitionId).toBeDefined();
      for (const w of p.sheets[0].wires) for (const end of [w.pinA!, w.pinB!]) {
        const def = CATALOG_BY_ID[p.sheets[0].components.find(c => c.id === end.componentId)!.definitionId];
        expect(def.pins.some(q => q.id === end.pinId), `${def.id}.${end.pinId}`).toBe(true);
      }
      expect(runChecks(p).issues.filter(i => i.severity !== 'info').map(i => i.title)).toEqual([]);
    });
  }
});

describe('catalog', () => {
  it('gives every pin a place on the 3D part', () => {
    for (const def of CATALOG) {
      const at = pinLocals(def.id);
      for (const pin of def.pins) expect(at[pin.id], `${def.id}.${pin.id}`).toBeDefined();
      const spots = def.pins.map(p => at[p.id].join());
      expect(new Set(spots).size, def.id).toBe(spots.length);
    }
  });
});

describe('checks and fixes', () => {
  it('stays inside the safety scope in the README', () => {
    const words = /e-?match|igniter|initiator|pyro|firing|drogue/i;
    for (const d of CATALOG) expect(JSON.stringify([d.id, d.name, d.description, d.tags, d.pins]), d.id).not.toMatch(words);
    for (const t of TEMPLATES) expect(`${t.name} ${t.description}`).not.toMatch(words);
  });

  it('adds the scoring altimeter ARC needs', () => {
    const p = newProject();
    const issue = runChecks(p).issues.find(i => i.ruleId === 'ARC001')!;
    expect(ids(applyFix(p, issue.fix!.action))).not.toContain('ARC001');
  });

  it('catches an altimeter with no switch and fits one', () => {
    let p = newProject('t', 'sport');
    for (const id of ['lipo_2s_300', 'et_quark']) p = addPart(p, id).project;
    const issue = runChecks(p).issues.find(i => i.ruleId === 'SAF001')!;
    expect(issue.severity).toBe('warning');
    const fixed = applyFix(p, issue.fix!.action);
    expect(ids(fixed)).not.toContain('SAF001');
    const altimeter = fixed.sheets[0].components.find(c => c.definitionId === 'et_quark')!;
    expect(solveCircuit(fixed.sheets[0]).powered.has(altimeter.id)).toBe(true);
  });

  it('catches over-voltage, shorts and swapped data lines', () => {
    const base = newProject('t', 'sport');
    const run = (s: CircuitSheet) => ids({ ...base, sheets: [s] });
    expect(run(sheet([part('b', 'lipo_2s'), part('u', 'baro_altimeter')], ['b.pos>u.vdd', 'b.neg>u.gnd']))).toContain('ERC010');
    expect(run(sheet([part('b', 'lipo_2s'), part('sw', 'screw_switch')], ['b.pos>sw.a', 'sw.b>b.neg']))).toContain('ERC006');
    expect(run(sheet([part('m', 'rp2040_mcu'), part('u', 'baro_altimeter')], ['m.sda>u.scl']))).toContain('ERC024');
  });

  it('resolves an I2C address clash', () => {
    const p = { ...newProject('t', 'sport'), sheets: [sheet([part('U1', 'rp2040_mcu'), part('U2', 'imu_6dof'), part('U3', 'gyroscope')], ['U1.sda>U2.sda', 'U1.sda>U3.sda'])] };
    const issue = runChecks(p).issues.find(i => i.ruleId === 'ERC020')!;
    expect(ids(applyFix(p, issue.fix!.action))).not.toContain('ERC020');
  });

  it('asks a ground station for a radio and a fuse', () => {
    let p = addPart(newProject('t', 'ground'), 'lipo_3s').project;
    expect(ids(p)).toEqual(expect.arrayContaining(['GND001', 'GND002']));
    for (const rule of ['GND001', 'GND002']) p = applyFix(p, runChecks(p).issues.find(i => i.ruleId === rule)!.fix!.action);
    expect(ids(p)).not.toContain('GND001');
    expect(ids(p)).not.toContain('GND002');
  });

  it('packs parts without overlap and inside the tube', () => {
    let p = newProject('t', 'sport');
    for (const id of ['lipo_2s_300', 'screw_switch', 'mw_rrc3', 'buck_regulator', 'rp2040_mcu', 'imu_9dof', 'baro_altimeter', 'data_logger']) p = addPart(p, id).project;
    expect(ids(p)).not.toContain('FIT002');
    expect(ids(p)).not.toContain('FIT003');
    for (const c of p.sheets[0].components) expect(footprint(c, c.bench!.rot).w).toBeLessThan(boardOf(p).length);
  });
});

describe('auto-wiring', () => {
  it('powers a sensor from the 3.3 V rail and joins its data lines', () => {
    const p = template('tpl-basic-logger');
    const added = addPart(p, 'temp_sensor');
    const s = added.project.sheets[0];
    expect(solveCircuit(s).volts(added.id, 'vdd')).toBeCloseTo(3.3, 1);
    expect(runChecks(added.project).issues.filter(i => i.componentId === added.id && i.severity === 'error')).toEqual([]);
  });

  it('keeps chip select for the card, not for a sensor on I2C', () => {
    for (const id of ['tpl-basic-logger', 'tpl-dual-sensor']) {
      const s = template(id).sheets[0], of = (d: string) => s.components.find(c => c.definitionId === d)!.id;
      const cs = s.wires.flatMap(w => [w.pinA!, w.pinB!]).filter(e => e.pinId === 'cs').map(e => e.componentId);
      expect(new Set(cs)).toEqual(new Set([of('data_logger'), of('rp2040_mcu')]));
    }
  });

  it('crosses TX to RX', () => {
    const s = sheet([part('m', 'esp32_mcu'), part('g', 'gps_gnss')], []);
    const wires = autoWire(s, 'g').map(w => [w.pinA!.pinId, w.pinB!.pinId].join('>'));
    expect(wires).toContain('tx>rx');
    expect(pinMatch(s, { componentId: 'm', pinId: 'tx' }, { componentId: 'g', pinId: 'tx' })).toBe('bad');
  });
});

describe('older projects', () => {
  it('repairs version 1 templates that pointed at parts that did not exist', () => {
    const old = {
      ...newProject('Barometric Flight Logger'), schemaVersion: 1, ruleSet: undefined, rocket: undefined, site: undefined, flights: undefined, checklist: undefined,
      sheets: [sheet(
        [part('BT1', 'lipo_1s_500mah'), part('U1', 'ldo_3v3'), part('U2', 'esp32_wroom'), part('U3', 'bmp388')],
        ['BT1.pwr>U1.vin', 'BT1.gnd>U1.gnd', 'U1.vout>U2.3v3', 'U1.vout>U3.vcc'],
      )],
    } as unknown as Project;
    const p = migrateProject(JSON.parse(JSON.stringify(old)));
    expect(p.sheets[0].components.every(c => CATALOG_BY_ID[c.definitionId] && c.bench)).toBe(true);
    const mcu = p.sheets[0].components.find(c => c.definitionId === 'esp32_mcu')!;
    expect(p.sheets[0].wires.some(w => w.pinB?.componentId === mcu.id && w.pinB.pinId === 'v3v3')).toBe(true);
    expect(p.ruleSet).toBe('sport');
    expect(p.rocket.upperOdMm).toBeGreaterThan(0);
    expect(() => runChecks(p)).not.toThrow();
  });

  it('rejects a file that is not a project', () => {
    expect(() => migrateProject({ hello: 1 } as unknown as Project)).toThrow();
  });
});
