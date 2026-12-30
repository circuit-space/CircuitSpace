import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { damp, reducedMotion } from './kit';

/** The ARC payload. Two eggs with opinions about your wiring. */
export type Mood = 'calm' | 'happy' | 'worried' | 'thrilled' | 'asleep';

const D = 42, L = 56;

const eggShape = (() => {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 48; i++) {
    const t = (i / 48) * Math.PI;
    pts.push(new THREE.Vector2(Math.max(0.001, (D / 2) * Math.sin(t) * (1 + 0.14 * Math.cos(t))), (-Math.cos(t) * L) / 2));
  }
  return new THREE.LatheGeometry(pts, 56);
})();
/** Shell radius at a height above the egg's middle. */
const radiusAt = (y: number) => { const c = THREE.MathUtils.clamp((-2 * y) / L, -1, 1); return (D / 2) * Math.sqrt(1 - c * c) * (1 + 0.14 * c); };

const ink = new THREE.MeshStandardMaterial({ color: '#1f1a17', roughness: 0.35 });
const glint = new THREE.MeshBasicMaterial({ color: '#ffffff' });
const blush = new THREE.MeshStandardMaterial({ color: '#ee9b80', roughness: 0.9, transparent: true, opacity: 0.5 });

/** Bend a line drawn on a flat face onto the shell. */
function onShell(points: [number, number][], r: number) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, Math.sqrt(Math.max(0, radiusAt(y) ** 2 - x * x)) + 0.05)));
  return new THREE.TubeGeometry(curve, 24, r, 8);
}
const mouths: Record<Mood, THREE.BufferGeometry> = {
  calm: onShell([[-2.6, -5.6], [0, -6.3], [2.6, -5.6]], 0.42),
  happy: onShell([[-4, -4.6], [-2, -6.8], [0, -7.5], [2, -6.8], [4, -4.6]], 0.46),
  worried: onShell([[-3.6, -7.2], [-1.8, -5.9], [0, -6.6], [1.8, -5.7], [3.6, -7]], 0.42),
  thrilled: onShell([[-3.2, -5], [-2.8, -7.6], [0, -9], [2.8, -7.6], [3.2, -5], [0, -4.6], [-3.2, -5]], 0.5),
  asleep: onShell([[-1.4, -5.9], [0, -6.2], [1.4, -5.9]], 0.4),
};
const lid = onShell([[-2.1, 0], [0, -0.7], [2.1, 0]].map(([x, y]) => [x, y + 2]) as [number, number][], 0.36);

export function Egg({ color, mood, gaze, seed = 0, hop }: {
  color: string; mood: Mood; gaze?: React.MutableRefObject<{ x: number; y: number }>; seed?: number; hop?: React.MutableRefObject<number>;
}) {
  const body = useRef<THREE.Group>(null), face = useRef<THREE.Group>(null);
  const eyes = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)];
  const brows = useRef<THREE.Group>(null);
  const yaw = useRef(0), pitch = useRef(0), open = useRef(1), jump = useRef(0), brow = useRef(mood === 'worried' ? 1 : 0);
  const still = useMemo(reducedMotion, []);
  const shell = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 0.62 }), [color]);
  const nextBlink = useRef(2 + seed * 3);

  useFrame(({ clock, invalidate }, dt) => {
    const t = clock.elapsedTime;
    let busy = false;
    const g = gaze?.current;
    busy = !damp(yaw, g ? g.x * 0.62 : 0, 6, dt) || busy;
    busy = !damp(pitch, g ? g.y * 0.24 : 0, 6, dt) || busy;
    if (t > nextBlink.current) { open.current = 0.08; nextBlink.current = t + 2.6 + ((seed * 7 + t) % 3.4); }
    busy = !damp(open, mood === 'asleep' ? 0 : mood === 'thrilled' ? 1.16 : 1, 16, dt) || busy;
    busy = !damp(brow, mood === 'worried' ? 1 : 0, 9, dt) || busy;
    if (hop && hop.current > 0) { jump.current = hop.current; hop.current = 0; }
    busy = !damp(jump, 0, 5, dt, 0.01) || busy;
    if (body.current) {
      const shiver = mood === 'worried' && !still ? Math.sin(t * 26 + seed * 9) * 0.004 : 0;
      body.current.rotation.set(0, yaw.current * 0.5, shiver);
      body.current.position.y = still ? 0 : Math.abs(Math.sin(jump.current * Math.PI * 2)) * 16 * jump.current;
    }
    if (face.current) face.current.rotation.set(-pitch.current * 0.5, yaw.current * 0.62, 0);
    for (const e of eyes) e.current?.scale.set(1, Math.max(0.04, open.current), 1);
    if (brows.current) { brows.current.visible = brow.current > 0.02; brows.current.position.y = (1 - brow.current) * -1.2; }
    if (busy) invalidate();
  });

  const eye = (x: number) => new THREE.Vector3(x, 2, Math.sqrt(radiusAt(2) ** 2 - x * x));
  return (
    <group ref={body}>
      <mesh castShadow receiveShadow geometry={eggShape} material={shell} />
      <group ref={face}>
        {[-6.2, 6.2].map((x, i) => {
          const p = eye(x);
          return (
            <group key={x} position={p} rotation={[0, Math.asin(x / radiusAt(2)), 0]}>
              {mood === 'asleep' ? null : (
                <group ref={eyes[i]}>
                  <mesh scale={[1, 1.22, 0.42]} material={ink}><sphereGeometry args={[2.1, 24, 18]} /></mesh>
                  <mesh position={[0.7, 0.95, 0.86]} material={glint}><sphereGeometry args={[0.56, 12, 10]} /></mesh>
                </group>
              )}
            </group>
          );
        })}
        {mood === 'asleep' && [-6.2, 6.2].map(x => <mesh key={x} geometry={lid} material={ink} rotation={[0, Math.asin(x / radiusAt(2)), 0]} />)}
        {[-10, 10].map(x => {
          const y = -3.4, z = Math.sqrt(radiusAt(y) ** 2 - x * x);
          return <mesh key={x} position={[x, y, z + 0.02]} rotation={[0.1, Math.asin(x / radiusAt(y)), 0]} scale={[1, 0.62, 1]} material={blush}><circleGeometry args={[2.3, 24]} /></mesh>;
        })}
        <mesh geometry={mouths[mood]} material={ink} />
        <group ref={brows} visible={mood === 'worried'}>
          {[-1, 1].map(s => {
            const p = eye(s * 6.4);
            return <mesh key={s} position={[p.x, 6.8, Math.sqrt(radiusAt(6.8) ** 2 - p.x ** 2) + 0.2]} rotation={[0, Math.asin((s * 6.4) / D) * 1.6, Math.PI / 2 - s * 0.4]} material={ink}><capsuleGeometry args={[0.42, 3.2, 4, 10]} /></mesh>;
          }).map((m, i) => <group key={i}>{m}</group>)}
        </group>
      </group>
    </group>
  );
}

export const EGG = { D, L };
export const EGG_COLORS = ['#f3e4cd', '#d3a075'] as const;
