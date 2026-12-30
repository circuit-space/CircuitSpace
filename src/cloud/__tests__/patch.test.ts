import { describe, expect, it } from 'vitest';
import { TEMPLATES } from '../../templates';
import { addPart, removeParts } from '../../validation/fixes';
import { newProject } from '../../projects/migrate';
import { seeded } from './random';
import { applyPatch, diff, emptyPatch, extendOrder, flatten, fromContent, patchFlat, projectFrom, stable, toContent, without, type Flat, type Order } from '../patch';
import type { Project } from '../../types';

const logger = () => TEMPLATES.find(t => t.id === 'tpl-basic-logger')!.create();
const wiresOk = (p: Project) => { const ids = new Set(p.sheets[0].components.map(c => c.id)); return p.sheets[0].wires.every(w => ids.has(w.pinA!.componentId) && ids.has(w.pinB!.componentId)); };
const text = (f: Flat) => stable(f);

/** Stands in for the server: the last write to each value wins. */
class Server {
  flat: Flat; order: Order;
  constructor(p: Project) { this.flat = flatten(p); this.order = extendOrder({}, Object.keys(this.flat)); }
}
class Person {
  base: Flat; project: Project;
  server: Server;
  constructor(server: Server, id: string) { this.server = server; this.project = projectFrom(id, server.flat, server.order, ''); this.base = flatten(this.project); }
  edit(f: (p: Project) => Project) { this.project = f(this.project); }
  send() {
    const mine = diff(this.base, flatten(this.project));
    this.server.order = extendOrder(this.server.order, Object.keys(mine.set));
    this.server.flat = patchFlat(this.server.flat, mine);
    this.base = patchFlat(this.base, mine);
  }
  receive() {
    const mine = diff(this.base, flatten(this.project)), theirs = without(diff(this.base, this.server.flat), mine);
    this.base = { ...this.server.flat };
    this.project = applyPatch(this.project, theirs, this.server.order);
  }
}

describe('sharing a design', () => {
  it('stores every template and reads it back unchanged', () => {
    for (const t of TEMPLATES) {
      const p = t.create(), flat = flatten(p), order = extendOrder({}, Object.keys(flat));
      const back = fromContent(p.name, p.ruleSet, JSON.parse(JSON.stringify(toContent(flat, order))));
      const again = projectFrom(p.id, back.flat, back.order, p.modifiedAt);
      expect(again.sheets).toEqual(p.sheets.map(s => JSON.parse(JSON.stringify(s))));
      expect({ ...again, sheets: 0 }).toEqual({ ...JSON.parse(JSON.stringify(p)), sheets: 0 });
    }
  });

  it('sends only what changed', () => {
    const p = logger(), id = p.sheets[0].components[2].id;
    const moved = { ...p, sheets: [{ ...p.sheets[0], components: p.sheets[0].components.map(c => (c.id === id ? { ...c, x: c.x + 10 } : c)) }] };
    const d = diff(flatten(p), flatten(moved));
    expect(Object.keys(d.set)).toEqual([`parts/${id}`]);
    expect(d.drop).toEqual([]);
  });

  it('keeps both changes when two people edit at once', () => {
    const server = new Server(logger()), a = new Person(server, 'x'), b = new Person(server, 'x');
    a.edit(p => addPart(p, 'buzzer').project);
    b.edit(p => ({ ...p, name: 'Eagle 3', rocket: { ...p.rocket, ballastG: 42 } }));
    a.send(); b.receive(); b.send(); a.receive();
    for (const x of [a, b]) {
      expect(x.project.name).toBe('Eagle 3');
      expect(x.project.rocket.ballastG).toBe(42);
      expect(x.project.sheets[0].components.some(c => c.definitionId === 'buzzer')).toBe(true);
    }
  });

  it('drops a wire whose part someone else just removed', () => {
    const server = new Server(logger()), a = new Person(server, 'x'), b = new Person(server, 'x');
    const sheet = a.project.sheets[0], gone = sheet.components.find(c => c.definitionId === 'data_logger')!.id, other = sheet.components.find(c => c.id !== gone)!.id;
    a.edit(p => removeParts(p, [gone])); a.send();
    b.edit(p => ({ ...p, sheets: [{ ...p.sheets[0], wires: [...p.sheets[0].wires, { id: 'late', netId: 'late', segments: [], pinA: { componentId: gone, pinId: 'cs' }, pinB: { componentId: other, pinId: 'pos' } }] }] }));
    b.receive();
    expect(b.project.sheets[0].components.some(c => c.id === gone)).toBe(false);
    expect(wiresOk(b.project)).toBe(true);
  });

  it('ends up the same for everyone, whatever they do', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const r = seeded(seed), server = new Server(logger()), team = [0, 1, 2].map(() => new Person(server, 'x')), kinds = ['resistor', 'led_indicator', 'buzzer', 'baro_altimeter'];
      for (let i = 0; i < 60; i++) {
        const who = team[Math.floor(r() * 3)], act = r();
        const parts = who.project.sheets[0].components, one = parts[Math.floor(r() * parts.length)]?.id;
        if (act < 0.2) who.edit(p => addPart(p, kinds[Math.floor(r() * kinds.length)], undefined, r() > 0.5).project);
        else if (act < 0.35 && one) who.edit(p => removeParts(p, [one]));
        else if (act < 0.5 && one) who.edit(p => ({ ...p, sheets: [{ ...p.sheets[0], components: p.sheets[0].components.map(c => (c.id === one ? { ...c, x: Math.floor(r() * 500) } : c)) }] }));
        else if (act < 0.58) who.edit(p => ({ ...p, rocket: { ...p.rocket, ballastG: Math.floor(r() * 90) }, checklist: { ...p.checklist, [`k${Math.floor(r() * 5)}`]: r() > 0.5 } }));
        else if (act < 0.62) who.edit(p => ({ ...p, checklist: {} }));
        else if (act < 0.82) who.send();
        else who.receive();
      }
      for (let k = 0; k < 3; k++) for (const p of team) { p.receive(); p.send(); }
      for (const p of team) p.receive();
      const [a, b, c] = team.map(p => text(flatten(p.project)));
      expect(b).toBe(a); expect(c).toBe(a);
      expect(text(server.flat)).toBe(a);
      expect(team.every(p => wiresOk(p.project))).toBe(true);
    }
  });

  it('leaves a project alone when nothing changed', () => {
    const p = newProject('Same');
    expect(emptyPatch(diff(flatten(p), flatten(structuredClone(p))))).toBe(true);
    expect(applyPatch(p, { set: {}, drop: [] })).toBe(p);
  });
});
