import { useEffect, useRef, useState } from 'react';
import { Boxes, CircleHelp, Download, FileJson, FileSpreadsheet, FileText, Image, MessageSquare, Network, PlaneTakeoff, Redo2, Rocket, Search, Share2, Undo2, Workflow } from 'lucide-react';
import { useApp, type Mode } from '../state/appStore';
import { useSession } from '../state/sessionStore';
import { exportBomCsv, exportNetlistCsv, exportPdf, exportProjectJson, exportScenePng, exportSchematicSvg } from '../export';
import { roleIn, useAccount } from '../cloud/account';
import { goHome } from '../nav';
import { Avatar, Me, show } from './People';
import { Logo, Menu, Seg } from './bits';

export const MODES: { id: Mode; label: string; icon: typeof Boxes; ground: boolean }[] = [
  { id: 'bench', label: 'Build', icon: Boxes, ground: true },
  { id: 'schematic', label: 'Schematic', icon: Workflow, ground: true },
  { id: 'rocket', label: 'Rocket', icon: Rocket, ground: false },
  { id: 'fly', label: 'Flight', icon: PlaneTakeoff, ground: false },
];

export const EXPORTS = [
  { id: 'pdf', label: 'Build sheet (PDF)', note: 'Schematic, wire list, parts, checks and launch checklist', icon: FileText, run: () => exportPdf(useSession.getState().project!) },
  { id: 'png', label: '3D image (PNG)', note: 'An image of the current 3D view', icon: Image, run: () => exportScenePng(useSession.getState().project!) },
  { id: 'svg', label: 'Schematic (SVG)', note: 'A vector drawing for reports and slides', icon: Workflow, run: () => exportSchematicSvg(useSession.getState().project!) },
  { id: 'csv', label: 'Parts list (CSV)', note: 'Quantities, mass and typical prices', icon: FileSpreadsheet, run: () => exportBomCsv(useSession.getState().project!) },
  { id: 'net', label: 'Netlist (CSV)', note: 'Every connection between pins', icon: Network, run: () => exportNetlistCsv(useSession.getState().project!) },
  { id: 'json', label: 'CircuitSpace file (JSON)', note: 'A backup you can open in CircuitSpace later', icon: FileJson, run: () => exportProjectJson(useSession.getState().project!) },
];

export async function runExport(run: () => void | Promise<void>) {
  try { await run(); } catch (e) { useApp.getState().say(e instanceof Error ? e.message : 'The export failed. Please try again.'); }
}

function ExportMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    ref.current?.querySelector<HTMLElement>('.menu button')?.focus();
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', away);
    return () => window.removeEventListener('pointerdown', away);
  }, [open]);
  return (
    <div ref={ref} style={{ position: 'relative' }} onKeyDown={e => {
      if (e.key === 'Escape') { setOpen(false); ref.current?.querySelector('button')?.focus(); }
      const all = Array.from(ref.current!.querySelectorAll<HTMLElement>('.menu button')), at = all.indexOf(document.activeElement as HTMLElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus(); }
    }}>
      <button className="btn" aria-label="Export" title="Export" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><Download /><span className="hide-lg">Export</span></button>
      {open && <Menu>{EXPORTS.map(x => <button key={x.id} role="menuitem" onClick={() => { setOpen(false); void runExport(x.run); }}><x.icon />{x.label}<small>{x.note}</small></button>)}</Menu>}
    </div>
  );
}

/** A new design has to reach the account before it can be shared. */
export async function openShare() {
  const { project, link } = useSession.getState();
  if (!project) return;
  if (link) await link.flush(true);
  show({ kind: 'share', id: project.id });
}

export default function TopBar() {
  const readOnly = useSession(s => s.readOnly), here = useAccount(s => s.here), open = useAccount(s => s.open), notes = useApp(s => s.notes), waiting = useAccount(s => s.notes.filter(n => !n.done).length);
  const mode = useApp(s => s.mode), project = useSession(s => s.project)!, saved = useSession(s => s.saved);
  const canUndo = useSession(s => s.past.length > 0), canRedo = useSession(s => s.future.length > 0);
  const app = useApp.getState(), session = useSession.getState();
  return (
    <header className="topbar">
      <div>
        <a className="logo" href="/" title="Back to my designs" onClick={e => { e.preventDefault(); void goHome(); }}><Logo /></a>
        <input className="name-input" aria-label="Design name" value={project.name} maxLength={80} readOnly={readOnly} onChange={e => session.edit(p => ({ ...p, name: e.target.value }), 'name')}
          onBlur={e => { if (!e.target.value.trim()) session.edit(p => ({ ...p, name: 'Untitled design' })); session.settle(); }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
        <span className={`saved${!readOnly && saved === 'failed' ? ' failed' : ''}${readOnly || saved === 'failed' || saved === 'offline' ? ' loud' : ''}`} role="status">{readOnly ? 'View only' : saved === 'saving' ? 'Saving' : saved === 'failed' ? 'Could not save your changes' : saved === 'offline' ? 'Offline, changes will sync later' : 'Saved'}</span>
      </div>
      <div>
        <Seg value={mode} role="tablist" aria-label="View">
          {MODES.filter(m => project.ruleSet !== 'ground' || m.ground).map(m => <button key={m.id} role="tab" aria-selected={mode === m.id} aria-label={m.label} onClick={() => app.setMode(m.id)}><m.icon /><span>{m.label}</span></button>)}
        </Seg>
      </div>
      <div>
        <button className="icon-btn" title="Undo (⌘Z)" aria-label="Undo" disabled={!canUndo} onClick={session.undo}><Undo2 /></button>
        <button className="icon-btn hide-xs" title="Redo (⇧⌘Z)" aria-label="Redo" disabled={!canRedo} onClick={session.redo}><Redo2 /></button>
        <span className="divide hide-sm" />
        <button className="icon-btn" title="Search (⌘K)" aria-label="Search" onClick={() => app.set({ palette: true })}><Search /></button>
        <button className="icon-btn hide-sm" title="Help and shortcuts (?)" aria-label="Help and shortcuts" onClick={() => app.set({ help: true })}><CircleHelp /></button>
        {open && roleIn(open) && <button className={`icon-btn${notes ? ' on' : ''}`} title="Notes" aria-label={waiting ? `Notes, ${waiting} open` : 'Notes'} aria-pressed={notes} onClick={() => { if (mode === 'rocket' || mode === 'fly') app.setMode('bench'); app.set({ notes: !notes, sheet: notes ? null : 'right' }); }}><MessageSquare />{waiting > 0 && <i className="count-dot">{waiting}</i>}</button>}
        <ExportMenu />
        {here.length > 0 && <span className="faces" style={{ marginLeft: 6 }} role="group" aria-label={`Also viewing: ${here.map(p => p.name).join(', ')}`}>{here.slice(0, 4).map(p => <Avatar key={p.id} id={p.id} name={p.name} title={`${p.name} is viewing this design`} />)}</span>}
        {!(readOnly && !(open && roleIn(open))) && <button className="btn primary" aria-label="Share" title="Share" onClick={() => void openShare()}><Share2 /><span className="hide-md">Share</span></button>}
        <span style={{ marginLeft: 4 }} className="hide-xs"><Me /></span>
      </div>
    </header>
  );
}
