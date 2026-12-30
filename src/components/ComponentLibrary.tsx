import { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import type { ComponentCategory, ComponentDefinition, RuleSet } from '../types';
import { CATALOG } from '../catalog';
import { benchPointer } from '../scene/pointer';
import { useApp } from '../state/appStore';
import { useSession } from '../state/sessionStore';
import { PartArt } from './bits';

const ORDER: Record<RuleSet, ComponentCategory[]> = {
  arc2027: ['Altimeters', 'Power', 'Compute', 'Sensors', 'Actuation', 'Connectivity', 'Passives', 'Recovery', 'Communications'],
  sport: ['Altimeters', 'Recovery', 'Power', 'Compute', 'Sensors', 'Communications', 'Actuation', 'Connectivity', 'Passives'],
  ground: ['Power', 'Compute', 'Communications', 'Actuation', 'Connectivity', 'Passives', 'Sensors', 'Altimeters', 'Recovery'],
};
const TITLES: Partial<Record<ComponentCategory, string>> = { Compute: 'Microcontrollers', Communications: 'Radios and communication', Actuation: 'Servos, lights and sound', Connectivity: 'Switches and connectors', Passives: 'Basic components', Recovery: 'Recovery' };

/** The ARC rule this part would break, if any. */
export function arcObjection(def: ComponentDefinition, rules: RuleSet): string | null {
  if (rules !== 'arc2027') return null;
  if (def.radioReceive) return 'Not allowed in ARC (rule 4.11)';
  return null;
}

/** Keeps a number and its unit on one line. */
const joined = (s: string) => s.replace(/(\d) (?=(?:g|V|mAh)\b)/g, '$1\u00a0');

export const factOf = (def: ComponentDefinition): string => joined(factText(def));
function factText(def: ComponentDefinition): string {
  if (def.arcScoring) return `Approved for ARC, ${def.massGrams} g`;
  if (def.isSource) return `${def.outputVoltageV} V, ${def.capacityMah} mAh, ${def.massGrams} g`;
  if (def.isRegulator) return `${def.regulatorOutputV} V output, ${def.massGrams} g`;
  if (def.minVoltageV && def.maxVoltageV && def.minVoltageV !== def.maxVoltageV) return `${def.minVoltageV} to ${def.maxVoltageV} V, ${def.massGrams} g`;
  return `${def.massGrams} g`;
}

/** Drop a part where the pointer is, or let the layout find it a spot. */
export function placeFromLibrary(id: string, at: typeof benchPointer.spot = null) {
  const session = useSession.getState(), app = useApp.getState();
  const made = session.addPart(id, at ?? undefined);
  app.select([made]);
}

export default function ComponentLibrary() {
  const [q, setQ] = useState('');
  const rules = useSession(s => s.project!.ruleSet);
  const groups = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = CATALOG.filter(d => {
      const hay = `${d.name} ${d.category} ${TITLES[d.category] ?? ''} ${d.subcategory ?? ''} ${d.description} ${d.tags.join(' ')}`.toLowerCase();
      return words.every(w => hay.includes(w));
    });
    return ORDER[rules].map(c => ({ c, items: hits.filter(d => d.category === c).sort((a, b) => Number(!!arcObjection(a, rules)) - Number(!!arcObjection(b, rules))) })).filter(g => g.items.length);
  }, [q, rules]);

  const press = (e: React.PointerEvent, id: string) => {
    if (e.button !== 0 || e.pointerType === 'touch') return;
    const x0 = e.clientX, y0 = e.clientY;
    let dragged = false;
    const move = (ev: PointerEvent) => {
      if (!dragged && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 6 && useApp.getState().mode === 'bench') { dragged = true; useApp.getState().set({ placing: id, power: false }); }
    };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      if (!dragged) return;
      const { spot, over } = benchPointer;
      useApp.getState().set({ placing: null });
      if (over && spot) placeFromLibrary(id, spot);
      // The click that follows a drag must not add a second one
      const swallow = (ev: Event) => { ev.stopPropagation(); ev.preventDefault(); };
      window.addEventListener('click', swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };

  return (
    <>
      <div className="panel-head" style={{ paddingBottom: 4 }}>
        <div className="search" style={{ flex: 1 }}>
          <Search aria-hidden="true" />
          <input className="input" type="search" placeholder="Search parts" aria-label="Search parts" value={q} onChange={e => setQ(e.target.value)} />
        </div>
      </div>
      <div className="panel-body lib">
        {groups.map(g => (
          <section key={g.c} aria-label={TITLES[g.c] ?? g.c}>
            <h3>{TITLES[g.c] ?? g.c}</h3>
            {g.items.map(d => {
              const no = arcObjection(d, rules);
              return (
                <button key={d.id} className="part-row" title={d.description} onPointerDown={e => press(e, d.id)} onClick={() => placeFromLibrary(d.id)}>
                  <span className="art"><PartArt id={d.id} /></span>
                  <span><b>{d.name}</b><small className={no ? 'no' : ''}>{no ?? factOf(d)}</small></span>
                  <Plus aria-hidden="true" />
                </button>
              );
            })}
          </section>
        ))}
        {!groups.length && <div className="empty"><p>We could not find any parts for “{q}”. Try searching by brand, such as PerfectFlite, or by function, such as pressure sensor.</p><button className="btn small" onClick={() => setQ('')}>Clear search</button></div>}
      </div>
    </>
  );
}
