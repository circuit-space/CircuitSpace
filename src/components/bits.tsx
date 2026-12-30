import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import type React from 'react';
import type { Mood } from '../scene/Eggs';
import { useGhost, useGlider } from './motion';

/** The logo's shapes: a C drawn as a circuit trace that ends in a solder pad, and the rocket leaving through its opening. */
export const TRACE = 'M31.28 10.07A24.42 24.42 0 1 0 52.92 41.56', ROCKET = 'M62 2C60.86 9.64 56.88 16.38 51.19 22.07C48.43 24.83 45.91 27.19 43.48 28.97C44.13 33.85 42.83 38.07 39.41 41.48L35.51 45.38L33.73 37.42L26.58 30.27L18.62 28.49L22.52 24.59C25.93 21.17 30.15 19.87 35.03 20.52C36.81 18.09 39.17 15.57 41.93 12.81C47.62 7.12 54.36 3.14 62 2Z';
export const Mark = ({ size = 32 }: { size?: number }) => (
  <svg className="mark-art" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
    <path className="trace" d={TRACE} /><circle cx="52.92" cy="41.56" r="6.03" /><path className="rocket" d={ROCKET} />
  </svg>
);
export const Logo = () => <><Mark /><span>CircuitSpace</span></>;

const FACE: Record<Mood, { mouth: string; brow?: boolean; eye: number; shut?: boolean }> = {
  calm: { mouth: 'M-2.4 4.2q2.4 1.3 4.8 0', eye: 1.35 },
  happy: { mouth: 'M-3 3.6q3 3.6 6 0', eye: 1.35 },
  worried: { mouth: 'M-2.4 5.6q2.4 -2.4 4.8 0', eye: 1.45, brow: true },
  thrilled: { mouth: 'M-3 3.4h6q-.4 4 -3 4t-3 -4Z', eye: 1.6 },
  asleep: { mouth: 'M-1.4 4.6h2.8', eye: 1.2, shut: true },
};
export function EggFace({ x, y, tint, mood, s = 1 }: { x: number; y: number; tint: string; mood: Mood; s?: number }) {
  const f = FACE[mood];
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M0-14C6-14 10-5 10 2A10 10 0 0 1-10 2C-10-5-6-14 0-14Z" fill={tint} />
      {f.shut ? <path d="M-5.2 .6q1.5 1.4 3 0M2.2 .6q1.5 1.4 3 0" stroke="#2a1d14" strokeWidth="1.1" fill="none" strokeLinecap="round" /> : <><circle cx="-3.7" cy=".4" r={f.eye} fill="#2a1d14" /><circle cx="3.7" cy=".4" r={f.eye} fill="#2a1d14" /></>}
      {f.brow && <path d="M-5.6-2.2l3-1M5.6-2.2l-3-1" stroke="#2a1d14" strokeWidth="1" strokeLinecap="round" />}
      <path d={f.mouth} stroke="#2a1d14" strokeWidth="1.1" fill={mood === 'thrilled' ? '#7a2b1c' : 'none'} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}
export const EggPair = ({ mood, size = 32 }: { mood: Mood; size?: number }) => (
  <svg width={size * 1.45} height={size} viewBox="0 0 44 30" aria-hidden="true">
    <EggFace x={31} y={16.5} tint="#d3a075" mood={mood} /><EggFace x={12} y={16.5} tint="#f3e4cd" mood={mood} />
  </svg>
);

export const shot = (name: string) => `${import.meta.env.BASE_URL}shots/${name}.webp`;
export function PartArt({ id, size = 48 }: { id: string; size?: number }) {
  return <img src={shot(`part-${id}`)} alt="" width={size} height={size * 0.77} loading="lazy" draggable={false} style={{ objectFit: 'contain' }} />;
}

export function Slider({ label, value, min, max, step = 1, format, onChange }: {
  label: string; value: number; min: number; max: number; step?: number; format?: (v: number) => string; onChange: (v: number) => void;
}) {
  const p = Math.max(0, Math.min(1, (value - min) / (max - min)));
  return (
    <label className="slider">
      <div><span>{label}</span><span>{format ? format(value) : value}</span></div>
      <input className="range" type="range" min={min} max={max} step={step} value={value} aria-label={label}
        style={{ '--p': `calc(8px + (100% - 16px) * ${p})` } as React.CSSProperties} onChange={e => onChange(Number(e.target.value))} />
    </label>
  );
}

/** A number you can type freely. It is applied when it is complete and in range. */
export function NumberField({ label, value, unit, min = -Infinity, max = Infinity, onChange, placeholder }: {
  label: string; value: number | ''; unit?: string; min?: number; max?: number; placeholder?: string; onChange: (v: number) => void;
}) {
  const [text, setText] = useState(String(value));
  const editing = useRef(false);
  useEffect(() => { if (!editing.current) setText(String(value)); }, [value]);
  const n = Number(text), bad = text !== '' && (!Number.isFinite(n) || n < min || n > max);
  return (
    <label className="field">
      <span>{label}</span>
      <div className="unit-input">
        <input className="input" inputMode="decimal" value={text} placeholder={placeholder} aria-invalid={bad}
          onFocus={() => { editing.current = true; }}
          onChange={e => { setText(e.target.value); const v = Number(e.target.value); if (e.target.value.trim() !== '' && Number.isFinite(v) && v >= min && v <= max) onChange(v); }}
          onBlur={() => { editing.current = false; if (bad || text === '') setText(String(value)); }} />
        {unit && <i>{unit}</i>}
      </div>
    </label>
  );
}

export function Tabs<T extends string>({ items, value, onChange, label }: { items: { id: T; label: string; badge?: ReactNode }[]; value: T; onChange: (id: T) => void; label: string }) {
  const ref = useGlider<HTMLDivElement>(`${value}${items.length}${items.map(i => i.label).join()}`);
  return (
    <div ref={ref} className="tabs glide" role="tablist" aria-label={label} onKeyDown={e => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      const next = items[(items.findIndex(i => i.id === value) + d + items.length) % items.length];
      onChange(next.id);
      (e.currentTarget.querySelector(`[data-tab="${next.id}"]`) as HTMLElement | null)?.focus();
    }}>
      {items.map(i => <button key={i.id} role="tab" data-tab={i.id} aria-selected={i.id === value} tabIndex={i.id === value ? 0 : -1} onClick={() => onChange(i.id)}>{i.label}{i.badge}</button>)}
    </div>
  );
}

/** A row of choices with one highlight that slides to the chosen one. */
export function Seg({ value, small, className = '', children, ...rest }: { value: unknown; small?: boolean; className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return <div ref={useGlider<HTMLDivElement>(value)} className={`seg glide${small ? ' small' : ''} ${className}`} {...rest}>{children}</div>;
}

export const Switch = ({ on, onChange, label, hot }: { on: boolean; onChange: (on: boolean) => void; label: string; hot?: boolean }) => (
  <button type="button" role="switch" aria-checked={on} aria-label={label} className={`switch${hot ? ' hot' : ''}`} onClick={() => onChange(!on)} />
);

export function Menu({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useGhost(ref);
  return <div ref={ref} className="menu" role="menu">{children}</div>;
}

/** A modal that returns focus to where it came from and keeps Tab inside. */
export function Dialog({ title, onClose, children, wide, narrow, bare }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; narrow?: boolean; bare?: boolean }) {
  const ref = useRef<HTMLDivElement>(null), all = useRef<HTMLDivElement>(null);
  useGhost(all);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = ref.current!;
    (el.querySelector('[data-autofocus]') as HTMLElement ?? el).focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
      if (e.key !== 'Tab') return;
      const all = Array.from(el.querySelectorAll<HTMLElement>('button:not(:disabled),input,select,textarea,a[href],[tabindex="0"]'));
      if (!all.length) return;
      const first = all[0], last = all[all.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === el)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    el.addEventListener('keydown', key);
    return () => { el.removeEventListener('keydown', key); before?.focus?.(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={all} className="scrim" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} className={`dialog${wide ? ' wide' : ''}${narrow ? ' narrow' : ''}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        {!bare && <header><h2>{title}</h2><button className="icon-btn" aria-label="Close" onClick={onClose}><X /></button></header>}
        {bare ? children : <div className="body">{children}</div>}
      </div>
    </div>
  );
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const amps = (ma: number) => (ma >= 1000 ? `${(ma / 1000).toFixed(ma >= 10000 ? 0 : 1)} A` : ma >= 10 || ma === 0 ? `${Math.round(ma)} mA` : `${ma.toFixed(ma < 1 ? 2 : 1)} mA`);
export const hours = (h: number | null) => (h == null ? 'No battery' : h >= 48 ? `${Math.round(h / 24)} days` : h >= 1 ? `${h >= 10 ? Math.round(h) : h.toFixed(1)} h` : `${Math.max(1, Math.round(h * 60))} min`);
export const grams = (g: number) => `${g >= 100 ? Math.round(g) : Number(g.toFixed(1))} g`;
export const feet = (ft: number) => `${Math.round(ft).toLocaleString('en-US')} ft`;
export const secs = (s: number) => `${s.toFixed(1)} s`;
