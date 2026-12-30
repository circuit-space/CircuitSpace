import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, Boxes, CircleHelp, Copy, Crosshair, FlipVertical2, FolderOpen, GraduationCap, LayoutGrid, MessageSquare, Palette, Plus, Redo2, Share2, ShieldCheck, Trash2, Undo2, Wand2, Workflow, Zap } from 'lucide-react';
import { CATALOG, CATALOG_BY_ID } from '../catalog';
import { autoWireAll } from '../electrical/autowire';
import { useApp } from '../state/appStore';
import { useSession } from '../state/sessionStore';
import { goHome } from '../nav';
import { arcObjection, factOf, placeFromLibrary } from './ComponentLibrary';
import { EXPORTS, MODES, openShare, runExport } from './TopBar';
import { showIssue } from './Inspector';
import { Dialog } from './bits';

interface Command { id: string; group: string; label: string; note?: string; words?: string; icon: typeof Boxes; run: () => void }

function commands(): Command[] {
  const app = useApp.getState(), S = useSession.getState(), project = S.project!, sheet = project.sheets[0], flies = project.ruleSet !== 'ground', picked = app.selection.parts;
  const on = (when: boolean, c: Command): Command[] => (when ? [c] : []);
  return [
    ...on(picked.length > 0, { id: 'dup', group: 'Selection', label: 'Duplicate', icon: Copy, run: () => app.select(S.duplicate(picked)) }),
    ...on(picked.length > 0, { id: 'del', group: 'Selection', label: 'Delete', icon: Trash2, run: () => { S.removeParts(picked); app.select([]); } }),
    ...MODES.filter(m => flies || m.ground).map(m => ({ id: `go-${m.id}`, group: 'Go to', label: m.label, words: 'open view mode', icon: m.icon, run: () => app.setMode(m.id) })),
    { id: 'checks', group: 'Go to', label: 'Checks', words: 'errors warnings problems erc', icon: ShieldCheck, run: () => { if (app.mode === 'fly' || app.mode === 'rocket') app.setMode('bench'); app.set({ tab: 'checks', sheet: 'right', selection: { parts: [], wires: [] } }); } },
    ...on(flies, { id: 'motors', group: 'Go to', label: 'Compare motors', words: 'rank engine', icon: Crosshair, run: () => { app.setMode('fly'); app.set({ flyTab: 'motors' }); } }),
    ...on(flies, { id: 'pre', group: 'Go to', label: 'Launch checklist', icon: ShieldCheck, run: () => { app.setMode('fly'); app.set({ flyTab: 'preflight' }); } }),
    { id: 'home', group: 'Go to', label: 'My designs', icon: FolderOpen, run: () => void goHome() },
    { id: 'power', group: 'Actions', label: app.power ? 'Turn power off' : 'Turn power on', words: 'simulate run', icon: Zap, run: () => { if (app.mode !== 'bench') app.setMode('bench'); useApp.getState().setPower(!app.power); } },
    ...on(sheet.components.length > 1, { id: 'wire', group: 'Actions', label: 'Connect wires automatically', words: 'autowire wire everything', icon: Wand2, run: () => { const before = sheet.wires.length; S.edit(p => ({ ...p, sheets: [autoWireAll(p.sheets[0])] })); const n = useSession.getState().project!.sheets[0].wires.length - before; app.say(n ? `Added ${n === 1 ? '1 wire' : `${n} wires`}` : 'All of the pins we can match are already connected.'); } }),
    ...on(sheet.components.length > 0, { id: 'pack', group: 'Actions', label: 'Arrange parts', words: 'pack layout tidy', icon: LayoutGrid, run: S.arrange }),
    ...on(sheet.components.length > 0, { id: 'tidy', group: 'Actions', label: 'Clean up the schematic', words: 'arrange tidy layout', icon: Workflow, run: () => { S.tidySchematic(); app.setMode('schematic'); app.move('home'); } }),
    ...on(flies, { id: 'flip', group: 'Actions', label: 'Flip the sled', words: 'turn over back underside', icon: FlipVertical2, run: () => { app.setMode('bench'); app.set({ flipped: !app.flipped }); } }),
    { id: 'top', group: 'Actions', label: 'Top view', words: 'camera above', icon: ArrowDownToLine, run: () => { if (app.mode === 'fly') app.setMode('bench'); app.move('top'); } },
    ...on(S.past.length > 0, { id: 'undo', group: 'Actions', label: 'Undo', icon: Undo2, run: S.undo }),
    ...on(S.future.length > 0, { id: 'redo', group: 'Actions', label: 'Redo', icon: Redo2, run: S.redo }),
    { id: 'theme', group: 'Actions', label: 'Appearance', words: 'theme color dark light black white paper dim accent', icon: Palette, run: () => app.set({ front: { kind: 'colors' } }) },
    { id: 'share', group: 'Actions', label: 'Share', words: 'link public team invite people', icon: Share2, run: () => void openShare() },
    ...on(!!S.link, { id: 'notes', group: 'Go to', label: 'Notes', words: 'comments team', icon: MessageSquare, run: () => { if (app.mode === 'fly' || app.mode === 'rocket') app.setMode('bench'); app.set({ notes: true, sheet: 'right' }); } }),
    { id: 'guide', group: 'Actions', label: 'Tutorials', words: 'learn guided lesson', icon: GraduationCap, run: () => app.set({ mission: 'pick' }) },
    { id: 'help', group: 'Actions', label: 'Help and shortcuts', words: 'keyboard', icon: CircleHelp, run: () => app.set({ help: true }) },
    ...EXPORTS.map(x => ({ id: `x-${x.id}`, group: 'Export', label: x.label, words: `export download ${x.note}`, icon: x.icon, run: () => void runExport(x.run) })),
    ...(S.report?.issues ?? []).filter(i => i.severity !== 'info' && i.componentId).map(i => ({ id: i.id, group: 'Problems', label: i.title, note: 'Show', words: i.message, icon: ShieldCheck, run: () => showIssue(i) })),
    ...sheet.components.map(c => ({ id: c.id, group: 'Parts in this design', label: `${c.refDes} ${String(c.properties.label || CATALOG_BY_ID[c.definitionId]?.name || '')}`, icon: Boxes, run: () => { if (app.mode === 'fly' || app.mode === 'rocket') app.setMode('bench'); app.select([c.id]); window.setTimeout(() => useApp.getState().move('focus'), 30); } })),
    ...CATALOG.map(d => ({ id: `add-${d.id}`, group: 'Add a part', label: d.name, note: arcObjection(d, project.ruleSet) ?? factOf(d), words: `${d.category} ${d.tags.join(' ')} ${d.description}`, icon: Plus, run: () => { if (app.mode === 'fly' || app.mode === 'rocket') app.setMode('bench'); placeFromLibrary(d.id); } })),
  ];
}

export default function CommandPalette() {
  const [q, setQ] = useState(''), [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const all = useMemo(commands, []);
  const hits = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return all.filter(c => c.group !== 'Add a part' && c.group !== 'Parts in this design');
    return all.map(c => {
      const label = c.label.toLowerCase(), hay = `${label} ${c.group} ${c.words ?? ''}`.toLowerCase();
      if (!words.every(w => hay.includes(w))) return null;
      return { c, s: words.reduce((n, w) => n + (label.startsWith(w) ? 4 : label.includes(` ${w}`) ? 3 : label.includes(w) ? 2 : 0), 0) };
    }).filter(x => x !== null).sort((a, b) => b.s - a.s).slice(0, 40).map(x => x.c);
  }, [q, all]);
  // Keep groups together without losing the best match at the top
  const groups = [...new Set(hits.map(h => h.group))].map(g => ({ g, items: hits.filter(h => h.group === g) })), flat = groups.flatMap(g => g.items);
  useEffect(() => setAt(0), [q]);
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [at]);
  const close = () => useApp.getState().set({ palette: false }), pick = (c?: Command) => { if (c) { close(); c.run(); } };
  return (
    <Dialog title="Search" bare onClose={close}>
      <input data-autofocus className="palette-input" placeholder="Search for parts, views and actions" role="combobox" aria-expanded aria-controls="palette-list" aria-activedescendant={flat[at] ? `cmd-${at}` : undefined} value={q} onChange={e => setQ(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt(i => (i + (e.key === 'ArrowDown' ? 1 : -1) + flat.length) % Math.max(1, flat.length)); }
          if (e.key === 'Enter') { e.preventDefault(); pick(flat[at]); }
        }} />
      <div className="palette" id="palette-list" role="listbox" ref={list}>
        {groups.map(({ g, items }) => <div key={g} role="group" aria-label={g}><h4>{g}</h4>{items.map(c => { const i = flat.indexOf(c); return <button key={c.id} id={`cmd-${i}`} role="option" tabIndex={-1} aria-selected={i === at} onPointerMove={() => setAt(i)} onClick={() => pick(c)}><c.icon /><span>{c.label}</span>{c.note && <small>{c.note}</small>}</button>; })}</div>)}
        {!flat.length && <div className="empty"><p>No results for “{q}”</p></div>}
      </div>
    </Dialog>
  );
}
