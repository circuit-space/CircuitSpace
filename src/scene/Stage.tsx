import { Suspense, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitImpl } from 'three-stdlib';
import { useApp } from '../state/appStore';
import { useSession } from '../state/sessionStore';
import { boardOf } from '../rocket/config';
import { boardHeight, partIsOnBoard } from '../electrical/harness';
import { Bench, BenchEggs, CuttingMat } from './Bench';
import { moodOf } from './mood';
import { FlightScene } from './Flight';
import { Callouts, layouts, RocketModel, RocketStand } from './Rocket';
import { damp, reducedMotion } from './kit';

export function Studio({ night, reach = 30, detail = 2048, shade = 1, sun, rim }: { night: boolean; reach?: number; detail?: number; /** How dark the shadows are, 0 to 1 */ shade?: number; sun?: React.Ref<THREE.DirectionalLight>; rim?: React.Ref<THREE.DirectionalLight> }) {
  const far = reach > 60 ? 3 : 1.6;
  return (
    <>
      <directionalLight ref={sun} position={[-14 * far, 30 * far, 18 * far]} intensity={night ? 2 : 2.3} color={night ? '#ffe2bd' : '#fff6e9'} castShadow
        shadow-mapSize={[detail, detail]} shadow-camera-left={-reach} shadow-camera-right={reach} shadow-camera-top={reach} shadow-camera-bottom={-reach} shadow-camera-near={5} shadow-camera-far={110 * far} shadow-bias={-0.0003} shadow-normalBias={0.03} shadow-radius={6} shadow-intensity={shade} />
      <directionalLight ref={rim} position={[18, 14, -16]} intensity={night ? 0.5 : 0.55} color={night ? '#7fb0d8' : '#dcebff'} />
      <Environment resolution={256} frames={1} environmentIntensity={night ? 0.42 : 0.5}>
        <color attach="background" args={[night ? '#1a2320' : '#cfd8d4']} />
        <Lightformer form="rect" intensity={night ? 3 : 4.2} position={[-6, 10, 4]} scale={[12, 7, 1]} target={[0, 0, 0]} color={night ? '#ffdcb0' : '#ffffff'} />
        <Lightformer form="rect" intensity={1.8} position={[10, 5, -6]} scale={[6, 10, 1]} target={[0, 0, 0]} color="#e8f1ff" />
        <Lightformer form="rect" intensity={0.9} position={[0, 3, 12]} scale={[18, 3, 1]} target={[0, 0, 0]} />
      </Environment>
    </>
  );
}

/** Soft shadow on the page itself, so the bench sits in the interface instead of a box. */
export const Floor = ({ y = -0.31, night }: { y?: number; night: boolean }) => (
  <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, y, 0]} receiveShadow><planeGeometry args={[260, 260]} /><shadowMaterial transparent opacity={night ? 0.42 : 0.17} color={night ? '#000000' : '#0c2a20'} /></mesh>
);

type Shot = { pos: THREE.Vector3; target: THREE.Vector3 };

/** Closest camera along `dir` that keeps every point inside the part of the view the panels leave free. */
export function frame(points: THREE.Vector3[], target: THREE.Vector3, dir: THREE.Vector3, aspect: number, freeX: number, freeY: number, fov = 30, lift: number | null = null): Shot {
  const cam = new THREE.PerspectiveCamera(fov, aspect, 0.1, 1000), d = dir.clone().normalize(), p = new THREE.Vector3(), at = target.clone();
  const look = (dist: number) => { cam.position.copy(at).addScaledVector(d, dist); cam.lookAt(at); cam.updateMatrixWorld(); };
  let hi = 420;
  // `lift` centres the points on that height of the view instead of on the target
  for (let pass = 0; pass < (lift === null ? 1 : 4); pass++) {
    let lo = 4; hi = 420;
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2;
      look(mid);
      const fits = points.every(q => { p.copy(q).project(cam); return Math.abs(p.x) < freeX && Math.abs(p.y - (lift ?? 0)) < freeY && p.z < 1; });
      if (fits) hi = mid; else lo = mid;
    }
    if (lift === null) break;
    look(hi);
    const box = new THREE.Box2();
    for (const q of points) { p.copy(q).project(cam); box.expandByPoint(new THREE.Vector2(p.x, p.y)); }
    const c = box.getCenter(new THREE.Vector2()), half = Math.tan((fov * Math.PI) / 360) * hi;
    at.addScaledVector(new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), c.x * half * aspect).addScaledVector(new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1), (c.y - lift) * half);
  }
  return { pos: at.clone().addScaledVector(d, hi), target: at };
}

/** The scene can draw one more frame after a project closes, so it keeps the last one. */
function useProject() {
  const now = useSession(s => s.project), last = useRef(now);
  if (now) last.current = now;
  return last.current!;
}

function useShots() {
  const mode = useApp(s => s.mode), shell = useApp(s => s.shell);
  const project = useProject();
  const { size } = useThree();
  return useMemo(() => {
    const aspect = size.width / size.height, side = size.width > 1240 ? 344 : size.width > 1020 ? 316 : 12;
    const freeX = 1 - (2 * side) / size.width, freeY = size.width > 1020 ? 0.74 : 0.6;
    const board = boardOf(project), y = boardHeight(board) / 10;
    const v = (x: number, yy: number, z: number) => new THREE.Vector3(x, yy, z);
    if (mode === 'rocket') {
      const r = project.rocket, { spread, closed } = layouts(r), at = shell === 'open' ? spread : closed;
      const x0 = (at.nose - r.noseLengthMm / 2) / 10, x1 = (shell === 'open' ? at.motor + 60 : at.lower + r.lowerLengthMm / 2) / 10, h = (r.finSpanMm + r.lowerOdMm) / 10;
      const fins = r.finSpanMm / 10 + r.lowerOdMm / 20, pts = [x0, x1].flatMap(x => [v(x, 0, 0), v(x, h * 1.7, 0)]).concat(v(x1, h * 0.7, fins), v(x1, h * 0.7, -fins));
      return { home: frame(pts, v((x0 + x1) / 2 + (x1 - x0) * -0.012, h * 0.7, 0), shell === 'open' ? v(-0.62, 0.5, 1) : v(-0.34, 0.4, 1), aspect, freeX * 0.98, freeY, 30, 0.05) };
    }
    const hx = board.length / 20 + (board.panel ? 3 : 1.4), hz = board.width / 20 + (board.panel ? 2 : 0);
    const loose = project.sheets[0].components.some(c => c.bench && !partIsOnBoard(c, board));
    const pts = [-hx, hx].flatMap(x => [v(x, y, -hz), v(x, 0, hz), v(x, 0, board.panel ? hz : loose ? 9 : 5.6)]);
    if (!board.panel && project.rocket.eggCount) pts.push(v(9, 6.6, -8.6));
    return { home: frame(pts, v(0, y * 0.4, board.panel ? 0 : 1), v(-0.1, 1, 0.9), aspect, freeX * 0.94, freeY, 30, 0.05) };
  }, [mode, shell, project.rocket, project.ruleSet, size.width, size.height]); // eslint-disable-line react-hooks/exhaustive-deps
}

function BenchCamera() {
  const controls = useRef<OrbitImpl>(null);
  const { camera, invalidate, size } = useThree();
  const mode = useApp(s => s.mode), shell = useApp(s => s.shell), request = useApp(s => s.camera);
  const shots = useShots();
  const goal = useRef<Shot | null>(null);
  const seen = useRef('');

  const fly = (shot: Shot) => { goal.current = { pos: shot.pos.clone(), target: shot.target.clone() }; invalidate(); };
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    cam.fov = 30; cam.near = 0.5; cam.far = 1200; cam.up.set(0, 1, 0); cam.updateProjectionMatrix();
    // Glide between views, but jump when the window itself changed size
    const now = `${size.width}x${size.height}`, jump = seen.current !== now;
    seen.current = now;
    if (jump || reducedMotion()) {
      goal.current = null;
      cam.position.copy(shots.home.pos); controls.current?.target.copy(shots.home.target); controls.current?.update(); invalidate();
    } else fly(shots.home);
  }, [mode, shell, shots.home.pos.length()]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!request.n) return;
    if (request.move === 'home') fly(shots.home);
    if (request.move === 'top') fly({ pos: new THREE.Vector3(shots.home.target.x, shots.home.pos.length() * 1.02, shots.home.target.z + 0.02), target: shots.home.target });
    if (request.move === 'focus') {
      const project = useSession.getState().project!, id = useApp.getState().selection.parts[0];
      const c = project.sheets[0].components.find(x => x.id === id);
      if (!c?.bench) return;
      const board = boardOf(project), on = partIsOnBoard(c, board);
      const t = new THREE.Vector3(c.bench.u / 10, on ? boardHeight(board) / 10 : 0.4, (on && c.bench.side === -1 && useApp.getState().flipped ? -c.bench.v : c.bench.v) / 10);
      fly({ pos: t.clone().add(new THREE.Vector3(-1.6, 11, 9.5)), target: t });
    }
  }, [request]); // eslint-disable-line react-hooks/exhaustive-deps

  useFrame((_, dt) => {
    const g = goal.current, c = controls.current;
    if (g && !c) invalidate();
    if (!g || !c) return;
    const k = 1 - Math.exp(-Math.min(dt, 0.05) * 5.2);
    camera.position.lerp(g.pos, k); c.target.lerp(g.target, k); c.update();
    if (camera.position.distanceTo(g.pos) < 0.02) goal.current = null; else invalidate();
  });
  return (
    <OrbitControls ref={controls} makeDefault enableDamping dampingFactor={0.12} minDistance={7} maxDistance={320} maxPolarAngle={1.5} zoomSpeed={0.8} rotateSpeed={0.75}
      onStart={() => { goal.current = null; }} />
  );
}

/** Eyes follow the pointer. */
export function useGaze() {
  const gaze = useRef({ x: 0, y: 0 });
  const { invalidate } = useThree();
  useEffect(() => {
    const move = (e: PointerEvent) => { gaze.current = { x: (e.clientX / innerWidth) * 2 - 1, y: -((e.clientY / innerHeight) * 2 - 1) }; invalidate(); };
    window.addEventListener('pointermove', move, { passive: true });
    return () => window.removeEventListener('pointermove', move);
  }, [invalidate]);
  return gaze;
}

function Workbench() {
  const project = useProject(), report = useSession(s => s.report);
  const mode = useApp(s => s.mode), shell = useApp(s => s.shell), power = useApp(s => s.power), theme = useApp(s => s.theme);
  const gaze = useGaze();
  const inRocket = mode === 'rocket' && project.ruleSet !== 'ground';
  const board = boardOf(project);
  const axis = project.rocket.lowerOdMm / 2 + project.rocket.finSpanMm * 0.74 + 8;
  const height = useRef(boardHeight(board));
  useFrame(({ invalidate }, dt) => { if (!damp(height, inRocket ? axis : boardHeight(board), 6, dt, 0.02)) invalidate(); }, -2);
  const mood = moodOf(report?.analysis.errorCount ?? 0, report?.analysis.warningCount ?? 0, project.sheets[0].components.length, power);
  const rig = useRef<THREE.Group>(null);
  useFrame(() => { if (rig.current) rig.current.position.y = height.current; });
  // The room goes darker while the circuit is on, so lights and screens stand out
  const sun = useRef<THREE.DirectionalLight>(null), dim = useRef(0), was = useRef(-1), night = theme === 'dark';
  useFrame(({ scene, invalidate }, dt) => {
    if (!damp(dim, power && !inRocket ? 1 : 0, 6, dt, 0.002)) invalidate();
    if (was.current === dim.current && !dim.current) return;
    was.current = dim.current;
    if (sun.current) sun.current.intensity = (night ? 2 : 2.3) * (1 - 0.5 * dim.current);
    scene.environmentIntensity = (night ? 0.42 : 0.5) * (1 - 0.45 * dim.current);
  });
  return (
    <group scale={0.1}>
      <CuttingMat away={inRocket} />
      <Bench project={project} height={height} inRocket={inRocket} />
      {inRocket ? (
        <>
          {shell !== 'open' && <RocketStand r={project.rocket} height={axis} />}
          <group ref={rig}>
            <RocketModel r={project.rocket} shell={shell} mood={mood} gaze={gaze} from={1} />
            {shell !== 'open' && report && <Callouts night={theme === 'dark'} r={project.rocket} electronicsG={report.analysis.totalMassGrams} />}
          </group>
        </>
      ) : project.ruleSet !== 'ground' && project.rocket.eggCount > 0 && <BenchEggs gaze={gaze} mood={mood} />}
      <group scale={10}><Studio key={`${inRocket}${shell === 'open'}`} sun={sun} night={theme === 'dark'} reach={inRocket ? (shell === 'open' ? 120 : 64) : 28} detail={inRocket ? 4096 : 2048} /></group>
    </group>
  );
}

/** Tells the page when there is really something to look at. */
function Drawn({ then }: { then: () => void }) {
  const told = useRef(false);
  useFrame(() => { if (!told.current) { told.current = true; requestAnimationFrame(then); } });
  return null;
}

export default function Stage({ onDrawn }: { onDrawn: () => void }) {
  const mode = useApp(s => s.mode), theme = useApp(s => s.theme);
  const project = useSession(s => s.project), flight = useSession(s => s.report?.flight);
  if (!project) return null;
  const flying = mode === 'fly' && !!flight;
  return (
    <Canvas
      shadows="soft" frameloop="demand" dpr={[1, 2]}
      camera={{ fov: 30, near: 0.5, far: 1200, position: [-6, 30, 30] }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: true }}
      onCreated={({ gl }) => { gl.toneMapping = THREE.NeutralToneMapping; gl.toneMappingExposure = 1.02; }}
      aria-label="3D view of your design" role="img" tabIndex={-1}
    >
      <Suspense fallback={null}>
        {flying ? <FlightScene key={theme} project={project} flight={flight} /> : (
          <>
            <Workbench />
            <Floor night={theme === 'dark'} y={mode === 'rocket' ? 0 : -0.31} />
            <BenchCamera />
          </>
        )}
        <Drawn then={onDrawn} />
      </Suspense>
    </Canvas>
  );
}
