import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { WIRE_COLORS } from '../electrical/autowire';
import type { Run } from '../electrical/harness';
import { M, reducedMotion, wireMaterial } from './kit';
import { pulseTexture } from './textures';
import { seg } from './detail';

const curveOf = (run: Run) => new THREE.CatmullRomCurve3(run.points.map(p => new THREE.Vector3(...p)), false, 'centripetal');

const lit = new THREE.MeshStandardMaterial({ color: '#f2541b', roughness: 0.4, emissive: '#f2541b', emissiveIntensity: 0.35 });
const ferrule = new THREE.CylinderGeometry(0.98, 0.82, 1.5, seg(12));

/** One insulated wire with a tinned end at each pin. */
export const WireMesh = memo(function WireMesh({ run, active, flow, wait }: { run: Run; active: boolean; flow: 0 | 1 | -1; /** Seconds before a new wire draws itself. Left out for wires that are already there */ wait?: number }) {
  const r = run.role === 'signal' || run.role === 'sda' || run.role === 'scl' ? 0.62 : 0.74;
  const { tube, ends, len } = useMemo(() => {
    const c = curveOf(run);
    const at = (t: number) => ({ p: c.getPointAt(t), q: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.getTangentAt(t).multiplyScalar(t ? -1 : 1)) });
    return { tube: new THREE.TubeGeometry(c, seg(60), r, seg(9)), ends: [at(0), at(1)], len: c.getLength() };
  }, [run, r]);
  useEffect(() => () => tube.dispose(), [tube]);
  const age = useRef(wait === undefined || reducedMotion() ? Infinity : -wait), far = useRef<THREE.Mesh>(null), near = useRef<THREE.Mesh>(null), body = useRef<THREE.Mesh>(null);
  useFrame(({ invalidate }, dt) => {
    if (age.current === Infinity) return;
    age.current += Math.min(dt, 0.05);
    const k = THREE.MathUtils.clamp(age.current / (0.2 + len / 420), 0, 1), e = k * k * (3 - 2 * k), done = k === 1;
    tube.setDrawRange(0, done ? Infinity : Math.floor(e * seg(60)) * seg(9) * 6);
    for (const m of [body.current, near.current]) if (m) m.visible = e > 0;
    if (far.current) far.current.visible = done;
    if (done) age.current = Infinity;
    invalidate();
  });
  return (
    <group>
      <mesh ref={body} castShadow geometry={tube} material={active ? lit : wireMaterial(WIRE_COLORS[run.role])} />
      {ends.map((e, i) => <mesh key={i} ref={i ? far : near} geometry={ferrule} material={M.tin} position={e.p} quaternion={e.q} />)}
      {flow !== 0 && <Pulse run={run} r={r} len={len} dir={flow} />}
    </group>
  );
});

/** A wire that draws itself from one pin to the other. `wanted` is read every frame. */
export function GrowWire({ run, wanted, flow, start = 0 }: { run: Run; wanted: () => boolean; flow: 0 | 1 | -1; start?: number }) {
  const r = run.role === 'signal' || run.role === 'sda' || run.role === 'scl' ? 0.62 : 0.74, n = 56;
  const made = useMemo(() => {
    const c = curveOf(run), up = new THREE.Vector3(0, 1, 0), radial = seg(9);
    return { c, up, radial, len: c.getLength(), tube: new THREE.TubeGeometry(c, n, r, radial) };
  }, [run, r]);
  useEffect(() => () => made.tube.dispose(), [made]);
  const k = useRef(start), body = useRef<THREE.Mesh>(null), head = useRef<THREE.Mesh>(null), foot = useRef<THREE.Mesh>(null), [whole, setWhole] = useState(start === 1);
  const put = (m: THREE.Mesh | null, t: number, dir: number) => { if (m) { made.c.getPointAt(t, m.position); m.quaternion.setFromUnitVectors(made.up, made.c.getTangentAt(t).multiplyScalar(dir)); } };
  useEffect(() => { put(foot.current, 0, 1); put(head.current, k.current, -1); }, [made]); // eslint-disable-line react-hooks/exhaustive-deps
  useFrame((_, dt) => {
    const to = wanted() ? 1 : 0;
    if (k.current !== to || !body.current?.visible === !!to) {
      // Long wires take a little longer, but never much
      const rate = (to ? 1 : -2.2) * Math.min(dt, 0.05) * (1 / (0.28 + made.len / 260));
      k.current = reducedMotion() ? to : THREE.MathUtils.clamp(k.current + rate, 0, 1);
      const e = k.current * k.current * (3 - 2 * k.current), rings = Math.round(e * n);
      made.tube.setDrawRange(0, rings * made.radial * 6);
      for (const m of [body.current, head.current, foot.current]) if (m) m.visible = rings > 0;
      put(head.current, rings / n, -1);
      if ((k.current === 1) !== whole) setWhole(k.current === 1);
    }
  });
  return (
    <group>
      <mesh ref={body} castShadow geometry={made.tube} material={wireMaterial(WIRE_COLORS[run.role])} visible={start === 1} />
      <mesh ref={foot} geometry={ferrule} material={M.tin} visible={start === 1} /><mesh ref={head} geometry={ferrule} material={M.tin} visible={start === 1} />
      {flow !== 0 && whole && <Pulse run={run} r={r} len={made.len} dir={flow} />}
    </group>
  );
}

function Pulse({ run, r, len, dir }: { run: Run; r: number; len: number; dir: 1 | -1 }) {
  const geo = useMemo(() => new THREE.TubeGeometry(curveOf(run), 44, r + 0.14, 8), [run, r]);
  const mat = useMemo(() => {
    const map = pulseTexture().clone();
    map.needsUpdate = true;
    map.repeat.set((Math.max(1, Math.round(len / 34))) * dir, 1);
    return new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false });
  }, [len, dir]);
  useEffect(() => () => { geo.dispose(); mat.map?.dispose(); mat.dispose(); }, [geo, mat]);
  useFrame(({ invalidate }, dt) => { mat.map!.offset.x -= dt * 0.9; invalidate(); });
  return <mesh geometry={geo} material={mat} />;
}

/** Wider invisible tubes that catch the pointer. */
export function WireHit({ run }: { run: Run }) {
  const geo = useMemo(() => new THREE.TubeGeometry(curveOf(run), 14, 1.9, 5), [run]);
  useEffect(() => () => geo.dispose(), [geo]);
  return <mesh visible={false} geometry={geo} userData={{ wire: run.wire.id }} />;
}

/** The wire being drawn, from a pin to the pointer. */
export function LooseWire({ from, to, color }: { from: THREE.Vector3; to: React.MutableRefObject<THREE.Vector3>; color: string }) {
  const mesh = useRef<THREE.Mesh>(null);
  useFrame(({ invalidate }) => {
    if (!mesh.current) return;
    const a = from, b = to.current, h = 8 + Math.min(26, a.distanceTo(b) * 0.35);
    const c = new THREE.CubicBezierCurve3(a, a.clone().setY(a.y + h), b.clone().setY(b.y + h), b);
    mesh.current.geometry.dispose();
    mesh.current.geometry = new THREE.TubeGeometry(c, 30, 0.8, 8);
    invalidate();
  });
  return <mesh ref={mesh} material={wireMaterial(color)} castShadow />;
}
