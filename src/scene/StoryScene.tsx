import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Project } from '../types';
import { boardOf } from '../rocket/config';
import { boardHeight } from '../electrical/harness';
import { useApp } from '../state/appStore';
import { Steady, useSharpness } from './Steady';
import { place, useStory } from '../state/storyStore';
import { schemeOf } from '../theme';
import { BenchEggs } from './Bench';
import { flameMat } from './Flight';
import { Callouts, layouts, RocketModel } from './Rocket';
import { Cradle } from './Sled';
import { frame, Studio, useGaze } from './Stage';
import { LiveSled } from './LiveSled';
import { damp, reducedMotion } from './kit';
import { useScheme } from './scheme';
import { matTile } from './textures';

/** Centimetres. `az` turns around the sled and `pol` tips down from straight above, in degrees. */
interface Shot { x: number; y: number; z: number; az: number; pol: number; dist: number; fov: number; /** Where on the screen the subject sits, from the middle */ sx: number; sy: number }
const KEYS = ['x', 'y', 'z', 'az', 'pol', 'dist', 'fov', 'sx', 'sy'] as const;
const lerp = THREE.MathUtils.lerp, clamp01 = (v: number) => THREE.MathUtils.clamp(v, 0, 1), smooth = (v: number) => { const t = clamp01(v); return t * t * (3 - 2 * t); };

/** A camera that shows `w` by `h` centimetres around a point, in the part of the screen the words leave free. */
function shot(aspect: number, narrow: boolean, s: { x?: number; y: number; z?: number; az: number; pol: number; w: number; h: number; fov?: number }): Shot {
  const fov = s.fov ?? 28, free = narrow ? { x: 0.92, y: 0.4 } : { x: 0.55, y: 0.78 }, tan = 2 * Math.tan((fov * Math.PI) / 360);
  return { x: s.x ?? 0, y: s.y, z: s.z ?? 0, az: s.az, pol: s.pol, dist: Math.max(s.h / tan / free.y, s.w / tan / aspect / free.x), fov, sx: narrow ? 0 : 0.2, sy: narrow ? 0.2 : 0 };
}

function useShots(project: Project): Shot[] {
  const { size } = useThree();
  return useMemo(() => {
    const aspect = size.width / size.height, narrow = size.width < 860, r = project.rocket, { spread, closed } = layouts(r), deck = boardHeight(boardOf(project)) / 10;
    const axisCm = 9.5;
    // The whole rocket, laid out and pointing at the visitor, beside the headline
    const x0 = (spread.nose - r.noseLengthMm / 2) / 10, x1 = (spread.motor + 60) / 10, target = new THREE.Vector3((x0 + x1) / 2, 0, 0);
    const f = frame([x0, x1].flatMap(x => [new THREE.Vector3(x, -4, 0), new THREE.Vector3(x, 5, 0)]), target, narrow ? new THREE.Vector3(-1.5, 0.95, 1) : new THREE.Vector3(-1.75, 1.5, 0.72), aspect, 1, 0.96, 26);
    const d = f.pos.clone().sub(f.target), dist = d.length();
    const hero: Shot = { x: f.target.x, y: f.target.y + axisCm, z: f.target.z, az: THREE.MathUtils.radToDeg(Math.atan2(d.x, d.z)), pol: THREE.MathUtils.radToDeg(Math.acos(d.y / dist)), dist: dist * (narrow ? 1 : 0.9), fov: 26, sx: narrow ? 0.01 : 0.205, sy: narrow ? -0.27 : 0.02 };
    const of = (s: Parameters<typeof shot>[2]) => shot(aspect, narrow, s), n0 = (closed.nose - r.noseLengthMm / 2) / 10, n1 = (closed.motor + 50) / 10;
    return [
      hero,
      of({ y: deck + 2.2, z: -0.6, az: -22, pol: 51, w: 17.6, h: 13 }),
      of({ x: 0.2, y: deck + 1.9, z: -1.4, az: 18, pol: 50, w: 18.6, h: 13 }),
      of({ y: deck + 0.4, az: -40, pol: 64, w: 15.4, h: 9, fov: 24 }),
      of({ x: (n0 + n1) / 2, y: 9.5, az: -13, pol: 62, w: n1 - n0 + 4, h: 24, fov: 24 }),
    ];
  }, [size.width, size.height, project]);
}

/** The cutting mat, running past every edge of the screen. */
function EndlessMat() {
  const s = schemeOf(useApp(a => a.scheme)), scene = useThree(t => t.scene);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.88 }), []);
  useEffect(() => { mat.map = matTile(s.mat); mat.needsUpdate = true; const c = new THREE.Color(s.mat).multiplyScalar(0.8); scene.background = c; scene.fog = new THREE.Fog(c, 150, 420); return () => { scene.background = null; scene.fog = null; }; }, [s, mat, scene]);
  return <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={mat}><planeGeometry args={[6000, 6000]} /></mesh>;
}

function Scene({ project, grams, night }: { project: Project; grams: number; night: boolean }) {
  useScheme();
  const beat = useStory(s => s.beat), gaze = useGaze(), shots = useShots(project), r = project.rocket;
  const { camera, scene, size } = useThree(), board = boardOf(project), deck = boardHeight(board), axis = 95;
  const still = useMemo(reducedMotion, []);
  const pull = useRef(still ? 1 : 0), height = useRef(axis), enter = useRef(still ? 0 : 1), eggs = useRef(0), dim = useRef(0), roll = useRef(0), age = useRef(0), at = useRef(place.at), out = useRef(0), drift = useRef({ x: 0, y: 0 });
  const rig = useRef<THREE.Group>(null), rocket = useRef<THREE.Group>(null), stand = useRef<THREE.Group>(null), pair = useRef<THREE.Group>(null), flame = useRef<THREE.Mesh>(null), glow = useRef<THREE.PointLight>(null), lamp = useRef<THREE.PointLight>(null), sun = useRef<THREE.DirectionalLight>(null), rim = useRef<THREE.DirectionalLight>(null);
  const now = useRef<Shot | null>(null), [shell, setShell] = useState<'open' | 'xray'>('open'), [closed, setClosed] = useState(false), [awake, setAwake] = useState(still);
  const tail = useMemo(() => layouts(r).closed.lower + r.lowerLengthMm / 2, [r]);

  useFrame(({ clock }, frameTime) => {
    const dt = Math.min(frameTime, 0.05), t = clock.elapsedTime; age.current += dt;
    if (still) { at.current = Math.round(place.at); out.current = 0; } else { damp(at, place.at, 7, dt, 0.0004); damp(out, place.out, 8, dt, 0.0004); }
    const a = at.current, i = Math.min(shots.length - 1, Math.floor(a)), j = Math.min(shots.length - 1, i + 1), e = a - i, go = (ref: { current: number }, to: number, speed: number) => { if (still) ref.current = to; else damp(ref, to, speed, dt); };

    // The rocket arrives closed, then opens. Later its pieces leave, and come back to close around the sled
    if (!awake && age.current > 1.5) setAwake(true);
    go(enter, age.current > 0.1 ? 0 : 1, 2.6);
    const wantPull = a < 0.08 ? (age.current > 0.95 || still ? 1 : 0) : a < 3.35 ? 3.1 : 1 - smooth((a - 3.35) / 0.5 + (place.q[4] ?? 0) * 2.2 - 0.25);
    go(pull, a > 0.08 && a < 3.35 ? lerp(1, 3.1, smooth(a / 0.75)) : wantPull, a < 0.08 ? 3.6 : 6);
    const gone = pull.current > 2.9; rocket.current!.visible = !gone;
    const wantShell = a > 2 ? 'xray' : 'open'; if (gone && shell !== wantShell) setShell(wantShell);
    const shut = pull.current < 0.02 && a > 3.5 && place.out < 0.02; if (shut !== closed) setClosed(shut);

    const flying = a > 3.3 || a < 0.3; go(height, flying ? axis : deck, 5);
    go(eggs, a > 0.72 && a < 3.2 ? 1 : 0, 7); pair.current!.scale.setScalar(Math.max(0.001, eggs.current)); pair.current!.visible = eggs.current > 0.01;
    stand.current!.position.y = (flying ? -1 : 0) * 0 + Math.min(0, deck - height.current) - (height.current > deck + 1 ? 40 : 0); stand.current!.visible = height.current < deck + 40;

    // Liftoff, driven by the page sliding over the scene
    const lift = out.current, tilt = smooth(lift / 0.42), rise = Math.max(0, lift - 0.3), bob = still ? 0 : (height.current - deck) / (axis - deck);
    go(roll, lift > 0.02 ? Math.PI : 0, 6);
    rig.current!.position.set(enter.current * 900, height.current + Math.sin(t * 0.9) * 2.4 * bob + tilt * 330 + rise * rise * 4200, 0);
    rig.current!.rotation.set((bob ? Math.sin(t * 0.55) * 0.05 * bob : 0) + roll.current, 0, -tilt * (Math.PI / 2));
    const lit = lift > 0.26; flame.current!.visible = lit; flameMat.uniforms.uT.value = t; if (lit) flame.current!.scale.set(1, 1 + Math.sin(t * 60) * 0.12, 1);
    glow.current!.intensity = lit ? 900 : 0;

    // Lights go down when the circuit is switched on
    go(dim, beat === 'power' ? 1 : 0, 4.5);
    const day = 1 - dim.current; lamp.current!.intensity = dim.current * 260;
    if (sun.current) {
      sun.current.intensity = (night ? 2.15 : 2.3) * (0.1 + 0.9 * day);
      const reach = lerp(26, 118, smooth(Math.max(1 - a / 0.8, (a - 3) / 0.8))), cam = sun.current.shadow.camera;
      if (Math.abs(cam.right - reach) > 0.5) { cam.left = cam.bottom = -reach; cam.right = cam.top = reach; cam.updateProjectionMatrix(); }
    }
    if (rim.current) rim.current.intensity = 0.55 * (0.5 + 0.5 * day);
    scene.environmentIntensity = (night ? 0.47 : 0.5) * (0.22 + 0.78 * day);
    if (scene.background instanceof THREE.Color && scene.fog) scene.backgroundIntensity = 0.3 + 0.7 * day;

    // Camera
    const A = shots[i], B = shots[j], k = still ? 1 : 1 - Math.exp(-dt * 9), s = (now.current ??= { ...A });
    for (const key of KEYS) { const to = key === 'dist' ? Math.exp(lerp(Math.log(A.dist), Math.log(B.dist), e)) : lerp(A[key], B[key], e); s[key] = lerp(s[key], to, k); }
    const d = drift.current; d.x = lerp(d.x, still ? 0 : gaze.current.x, 1 - Math.exp(-dt * 3)); d.y = lerp(d.y, still ? 0 : gaze.current.y, 1 - Math.exp(-dt * 3));
    const az = THREE.MathUtils.degToRad(s.az + d.x * 3.4 + (still ? 0 : Math.sin(t * 0.22) * 1.6)), pol = THREE.MathUtils.degToRad(s.pol - d.y * 2), cam = camera as THREE.PerspectiveCamera;
    cam.position.set(s.x + Math.sin(az) * Math.sin(pol) * s.dist, s.y + Math.cos(pol) * s.dist, s.z + Math.cos(az) * Math.sin(pol) * s.dist);
    cam.lookAt(s.x, s.y, s.z);
    if (scene.fog instanceof THREE.Fog) { scene.fog.near = s.dist * 1.5; scene.fog.far = s.dist * 4.2; }
    if (Math.abs(cam.fov - s.fov) > 0.01) cam.fov = s.fov;
    cam.setViewOffset(size.width, size.height, -size.width * s.sx, size.height * s.sy, size.width, size.height);
    if (!useStory.getState().drawn && age.current > 0.02) useStory.setState({ drawn: true });
  }, -2);

  const calmly = still, q = () => place.q[1] ?? 0;
  const part = (i: number, n: number) => { const a = at.current; return a < 0.26 + i * 0.012 || a > 1.5 || (a > 0.5 && (calmly || q() > 0.16 + (i / n) * 0.34)); };
  const mending = useStory(s => s.mended);
  const wire = (i: number, n: number, imu: boolean) => { const a = at.current; if (imu && beat === 'broken' && !mending) return false; return a < 0.16 || a > 1.5 || (a > 0.5 && (calmly || q() > 0.44 + (i / n) * 0.3)); };
  const imu = useMemo(() => project.sheets[0].components.find(c => c.definitionId === 'imu_6dof')?.id, [project]);
  const hurt = beat === 'broken' && !mending;
  const mood = hurt ? 'worried' : beat === 'power' || beat === 'launch' || beat === 'fixed' || beat === 'broken' ? 'thrilled' : 'happy';
  return (
    <>
      <EndlessMat />
      <group scale={0.1}>
        <group ref={stand}><Cradle board={board} height={deck} /></group>
        <group ref={pair}><BenchEggs gaze={gaze} mood={mood} /></group>
        <group ref={rig} position={[still ? 0 : 900, axis, 0]}>
          <LiveSled project={project} part={part} wire={(i, n, run) => wire(i, n, run.from.componentId === imu || run.to.componentId === imu)} power={beat === 'power' || beat === 'fit' || beat === 'launch' || (beat === 'hero' && awake)} bad={hurt ? 'imu_6dof' : undefined} />
          <group ref={rocket}>
            <RocketModel r={r} shell={shell} mood={mood} gaze={gaze} pull={pull} />
            {closed && beat === 'fit' && <Callouts r={r} electronicsG={grams} night />}
          </group>
          <mesh ref={flame} material={flameMat} visible={false} position={[tail + 150, 0, 0]} rotation={[0, 0, Math.PI / 2]}><coneGeometry args={[21, 340, 24, 1, true]} /></mesh>
          {/* A bench lamp, so the board stays readable while the room is dark */}
          <pointLight ref={lamp} position={[-10, 190, 90]} color="#ffdcae" distance={46} decay={1.5} intensity={0} />
          <pointLight ref={glow} position={[tail + 160, 0, 40]} color="#ff9a4a" distance={90} decay={1.6} intensity={0} />
        </group>
      </group>
      <Studio night={night} reach={118} detail={4096} sun={sun} rim={rim} />
    </>
  );
}

export default function StoryScene({ project, grams, live }: { project: Project; grams: number; live: boolean }) {
  const night = useApp(s => s.theme === 'dark'), [dpr, setDpr] = useSharpness();
  return (
    <Canvas shadows="soft" frameloop={live ? 'always' : 'never'} dpr={dpr} camera={{ fov: 26, near: 1, far: 2600 }} gl={{ antialias: true, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => { gl.toneMapping = THREE.NeutralToneMapping; gl.toneMappingExposure = 1.04; }} aria-hidden="true">
      <Steady setDpr={setDpr} />
      <Suspense fallback={null}><Scene project={project} grams={grams} night={night} /></Suspense>
    </Canvas>
  );
}
