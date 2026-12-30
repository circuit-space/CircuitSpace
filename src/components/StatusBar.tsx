import { ArrowDownToLine, Eye, FlipVertical2, LayoutGrid, Maximize, Zap } from 'lucide-react';
import { CATALOG_BY_ID } from '../catalog';
import { boardOf } from '../rocket/config';
import { moodOf } from '../scene/mood';
import { useApp, type Shell } from '../state/appStore';
import { useSession } from '../state/sessionStore';
import { Count } from './motion';
import { EggPair, grams, hours, plural, Seg, Switch } from './bits';

const SHELLS: { id: Shell; label: string }[] = [{ id: 'xray', label: 'See-through' }, { id: 'solid', label: 'Assembled' }, { id: 'open', label: 'Exploded' }];

/** The live controls while the circuit is powered: every switch. */
function PowerStrip() {
  const parts = useSession(s => s.project!.sheets[0].components), open = useApp(s => s.open), toggle = useApp(s => s.toggle);
  const rows = parts.flatMap(c => {
    const def = CATALOG_BY_ID[c.definitionId], on = !open.has(c.id);
    return def?.switchKind ? [<button key={c.id} className={on ? 'on' : ''} aria-pressed={on} onClick={() => toggle('open', c.id)}><i className="dot" />{String(c.properties.label || def.name)} {on ? 'on' : 'off'}</button>] : [];
  });
  return rows.length ? <div className="strip" role="group" aria-label="Switches">{rows}</div> : null;
}

export default function StatusBar() {
  const mode = useApp(s => s.mode), power = useApp(s => s.power), shell = useApp(s => s.shell), flipped = useApp(s => s.flipped), flat = useApp(s => s.flat);
  const project = useSession(s => s.project)!, a = useSession(s => s.report?.analysis);
  const app = useApp.getState(), parts = project.sheets[0].components.length;
  const errors = a?.errorCount ?? 0, warnings = a?.warningCount ?? 0;
  const status = !parts ? 'No parts yet' : errors ? plural(errors, 'problem') : warnings ? plural(warnings, 'warning') : 'All checks passed';
  const panel = boardOf(project).panel;
  if (mode === 'fly') return null;
  return (
    <>
      {mode === 'bench' && power && <PowerStrip />}
      <div className={`dock in-${mode}`} role="toolbar" aria-label="View controls">
        <button className="status" onClick={() => app.set({ tab: 'checks', sheet: 'right', selection: { parts: [], wires: [] } })} title="View all checks">
          <span className="hop" key={moodOf(errors, warnings, parts, power)}><EggPair mood={moodOf(errors, warnings, parts, power)} size={30} /></span><span role="status">{status}</span>
        </button>
        <span className="divide" />
        {mode === 'bench' && (
          <>
            <label className="power" title="Turn the circuit on or off (P)"><Zap size={18} strokeWidth={1.75} color={power ? 'var(--live)' : 'var(--ink-3)'} />Power<Switch hot label="Power" on={power} onChange={app.setPower} /></label>
            <span className="divide" />
          </>
        )}
        {mode !== 'rocket' && a && <><span className="fact"><b><Count still ms={450} to={a.totalMassGrams} format={grams} /></b></span><span className="fact"><b>{a.estimatedRuntimeHours == null && project.sheets[0].components.some(c => CATALOG_BY_ID[c.definitionId]?.isSource) ? 'No load' : a.estimatedRuntimeHours == null ? hours(null) : <Count still ms={450} to={a.estimatedRuntimeHours} format={hours} />}</b>{a.estimatedRuntimeHours != null ? ' of battery' : ''}</span><span className="divide fact" style={{ padding: 0 }} /></>}
        {mode === 'rocket' && <><Seg value={shell} small role="group" aria-label="Rocket view">{SHELLS.map(s => <button key={s.id} aria-pressed={shell === s.id} onClick={() => app.set({ shell: s.id })}>{s.label}</button>)}</Seg><span className="divide" /></>}
        {mode === 'bench' && !panel && <button className={`icon-btn extra${flipped ? ' on' : ''}`} title="Flip the sled (B)" aria-label="Flip the sled" aria-pressed={flipped} onClick={() => app.set({ flipped: !flipped })}><FlipVertical2 /></button>}
        {mode === 'bench' && <button className="icon-btn extra" title="Arrange parts" aria-label="Arrange parts" disabled={!parts} onClick={() => { useSession.getState().arrange(); app.say('Parts arranged', { label: 'Undo', run: useSession.getState().undo }); }}><LayoutGrid /></button>}
        {mode === 'schematic' && <button className="icon-btn" title="Clean up the schematic" aria-label="Clean up the schematic" disabled={!parts} onClick={() => { useSession.getState().tidySchematic(); app.move('home'); }}><LayoutGrid /></button>}
        {mode === 'bench' && <button className="icon-btn extra" title="Top view (T)" aria-label="Top view" onClick={() => app.move('top')}><ArrowDownToLine /></button>}
        <button className="icon-btn" title="Reset view (H)" aria-label="Reset view" onClick={() => app.move('home')}>{mode === 'schematic' || flat ? <Maximize /> : <Eye />}</button>
      </div>
    </>
  );
}
