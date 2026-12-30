import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Project } from '../types';
import { ARC, FT_PER_M } from '../rocket/config';
import { burnTimeS, MOTOR_BY_ID } from '../rocket/motors';
import type { Flight } from '../rocket/sim';
import { eventAt, sampleAt, usePlayback } from '../state/flightStore';
import { useApp } from '../state/appStore';
import { Egg, EGG, EGG_COLORS, type Mood } from './Eggs';
import { Box, Cyl, Lead, M, damp, reducedMotion } from './kit';
import { CUT_MID, layouts, LowerTube, MotorModel, NoseCone, Transition, UpperTube } from './Rocket';
import { StillSled } from './StillSled';
import { grassTexture, puffTexture, seeded } from './textures';
import { useScheme } from './scheme';

/** The field. One unit is one metre, y is up, and wind blows toward +x. */

const SKY = {
  light: { top: '#5f9fd0', low: '#dcebee', fog: '#d5e5e6', ground: '#ffffff' },
  dark: { top: '#0a1524', low: '#2b4a5f', fog: '#1c3340', ground: '#9fb6b0' },
};

function Sky({ night }: { night: boolean }) {
  const c = SKY[night ? 'dark' : 'light'];
  const mat = useMemo(() => new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(c.top) }, low: { value: new THREE.Color(c.low) } },
    vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'varying vec3 p; uniform vec3 top; uniform vec3 low; void main(){ gl_FragColor = vec4(mix(low, top, pow(max(p.y,0.), .52)), 1.);\n#include <colorspace_fragment>\n}',
  }), [c.top, c.low]);
  const stars = useMemo(() => {
    const r = seeded(77), pts: number[] = [];
    for (let i = 0; i < 520; i++) { const a = r() * Math.PI * 2, e = Math.asin(r()) * 0.94 + 0.05; pts.push(Math.cos(a) * Math.cos(e) * 1700, Math.sin(e) * 1700, Math.sin(a) * Math.cos(e) * 1700); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); return g;
  }, []);
  const ref = useRef<THREE.Group>(null);
  useFrame(({ camera }) => ref.current?.position.copy(camera.position));
  return (
    <group ref={ref}>
      <mesh material={mat} renderOrder={-10}><sphereGeometry args={[1800, 40, 24]} /></mesh>
      {night && <points geometry={stars}><pointsMaterial color="#dfeaf2" size={1.7} sizeAttenuation={false} transparent opacity={0.8} fog={false} /></points>}
    </group>
  );
}

function Clouds({ night }: { night: boolean }) {
  const clouds = useMemo(() => {
    const r = seeded(31);
    return Array.from({ length: 11 }, () => {
      const a = r() * Math.PI * 2, d = 620 + r() * 520, y = 210 + r() * 240;
      return { x: Math.cos(a) * d, y, z: Math.sin(a) * d, puffs: Array.from({ length: 9 }, () => ({ x: (r() - 0.5) * 210, y: (r() - 0.3) * 38, s: 90 + r() * 110 })) };
    });
  }, []);
  const mat = useMemo(() => new THREE.SpriteMaterial({ map: puffTexture(), color: night ? '#4a6676' : '#ffffff', opacity: night ? 0.35 : 0.85, transparent: true, depthWrite: false, fog: false }), [night]);
  return <>{clouds.map((c, i) => <group key={i} position={[c.x, c.y, c.z]}>{c.puffs.map((p, k) => <sprite key={k} material={mat} position={[p.x, p.y, 0]} scale={[p.s, p.s * 0.62, 1]} />)}</group>)}</>;
}

/** A lumpy crown, so the treeline reads as trees and not balls on sticks. */
function crownGeometry() {
  const r = seeded(5), ball = new THREE.IcosahedronGeometry(1, 4);
  ball.deleteAttribute('uv'); ball.deleteAttribute('normal');
  const g = mergeVertices(ball), p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
  const bumps = Array.from({ length: 26 }, () => new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize());
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const k = Math.max(...bumps.map(b => Math.exp((v.dot(b) - 1) * 9)));
    v.multiplyScalar(0.72 + k * 0.32);
    p.setXYZ(i, v.x, v.y < 0 ? v.y * 0.8 : v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function Trees({ night }: { night: boolean }) {
  const build = useMemo(() => {
    const r = seeded(13), n = 1100;
    const crown = new THREE.InstancedMesh(crownGeometry(), new THREE.MeshStandardMaterial({ roughness: 1 }), n);
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.2, 1, 6), new THREE.MeshStandardMaterial({ color: night ? '#1d1a17' : '#6d5540', roughness: 1 }), n);
    const o = new THREE.Object3D(), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, edge = 300 + Math.sin(a * 3 + 1) * 46 + Math.sin(a * 7) * 18, d = edge + r() ** 1.6 * 240, h = 8 + r() * 10;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      o.position.set(x, h * 0.55, z); o.scale.set(h * (0.42 + r() * 0.2), h * 0.5, h * (0.42 + r() * 0.2)); o.rotation.y = r() * 6; o.updateMatrix(); crown.setMatrixAt(i, o.matrix);
      crown.setColorAt(i, c.set(night ? '#17332c' : '#5f8a4a').offsetHSL((r() - 0.5) * 0.05, (r() - 0.5) * 0.08, (r() - 0.5) * 0.08));
      o.position.set(x, h * 0.12, z); o.scale.set(h * 0.14, h * 0.26, h * 0.14); o.updateMatrix(); trunk.setMatrixAt(i, o.matrix);
    }
    // Instances ring the field, so the default bounds would cull them wrongly
    crown.frustumCulled = trunk.frustumCulled = false;
    return [crown, trunk];
  }, [night]);
  return <>{build.map((m, i) => <primitive key={i} object={m} />)}</>;
}

function Field({ night, windMs }: { night: boolean; windMs: number }) {
  const grass = useMemo(() => { const t = grassTexture(night).clone(); t.needsUpdate = true; t.repeat.set(170, 170); return t; }, [night]);
  const sock = useRef<THREE.Group>(null);
  const calm = useMemo(reducedMotion, []);
  useFrame(({ clock }) => {
    if (!sock.current) return;
    const droop = Math.max(0.1, 1.35 - windMs * 0.2);
    sock.current.rotation.z = -droop + (calm ? 0 : Math.sin(clock.elapsedTime * 2.3) * 0.05 * Math.min(windMs, 6) * 0.5);
  });
  const hills = useMemo(() => { const r = seeded(4); return Array.from({ length: 13 }, (_, i) => ({ a: (i / 13) * Math.PI * 2 + r() * 0.3, d: 880 + r() * 90, w: 260 + r() * 180, h: 26 + r() * 30 })); }, []);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><circleGeometry args={[1300, 72]} /><meshStandardMaterial map={grass} roughness={1} /></mesh>
      {hills.map((h, i) => <mesh key={i} position={[Math.cos(h.a) * h.d, -8, Math.sin(h.a) * h.d]} scale={[h.w, h.h, h.w]}><sphereGeometry args={[1, 48, 28, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color={night ? '#1b3530' : '#6d9257'} roughness={1} /></mesh>)}
      <Trees night={night} />
      {/* Mown circle and drift rings, so you can judge how far it lands */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]} receiveShadow><circleGeometry args={[4.4, 56]} /><meshStandardMaterial color={night ? '#33402f' : '#b7a878'} roughness={1} transparent opacity={0.75} /></mesh>
      {[25, 50, 100, 200].map(d => (
        <group key={d}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}><ringGeometry args={[d - 0.13, d + 0.13, 128]} /><meshBasicMaterial color="#ffffff" transparent opacity={night ? 0.25 : 0.5} /></mesh>
        </group>
      ))}
      <group position={[6.1, 0, -10.4]}>
        <Post h={2.35} />
        <group ref={sock} position={[0, 2.25, 0]}>
          {[0, 1, 2, 3].map(i => <mesh key={i} position={[0.18 + i * 0.3, 0, 0]} rotation={[0, 0, -Math.PI / 2]} castShadow><cylinderGeometry args={[0.15 - i * 0.022, 0.172 - i * 0.022, 0.3, 20, 1, true]} /><meshStandardMaterial color={i % 2 ? '#f4efe6' : '#f2541b'} side={THREE.DoubleSide} roughness={0.8} /></mesh>)}
        </group>
      </group>
      {/* Launch table at the safe distance: 30 ft for motors above D */}
      <group position={[2.35, 0, -9]} rotation={[0, -0.25, 0]} scale={0.001}>
        <Box at={[0, 720, 0]} size={[1400, 32, 620]} mat={M.white} r={10} />
        {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => <Cyl key={`${a}${b}`} at={[a * 620, 0, b * 250]} r={14} h={720} mat={M.dull} />)}
        <Box at={[-300, 752, 40]} size={[240, 90, 170]} mat={M.dark} r={12} />
        <Cyl at={[-250, 842, 60]} r={22} h={16} mat={M.red} />
        <Box at={[280, 752, 0]} size={[330, 120, 200]} mat={M.orange} r={14} />
        <Lead r={7} color="#23282b" points={[[-300, 780, 160], [-380, 420, 520], [-200, 30, 1400], [-700, 34, 4600], [-200, 34, 8900]]} />
      </group>
    </group>
  );
}
const Post = ({ h }: { h: number }) => <mesh castShadow position={[0, h / 2, 0]} material={M.steel}><cylinderGeometry args={[0.022, 0.03, h, 12]} /></mesh>;

function Pad({ rail, tubeR }: { rail: number; tubeR: number }) {
  const z = -(tubeR / 1000 + 0.022);
  return (
    <group>
      <mesh castShadow position={[0, 0.16 + rail / 2, z]} material={M.steel}><boxGeometry args={[0.025, rail + 0.32, 0.025]} /></mesh>
      <mesh position={[0, 0.16 + rail / 2, z + 0.0127]} material={M.dark}><boxGeometry args={[0.007, rail + 0.3, 0.001]} /></mesh>
      <mesh castShadow receiveShadow position={[0, 0.2, 0.04]} rotation={[0.5, 0, 0]} material={M.dull}><boxGeometry args={[0.3, 0.006, 0.3]} /></mesh>
      {[0, 1, 2].map(i => {
        const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
        return <mesh key={i} castShadow position={[Math.cos(a) * 0.28, 0.12, z + Math.sin(a) * 0.28]} rotation={[0, -a, -0.36]} material={M.orange}><boxGeometry args={[0.62, 0.03, 0.03]} /></mesh>;
      })}
      <mesh castShadow position={[0, 0.2, z]} material={M.dark}><cylinderGeometry args={[0.05, 0.06, 0.16, 20]} /></mesh>
    </group>
  );
}

const smokeShader = {
  vertexShader: `
    attribute float aT; attribute float aK; attribute vec3 aJ;
    uniform float uT; uniform float uWind; uniform float uPx; uniform float uM;
    varying float vA;
    void main(){
      float age = uT - aT;
      vec3 p = position + aJ * (0.05 + age * 0.34) * aK * (0.6 + uM * 0.4) + vec3(uWind * age * 0.75, 0.05 * age, 0.);
      vec4 mv = modelViewMatrix * vec4(p, 1.);
      gl_Position = projectionMatrix * mv;
      float size = (0.16 + min(age, 7.) * 0.42) * aK * uM;
      gl_PointSize = age < 0. ? 0. : clamp(size * uPx / -mv.z, 0., 420.);
      vA = age < 0. ? 0. : smoothstep(0., .08, age) * exp(-age * .42) * (0.35 + 0.65 * min(aK, 1.));
    }`,
  fragmentShader: `
    uniform sampler2D uMap; uniform vec3 uColor; varying float vA;
    void main(){ float a = texture2D(uMap, gl_PointCoord).a * vA; if (a < .004) discard; gl_FragColor = vec4(uColor, a);
#include <colorspace_fragment>
    }`,
};

function Smoke({ flight, burn, wind, base, night, mult }: { flight: Flight; burn: number; wind: number; base: number; night: boolean; mult: React.MutableRefObject<number> }) {
  const { size, camera } = useThree();
  const geo = useMemo(() => {
    const r = seeded(17), pos: number[] = [], t: number[] = [], k: number[] = [], j: number[] = [];
    const add = (time: number, scale: number, y = 0, spread = 1) => {
      const s = sampleAt(flight, Math.max(0, time));
      pos.push(s.x, s.alt + base + y, 0); t.push(time); k.push(scale);
      j.push((r() - 0.5) * 2 * spread, (r() - 0.5) * 1.2, (r() - 0.5) * 2 * spread);
    };
    // Blast around the pad
    for (let i = 0; i < 90; i++) add(r() * 0.28, 1.4 + r(), -base + 0.12, 3.2);
    // Dense while burning, denser near the ground where the rocket is slow
    for (let i = 0; i < 620; i++) add((i / 620) ** 1.25 * burn, 0.75 + r() * 0.7);
    // Thin tracking smoke through the delay
    const eject = eventAt(flight, 'ejection');
    for (let i = 0; i < 260 && Number.isFinite(eject); i++) add(burn + (i / 260) * (eject - burn), 0.3 + r() * 0.25);
    for (let i = 0; i < 34 && Number.isFinite(eject); i++) add(eject + r() * 0.05, 0.9 + r() * 0.6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aT', new THREE.Float32BufferAttribute(t, 1));
    g.setAttribute('aK', new THREE.Float32BufferAttribute(k, 1));
    g.setAttribute('aJ', new THREE.Float32BufferAttribute(j, 3));
    return g;
  }, [flight, burn, base]);
  useEffect(() => () => geo.dispose(), [geo]);
  const mat = useMemo(() => new THREE.ShaderMaterial({
    ...smokeShader, transparent: true, depthWrite: false,
    uniforms: { uT: { value: -1 }, uWind: { value: wind }, uPx: { value: 1 }, uM: { value: 1 }, uMap: { value: puffTexture() }, uColor: { value: new THREE.Color(night ? '#b9c8cf' : '#ffffff') } },
  }), [night, wind]);
  useFrame(({ gl }) => {
    const u = mat.uniforms, cam = camera as THREE.PerspectiveCamera;
    u.uT.value = usePlayback.getState().t;
    u.uM.value = mult.current;
    u.uPx.value = (size.height * gl.getPixelRatio()) / (2 * Math.tan((cam.fov * Math.PI) / 360));
  });
  return <points geometry={geo} material={mat} frustumCulled={false} renderOrder={5} />;
}

export const flameMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  uniforms: { uT: { value: 0 } },
  vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: `varying vec2 v; uniform float uT;
    void main(){ float y = v.y; float n = sin(v.x*18.+uT*70.)*.5+.5; float a = pow(y,1.6)*(.75+.25*n); vec3 c = mix(vec3(1.,.32,.06), vec3(1.,.93,.7), pow(y,3.)); gl_FragColor = vec4(c*a*1.7, a); }`,
});

/** A straight cord between two moving points. */
function Cord({ a, b, r = 0.0016 }: { a: THREE.Vector3; b: THREE.Vector3; r?: number }) {
  const ref = useRef<THREE.Mesh>(null);
  const up = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const d = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    if (!ref.current) return;
    d.subVectors(b, a);
    const L = d.length();
    ref.current.visible = L > 0.01;
    ref.current.position.copy(a).addScaledVector(d, 0.5);
    ref.current.scale.set(1, L, 1);
    ref.current.quaternion.setFromUnitVectors(up, d.normalize());
  });
  return <mesh ref={ref} material={M.nylon}><cylinderGeometry args={[r, r, 1, 6]} /></mesh>;
}

function Canopy({ radius, night }: { radius: number; night: boolean }) {
  const { paint: color } = useScheme();
  const { cap, lines } = useMemo(() => {
    const g = new THREE.SphereGeometry(1, 64, 18, 0, Math.PI * 2, 0, Math.PI * 0.46);
    const p = g.attributes.position as THREE.BufferAttribute, colors: number[] = [], c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), low = 1 - Math.max(0, p.getY(i));
      const gore = Math.abs(Math.sin(a * 4)), pull = 1 - (1 - gore) * 0.05 * low;
      p.setXYZ(i, x * pull, p.getY(i) * 0.86 + (1 - gore) * low * -0.07 + low * 0.03, z * pull);
      c.set(Math.floor(((a + Math.PI) / (Math.PI * 2)) * 8) % 2 ? color : '#f7f2e8');
      colors.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    g.computeVertexNormals();
    const pts: number[] = [];
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, e = Math.PI * 0.46; pts.push(Math.cos(a) * Math.sin(e) * 0.95, Math.cos(e) * 0.8, Math.sin(a) * Math.sin(e) * 0.95, 0, -2.1, 0); }
    const l = new THREE.BufferGeometry(); l.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return { cap: g, lines: l };
  }, [color]);
  return (
    <group scale={radius}>
      <mesh castShadow geometry={cap}><meshStandardMaterial vertexColors side={THREE.DoubleSide} roughness={0.75} emissive={color} emissiveIntensity={0.1} /></mesh>
      <lineSegments geometry={lines}><lineBasicMaterial color={night ? '#efe8da' : '#4b514d'} transparent opacity={night ? 0.85 : 0.7} /></lineSegments>
    </group>
  );
}

const smooth = (x: number) => { const t = THREE.MathUtils.clamp(x, 0, 1); return t * t * (3 - 2 * t); };

export function FlightScene({ project, flight, show = false }: { project: Project; flight: Flight; /** Only play the launch, and leave the pointer and wheel to the page */ show?: boolean }) {
  const theme = useApp(s => s.theme), picked = useApp(s => s.flightCamera), [chase, setChase] = useState(false), view = show ? (chase ? 'follow' : 'ground') : picked;
  // The home page always launches in daylight, where the rocket is easiest to see
  const night = theme === 'dark' && !show;
  const r = project.rocket, site = project.site;
  const { closed } = useMemo(() => layouts(r), [r]);
  const { gl, camera, scene } = useThree();
  useEffect(() => {
    scene.fog = new THREE.Fog(SKY[night ? 'dark' : 'light'].fog, 90, 1250);
    return () => { scene.fog = null; };
  }, [scene, night]);
  const burn = burnTimeS(MOTOR_BY_ID[r.motorId]);
  const tail = closed.lower + r.lowerLengthMm / 2;
  const base = 0.26 + tail / 1000;
  const sideR = r.upperOdMm / 2;
  const eject = eventAt(flight, 'ejection'), opens = Math.min(eventAt(flight, 'release'), project && flight.events.some(e => e.kind === 'release') ? Infinity : eject);
  const targetM = (site.targetFt / FT_PER_M) * ((273.15 + site.tempC) / 288.15);

  const root = useRef<THREE.Group>(null), fwd = useRef<THREE.Group>(null), aft = useRef<THREE.Group>(null), chute = useRef<THREE.Group>(null), bundle = useRef<THREE.Mesh>(null), flame = useRef<THREE.Mesh>(null), glow = useRef<THREE.PointLight>(null);
  const anchor = useMemo(() => new THREE.Vector3(), []), tieA = useMemo(() => new THREE.Vector3(), []), tieB = useMemo(() => new THREE.Vector3(), []);
  const mult = useRef(1), landed = useRef(0), look = useRef(new THREE.Vector3(0, 1, 0)), seeded_ = useRef(false);
  const orbit = useRef({ yaw: 0.55, pitch: show ? 0.3 : 0.16, zoom: 1 }), dolly = useRef(0);
  const calm = useMemo(reducedMotion, []), lower = useRef(0);
  useEffect(() => () => { (camera as THREE.PerspectiveCamera).clearViewOffset(); }, [camera]);
  const [mood, setMood] = useState<Mood>('calm');

  // Drag to look around, scroll to zoom
  useEffect(() => {
    if (show) return;
    const el = gl.domElement;
    let last: { x: number; y: number } | null = null;
    const down = (e: PointerEvent) => { last = { x: e.clientX, y: e.clientY }; };
    const move = (e: PointerEvent) => {
      if (!last) return;
      orbit.current.yaw -= (e.clientX - last.x) * 0.006;
      orbit.current.pitch = THREE.MathUtils.clamp(orbit.current.pitch + (e.clientY - last.y) * 0.005, -0.35, 1.3);
      last = { x: e.clientX, y: e.clientY };
    };
    const up = () => { last = null; };
    const wheel = (e: WheelEvent) => { e.preventDefault(); orbit.current.zoom = THREE.MathUtils.clamp(orbit.current.zoom * Math.exp(e.deltaY * 0.0012), 0.45, 2.6); };
    el.addEventListener('pointerdown', down); window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); el.addEventListener('wheel', wheel, { passive: false });
    return () => { el.removeEventListener('pointerdown', down); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); el.removeEventListener('wheel', wheel); };
  }, [gl, show]);
  useEffect(() => { orbit.current.zoom = 1; }, [view]);

  const track = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(flight.samples.flatMap(s => [s.x, s.alt + base * Math.min(1, s.t < flight.durationS / 2 ? 1 : s.alt / 6), 0]), 3));
    return new THREE.Line(g, new THREE.LineBasicMaterial({ color: night ? '#dfeaf2' : '#ffffff', transparent: true, opacity: 0.55, fog: false }));
  }, [flight, base, night]);
  useEffect(() => () => track.geometry.dispose(), [track]);

  useFrame((state, dt) => {
    const step = Math.min(dt, 0.06);
    usePlayback.getState().tick(step, flight.durationS);
    const { t } = usePlayback.getState();
    const s = sampleAt(flight, t), down = t >= flight.durationS - 0.02;
    // On the home page, watch it leave from the ground and then ride along over the field
    if (show) { const want = t > burn + 1.4; if (want !== chase) setChase(want); orbit.current.zoom = want ? 1 + smooth((t - opens) / 1.2) * 0.55 : 1; orbit.current.yaw = want ? 0.75 - (t - burn) * 0.018 : 0.55; orbit.current.pitch = want ? 0.42 - smooth((t - flight.durationS + 9) / 8) * 0.32 : 0.16; }
    const cam = camera as THREE.PerspectiveCamera;
    damp(landed, down ? 1 : 0, 4, step);
    if (!down) landed.current = Math.min(landed.current, 0.2);

    const k = smooth((t - eject) / 0.7), open = smooth((t - opens) / 0.8) * (1 - landed.current * 0.72);
    const y = s.alt + base, S = mult.current;
    root.current!.position.set(s.x, y - tail / 1000 + (tail / 1000) * S, 0);
    root.current!.scale.setScalar(S);

    const floor = (h: number) => (h - root.current!.position.y) / S;
    // Until ejection both halves share one line. After it they hang from the cord
    const sway = calm ? 0 : Math.sin(t * 1.25) * 0.12, tumble = (1 - open) * k;
    const set = (g: THREE.Group, side: 1 | -1, hang: number) => {
      const lieY = floor(r.upperOdMm / 2000);
      g.position.set(k * side * (0.17 + tumble * 0.1) + landed.current * side * 0.34, THREE.MathUtils.lerp(-hang * k, lieY, landed.current * k), landed.current * side * 0.12);
      const free = -s.tilt * (1 - k) + k * (side * 0.2 + sway * (side > 0 ? 1.4 : 1) + tumble * side * (0.8 + Math.sin(t * 2.1 + side) * 0.7));
      g.rotation.z = THREE.MathUtils.lerp(free, side > 0 ? -Math.PI / 2 : Math.PI / 2, landed.current * k);
      g.rotation.y = calm ? 0 : k * (1 - landed.current) * Math.sin(t * 0.5 + side) * 0.6;
    };
    set(fwd.current!, -1, 0.55); set(aft.current!, 1, 0.95);

    anchor.set(0, THREE.MathUtils.lerp(k * 0.3, floor(0.03), landed.current), 0);
    const attach = (g: THREE.Group, mm: number, out: THREE.Vector3) => out.set(-0, -mm / 1000, 0).applyEuler(g.rotation).add(g.position);
    attach(fwd.current!, closed.trans + r.transitionLengthMm / 2, tieA); attach(aft.current!, closed.lower - r.lowerLengthMm / 2, tieB);

    const cr = r.chuteDiameterCm / 200;
    chute.current!.visible = open > 0.02;
    const tall = 0.5 + open * 0.5 - landed.current * 0.55, reach = cr * 2.1 * tall, lean = sway * 0.7 * (1 - landed.current);
    chute.current!.scale.set(0.12 + open * 0.88, tall, 0.12 + open * 0.88);
    // The canopy leans around the point where its lines meet the cord
    chute.current!.position.set(anchor.x + Math.sin(lean) * reach, THREE.MathUtils.lerp(anchor.y + Math.cos(lean) * reach, floor(0.02), landed.current > 0.05 ? landed.current : 0), 0.15 * landed.current);
    chute.current!.rotation.z = landed.current * 0.9 - lean;
    bundle.current!.visible = k > 0.1 && open < 0.15;
    bundle.current!.position.set(0.05, anchor.y + 0.18, 0);

    const lit = t > 0 && t < burn;
    flame.current!.visible = lit;
    flameMat.uniforms.uT.value = t;
    if (lit) flame.current!.scale.set(1, 0.82 + Math.sin(t * 90) * 0.12 + Math.min(1, (burn - t) * 3) * 0.2, 1);
    // From inside, the airframe hides the flame
    glow.current!.intensity = lit && view !== 'onboard' ? (night ? 22 : 2.6) * (0.85 + Math.sin(t * 60) * 0.15) : 0;

    const n = flight.samples.findIndex(p => p.t > t);
    track.geometry.setDrawRange(0, t <= 0 ? 0 : n < 0 ? flight.samples.length : n);
    const feels: Mood = t < 0 ? 'calm' : t < eject ? 'thrilled' : down ? 'happy' : open > 0.5 ? 'happy' : 'worried';
    if (feels !== mood) setMood(feels);

    // ── Cameras ──
    const focus = new THREE.Vector3(s.x, y - (tail / 1000) + (tail / 1000) * S - k * 0.35 * S, 0);
    const o = orbit.current, narrow = state.size.width / state.size.height < 0.9 ? 1.35 : 1;
    let fov = 40, want = mult.current;
    if (view === 'onboard') {
      // Looking in through a window in the payload tube, at the eggs or else the electronics
      const eggs = r.eggCount ? (closed.eggs[0] + closed.eggs[r.eggCount - 1]) / 2 + 2 : 12, reach = r.eggCount ? 0.2 : 0.23;
      const g = fwd.current!;
      const off = new THREE.Vector3(Math.sin(o.yaw - 0.55 + 0.5) * reach, -eggs / 1000 + 0.012 + (o.pitch - 0.16) * 0.1, Math.cos(o.yaw - 0.55 + 0.5) * reach).multiplyScalar(o.zoom);
      const at = new THREE.Vector3(0, -eggs / 1000, 0).applyEuler(g.rotation).add(g.position).multiplyScalar(S).add(root.current!.position);
      const from = off.setY(off.y).applyEuler(g.rotation).add(g.position).multiplyScalar(S).add(root.current!.position);
      cam.position.copy(from);
      cam.up.set(0, 1, 0).applyEuler(g.rotation);
      cam.lookAt(at);
      fov = 52 * narrow; want = 1;
    } else {
      cam.up.set(0, 1, 0);
      if (view === 'follow') {
        const d = (2.7 + k * 2.6 * (1 - landed.current)) * o.zoom * narrow;
        cam.position.set(focus.x + Math.sin(o.yaw) * Math.cos(o.pitch) * d, Math.max(0.25, focus.y + Math.sin(o.pitch) * d + 0.1), Math.cos(o.yaw) * Math.cos(o.pitch) * d);
        look.current.copy(focus); fov = 42; want = 1;
      } else {
        const onPad = t <= 0 || s.alt < 0.5;
        // Kneel by the pad for the launch, then back off as it climbs. Any closer and the view is
        // so near vertical that a climbing rocket seems to fly sideways. The trees start past 150 m
        dolly.current = seeded_.current ? THREE.MathUtils.damp(dolly.current, onPad && !down ? 0 : 1, 0.9, step) : onPad && !down ? 0 : 1;
        const back = THREE.MathUtils.lerp(6.2, 21 + Math.min(129, s.alt * 0.55), dolly.current);
        const eye = new THREE.Vector3(Math.sin(o.yaw - 0.95) * back, THREE.MathUtils.lerp(0.34, 1.65, dolly.current) + Math.max(0, o.pitch - 0.16) * back * 0.7, Math.cos(o.yaw - 0.95) * back);
        cam.position.copy(eye);
        const aim = onPad && !down ? new THREE.Vector3(0, 0.6, 0) : focus;
        look.current.lerp(aim, seeded_.current ? 1 - Math.exp(-step * (onPad ? 5 : 11)) : 1);
        const tall = THREE.MathUtils.lerp(2.35, 17, smooth(s.alt / 110)) * o.zoom * narrow;
        // It may pull ahead of the camera off the rail, but never out of the picture
        const ahead = aim.distanceTo(look.current), most = tall * 0.15;
        if (!onPad && ahead > most) look.current.lerp(aim, 1 - most / ahead);
        const dist = eye.distanceTo(look.current);
        fov = THREE.MathUtils.clamp((2 * Math.atan(tall / 2 / dist) * 180) / Math.PI, 1.2, 60);
        want = Math.max(1, tall * 0.19);
      }
      if (!calm && lit && t < 0.7) look.current.y += Math.sin(t * 120) * 0.006 * (1 - t);
      cam.lookAt(look.current);
    }
    // Keep the subject clear of the playback bar
    const { width, height } = state.size;
    lower.current = THREE.MathUtils.damp(lower.current, view === 'ground' ? dolly.current : 1, 6, seeded_.current ? step : 10);
    cam.setViewOffset(width, height, 0, lower.current * (width <= 640 ? 0.17 : 0.09) * height, width, height);
    seeded_.current = true;
    mult.current = THREE.MathUtils.damp(mult.current, want, 6, step);
    if (Math.abs(cam.fov - fov) > 0.01 || cam.near !== 0.04) { cam.fov = seeded_.current ? THREE.MathUtils.damp(cam.fov, fov, 9, step) : fov; cam.near = 0.04; cam.far = 4000; cam.updateProjectionMatrix(); }
    state.invalidate();
  });

  const clear = view === 'onboard';
  const mm = 0.001;
  const flat = new THREE.Euler(0, 0, -Math.PI / 2);
  return (
    <group>
      <hemisphereLight args={[night ? '#5b7f99' : '#cfe4f2', night ? '#14231d' : '#b9bd9f', night ? 0.75 : 1.5]} />
      <directionalLight position={[-14, 22, 12]} intensity={night ? 0.9 : 3} color={night ? '#a9c6e6' : '#fff3df'} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-9} shadow-camera-right={9} shadow-camera-top={9} shadow-camera-bottom={-9} shadow-camera-far={60} shadow-bias={-0.0004} />
      {night && <spotLight position={[2.6, 0.3, 3.4]} target-position={[0, 1, 0]} intensity={34} angle={0.62} penumbra={0.8} color="#ffe2b8" />}
      <Sky night={night} />
      <Clouds night={night} />
      <Field night={night} windMs={site.windMs} />
      <Pad rail={site.railLengthM} tubeR={sideR} />
      <primitive object={track} />
      {view !== 'onboard' && <Rungs target={targetM} base={base} targetFt={site.targetFt} arc={project.ruleSet === 'arc2027'} />}
      <Smoke flight={flight} burn={burn} wind={site.windMs} base={0.2} night={night} mult={mult} />

      <group ref={root}>
        <group ref={fwd}>
          <group rotation={flat} scale={mm}>
            <group position={[closed.nose, 0, 0]}><NoseCone r={r} /></group>
            <group position={[closed.upper, 0, 0]}><UpperTube r={r} cut={clear} /></group>
            <group position={[closed.trans, 0, 0]}><Transition r={r} cut={clear} /></group>
            {clear && <pointLight position={[closed.eggs[0] + 20, 130, 190]} color="#ffedd6" intensity={night ? 0.15 : 0.03} distance={0.9} decay={2} />}
            {clear && <FlightEggs count={r.eggCount} at={closed.eggs} mood={mood} />}
            {/* The sled turns in its tube, so face it to the window */}
            {clear && <group rotation={[Math.PI / 2 - CUT_MID, 0, 0]}><StillSled project={project} /></group>}
          </group>
        </group>
        <group ref={aft}>
          <group rotation={flat} scale={mm}>
            <group position={[closed.lower, 0, 0]}><LowerTube r={r} cut={false} /></group>
            <group position={[closed.motor, 0, 0]}><MotorModel r={r} /></group>
          </group>
          <mesh ref={flame} material={flameMat} position={[0, -tail / 1000 - 0.15, 0]} visible={false}><coneGeometry args={[0.02, 0.34, 24, 1, true]} /></mesh>
          <pointLight ref={glow} position={[0, -tail / 1000 - 0.2, 0.05]} color="#ff9a4a" distance={7} decay={1.7} intensity={0} />
        </group>
        <Cord a={anchor} b={tieA} /><Cord a={anchor} b={tieB} />
        <group ref={chute}><Canopy radius={r.chuteDiameterCm / 200} night={night} /></group>
        <mesh ref={bundle} visible={false}><capsuleGeometry args={[0.024, 0.1, 6, 16]} /><meshStandardMaterial color="#f2541b" roughness={0.8} /></mesh>
      </group>
    </group>
  );
}

function FlightEggs({ count, at, mood }: { count: number; at: number[]; mood: Mood }) {
  return <>{EGG_COLORS.slice(0, count).map((c, i) => (
    <group key={c} position={[at[i], 0, 0]} rotation={[0, 0, Math.PI / 2]}>
      <Egg color={c} mood={mood} seed={i * 0.61 + 0.2} />
      <mesh position={[0, -EGG.L / 2 + 5, 0]} material={M.foam}><cylinderGeometry args={[24, 26, 12, 36, 1]} /></mesh>
    </group>
  ))}</>;
}

/** Rings in the sky at round heights, with the target picked out. */
function Rungs({ target, base, targetFt, arc }: { target: number; base: number; targetFt: number; arc: boolean }) {
  const steps = [0.25, 0.5, 0.75].map(k => ({ y: target * k, ft: targetFt * k }));
  return (
    <group position={[0, base, 0]}>
      {steps.map(s => (
        <group key={s.ft} position={[0, s.y, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[6, 0.05, 6, 90]} /><meshBasicMaterial color="#ffffff" transparent opacity={0.45} fog={false} /></mesh>
          <Html position={[6.6, 0, 0]} zIndexRange={[3, 0]}><div className="rung">{Math.round(s.ft)} ft</div></Html>
        </group>
      ))}
      <group position={[0, target, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[8, 0.16, 8, 110]} /><meshBasicMaterial color="#f2541b" fog={false} toneMapped={false} /></mesh>
        <Html position={[8.8, 0, 0]} zIndexRange={[3, 0]}><div className="rung target">{targetFt} ft{arc && targetFt === ARC.targetFt ? ' target' : ''}</div></Html>
      </group>
    </group>
  );
}
