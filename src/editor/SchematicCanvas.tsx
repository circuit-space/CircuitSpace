import { useEffect, useMemo, useRef, useState } from 'react';
import { CATALOG_BY_ID } from '../catalog';
import { pinMatch, type PinRef } from '../electrical/autowire';
import { useApp } from '../state/appStore';
import { useSession } from '../state/sessionStore';
import { boxOf, bounds, Joints, PartSymbol, pathData, pinPoint, routeAll, SCREEN, WirePath } from './drawing';
import { inkOf, useAccount } from '../cloud/account';

interface View { x: number; y: number; k: number }

export default function SchematicCanvas() {
  const here = useAccount(s => s.here);
  const sheet = useSession(s => s.project!.sheets[0]);
  const selection = useApp(s => s.selection), wiring = useApp(s => s.wiring), hoverWire = useApp(s => s.hoverWire), hoverPin = useApp(s => s.hoverPin), camera = useApp(s => s.camera);
  const ref = useRef<SVGSVGElement>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const [tip, setTip] = useState<[number, number] | null>(null);
  const [box, setBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const routes = useMemo(() => routeAll(sheet), [sheet]);
  const live = useRef(view); live.current = view;

  const fit = () => {
    const el = ref.current; if (!el) return;
    const { width, height } = el.getBoundingClientRect(), side = width > 1240 ? 344 : width > 1020 ? 316 : 16, foot = width > 1020 ? 90 : 140;
    const b = bounds(sheet, routes), k = Math.min((width - side * 2) / (b.x1 - b.x0), (height - foot - 40) / (b.y1 - b.y0), 2.1);
    setView({ k, x: width / 2 - ((b.x0 + b.x1) / 2) * k, y: (height - foot + 20) / 2 - ((b.y0 + b.y1) / 2) * k });
  };
  useEffect(fit, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!camera.n) return;
    if (camera.move !== 'focus') { fit(); return; }
    const c = sheet.components.find(x => x.id === useApp.getState().selection.parts[0]), def = c && CATALOG_BY_ID[c.definitionId], el = ref.current;
    if (!c || !def || !el) return;
    const b = boxOf(c, def), r = el.getBoundingClientRect(), k = Math.max(1.4, live.current.k);
    setView({ k, x: r.width / 2 - ((b.x0 + b.x1) / 2) * k, y: r.height / 2 - ((b.y0 + b.y1) / 2) * k });
  }, [camera]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = ref.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect(), v = live.current;
      if (!e.ctrlKey && !e.metaKey && e.deltaMode === 0 && (Math.abs(e.deltaX) > 0 || Math.abs(e.deltaY) < 40)) { setView({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }); return; }
      const k = Math.min(5, Math.max(0.25, v.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)))), mx = e.clientX - r.left, my = e.clientY - r.top;
      setView({ k, x: mx - ((mx - v.x) / v.k) * k, y: my - ((my - v.y) / v.k) * k });
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  const at = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = ref.current!.getBoundingClientRect(), v = live.current;
    return [(e.clientX - r.left - v.x) / v.k, (e.clientY - r.top - v.y) / v.k];
  };
  const track = (move: (e: PointerEvent) => void, up?: (e: PointerEvent) => void) => {
    const end = (e: PointerEvent) => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); up?.(e); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
  };
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  const onGround = (e: React.PointerEvent) => {
    if (e.target !== e.currentTarget && !(e.target as Element).hasAttribute('data-ground')) return;
    const app = useApp.getState();
    if (app.wiring) { app.set({ wiring: null }); return; }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const x0 = e.clientX, y0 = e.clientY, v0 = live.current;
    if (e.shiftKey) {
      const a = at(e);
      track(ev => { const b = at(ev); setBox({ x0: Math.min(a[0], b[0]), y0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), y1: Math.max(a[1], b[1]) }); }, ev => {
        const b = at(ev), r = { x0: Math.min(a[0], b[0]), y0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), y1: Math.max(a[1], b[1]) };
        setBox(null); pointers.current.clear();
        app.select(sheet.components.filter(c => { const d = CATALOG_BY_ID[c.definitionId]; if (!d) return false; const q = boxOf(c, d); return q.x0 < r.x1 && q.x1 > r.x0 && q.y0 < r.y1 && q.y1 > r.y0; }).map(c => c.id));
      });
      return;
    }
    let moved = false;
    track(ev => {
      const last = pointers.current.get(ev.pointerId);
      if (pointers.current.size === 2 && last) {
        // Pinch
        const [p, q] = [...pointers.current.values()], before = Math.hypot(p.x - q.x, p.y - q.y);
        pointers.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        const [s, t] = [...pointers.current.values()], after = Math.hypot(s.x - t.x, s.y - t.y), v = live.current, r = ref.current!.getBoundingClientRect();
        const k = Math.min(5, Math.max(0.25, v.k * (after / Math.max(1, before)))), mx = (s.x + t.x) / 2 - r.left, my = (s.y + t.y) / 2 - r.top;
        setView({ k, x: mx - ((mx - v.x) / v.k) * k, y: my - ((my - v.y) / v.k) * k }); moved = true;
        return;
      }
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 3) moved = true;
      if (moved && ev.pointerId === e.pointerId) setView({ ...live.current, x: v0.x + ev.clientX - x0, y: v0.y + ev.clientY - y0 });
    }, ev => { pointers.current.delete(ev.pointerId); if (!moved) app.select([]); });
  };

  const onPart = (e: React.PointerEvent, id: string) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const app = useApp.getState(), S = useSession.getState();
    if (app.wiring) return;
    const picked = app.selection.parts.includes(id) ? app.selection.parts : e.shiftKey ? [...app.selection.parts, id] : [id];
    app.select(picked);
    const a = at(e), start = new Map(sheet.components.filter(c => picked.includes(c.id)).map(c => [c.id, { x: c.x, y: c.y }])), key = `sch:${Date.now()}`;
    track(ev => {
      const b = at(ev), dx = Math.round((b[0] - a[0]) / 10) * 10, dy = Math.round((b[1] - a[1]) / 10) * 10;
      const now = useSession.getState().project!.sheets[0].components.find(c => c.id === id)!;
      if (now.x === start.get(id)!.x + dx && now.y === start.get(id)!.y + dy) return;
      S.moveSchematic(Object.fromEntries([...start].map(([k, p]) => [k, { x: p.x + dx, y: p.y + dy }])), key);
    }, () => S.settle());
  };

  const finish = (pin: PinRef) => {
    const app = useApp.getState(), from = app.wiring;
    app.set({ wiring: null }); setTip(null);
    if (!from || (from.componentId === pin.componentId && from.pinId === pin.pinId)) return;
    const q = pinMatch(sheet, from, pin);
    if (useSession.getState().connect(from, pin) && q === 'bad') app.say('The wire was added, but these two pins should not be connected to each other.');
  };
  const onPin = (e: React.PointerEvent, pin: PinRef) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const app = useApp.getState();
    if (app.wiring) { finish(pin); return; }
    app.set({ wiring: pin });
    const x0 = e.clientX, y0 = e.clientY;
    setTip(at(e));
    track(ev => setTip(at(ev)), ev => {
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      const hit = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-pin]')?.getAttribute('data-pin');
      if (hit) { const [componentId, pinId] = hit.split('|'); finish({ componentId, pinId }); } else { useApp.getState().set({ wiring: null }); setTip(null); }
    });
  };

  const start = wiring && (() => { const c = sheet.components.find(x => x.id === wiring.componentId), d = c && CATALOG_BY_ID[c.definitionId], p = d?.pins.find(q => q.id === wiring.pinId); return c && d && p ? pinPoint(c, d, p) : null; })();
  const step = view.k < 0.6 ? 100 : 20;
  return (
    <svg ref={ref} className="schematic" onPointerDown={onGround} onPointerMove={e => { if (wiring) setTip(at(e)); }} role="application" aria-label="Schematic. Drag parts to move them, drag from pin to pin to wire them.">
      <defs><pattern id="sch-grid" width={step} height={step} patternUnits="userSpaceOnUse" patternTransform={`translate(${view.x} ${view.y}) scale(${view.k})`}><circle cx={step / 2} cy={step / 2} r={1 / Math.max(0.6, view.k)} fill="var(--line-2)" /></pattern></defs>
      <rect data-ground width="100%" height="100%" fill="url(#sch-grid)" />
      <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
        {routes.map(r => (
          <g key={r.wire.id} onPointerEnter={() => useApp.setState({ hoverWire: r.wire.id })} onPointerLeave={() => useApp.setState({ hoverWire: null })} onPointerDown={e => { if (wiring) return; e.stopPropagation(); useApp.getState().select([], [r.wire.id]); }} style={{ cursor: 'pointer' }}>
            <WirePath r={r} ink={SCREEN} active={selection.wires.includes(r.wire.id) || hoverWire === r.wire.id} />
            <path d={r.role === 'ground' ? [r.from, r.to].map(e => `M${e.p.join(' ')}l${e.d[0] * 18} ${e.d[1] * 18}`).join('') : pathData(r.path)} fill="none" stroke="transparent" strokeWidth={12} />
          </g>
        ))}
        <Joints routes={routes} ink={SCREEN} />
        {sheet.components.map(c => {
          const def = CATALOG_BY_ID[c.definitionId]; if (!def) return null;
          const b = boxOf(c, def);
          return (
            <g key={c.id}>
              <g className="part" onPointerDown={e => onPart(e, c.id)} onDoubleClick={() => useApp.getState().set({ tab: 'part' })}>
                <rect x={b.x0 - 4} y={b.y0 - 20} width={b.x1 - b.x0 + 8} height={b.y1 - b.y0 + 38} fill="transparent" />
                <PartSymbol c={c} ink={SCREEN} selected={selection.parts.includes(c.id)} />
              </g>
              {here.filter(p => p.picked.includes(c.id)).slice(0, 1).map(p => <g key={p.id} pointerEvents="none"><rect x={b.x0 - 9} y={b.y0 - 24} width={b.x1 - b.x0 + 18} height={b.y1 - b.y0 + 46} rx={6} fill="none" stroke={inkOf(p.id)} strokeWidth={2} /><text x={b.x0 - 9} y={b.y0 - 30} fill={inkOf(p.id)} fontSize={12} fontWeight={640}>{p.name}</text></g>)}
              {def.pins.map(p => {
                const { p: q } = pinPoint(c, def, p), pin = { componentId: c.id, pinId: p.id }, hot = (hoverPin?.componentId === c.id && hoverPin.pinId === p.id) || (wiring?.componentId === c.id && wiring.pinId === p.id);
                const match = wiring && !hot ? pinMatch(sheet, wiring, pin) : null;
                return (
                  <g key={p.id} className="pin" data-pin={`${c.id}|${p.id}`} onPointerDown={e => onPin(e, pin)} onPointerEnter={() => useApp.setState({ hoverPin: pin })} onPointerLeave={() => useApp.setState({ hoverPin: null })}>
                    <circle cx={q[0]} cy={q[1]} r={9} fill="transparent" />
                    <circle cx={q[0]} cy={q[1]} r={hot || match === 'good' ? 4.4 : 2.8} fill={hot ? '#f2541b' : match === 'good' ? '#2fa567' : 'var(--surface)'} fillOpacity={match === 'bad' ? 0.3 : 1} stroke={hot ? '#f2541b' : match === 'good' ? '#2fa567' : 'var(--ink)'} strokeOpacity={match === 'bad' ? 0.3 : 1} strokeWidth={1.4} />
                  </g>
                );
              })}
            </g>
          );
        })}
        {start && tip && <path d={`M${start.p.join(' ')}L${tip.join(' ')}`} stroke="#f2541b" strokeWidth={2} strokeLinecap="round" pointerEvents="none" />}
        {box && <rect x={box.x0} y={box.y0} width={box.x1 - box.x0} height={box.y1 - box.y0} fill="#f2541b" fillOpacity={0.06} stroke="#f2541b" vectorEffect="non-scaling-stroke" />}
      </g>
    </svg>
  );
}
