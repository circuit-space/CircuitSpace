import { describe, expect, it } from 'vitest';
import type { Project } from '../../types';
import { CATALOG_BY_ID } from '../../catalog';
import { cutList, partIsOnBoard, shortenWires } from '../../electrical/harness';
import { buildNetGraph } from '../../electrical/netGraph';
import { bomCsv, billOfMaterials, netlistCsv } from '../../export';
import { MISSIONS } from '../../missions';
import { boardOf } from '../../rocket/config';
import { TEMPLATES } from '../../templates';
import { addPart, applyFix, removeParts } from '../../validation/fixes';
import { runChecks } from '../../validation/rules';
import { migrateProject, newProject } from '../migrate';

/** The Basic Sensor Logger as version 1 of the app saved it: four of its five parts named things the catalog never had. */
const version1 = () => ({
  id: 'old', name: 'Basic Sensor Logger', schemaVersion: 1,
  sheets: [{
    id: 's', name: 'Sheet 1', netLabels: [], junctions: [],
    components: [
      { id: 'mcu', definitionId: 'rp2040_generic', refDes: 'U1', x: 20, y: 20, rotation: 0, properties: {} },
      { id: 'bat', definitionId: 'lipo_1s_500mah', refDes: 'BT1', x: -10, y: 15, rotation: 0, properties: {} },
      { id: 'ldo', definitionId: 'ldo_3v3', refDes: 'U2', x: 5, y: 15, rotation: 0, properties: {} },
      { id: 'imu', definitionId: 'mpu6050', refDes: 'U3', x: 40, y: 15, rotation: 0, properties: {} },
      { id: 'sd', definitionId: 'microsd_module', refDes: 'U4', x: 40, y: 30, rotation: 0, properties: {} },
      { id: 'r', definitionId: 'resistor', refDes: 'R1', x: 60, y: 30, rotation: 0, properties: {} },
    ],
    wires: [
      { id: 'w1', netId: 'n1', segments: [], pinA: { componentId: 'bat', pinId: 'pwr' }, pinB: { componentId: 'ldo', pinId: 'vin' } },
      { id: 'w2', netId: 'n2', segments: [], pinA: { componentId: 'ldo', pinId: 'vout' }, pinB: { componentId: 'mcu', pinId: '3v3' } },
      { id: 'w3', netId: 'n3', segments: [], pinA: { componentId: 'ldo', pinId: 'vout' }, pinB: { componentId: 'imu', pinId: 'vcc' } },
    ],
  }],
}) as unknown as Partial<Project>;

const pinsExist = (p: Project) => p.sheets[0].wires.every(w => [w.pinA, w.pinB].every(ref => {
  const c = p.sheets[0].components.find(x => x.id === ref?.componentId);
  return !!c && CATALOG_BY_ID[c.definitionId]?.pins.some(q => q.id === ref!.pinId);
}));

describe('opening an old project', () => {
  const p = migrateProject(version1());

  it('finds the parts and pins that version 1 lost', () => {
    expect(p.sheets[0].components.every(c => CATALOG_BY_ID[c.definitionId])).toBe(true);
    expect(p.sheets[0].wires).toHaveLength(3);
    expect(pinsExist(p)).toBe(true);
  });
  it('gives every part a place on the bench', () => {
    expect(p.sheets[0].components.every(c => c.bench)).toBe(true);
  });
  it('keeps the old resistor default, so the circuit does not change', () => {
    expect(p.sheets[0].components.find(c => c.id === 'r')!.properties.valueOhm).toBe(10000);
  });
  it('does not judge it by the ARC rules', () => {
    expect(p.ruleSet).toBe('sport');
    expect(() => runChecks(p)).not.toThrow();
  });
});

describe('opening a file', () => {
  it('survives a round trip', () => {
    const made = TEMPLATES[1].create();
    const back = migrateProject(JSON.parse(JSON.stringify(made)));
    expect(back.sheets).toEqual(made.sheets);
    expect(back.rocket).toEqual(made.rocket);
  });
  it('refuses something that is not a project', () => {
    expect(() => migrateProject({ hello: 1 } as unknown as Partial<Project>)).toThrow();
    expect(() => migrateProject(null as unknown as Partial<Project>)).toThrow();
  });
  it('falls back to safe values for damaged ones', () => {
    const p = migrateProject({ ...version1(), ruleSet: 'nope', rocket: { upperOdMm: 'wide', motorId: 'Z9' }, site: { tempC: null } } as unknown as Partial<Project>);
    expect(p.ruleSet).toBe('sport');
    expect(p.rocket.upperOdMm).toBe(66);
    expect(p.site.tempC).toBeTypeOf('number');
    expect(() => runChecks(p)).not.toThrow();
  });
});

describe('templates', () => {
  it.each(TEMPLATES.map(t => [t.name, t] as const))('%s is wired to real pins, sits on its sled and passes every check', (_, t) => {
    const p = t.create(), report = runChecks(p);
    expect(pinsExist(p)).toBe(true);
    expect(report.issues.filter(i => i.severity !== 'info').map(i => i.title)).toEqual([]);
    expect(p.sheets[0].components.some(c => partIsOnBoard(c, boardOf(p)))).toBe(true);
  });
});

describe('wiring', () => {
  const nets = (p: Project) => [...buildNetGraph(p.sheets[0]).values()].map(n => n.pins.map(q => `${q.componentId}:${q.pinId}`).sort().join()).filter(n => n.includes(',')).sort();
  const total = (p: Project) => cutList(p.sheets[0], boardOf(p)).reduce((mm, c) => mm + c.cutMm, 0);

  it('gives the same circuit the same cut lengths every time', () => {
    for (const t of TEMPLATES) { const list = () => { const p = t.create(); return cutList(p.sheets[0], boardOf(p)).map(c => `${c.from} ${c.to} ${c.cutMm}`).sort(); }; expect(list(), t.id).toEqual(list()); }
  });
  it('can be shortened without changing what is connected', () => {
    // Wire everything to one part, which is the longest way to do it
    for (const t of TEMPLATES) {
      const p = t.create(), sheet = p.sheets[0], wires = nets(p).flatMap((n, i) => { const [hub, ...rest] = n.split(',').map(r => ({ componentId: r.split(':')[0], pinId: r.split(':')[1] })); return rest.map((r, j) => ({ ...sheet.wires[0], id: `w${i}-${j}`, pinA: hub, pinB: r })); });
      const star = { ...p, sheets: [{ ...sheet, wires }] }, tidy = { ...p, sheets: [shortenWires(star.sheets[0], boardOf(p))] };
      expect(nets(tidy), t.id).toEqual(nets(p)); expect(tidy.sheets[0].wires.length, t.id).toBe(wires.length);
      expect(total(tidy), t.id).toBeLessThanOrEqual(total(star));
    }
  });
});

describe('editing', () => {
  it('takes the wires away with the part', () => {
    const p = TEMPLATES[1].create(), id = p.sheets[0].components[0].id, after = removeParts(p, [id]);
    expect(after.sheets[0].components.some(c => c.id === id)).toBe(false);
    expect(pinsExist(after)).toBe(true);
  });
  it('can clear the radio build with its own fix buttons', () => {
    const add = MISSIONS.find(m => m.id === 'radio-link')!.steps.flatMap(s => s.add?.split(',') ?? []);
    let p = add.reduce((q, id) => addPart(q, id).project, newProject('x', 'sport'));
    for (let i = 0; i < 8; i++) { const fix = runChecks(p).issues.find(x => x.severity !== 'info' && x.fix)?.fix; if (!fix) break; p = applyFix(p, fix.action); }
    expect(runChecks(p).issues.filter(x => x.severity !== 'info').map(x => x.title)).toEqual([]);
  });
});

describe('guided builds', () => {
  it('only ask for parts that exist', () => {
    for (const id of MISSIONS.flatMap(m => m.steps.flatMap(s => s.add?.split(',') ?? []))) expect(CATALOG_BY_ID[id], id).toBeDefined();
  });
});

describe('exports', () => {
  const p = TEMPLATES[1].create();
  it('counts every part once', () => {
    expect(billOfMaterials(p).reduce((n, r) => n + r.quantity, 0)).toBe(p.sheets[0].components.length);
  });
  it('lists every wire with a length to cut', () => {
    const cuts = cutList(p.sheets[0], boardOf(p));
    expect(cuts).toHaveLength(p.sheets[0].wires.length);
    expect(cuts.every(c => c.cutMm > 0)).toBe(true);
  });
  it('never lets a name run as a spreadsheet formula', () => {
    const q = structuredClone(p); q.sheets[0].components[0].refDes = '=HYPERLINK("x")';
    expect(bomCsv(q)).not.toMatch(/"=/);
    expect(netlistCsv(q)).not.toMatch(/"=/);
  });
});
