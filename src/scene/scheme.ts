import { useLayoutEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useApp } from '../state/appStore';
import { schemeOf } from '../theme';
import { matTexture } from './textures';

/** Everything in 3D that takes its color from the scheme. */
export const paint = new THREE.MeshPhysicalMaterial({ color: '#f2541b', roughness: 0.34, clearcoat: 0.55, clearcoatRoughness: 0.25 });
export const nylon = new THREE.MeshStandardMaterial({ color: '#f2541b', roughness: 0.7 });
export const matEdge = new THREE.MeshStandardMaterial({ color: '#10443a', roughness: 0.9 });
let top: THREE.MeshStandardMaterial | null = null;
export const matTop = () => (top ??= new THREE.MeshStandardMaterial({ roughness: 0.86 }));

export function useScheme() {
  const s = schemeOf(useApp(a => a.scheme)), invalidate = useThree(t => t.invalidate);
  useLayoutEffect(() => {
    paint.color.set(s.paint); nylon.color.set(s.paint); matEdge.color.set(s.edge);
    const m = matTop(); m.map = matTexture(s.mat); m.needsUpdate = true;
    invalidate();
  }, [s, invalidate]);
  return s;
}
