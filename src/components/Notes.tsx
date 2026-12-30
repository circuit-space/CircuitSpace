import { useState } from 'react';
import { Check, RotateCcw, Trash2, X } from 'lucide-react';
import { roleIn, useAccount } from '../cloud/account';
import type { Note } from '../cloud/types';
import { CATALOG_BY_ID } from '../catalog';
import { useApp } from '../state/appStore';
import { useSession } from '../state/sessionStore';
import { act } from './act';
import { showPart } from './Inspector';
import { ago } from './Designs';
import { Avatar } from './People';

/** Notes the team leaves on a design, or on one part of it. */
export default function Notes() {
  const notes = useAccount(s => s.notes), me = useAccount(s => s.me), open = useAccount(s => s.open), up = useApp(s => s.sheet === 'right');
  const parts = useSession(s => s.project!.sheets[0].components), picked = useApp(s => s.selection.parts), [text, setText] = useState(''), [done, setDone] = useState(false);
  const about = picked.length === 1 ? parts.find(c => c.id === picked[0]) : undefined;
  const nameOf = (id: string) => { const c = parts.find(x => x.id === id); return c ? `${c.refDes} ${String(c.properties.label || CATALOG_BY_ID[c.definitionId]?.name || '')}` : null; };
  const send = () => { const t = text.trim(); if (!t) return; setText(''); void act(a => a.addNote(t, about?.id ?? '')); };
  const runs = open ? roleIn(open) : null, live = notes.filter(n => !n.done), closed = notes.filter(n => n.done);
  const row = (n: Note) => {
    const part = n.part && nameOf(n.part);
    return (
      <li key={n.id} className={`note${n.done ? ' done' : ''}`}>
        <Avatar id={n.uid} name={n.name} size={28} />
        <div><p className="who"><b>{n.uid === me?.id ? 'You' : n.name}</b> <small>{ago(n.at)}</small></p><p>{n.text}</p>{part ? <button className="chip" onClick={() => showPart(n.part)}>{part}</button> : n.part ? <small className="muted">This note was about a part that has been removed</small> : null}</div>
        <span className="tools">
          {(runs !== 'viewer' || n.uid === me?.id) && <button className="icon-btn small" title={n.done ? 'Reopen' : 'Resolve'} aria-label={n.done ? 'Reopen' : 'Resolve'} onClick={() => void act(a => a.setNoteDone(n.id, !n.done))}>{n.done ? <RotateCcw /> : <Check />}</button>}
          {(runs === 'owner' || n.uid === me?.id) && <button className="icon-btn small" title="Delete" aria-label="Delete note" onClick={() => void act(a => a.removeNote(n.id))}><Trash2 /></button>}
        </span>
      </li>
    );
  };
  return (
    <aside className={`panel right${up ? ' up' : ''}`} aria-label="Notes">
      <div className="panel-head"><h2>Notes</h2><button className="icon-btn small" aria-label="Close notes" onClick={() => useApp.getState().set({ notes: false })}><X /></button></div>
      <div className="panel-body">
        {live.length ? <ul>{live.map(row)}</ul> : <p className="muted" style={{ padding: '8px 0 16px' }}>Notes you leave here are visible to everyone on this design. Select a part first if your note is about that part.</p>}
        {closed.length > 0 && <><button className="as-link small" aria-expanded={done} onClick={() => setDone(!done)}>{done ? 'Hide' : 'Show'} {closed.length} resolved</button>{done && <ul>{closed.map(row)}</ul>}</>}
      </div>
      <form className="note-form" onSubmit={e => { e.preventDefault(); send(); }}>
        <textarea className="input" rows={2} maxLength={1000} aria-label="New note" placeholder={about ? `Add a note about ${nameOf(about.id)}` : 'Add a note about this design'} value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <button className="btn primary small" disabled={!text.trim()}>Add note</button>
      </form>
    </aside>
  );
}
