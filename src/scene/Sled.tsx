import { memo, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { SledSize } from '../electrical/layout';
import { Box, Cyl, M, damp, roundedBox, slab } from './kit';
import { plyEdgeTexture, plyTexture } from './textures';
import { useApp } from '../state/appStore';
import { schemeOf } from '../theme';

let plyMats: THREE.MeshStandardMaterial[] | null = null;
export const plywood = () => (plyMats ??= [
  new THREE.MeshStandardMaterial({ map: plyTexture(), roughness: 0.72 }),
  new THREE.MeshStandardMaterial({ map: plyEdgeTexture(), roughness: 0.8 }),
]);

/** The plywood plate, or the panel of a ground station. */
export const Board = memo(function Board({ board }: { board: SledSize }) {
  const { length: L, width: W, thickness: T } = board;
  const holes = useMemo<[number, number, number][]>(() => [[-L / 2 + 6, -W / 2 + 6, 1.6], [L / 2 - 6, -W / 2 + 6, 1.6], [-L / 2 + 6, W / 2 - 6, 1.6], [L / 2 - 6, W / 2 - 6, 1.6]], [L, W]);
  if (board.panel) {
    return (
      <group position={[0, T / 2, 0]}>
        <mesh receiveShadow castShadow position={[0, -T, 0]} geometry={slab(L, W, T, 7, holes)} material={M.dark} />
        {holes.map(([x, z]) => <Cyl key={`${x}${z}`} at={[x, -0.4, z]} r={2.6} h={1} mat={M.steel} />)}
        {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => <Cyl key={`${a}${b}`} at={[a * (L / 2 - 12), -T - 7, b * (W / 2 - 12)]} r={5} h={7} mat={M.black} />)}
      </group>
    );
  }
  return <mesh receiveShadow castShadow position={[0, -T / 2, 0]} geometry={slab(L, W, T, 4, holes)} material={plywood()} />;
});

/** Printed stands that hold the sled off the mat. */
export function Cradle({ board, height }: { board: SledSize; height: number }) {
  if (board.panel) return null;
  return (
    <group>
      {[-1, 1].map(s => (
        <group key={s} position={[s * (board.length / 2 - 5), 0, 0]}>
          <Box at={[0, 0, 0]} size={[15, 4, board.width * 0.78]} mat={M.orange} r={1.4} />
          {[-1, 1].map(k => (
            <group key={k}>
              <Box at={[0, 2, k * board.width * 0.33]} size={[7, height - 3.4, 5]} mat={M.orange} r={1.2} />
              <Box at={[0, height - 5, k * (board.width * 0.33 + 2.2)]} size={[7, 6.2, 2.2]} mat={M.orange} r={0.8} />
            </group>
          ))}
        </group>
      ))}
    </group>
  );
}

/** Turns its children over with the sled. Several copies can share one angle. */
export function useFlip(flipped: boolean) {
  const angle = useRef(flipped ? Math.PI : 0);
  const settled = useRef(true);
  useFrame(({ invalidate }, dt) => {
    settled.current = damp(angle, flipped ? Math.PI : 0, 7, dt, 0.002);
    if (!settled.current) invalidate();
  }, -1);
  return angle;
}

export function FlipGroup({ angle, y, children }: { angle: React.MutableRefObject<number>; y: number | React.MutableRefObject<number>; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!ref.current) return;
    ref.current.rotation.x = angle.current;
    ref.current.position.y = (typeof y === 'number' ? y : y.current) + Math.sin(angle.current) * 34;
  });
  return <group ref={ref}>{children}</group>;
}

const bracket = new THREE.MeshBasicMaterial({ color: '#f2541b', toneMapped: false });
const bracketBad = new THREE.MeshBasicMaterial({ color: '#d42a1c', toneMapped: false });
const inks = new Map<string, THREE.MeshBasicMaterial>();
const inked = (color: string) => { let m = inks.get(color); if (!m) { m = new THREE.MeshBasicMaterial({ color, toneMapped: false }); inks.set(color, m); } return m; };
/** Corner marks around a selected part. */
export function Corners({ w, d, y = 0.35, bad, thin, color }: { w: number; d: number; y?: number; bad?: boolean; thin?: boolean; color?: string }) {
  const pad = 2.2, X = w / 2 + pad, Z = d / 2 + pad, len = Math.min(5, w / 3, d / 3 + 1.4), t = thin ? 0.4 : 0.7;
  const mark = schemeOf(useApp(s => s.scheme)).mark, mat = bad ? bracketBad : color ? inked(color) : mark ? inked(mark) : bracket;
  return (
    <group position={[0, y, 0]}>
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => (
        <group key={`${a}${b}`}>
          <mesh material={mat} geometry={roundedBox(len, 0.4, t, 0.18)} position={[a * (X - len / 2), 0, b * Z]} />
          <mesh material={mat} geometry={roundedBox(t, 0.4, len, 0.18)} position={[a * X, 0, b * (Z - len / 2)]} />
        </group>
      ))}
    </group>
  );
}
