import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import { Copy, Download, EllipsisVertical, Globe, PencilLine, Share2, Trash2, Users } from 'lucide-react';
import type { Project, RuleSet } from '../types';
import { SchematicDrawing, type Ink } from '../editor/drawing';
import { Menu, plural, shot } from './bits';
import { tilt } from './motion';

const CHALK: Ink = { paper: 'none', ink: '#f4f8f6', soft: 'rgba(255,255,255,.72)', body: 'rgba(255,255,255,.1)', label: 'rgba(255,255,255,.86)' };
export const KIND: Record<RuleSet, string> = { arc2027: 'ARC 2027', sport: 'Sport rocket', ground: 'Ground station' };
export const ago = (at: number) => {
  const m = (Date.now() - at) / 60000;
  if (m < 2) return 'just now';
  if (m < 60) return `${Math.round(m)} minutes ago`;
  if (m < 1440) return `${plural(Math.round(m / 60), 'hour')} ago`;
  return m < 14400 ? `${plural(Math.round(m / 1440), 'day')} ago` : new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

export interface Item {
  id: string; name: string; ruleSet: RuleSet; parts: number; problems: number; thumb?: string; at: number; by?: string | null; team?: string; public?: boolean;
  project: () => Project;
  open: () => void; duplicate: () => void; download: () => void; share?: () => void; rename?: () => void; remove?: () => void;
}

function More({ i }: { i: Item }) {
  const [open, setOpen] = useState(false), ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    ref.current?.querySelector<HTMLElement>('.menu button')?.focus();
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', away);
    return () => window.removeEventListener('pointerdown', away);
  }, [open]);
  const does = [{ label: 'Share', icon: Share2, run: i.share }, { label: 'Rename', icon: PencilLine, run: i.rename }, { label: 'Duplicate', icon: Copy, run: i.duplicate }, { label: 'Download file', icon: Download, run: i.download }, { label: 'Delete', icon: Trash2, run: i.remove }].filter(x => x.run);
  return (
    <div className="more" ref={ref} onKeyDown={e => {
      if (e.key === 'Escape') { setOpen(false); ref.current?.querySelector('button')?.focus(); }
      const all = Array.from(ref.current!.querySelectorAll<HTMLElement>('.menu button')), at = all.indexOf(document.activeElement as HTMLElement), d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      if (d) { e.preventDefault(); all[(at + d + all.length) % all.length]?.focus(); }
    }}>
      <button className="icon-btn small" aria-haspopup="menu" aria-expanded={open} aria-label={`Options for ${i.name}`} onClick={() => setOpen(!open)}><EllipsisVertical /></button>
      {open && <Menu>{does.map(x => <button key={x.label} role="menuitem" onClick={() => { setOpen(false); x.run!(); }}><x.icon />{x.label}</button>)}</Menu>}
    </div>
  );
}

/** A grid of designs. */
export function Designs({ items }: { items: Item[] }) {
  const [all, setAll] = useState(false), few = 12;
  return (
    <>
      <ul className="designs">{(all ? items : items.slice(0, few)).map((i, n) => (
        <li key={i.id} className="arrive" style={{ '--i': Math.min(n, 11) } as React.CSSProperties}>
          <button {...tilt} className="pic" aria-label={`Open ${i.name}`} onClick={i.open}>{i.thumb ? <img src={i.thumb} alt="" loading="lazy" /> : i.parts ? <SchematicDrawing sheet={i.project().sheets[0]} ink={CHALK} width={260} height={136} /> : <img className="bare" src={shot('build-empty')} alt="" loading="lazy" />}</button>
          <div className="about">
            <h3><button onClick={i.open} tabIndex={-1}>{i.name}</button>{i.public && <Globe size={14} aria-label="Shared with a public link" />}{i.team && <Users size={14} aria-label={`Shared with ${i.team}`} />}</h3>
            <p>{KIND[i.ruleSet]}, {i.parts ? plural(i.parts, 'part') : 'no parts yet'}{i.parts && i.problems ? <span className="bad">, {plural(i.problems, 'problem')}</span> : ''}</p>
            <small>Edited {ago(i.at)}{i.by ? ` by ${i.by}` : ''}</small>
          </div>
          <More i={i} />
        </li>
      ))}</ul>
      {items.length > few && <button className="btn" style={{ marginTop: 24 }} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${items.length}`}</button>}
    </>
  );
}
