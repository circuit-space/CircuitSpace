import { useEffect, useMemo, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Project } from '../types';
import { CATALOG } from '../catalog';
import { bodyOf } from '../catalog/bodies';
import { boardOf } from '../rocket/config';
import { newProject } from '../projects/migrate';
import { TEMPLATES } from '../templates';
import { addPart } from '../validation/fixes';
import { AROUND } from '../components/FrontPage';
import { Egg } from './Eggs';
import { StillSled } from './StillSled';
import { PartModel } from './PartModel';
import { layouts, RocketModel } from './Rocket';
import { frame, Studio } from './Stage';

/**
 * Development only. Open /#shots while `npm run dev` is running to redraw the
 * pictures in public/shots after changing a part or a template.
 */
interface Job { name: string; w: number; h: number; node: React.ReactNode; box: [number, number, number, number]; dir: [number, number, number]; /** Seconds of animation to run first */ settle?: number; /** Straight down, with w and h in millimetres */ flat?: boolean; /** Pixels for each unit of w and h */ scale?: number; /** Smaller copies to save as well, by width */ also?: number[] }

/** The home page shows this one large, so it is drawn at 24 pixels to the millimetre. */
const SHOWPIECE = 'tpl-imu-telemetry';
/** Each picture is drawn in squares this size, at twice the final resolution, then scaled down. */
const TILE = 2048, OVER = 2;

function jobs(): Job[] {
  const off = { on: false, level: 0, closed: true }, out: Job[] = [];
  for (const d of CATALOG) {
    const f = bodyOf(d.id), aerial = f.bits?.some(b => b.t === 'ant') && d.id !== 'fw_gps', flag = f.kind === 'pullpin';
    out.push({ name: `part-${d.id}`, w: 208, h: 160, node: <PartModel id={d.id} live={off} />, box: [f.w * (flag ? 2.4 : d.id.startsWith('lipo') ? 1.3 : 1), f.d, 0, aerial ? f.h + 26 : flag ? 24 : f.h], dir: [-0.42, 0.95, 1] });
  }
  const sled = (name: string, p: Project) => { const b = boardOf(p); out.push({ name, w: 560, h: 320, node: <StillSled project={p} />, box: [b.length + 4, b.width + 4, -6, 14], dir: [-0.24, 1, 0.86] }); };
  for (const t of TEMPLATES) {
    const p = t.create(), b = boardOf(p), w = b.length + AROUND * 2, d = b.width + AROUND * 2;
    sled(`build-${t.id}`, p);
    if (t.id === SHOWPIECE) out.push({ name: `top-${t.id}`, w, h: d, flat: true, scale: 24, also: [1600, 2880], node: <StillSled project={p} />, box: [w, d, 0, 0], dir: [0, 1, 0] });
  }
  const small = (ids: string[], rules: 'sport' | 'arc2027') => ids.reduce((p, id) => addPart(p, id).project, newProject('', rules));
  sled('build-empty', small([], 'sport'));
  sled('build-first-light', small(['alkaline_9v', 'screw_switch', 'resistor', 'led_indicator'], 'sport'));
  sled('build-radio-link', small(['lipo_2s_300', 'screw_switch', 'buck_regulator', 'flight_computer', 'baro_altimeter', 'telemetry_radio'], 'sport'));
  out.push({ name: 'build-first-arc', w: 400, h: 300, node: <><group position={[-27, 28, 0]}><Egg color="#f3e4cd" mood="happy" /></group><group position={[27, 28, 0]}><Egg color="#d3a075" mood="happy" seed={0.6} /></group></>, box: [104, 40, 0, 58], dir: [0, 0.12, 1] });
  const hero = TEMPLATES.find(t => t.id === 'tpl-airbrake')!.create(), { spread } = layouts(hero.rocket);
  const from = spread.nose - hero.rocket.noseLengthMm / 2, to = spread.motor + 60;
  out.push({ name: 'hero', w: 1200, h: 560, settle: 3, node: <group position={[-(from + to) / 2, 0, 0]}><RocketModel r={hero.rocket} shell="open" mood="happy"><StillSled project={hero} /></RocketModel></group>, box: [to - from, 60, -40, 50], dir: [-1.02, 0.86, 1] });
  return out;
}

const save = (name: string, c: HTMLCanvasElement) => fetch(`/__shot?name=${name}`, { method: 'POST', body: c.toDataURL('image/webp', 0.92) });
function sized(from: HTMLCanvasElement, w: number) {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = w; c.height = Math.round((from.height * w) / from.width);
  g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, c.width, c.height);
  return c;
}

function Shoot({ job, onDone }: { job: Job; onDone: () => void }) {
  const { gl, scene, camera, advance } = useThree();
  useEffect(() => {
    let live = true;
    (async () => {
      await new Promise(r => setTimeout(r, 80));
      const [w, d, y0, y1] = job.box.map(n => n / 10), pts: THREE.Vector3[] = [];
      for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) for (const y of [y0, y1]) pts.push(new THREE.Vector3(x, y, z));
      const s = frame(pts, new THREE.Vector3(0, (y0 + y1) / 2, 0), new THREE.Vector3(...job.dir), job.w / job.h, 0.95, 0.93, 26), cam = camera as THREE.PerspectiveCamera;
      cam.fov = 26; cam.aspect = job.w / job.h; cam.position.copy(s.pos); cam.lookAt(s.target); cam.updateProjectionMatrix();
      // A long lens from far away, so everything stays the size it is
      if (job.flat) { cam.fov = 4; cam.up.set(0, 0, -1); cam.position.set(0, d / 2 / Math.tan((2 * Math.PI) / 180), 0); cam.lookAt(0, 0, 0); cam.up.set(0, 1, 0); cam.near = cam.position.y - 12; cam.far = cam.position.y + 4; cam.updateProjectionMatrix(); }
      else { cam.near = 1; cam.far = 500; cam.updateProjectionMatrix(); }
      if (job.settle) { const t0 = performance.now() / 1000; for (let t = 0; t < job.settle; t += 0.04) advance(t0 + t); }
      const out = document.createElement('canvas'), g = out.getContext('2d')!, k = job.scale ?? 3, step = TILE / OVER;
      out.width = Math.round(job.w * k); out.height = Math.round(job.h * k); g.imageSmoothingQuality = 'high';
      gl.setPixelRatio(1); gl.setSize(TILE, TILE, false);
      for (let y = 0; y < out.height; y += step) for (let x = 0; x < out.width; x += step) {
        cam.setViewOffset(out.width * OVER, out.height * OVER, x * OVER, y * OVER, TILE, TILE);
        gl.render(scene, cam);
        g.drawImage(gl.domElement, x, y, step, step);
      }
      cam.clearViewOffset();
      await save(job.name, out);
      for (const size of job.also ?? []) await save(`${job.name}-${size}`, sized(out, size));
      if (live) onDone();
    })();
    return () => { live = false; };
  }, [job]); // eslint-disable-line react-hooks/exhaustive-deps
  return <group scale={0.1}>{job.node}</group>;
}

export default function Shots() {
  // Add ?only=hero to the address to redraw a single picture
  const all = useMemo(() => { const only = new URLSearchParams(location.search).get('only'); return jobs().filter(j => !only || j.name.startsWith(only)); }, []), [i, setI] = useState(0);
  return (
    <div style={{ padding: 24 }}>
      <p>{i < all.length ? `Drawing ${all[i].name}, ${i + 1} of ${all.length}` : `Finished ${all.length} pictures`}</p>
      <Canvas shadows="soft" frameloop="never" dpr={1} gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true }} style={{ width: 560, height: 320 }} onCreated={({ gl }) => { gl.toneMapping = THREE.NeutralToneMapping; }}>
        <Studio night={false} reach={16} detail={8192} shade={0.5} />
        {i < all.length && <Shoot key={all[i].name} job={all[i]} onDone={() => setI(i + 1)} />}
      </Canvas>
    </div>
  );
}
