import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ElementType, type ReactNode, type RefObject } from 'react';
import type React from 'react';
import { flushSync } from 'react-dom';

/** True when the visitor asked their device for less motion. */
export const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const canWatch = typeof IntersectionObserver === 'function';

/** Whether an element is on screen. With `once` it stays true after the first time. */
export function useSeen<T extends Element>(ref: RefObject<T>, { once = false, margin = '0px 0px -18% 0px', amount = 0 }: { once?: boolean; margin?: string; amount?: number } = {}) {
  const [seen, setSeen] = useState(!canWatch);
  useEffect(() => {
    if (!canWatch || !ref.current) return;
    const o = new IntersectionObserver(([e]) => { setSeen(e.isIntersecting); if (e.isIntersecting && once) o.disconnect(); }, { rootMargin: margin, threshold: amount });
    o.observe(ref.current);
    return () => o.disconnect();
  }, [ref, once, margin, amount]);
  return seen;
}

/** Content that settles into place the first time it is scrolled to. */
export function Reveal({ as: Tag = 'div', children, className = '', wait = 0, ...rest }: { as?: ElementType; children: ReactNode; className?: string; wait?: number } & Record<string, unknown>) {
  const ref = useRef<HTMLElement>(null), seen = useSeen(ref, { once: true });
  return <Tag ref={ref} className={`reveal ${className}`} data-seen={seen} style={{ '--wait': `${wait}ms` } as CSSProperties} {...rest}>{children}</Tag>;
}

/** Heavy content that only exists while it is close to the screen. */
export function Near({ children, className, margin = '70% 0px', style }: { children: ReactNode; className?: string; margin?: string; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null), near = useSeen(ref, { margin });
  return <div ref={ref} className={className} style={style}>{near && children}</div>;
}

const ease = (t: number) => 1 - (1 - t) ** 4;
/** A number that rolls to its value, and rolls again whenever the value changes. */
export function Count({ to, digits = 0, run = true, ms = 900, unit = '', format, still = false }: { to: number; digits?: number; run?: boolean; ms?: number; unit?: string; format?: (v: number) => string; /** Begin at the first value instead of at zero */ still?: boolean }) {
  const el = useRef<HTMLSpanElement>(null), at = useRef(still ? to : 0);
  const text = (v: number) => format ? format(v) : `${v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}${unit}`;
  useEffect(() => {
    if (!run || !el.current) return;
    const from = at.current, t0 = performance.now(), node = el.current;
    if (calm() || from === to) { at.current = to; node.textContent = text(to); return; }
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, Math.max(0, now - t0) / ms); at.current = from + (to - from) * ease(k); node.textContent = text(at.current);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, run]); // eslint-disable-line react-hooks/exhaustive-deps
  return <span ref={el} aria-label={text(to)}>{text(calm() ? to : at.current)}</span>;
}

/** Moves one highlight between the options of a control instead of redrawing it on each. With `lean` it also visits the option under the pointer. */
export function useGlider<T extends HTMLElement>(value: unknown, lean = false) {
  const ref = useRef<T>(null), first = useRef(true), under = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const box = ref.current; if (!box) return;
    const place = (still = false) => {
      const on = under.current ?? box.querySelector<HTMLElement>('[aria-selected="true"],[aria-pressed="true"],[aria-checked="true"],[aria-current="true"],[aria-current="page"]');
      if (on) for (const [name, v] of [['--gx', on.offsetLeft], ['--gw', on.offsetWidth], ['--gy', on.offsetTop], ['--gh', on.offsetHeight]] as const) box.style.setProperty(name, `${v}px`);
      // Coming out of hiding, it appears where it is needed instead of sliding there from its last place
      box.dataset.glide = !on ? 'none' : still || first.current || box.dataset.glide === 'none' ? 'still' : 'on';
    };
    place(); first.current = false;
    const over = (e: PointerEvent) => { const at = (e.target as Element).closest<HTMLElement>('a,button'); if (e.pointerType === 'touch' || !at || at === under.current) return; under.current = at; place(); };
    const out = () => { under.current = null; place(); };
    if (lean) { box.addEventListener('pointerover', over); box.addEventListener('pointerleave', out); }
    let once = true;
    const o = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (once) { once = false; return; } place(true); }) : null;
    o?.observe(box);
    return () => { o?.disconnect(); box.removeEventListener('pointerover', over); box.removeEventListener('pointerleave', out); };
  }, [value, lean]);
  return ref;
}

/** The rocket in the logo flies off and comes back around through the C. */
export function flyMark(logo: Element) {
  const rocket = logo.querySelector('.rocket');
  if (!rocket || calm() || typeof rocket.animate !== 'function') return;
  rocket.animate([
    { transform: 'translate(4px, -4px)', opacity: 1, easing: 'cubic-bezier(0.6, 0, 0.9, 0.5)' }, { transform: 'translate(42px, -42px)', opacity: 0, offset: 0.42 },
    { transform: 'translate(-26px, 26px)', opacity: 0, offset: 0.43, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }, { transform: 'none', opacity: 1 },
  ], { duration: 950 });
}

/** Runs steps on a loop while an element is on screen. Returns the current step. */
export function useBeats(ref: RefObject<Element>, lengths: number[], margin?: string) {
  const seen = useSeen(ref, { margin }), [at, setAt] = useState(0), last = lengths.length - 1;
  useEffect(() => {
    if (!seen) return;
    if (calm()) { setAt(last); return; }
    const t = window.setTimeout(() => setAt(a => (a + 1) % lengths.length), lengths[at]);
    return () => window.clearTimeout(t);
  }, [seen, at]); // eslint-disable-line react-hooks/exhaustive-deps
  return at;
}

/** Cards that lean toward the pointer. Spread onto the element that receives it. */
export const tilt = {
  onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse') return;
    const el = e.currentTarget, r = el.getBoundingClientRect();
    el.style.setProperty('--tx', String(((e.clientX - r.left) / r.width - 0.5) * 2)); el.style.setProperty('--ty', String(((e.clientY - r.top) / r.height - 0.5) * 2));
  },
  onPointerLeave: (e: React.PointerEvent<HTMLElement>) => { e.currentTarget.style.removeProperty('--tx'); e.currentTarget.style.removeProperty('--ty'); },
};

/** Lets something fade out after React has taken it away, by leaving a copy behind for a moment. */
export function useGhost(ref: RefObject<HTMLElement>, name = 'ghost') {
  useLayoutEffect(() => {
    const el = ref.current;
    return () => {
      if (!el?.isConnected || calm() || typeof el.animate !== 'function') return;
      const r = el.getBoundingClientRect(), copy = el.cloneNode(true) as HTMLElement;
      copy.removeAttribute('role'); copy.setAttribute('aria-hidden', 'true'); copy.inert = true; copy.classList.add(name);
      if (getComputedStyle(el).position === 'absolute') Object.assign(copy.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, right: 'auto', bottom: 'auto', width: `${r.width}px`, margin: '0' });
      copy.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
      // Only once the original is really gone. React also runs this while the original stays, when it checks effects
      queueMicrotask(() => { if (el.isConnected) return; document.body.appendChild(copy); window.setTimeout(() => copy.remove(), 190); });
    };
  }, [ref, name]);
}

/** Changes the whole page at once, such as its colors, with a cross-fade where the browser can. */
export function crossfade(change: () => void) {
  const doc = document as Document & { startViewTransition?: (run: () => void) => unknown };
  if (calm() || !doc.startViewTransition) change(); else doc.startViewTransition(() => flushSync(change));
}

/** True on phones, where a wide picture has to be drawn differently. */
export function useNarrow(query = '(max-width: 640px)') {
  const [narrow, setNarrow] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query), read = () => setNarrow(m.matches);
    read(); m.addEventListener('change', read);
    return () => m.removeEventListener('change', read);
  }, [query]);
  return narrow;
}
