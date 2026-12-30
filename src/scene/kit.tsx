import { useMemo } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { seg } from './detail';

/** Shared materials and small building blocks. Lengths are in millimetres. */

const std = (color: string, roughness: number, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

export const M = {
  black: std('#1c1f21', 0.55),
  chip: std('#17191b', 0.42),
  dark: std('#2b3033', 0.6),
  white: std('#f1f2ee', 0.5),
  nylon: std('#e9e6db', 0.55),
  gold: std('#d8ae54', 0.28, 0.95),
  steel: std('#c4c9cb', 0.26, 0.95),
  dull: std('#9ba2a5', 0.45, 0.85),
  tin: std('#d4d8d8', 0.36, 0.9),
  brass: std('#c9a24c', 0.3, 0.9),
  copper: std('#c07a48', 0.35, 0.9),
  red: std('#cf3124', 0.5),
  blue: std('#2b62b5', 0.5),
  green: std('#2c8a56', 0.5),
  orange: std('#f2541b', 0.52),
  rubber: std('#b98b5c', 0.85),
  ceramic: std('#e8e2d2', 0.6),
  glass: std('#dfeef0', 0.08, 0, { transparent: true, opacity: 0.35 }),
  foam: std('#39413f', 0.95),
};

const boxes = new Map<string, THREE.BufferGeometry>();
export function roundedBox(w: number, h: number, d: number, r = 0.5) {
  const key = `${w}|${h}|${d}|${r}`;
  let g = boxes.get(key);
  if (!g) {
    g = new RoundedBoxGeometry(w, h, d, seg(3), Math.min(r, w / 2.02, h / 2.02, d / 2.02));
    // Lay the label flat across the top, however finely the corners are rounded
    const uv = g.attributes.uv as THREE.BufferAttribute, pos = g.attributes.position as THREE.BufferAttribute, side = uv.count / 6;
    for (let i = side * 2; i < side * 3; i++) uv.setXY(i, pos.getX(i) / w + 0.5, 0.5 - pos.getZ(i) / d);
    boxes.set(key, g);
  }
  return g;
}

type V3 = [number, number, number];
type Mat = THREE.Material | THREE.Material[];

/** A box standing on y. */
export function Box({ at, size, mat, r, rot }: { at: V3; size: V3; mat: Mat; r?: number; rot?: V3 }) {
  return <mesh castShadow receiveShadow position={[at[0], at[1] + size[1] / 2, at[2]]} rotation={rot} geometry={roundedBox(size[0], size[1], size[2], r)} material={mat} />;
}

/** A cylinder. Axis y stands on `at`; axes x and z are centred on it. */
export function Cyl({ at, r, h, mat, axis = 'y', r2, seg: sides = 28 }: { at: V3; r: number; h: number; mat: Mat; axis?: 'x' | 'y' | 'z'; r2?: number; seg?: number }) {
  return (
    <mesh castShadow receiveShadow material={mat}
      position={axis === 'y' ? [at[0], at[1] + h / 2, at[2]] : at}
      rotation={axis === 'x' ? [0, 0, -Math.PI / 2] : axis === 'z' ? [Math.PI / 2, 0, 0] : undefined}>
      <cylinderGeometry args={[r2 ?? r, r, h, seg(sides)]} />
    </mesh>
  );
}

const wireMats = new Map<string, THREE.MeshStandardMaterial>();
export function wireMaterial(color: string) {
  let m = wireMats.get(color);
  if (!m) { m = std(color, 0.48); wireMats.set(color, m); }
  return m;
}

/** A flexible lead through a few points. */
export function Lead({ points, color, r = 0.62, mat }: { points: V3[]; color?: string; r?: number; mat?: THREE.Material }) {
  const key = points.flat().join();
  const geo = useMemo(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), false, 'centripetal'), seg(points.length * 8), r, seg(8)), [key, r]); // eslint-disable-line react-hooks/exhaustive-deps
  return <mesh castShadow geometry={geo} material={mat ?? wireMaterial(color ?? '#1c1f21')} />;
}

const slabs = new Map<string, THREE.BufferGeometry>();
/** A flat plate with rounded corners. Its faces and its edge take separate materials. */
export function slab(w: number, d: number, h: number, r: number, holes: [number, number, number][] = []) {
  const key = `${w}|${d}|${h}|${r}|${holes.join()}`;
  const hit = slabs.get(key);
  if (hit) return hit;
  const s = new THREE.Shape();
  const x = w / 2, y = d / 2;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
  for (const [hx, hy, hr] of holes) { const p = new THREE.Path(); p.absarc(hx, hy, hr, 0, Math.PI * 2, true); s.holes.push(p); }
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: seg(10) });
  // Map the face texture across the whole plate
  const uv = g.attributes.uv as THREE.BufferAttribute, pos = g.attributes.position as THREE.BufferAttribute, n = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    if (Math.abs(n.getZ(i)) > 0.5) uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / d + 0.5);
    else uv.setXY(i, (pos.getX(i) + pos.getY(i)) / 40, pos.getZ(i) / h);
  }
  g.rotateX(-Math.PI / 2);
  g.computeVertexNormals();
  slabs.set(key, g);
  return g;
}

/** Move a number toward a target at the same speed on any display. True once it arrives. */
export function damp(ref: { current: number }, to: number, speed: number, dt: number, eps = 0.0005): boolean {
  ref.current = THREE.MathUtils.damp(ref.current, to, speed, Math.min(dt, 0.05));
  if (Math.abs(ref.current - to) < eps) { ref.current = to; return true; }
  return false;
}

export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
