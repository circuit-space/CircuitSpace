import { useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

type Dpr = number | [number, number];

/** How many pixels a home page scene draws. Pass `dpr` to the canvas and `setDpr` to `Steady`. */
export const useSharpness = () => useState<Dpr>([1, 2]);

/**
 * Keeps a home page scene at full sharpness, and only draws fewer pixels when a
 * computer is slow for several seconds in a row. Some browsers cap the frame rate
 * to save power. Fewer pixels would not help there, so full sharpness comes back.
 */
export function Steady({ setDpr, least = 1 }: { setDpr: (d: Dpr) => void; least?: number }) {
  const { gl, scene, camera } = useThree(), frames = useRef<number[]>([]), slow = useRef(0), since = useRef(0), before = useRef(0), full = useRef(0), settled = useRef(false);
  // Prepare every material and picture up front, so nothing stutters when it first appears
  useEffect(() => {
    let live = true;
    const t = window.setTimeout(() => {
      void gl.compileAsync(scene, camera).then(() => {
        if (!live) return;
        const seen = new Set<THREE.Texture>();
        scene.traverse(o => { const m = (o as THREE.Mesh).material; for (const x of Array.isArray(m) ? m : m ? [m] : []) for (const v of Object.values(x)) if (v instanceof THREE.CanvasTexture && !seen.has(v)) { seen.add(v); gl.initTexture(v); } });
      }).catch(() => {});
    }, 60);
    return () => { live = false; window.clearTimeout(t); };
  }, [gl, scene, camera]);
  useFrame((_, dt) => {
    if (settled.current) return;
    since.current += dt;
    // Loading and returning to the tab are not a fair test
    if (since.current < 2.5 || dt > 0.25) return;
    frames.current.push(dt);
    if (frames.current.length < 60) return;
    const middle = frames.current.sort((a, b) => a - b)[30], now = gl.getPixelRatio();
    frames.current = [];
    if (before.current) {
      const helped = middle < before.current * 0.88;
      before.current = 0;
      if (!helped) { settled.current = true; setDpr(full.current); return; }
    }
    slow.current = middle > 1 / 40 ? slow.current + 1 : 0;
    if (slow.current < 2) return;
    if (now <= least) { settled.current = true; return; }
    full.current ||= now; before.current = middle; slow.current = 0; since.current = 1.5;
    setDpr(Math.max(least, now * 0.75));
  });
  return null;
}
