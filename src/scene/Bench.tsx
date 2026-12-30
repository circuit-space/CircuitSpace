import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { BenchPlacement, CircuitSheet, ComponentInstance, Project } from '../types';
import { CATALOG_BY_ID } from '../catalog';
import { bodyOf, pinLocals } from '../catalog/bodies';
import { pinMatch, wireRole, type PinRef } from '../electrical/autowire';
import type { Solution } from '../electrical/circuit';
import { boardHeight, boardToWorld, partIsOnBoard, pinSpot, wireRun, type Run } from '../electrical/harness';
import { footprint, onSled, type SledSize } from '../electrical/layout';
import { boardOf } from '../rocket/config';
import { useApp, useSolution } from '../state/appStore';
import { useSession } from '../state/sessionStore';
import { Egg, EGG, EGG_COLORS, type Mood } from './Eggs';
import { Html } from '@react-three/drei';
import { inkOf, useAccount } from '../cloud/account';
import type { Person } from '../cloud/types';
import { damp, reducedMotion } from './kit';
import { PartModel, type Live } from './PartModel';
import { benchPointer } from './pointer';
import { Board, Corners, Cradle, FlipGroup, useFlip } from './Sled';
import { kraftTexture, MAT } from './textures';
import { matEdge, matTop, useScheme } from './scheme';
import { LooseWire, WireHit, WireMesh } from './Wires';

const MAT_T = 3;

const matMaterial = () => [matTop(), matEdge];

export function CuttingMat({ away = false }: { away?: boolean }) {
  const ref = useRef<THREE.Mesh>(null), show = useRef(away ? 0 : 1), mats = useMemo(matMaterial, []);
  useScheme();
  useFrame(({ invalidate }, dt) => {
    if (!damp(show, away ? 0 : 1, 7, dt, 0.004)) invalidate();
    for (const m of mats) { m.transparent = show.current < 1; m.opacity = show.current; m.depthWrite = show.current > 0.5; }
    if (ref.current) ref.current.visible = show.current > 0;
  });
  const geo = useMemo(() => {
    const s = new THREE.Shape(), x = MAT.w / 2, y = MAT.d / 2, r = 7;
    s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y);
    s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
    const g = new THREE.ExtrudeGeometry(s, { depth: MAT_T, bevelEnabled: false, curveSegments: 12 });
    const uv = g.attributes.uv as THREE.BufferAttribute, p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / MAT.w + 0.5, p.getY(i) / MAT.d + 0.5);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  return <mesh ref={ref} receiveShadow geometry={geo} material={mats} position={[0, -MAT_T, 0]} />;
}

/** Slide parts to new places instead of jumping, except the one in your hand. */
function useGlide(sheet: CircuitSheet, dragging: string | null): CircuitSheet {
  const [shown, setShown] = useState(sheet);
  const from = useRef(sheet);
  useEffect(() => {
    const before = new Map(from.current.components.map(c => [c.id, c.bench]));
    const moved = sheet.components.filter(c => {
      const b = before.get(c.id);
      return c.id !== dragging && b && c.bench && b.side === c.bench.side && (Math.abs(b.u - c.bench.u) > 0.5 || Math.abs(b.v - c.bench.v) > 0.5);
    });
    if (!moved.length) { from.current = sheet; setShown(sheet); return; }
    const t0 = performance.now();
    let raf = 0;
    const step = () => {
      const t = Math.min(1, (performance.now() - t0) / 340), k = 1 - (1 - t) ** 3;
      const next = t >= 1 ? sheet : {
        ...sheet,
        components: sheet.components.map(c => {
          const b = before.get(c.id);
          return b && c.bench && moved.includes(c) ? { ...c, bench: { ...c.bench, u: b.u + (c.bench.u - b.u) * k, v: b.v + (c.bench.v - b.v) * k } } : c;
        }),
      };
      from.current = next; setShown(next);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [sheet, dragging]);
  // Never show a part that has just been deleted, or miss one just added
  return shown.components.length === sheet.components.length ? shown : sheet;
}

export function liveOf(c: ComponentInstance, sol: Solution | null, open: ReadonlySet<string>): Live {
  const def = CATALOG_BY_ID[c.definitionId];
  const ma = sol?.through.get(c.id) ?? 0;
  const closed = sol ? !open.has(c.id) : def?.switchKind !== 'pull-pin';
  let level = 0;
  if (def?.lamp) level = Math.min(1, ma / 9);
  else if (def?.id === 'led_indicator' || def?.id === 'rgb_led') level = Math.min(1, ma / 14);
  return { on: !!sol?.powered.has(c.id), level, closed };
}

const LED_COLORS: Record<string, string> = { red: '#ff4a2e', green: '#3ddc6f', blue: '#4a90ff', yellow: '#ffc531', white: '#f6f4ec', orange: '#ff8a2a' };

const PartNode = memo(function PartNode({ c, board, live, selected, hovered, held, bad, fresh, wait = 0, who }: {
  c: ComponentInstance; board: SledSize; live: Live; selected: boolean; hovered: boolean; held: boolean; bad: boolean; fresh: boolean; /** Seconds before a new part drops in */ wait?: number; /** A teammate has this part selected */ who?: Person;
}) {
  const lift = useRef<THREE.Group>(null);
  const y = useRef(fresh ? (wait ? 60 : 22) : 0), late = useRef(fresh ? wait : 0);
  const { invalidate } = useThree();
  useEffect(() => { invalidate(); }, [held, invalidate]);
  useFrame(({ invalidate: again }, dt) => {
    if (late.current > 0 && !reducedMotion()) { late.current -= Math.min(dt, 0.05); if (lift.current) lift.current.visible = false; again(); return; }
    if (lift.current) lift.current.visible = true;
    const done = damp(y, held ? 7 : 0, held ? 16 : 13, dt, 0.02);
    if (lift.current) lift.current.position.y = y.current;
    if (!done) again();
  });
  const b = c.bench!, on = partIsOnBoard(c, board), f = bodyOf(c.definitionId);
  return (
    <group position={[b.u, on ? (b.side * board.thickness) / 2 : 0, b.v]} rotation={[on && b.side === -1 ? Math.PI : 0, 0, 0]}>
      <group rotation={[0, (-b.rot * Math.PI) / 180, 0]}>
        {(selected || hovered || held) && <Corners w={f.w} d={f.d} bad={bad} thin={!selected && !held} />}
        {who && <><Corners w={f.w + 3} d={f.d + 3} color={inkOf(who.id)} /><Html position={[0, f.h + 2, -f.d / 2]} zIndexRange={[4, 0]}><div className="name-tag" style={{ '--who': inkOf(who.id) } as React.CSSProperties}>{who.name}</div></Html></>}
        <group ref={lift}>
          <PartModel id={c.definitionId} live={live} color={c.definitionId === 'led_indicator' ? LED_COLORS[String(c.properties.color ?? 'red').toLowerCase()] : undefined} />
        </group>
      </group>
    </group>
  );
});

const hitBox = new THREE.BoxGeometry(1, 1, 1);
const hitBall = new THREE.SphereGeometry(1, 10, 8);

function HitPart({ c, board }: { c: ComponentInstance; board: SledSize }) {
  const b = c.bench!, on = partIsOnBoard(c, board), f = bodyOf(c.definitionId), pins = pinLocals(c.definitionId);
  // Boards are flat, so keep their box low and leave the pins on top reachable
  const h = f.kind === 'pcb' ? 4.4 : f.h;
  const r = useMemo(() => {
    const at = Object.values(pins);
    let gap = 9;
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) gap = Math.min(gap, Math.hypot(at[i][0] - at[j][0], at[i][1] - at[j][1], at[i][2] - at[j][2]));
    return Math.min(3.4, Math.max(1.6, gap * 0.56));
  }, [pins]);
  return (
    <group position={[b.u, on ? (b.side * board.thickness) / 2 : 0, b.v]} rotation={[on && b.side === -1 ? Math.PI : 0, 0, 0]}>
      <group rotation={[0, (-b.rot * Math.PI) / 180, 0]}>
        <mesh visible={false} geometry={hitBox} scale={[Math.max(f.w, 9), h, Math.max(f.d, 8)]} position={[0, h / 2, 0]} userData={{ part: c.id }} />
        {CATALOG_BY_ID[c.definitionId]?.pins.map(p => (
          <mesh key={p.id} visible={false} geometry={hitBall} scale={r} position={pins[p.id]} userData={{ pin: { componentId: c.id, pinId: p.id } }} />
        ))}
      </group>
    </group>
  );
}

const ringGeo = new THREE.TorusGeometry(1.75, 0.34, 8, 28);
const ringMats = {
  good: new THREE.MeshBasicMaterial({ color: '#59e08a', toneMapped: false }),
  ok: new THREE.MeshBasicMaterial({ color: '#f4f7f5', transparent: true, opacity: 0.55, toneMapped: false }),
  bad: new THREE.MeshBasicMaterial({ color: '#ff6a55', transparent: true, opacity: 0.3, toneMapped: false }),
  hot: new THREE.MeshBasicMaterial({ color: '#f2541b', toneMapped: false }),
};
const UP = new THREE.Vector3(0, 0, 1);

function PinRing({ c, pinId, board, kind }: { c: ComponentInstance; pinId: string; board: SledSize; kind: keyof typeof ringMats }) {
  const s = pinSpot(c, pinId, board);
  if (!s) return null;
  const n = new THREE.Vector3(...s.n);
  const p = new THREE.Vector3(...s.p).addScaledVector(n, 1.2);
  return <mesh geometry={ringGeo} material={ringMats[kind]} position={p} quaternion={new THREE.Quaternion().setFromUnitVectors(UP, n)} scale={kind === 'hot' ? 1.2 : kind === 'good' ? 1.1 : 0.85} />;
}

/** Which way current runs in each wire, from the battery outward and back along the grounds. */
export function flows(sheet: CircuitSheet, runs: Run[], sol: Solution | null): Map<string, 1 | -1> {
  const out = new Map<string, 1 | -1>();
  if (!sol) return out;
  const depth = new Map<string, number>();
  const key = (r: PinRef) => `${r.componentId}.${r.pinId}`;
  const queue: PinRef[] = [];
  const visit = (r: PinRef, d: number) => { if (!depth.has(key(r))) { depth.set(key(r), d); queue.push(r); } };
  for (const c of sheet.components) if (CATALOG_BY_ID[c.definitionId]?.isSource) { visit({ componentId: c.id, pinId: 'pos' }, 0); }
  while (queue.length) {
    const at = queue.shift()!, d = depth.get(key(at))!;
    for (const r of runs) {
      if (key(r.from) === key(at)) visit(r.to, d + 1);
      if (key(r.to) === key(at)) visit(r.from, d + 1);
    }
    const c = sheet.components.find(x => x.id === at.componentId), def = CATALOG_BY_ID[c?.definitionId ?? ''];
    for (const t of def?.through ?? []) { if (t.a === at.pinId) visit({ componentId: at.componentId, pinId: t.b }, d + 1); if (t.b === at.pinId) visit({ componentId: at.componentId, pinId: t.a }, d + 1); }
    if (def?.isRegulator && at.pinId === 'vin') visit({ componentId: at.componentId, pinId: 'vout' }, d + 1);
  }
  const running = (id: string) => sol.powered.has(id) || (sol.through.get(id) ?? 0) > 0.5 || Math.abs(sol.sourceMa.get(id) ?? 0) > 0.5;
  for (const r of runs) {
    if (!running(r.from.componentId) || !running(r.to.componentId)) continue;
    if (r.role === 'power') {
      const volts = sol.volts(r.from.componentId, r.from.pinId);
      if (!volts || volts < 0.3) continue;
      out.set(r.wire.id, (depth.get(key(r.from)) ?? 0) <= (depth.get(key(r.to)) ?? 0) ? 1 : -1);
    } else if (r.role === 'ground') {
      const home = CATALOG_BY_ID[sheet.components.find(c => c.id === r.to.componentId)?.definitionId ?? '']?.isSource;
      out.set(r.wire.id, home ? 1 : -1);
    }
  }
  return out;
}

/** Faint half-tube that shows how much room the sled has inside the rocket. */
function TubeGhost({ board, bad }: { board: SledSize; bad: boolean }) {
  const R = (board.width + 5) / 2;
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: bad ? '#ff5a43' : '#ffffff', transparent: true, opacity: bad ? 0.22 : 0.1, side: THREE.DoubleSide, depthWrite: false }), [bad]);
  return (
    <group>
      <mesh rotation={[0, 0, Math.PI / 2]} material={mat}><cylinderGeometry args={[R, R, board.length + 6, 64, 1, true]} /></mesh>
      {[-1, 1].map(s => <mesh key={s} position={[s * (board.length / 2 + 3), 0, 0]} rotation={[0, Math.PI / 2, 0]}><torusGeometry args={[R, 0.3, 6, 72]} /><meshBasicMaterial color={bad ? '#ff5a43' : '#ffffff'} transparent opacity={0.6} /></mesh>)}
    </group>
  );
}

function reachOf(c: ComponentInstance, board: SledSize) {
  const f = footprint(c, c.bench!.rot);
  return Math.hypot(Math.abs(c.bench!.v) + f.d / 2 - 1, board.thickness / 2 + f.h);
}

export function BenchEggs({ gaze, mood }: { gaze: React.MutableRefObject<{ x: number; y: number }>; mood: Mood }) {
  const cup = useMemo(() => new THREE.MeshStandardMaterial({ map: kraftTexture(), roughness: 0.85, side: THREE.DoubleSide }), []);
  const hops = [useRef(0), useRef(0)];
  const { invalidate } = useThree();
  const before = useRef(mood);
  useEffect(() => {
    if (mood !== before.current && (mood === 'happy' || mood === 'thrilled')) { hops[0].current = 1; window.setTimeout(() => { hops[1].current = 1; invalidate(); }, 130); }
    before.current = mood;
    invalidate();
  }, [mood, invalidate]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group position={[44, 0, -86]} rotation={[0, -0.12, 0]}>
      {EGG_COLORS.map((color, i) => (
        <group key={color} position={[i * 50 - 25, 0, i * 8]} onClick={e => { e.stopPropagation(); hops[i].current = 1; invalidate(); }}>
          <mesh castShadow receiveShadow position={[0, 7, 0]} material={cup}><cylinderGeometry args={[17.5, 17.5, 14, 48, 1, true]} /></mesh>
          <mesh position={[0, 14, 0]} rotation={[Math.PI / 2, 0, 0]} material={cup}><torusGeometry args={[17.5, 0.8, 8, 48]} /></mesh>
          <group position={[0, 8 + EGG.L / 2 - 4, 0]}><Egg color={color} mood={mood} gaze={gaze} seed={i * 0.61 + 0.2} hop={hops[i]} /></group>
        </group>
      ))}
    </group>
  );
}

/** The design that has already been put together on screen. */
let greeted = '';

export function Bench({ project, height, inRocket }: { project: Project; height: React.MutableRefObject<number>; inRocket: boolean }) {
  const board = useMemo(() => boardOf(project), [project.ruleSet, project.rocket.bayLengthMm, project.rocket.upperOdMm]); // eslint-disable-line react-hooks/exhaustive-deps
  const sheetNow = project.sheets[0];
  const dragging = useApp(s => s.dragging);
  const sheet = useGlide(sheetNow, dragging);
  const selection = useApp(s => s.selection), hoverPart = useApp(s => s.hoverPart), hoverWire = useApp(s => s.hoverWire), hoverPin = useApp(s => s.hoverPin);
  const wiring = useApp(s => s.wiring), placing = useApp(s => s.placing), flipped = useApp(s => s.flipped);
  const power = useApp(s => s.power), open = useApp(s => s.open);
  const issues = useSession(s => s.report?.issues);
  const sol = useSolution(), here = useAccount(s => s.here);
  const angle = useFlip(flipped);
  const { camera, gl, controls, invalidate, raycaster } = useThree();
  const deck = boardHeight(board);

  useEffect(() => { invalidate(); });

  const known = useRef<Set<string> | null>(null);
  // A design that was just opened puts itself together once
  const opening = useRef(greeted !== project.id && sheet.components.length <= 40);
  known.current ??= new Set(opening.current ? [] : [...sheet.components, ...sheet.wires].map(x => x.id));
  const order = useRef<Map<string, number> | null>(null);
  order.current ??= new Map([...sheet.components].sort((a, b) => (a.bench?.u ?? 0) - (b.bench?.u ?? 0)).map((c, i) => [c.id, i]));
  useEffect(() => {
    greeted = project.id;
    const view = gl.domElement, t = window.setTimeout(() => { opening.current = false; }, 400);
    if (opening.current) view.dataset.building = 'true';
    const built = window.setTimeout(() => { delete view.dataset.building; }, 1800 + order.current!.size * 60);
    return () => { window.clearTimeout(t); window.clearTimeout(built); delete view.dataset.building; };
  }, [project.id, gl]);
  useEffect(() => { known.current = new Set([...sheet.components, ...sheet.wires].map(x => x.id)); }, [sheet.components, sheet.wires]);

  const parts = sheet.components.filter(c => c.bench && CATALOG_BY_ID[c.definitionId]);
  const runs = useMemo(() => sheet.wires.flatMap(w => wireRun(sheet, w, board, flipped) ?? []), [sheet, board, flipped]);
  const flow = useMemo(() => flows(sheet, runs, sol), [sheet, runs, sol]);
  const badParts = useMemo(() => new Set(issues?.filter(i => i.severity === 'error' && i.group === 'Fit').map(i => i.componentId)), [issues]);

  // ── Pointer maths ──
  const ground = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), []);
  const aim = useCallback((clientX: number, clientY: number, y: number) => {
    const r = gl.domElement.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), camera);
    const p = new THREE.Vector3();
    // The scene is drawn at a tenth of a millimetre per unit
    ground.constant = -y * 0.1;
    return raycaster.ray.intersectPlane(ground, p) ? p.multiplyScalar(10) : null;
  }, [camera, gl, ground, raycaster]);

  const spotAt = useCallback((x: number, y: number, rot: BenchPlacement['rot'], grab: { u: number; v: number } = { u: 0, v: 0 }): BenchPlacement | null => {
    const top = aim(x, y, deck + board.thickness / 2);
    if (top) {
      const u = top.x - grab.u, z = top.z - grab.v;
      if (Math.abs(u) <= board.length / 2 && Math.abs(z) <= board.width / 2) return { u: Math.round(u), v: Math.round(flipped ? -z : z), rot, side: flipped ? -1 : 1 };
    }
    const low = aim(x, y, 0);
    if (!low) return null;
    const u = low.x - grab.u, v = low.z - grab.v;
    // Keep it on the mat and out from under the sled
    let zz = v;
    if (Math.abs(u) < board.length / 2 && Math.abs(v) < board.width / 2 + 10) zz = (board.width / 2 + 14) * (v < 0 ? -1 : 1);
    return { u: Math.round(THREE.MathUtils.clamp(u, -MAT.w / 2 + 14, MAT.w / 2 - 14)), v: Math.round(THREE.MathUtils.clamp(zz, -MAT.d / 2 + 12, MAT.d / 2 - 12)), rot, side: 1 };
  }, [aim, board, deck, flipped]);

  // ── Dropping a part from the library ──
  const [ghost, setGhost] = useState<BenchPlacement | null>(null);
  useEffect(() => {
    if (!placing) { setGhost(null); benchPointer.spot = null; benchPointer.over = false; return; }
    const move = (e: PointerEvent) => {
      const r = gl.domElement.getBoundingClientRect();
      const inside = e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom && document.elementFromPoint(e.clientX, e.clientY) === gl.domElement;
      benchPointer.over = inside;
      benchPointer.spot = inside ? spotAt(e.clientX, e.clientY, 0) : null;
      setGhost(benchPointer.spot);
      invalidate();
    };
    window.addEventListener('pointermove', move);
    return () => window.removeEventListener('pointermove', move);
  }, [placing, gl, spotAt, invalidate]);

  // ── Wire in hand ──
  const tip = useRef(new THREE.Vector3());
  const wireStart = useMemo(() => {
    const c = wiring && sheet.components.find(x => x.id === wiring.componentId);
    const s = c && pinSpot(c, wiring!.pinId, board);
    if (!s) return null;
    const p = s.onBoard ? boardToWorld(s.p, board, flipped) : s.p;
    tip.current.set(p[0], p[1] + 1, p[2]);
    return new THREE.Vector3(...p);
  }, [wiring, sheet.components, board, flipped]);
  useEffect(() => {
    if (!wireStart) return;
    const move = (e: PointerEvent) => { const p = aim(e.clientX, e.clientY, wireStart.y); if (p) tip.current.copy(p); invalidate(); };
    window.addEventListener('pointermove', move);
    return () => window.removeEventListener('pointermove', move);
  }, [wireStart, aim, invalidate]);

  // ── One handler reads what is under the pointer ──
  const pick = (e: ThreeEvent<PointerEvent>) => {
    const first = e.intersections.find(i => i.object.userData.part || i.object.userData.pin || i.object.userData.wire || i.object.userData.ground);
    if (!first) return {};
    // A pin just behind the surface of its own part still counts
    const pin = e.intersections.find(i => i.object.userData.pin && i.distance < first.distance + 0.8);
    if (pin) return { pin: pin.object.userData.pin as PinRef };
    const wire = e.intersections.find(i => i.object.userData.wire && i.distance < first.distance + 0.35);
    if (first.object.userData.part && !(wire && wire.distance < first.distance)) return { part: first.object.userData.part as string };
    return wire ? { wire: wire.object.userData.wire as string } : {};
  };

  const downAt = useRef<{ x: number; y: number; wired: boolean } | null>(null);
  const onDown = (e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const app = useApp.getState(), session = useSession.getState();
    const hit = pick(e);
    downAt.current = { x: e.clientX, y: e.clientY, wired: false };

    if (app.power) {
      const id = hit.part ?? hit.pin?.componentId;
      const def = CATALOG_BY_ID[sheet.components.find(c => c.id === id)?.definitionId ?? ''];
      if (!id || !def) return;
      if (def.switchKind) app.toggle('open', id);
      else app.select([id]);
      return;
    }
    if (hit.pin) {
      if (app.wiring) finish(hit.pin);
      else { app.set({ wiring: hit.pin }); downAt.current.wired = true; if (controls) (controls as unknown as { enabled: boolean }).enabled = false; }
      return;
    }
    if (app.wiring) { if (!hit.part) app.set({ wiring: null }); return; }
    if (hit.part) {
      const id = hit.part, c = sheet.components.find(x => x.id === id)!;
      if (e.nativeEvent.shiftKey) app.select(app.selection.parts.includes(id) ? app.selection.parts.filter(p => p !== id) : [...app.selection.parts, id]);
      else if (!app.selection.parts.includes(id)) app.select([id]);
      const on = partIsOnBoard(c, board), start = aim(e.clientX, e.clientY, on ? deck + board.thickness / 2 : 0);
      if (!start || (on && (c.bench!.side === -1) !== flipped)) return;
      const grab = { u: start.x - c.bench!.u, v: start.z - (flipped && on ? -c.bench!.v : c.bench!.v) };
      const key = `drag:${id}:${Date.now()}`, x0 = e.clientX, y0 = e.clientY;
      const orbit = controls as unknown as { enabled: boolean } | null;
      if (orbit) orbit.enabled = false;
      let moved = false;
      const move = (ev: PointerEvent) => {
        if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
        if (!moved) { moved = true; useApp.setState({ dragging: id, hoverPart: null }); gl.domElement.style.cursor = 'grabbing'; }
        const spot = spotAt(ev.clientX, ev.clientY, c.bench!.rot, grab);
        if (spot) session.place(id, spot, key);
      };
      const up = () => {
        window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
        if (orbit) orbit.enabled = true;
        gl.domElement.style.cursor = '';
        useApp.setState({ dragging: null });
        session.settle();
      };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
      return;
    }
    if (hit.wire) app.select([], [hit.wire]);
  };

  const finish = (pin: PinRef) => {
    const app = useApp.getState(), from = app.wiring;
    app.set({ wiring: null });
    if (!from || (from.componentId === pin.componentId && from.pinId === pin.pinId)) return;
    const quality = pinMatch(sheetNow, from, pin);
    if (useSession.getState().connect(from, pin) && quality === 'bad') app.say('The wire was added, but these two pins should not be connected to each other.');
  };
  const onUp = (e: ThreeEvent<PointerEvent>) => {
    if (controls) (controls as unknown as { enabled: boolean }).enabled = true;
    const app = useApp.getState(), d = downAt.current;
    downAt.current = null;
    if (!app.wiring || !d?.wired || Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
    // Dragged from one pin to another
    const hit = pick(e);
    if (hit.pin) finish(hit.pin); else app.set({ wiring: null });
  };
  const onMove = (e: ThreeEvent<PointerEvent>) => {
    if (useApp.getState().dragging || e.buttons) { if (!useApp.getState().wiring) return; }
    const hit = pick(e), s = useApp.getState();
    const pin = hit.pin ?? null, part = hit.part ?? pin?.componentId ?? null, wire = hit.wire ?? null;
    if (s.hoverPin?.componentId !== pin?.componentId || s.hoverPin?.pinId !== pin?.pinId || s.hoverPart !== part || s.hoverWire !== wire) {
      s.set({ hoverPin: pin, hoverPart: part, hoverWire: wire });
      const def = CATALOG_BY_ID[sheet.components.find(c => c.id === part)?.definitionId ?? ''];
      gl.domElement.style.cursor = s.power ? (def?.switchKind ? 'pointer' : '') : pin ? 'crosshair' : part ? 'grab' : wire ? 'pointer' : '';
    }
  };
  const onLeave = () => { useApp.setState({ hoverPin: null, hoverPart: null, hoverWire: null }); gl.domElement.style.cursor = ''; };
  const onClickMiss = () => { const app = useApp.getState(); if (!app.power && (app.selection.parts.length || app.selection.wires.length)) app.select([]); };

  const held = dragging ? sheet.components.find(c => c.id === dragging) : null;
  const heldBad = !!held && partIsOnBoard(held, board) && !board.panel && reachOf(held, board) > (board.width + 5) / 2;
  const ghostPart: ComponentInstance | null = placing && ghost ? { id: 'ghost', definitionId: placing, refDes: '', x: 0, y: 0, rotation: 0, properties: {}, bench: ghost } : null;

  const node = (c: ComponentInstance) => (
    <PartNode key={c.id} who={here.find(p => p.picked.includes(c.id))} c={c} board={board} live={liveOf(c, sol, open)} fresh={!known.current!.has(c.id)} wait={opening.current ? 0.12 + (order.current!.get(c.id) ?? 0) * 0.045 : 0}
      selected={selection.parts.includes(c.id) && !inRocket} hovered={hoverPart === c.id && !power && !inRocket} held={dragging === c.id || c.id === 'ghost'} bad={badParts.has(c.id) || (dragging === c.id && heldBad)} />
  );
  const wireNode = (r: Run) => <WireMesh key={r.wire.id} run={r} active={!inRocket && (selection.wires.includes(r.wire.id) || hoverWire === r.wire.id)} flow={flow.get(r.wire.id) ?? 0} wait={known.current!.has(r.wire.id) ? undefined : opening.current ? 0.5 + (order.current!.get(r.from.componentId) ?? 0) * 0.045 : 0.16} />;
  const rings = (onBoard: boolean) => {
    const shown: React.ReactNode[] = [];
    if (wiring) {
      for (const c of parts) if (partIsOnBoard(c, board) === onBoard) for (const p of CATALOG_BY_ID[c.definitionId].pins) {
        if (c.id === wiring.componentId && p.id === wiring.pinId) { shown.push(<PinRing key={`${c.id}${p.id}`} c={c} pinId={p.id} board={board} kind="hot" />); continue; }
        shown.push(<PinRing key={`${c.id}${p.id}`} c={c} pinId={p.id} board={board} kind={pinMatch(sheetNow, wiring, { componentId: c.id, pinId: p.id })} />);
      }
    }
    const h = hoverPin && parts.find(c => c.id === hoverPin.componentId);
    if (h && partIsOnBoard(h, board) === onBoard && !power) shown.push(<PinRing key="hover" c={h} pinId={hoverPin!.pinId} board={board} kind="hot" />);
    return shown;
  };

  const onBoard = parts.filter(c => partIsOnBoard(c, board)), onMat = parts.filter(c => !partIsOnBoard(c, board));
  return (
    <group>
      {/* What you see */}
      {!inRocket && <Cradle board={board} height={deck} />}
      <FlipGroup angle={angle} y={height}>
        <Board board={board} />
        {onBoard.map(node)}
        {runs.filter(r => r.frame === 'board').map(wireNode)}
        {!inRocket && rings(true)}
        {(held || ghostPart) && !board.panel && <TubeGhost board={board} bad={heldBad} />}
        {ghostPart && onSled(ghostPart.bench!, board) && node(ghostPart)}
      </FlipGroup>
      {!inRocket && (
        <>
          {onMat.map(node)}
          {runs.filter(r => r.frame === 'world').map(wireNode)}
          {rings(false)}
          {ghostPart && !onSled(ghostPart.bench!, board) && node(ghostPart)}
          {wireStart && <LooseWire from={wireStart} to={tip} color={WIRE_IN_HAND(sheetNow, wiring!)} />}
        </>
      )}
      {/* What the pointer feels */}
      {!inRocket && (
        <group onPointerDown={onDown} onPointerUp={onUp} onPointerMove={onMove} onPointerLeave={onLeave} onPointerMissed={onClickMiss} onClick={e => { if (!pick(e as unknown as ThreeEvent<PointerEvent>).part && e.intersections[0]?.object.userData.ground && !useApp.getState().wiring) onClickMiss(); }}>
          <mesh visible={false} position={[0, -0.5, 0]} geometry={hitBox} scale={[MAT.w, 1, MAT.d]} userData={{ ground: true }} />
          <FlipGroup angle={angle} y={height}>
            <mesh visible={false} geometry={hitBox} scale={[board.length, board.thickness, board.width]} userData={{ ground: true }} />
            {onBoard.map(c => <HitPart key={c.id} c={c} board={board} />)}
            {!power && runs.filter(r => r.frame === 'board').map(r => <WireHit key={r.wire.id} run={r} />)}
          </FlipGroup>
          {onMat.map(c => <HitPart key={c.id} c={c} board={board} />)}
          {!power && runs.filter(r => r.frame === 'world').map(r => <WireHit key={r.wire.id} run={r} />)}
        </group>
      )}
    </group>
  );
}

const WIRE_IN_HAND = (sheet: CircuitSheet, from: PinRef) => {
  const role = wireRole(sheet, { id: '', netId: '', segments: [], pinA: from, pinB: from });
  return { power: '#d8352a', ground: '#23282b', sda: '#2f73c9', scl: '#e8b71d', tx: '#2f9e5f', rx: '#eef1f0', spi: '#8a56c2', pwm: '#f08a24', signal: '#7a9aa8' }[role];
};
