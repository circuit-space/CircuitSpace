import { memo, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import type { RocketConfig } from '../types';
import { MOTOR_BY_ID } from '../rocket/motors';
import { stability } from '../rocket/aero';
import { rocketLengthMm } from '../rocket/config';
import { Egg, EGG, EGG_COLORS, type Mood } from './Eggs';
import { Cyl, Lead, M, damp, slab } from './kit';
import { plywood } from './Sled';
import { kraftTexture, labelTexture } from './textures';
import { nylon, paint, useScheme } from './scheme';

/** Lies along x with the nose toward -x. The origin is the middle of the electronics bay. Millimetres. */

type Profile = [number, number][];
/** Opening of the cutaway, facing the viewer and a little upward. */
const CUT = { from: -1.95, span: 2.5 };
/** Spin a profile around the x axis, leaving out the cutaway window when asked. */
const lathe = (pts: Profile, seg = 72, cut = false) => {
  const v = pts.map(([r, y]) => new THREE.Vector2(Math.max(0.01, r), y));
  const g = cut ? new THREE.LatheGeometry(v, seg, CUT.from + CUT.span, Math.PI * 2 - CUT.span) : new THREE.LatheGeometry(v, seg);
  g.rotateZ(-Math.PI / 2);
  return g;
};
const tubeProfile = (r: number, len: number, wall = 0.9): Profile => [[r - wall, -len / 2], [r, -len / 2], [r, len / 2], [r - wall, len / 2], [r - wall, -len / 2]];
const tubeGeo = (r: number, len: number, wall = 0.9, cut = false) => lathe(tubeProfile(r, len, wall), 72, cut);

/** The two sawn edges of a cutaway. */
function CutEdges({ profile, mat }: { profile: Profile; mat: THREE.Material }) {
  const geo = useMemo(() => {
    const s = new THREE.Shape(profile.map(([r, y]) => new THREE.Vector2(r, y)));
    return [CUT.from, CUT.from + CUT.span].map(a => { const g = new THREE.ShapeGeometry(s); g.rotateY(a - Math.PI / 2); g.rotateZ(-Math.PI / 2); return g; });
  }, [profile]);
  return <>{geo.map((g, i) => <mesh key={i} geometry={g} material={mat} />)}</>;
}

const kraft = () => (kraftMat ??= new THREE.MeshStandardMaterial({ map: (() => { const t = kraftTexture().clone(); t.needsUpdate = true; t.repeat.set(1, 1); return t; })(), roughness: 0.78 }));
let kraftMat: THREE.MeshStandardMaterial | null = null;
const cream = new THREE.MeshStandardMaterial({ color: '#efe9dc', roughness: 0.6 });

export const CUT_MID = -(CUT.from + CUT.span / 2);
const sawn = new THREE.MeshStandardMaterial({ color: '#e9cfa6', roughness: 0.9, side: THREE.DoubleSide });

export interface Layout { nose: number; upper: number; eggs: number[]; trans: number; lower: number; chute: number; motor: number }

/** Centre of each piece along x, assembled and pulled apart. */
export function layouts(r: RocketConfig): { closed: Layout; spread: Layout; length: number } {
  const bayC = r.noseLengthMm + r.upperLengthMm - r.bayLengthMm / 2 - 6;
  const xUp = r.noseLengthMm - bayC, xTr = xUp + r.upperLengthMm, xLo = xTr + r.transitionLengthMm, xEnd = xLo + r.lowerLengthMm;
  const motorL = MOTOR_BY_ID[r.motorId]?.lengthMm ?? 90;
  const eggAt = (i: number) => xUp + 31 + EGG.L / 2 + i * (EGG.L + 9);
  const closed: Layout = {
    nose: xUp - r.noseLengthMm / 2, upper: xUp + r.upperLengthMm / 2, eggs: [0, 1].map(eggAt),
    trans: xTr + r.transitionLengthMm / 2, lower: xLo + r.lowerLengthMm / 2, chute: xLo + 58, motor: xEnd - motorL / 2 + 6,
  };
  const g = 26, half = r.bayLengthMm / 2 + 8;
  const eggs = [0, 1].map(i => -half - g - EGG.L / 2 - (1 - i) * (EGG.L + 12) * (r.eggCount > 1 ? 1 : 0));
  const upper = (r.eggCount ? eggs[0] - EGG.L / 2 : -half) - g - r.upperLengthMm / 2;
  const trans = half + g + r.transitionLengthMm / 2 + 14;
  const chute = trans + r.transitionLengthMm / 2 + g + 62;
  const lower = chute + 62 + g + r.lowerLengthMm / 2;
  const spread: Layout = { upper, nose: upper - r.upperLengthMm / 2 - g - 12 - r.noseLengthMm / 2, eggs, trans, chute, lower, motor: lower + r.lowerLengthMm / 2 + 40 + motorL / 2 };
  return { closed, spread, length: rocketLengthMm(r) };
}

const At = ({ from, to, k, children }: { from: number; to: number; k: React.MutableRefObject<number>; children: React.ReactNode }) => {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => { if (ref.current) ref.current.position.x = from + (to - from) * k.current; });
  return <group ref={ref} position={[from + (to - from) * k.current, 0, 0]}>{children}</group>;
};

/** Stays put until the pieces are pulled past their places. */
const Away = ({ k, by, children }: { k: React.MutableRefObject<number>; by: number; children: React.ReactNode }) => {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => { if (ref.current) ref.current.position.x = Math.max(0, k.current - 1) * by; });
  return <group ref={ref}>{children}</group>;
};

const Bulkhead = ({ x, r, eye }: { x: number; r: number; eye?: 1 | -1 }) => {
  const geo = useMemo(() => { const g = slab(r * 2, r * 2, 5, r - 0.2).clone(); g.rotateZ(Math.PI / 2); return g; }, [r]);
  return (
    <group position={[x, 0, 0]}>
      <mesh castShadow receiveShadow geometry={geo} material={plywood()} position={[2.5, 0, 0]} />
      {eye && <group position={[eye * 9, 0, 0]}><mesh rotation={[Math.PI / 2, 0, 0]} material={M.steel}><torusGeometry args={[5, 1.2, 10, 28]} /></mesh></group>}
    </group>
  );
};

export function NoseCone({ r }: { r: RocketConfig }) {
  const geo = useMemo(() => {
    const L = r.noseLengthMm, R = r.upperOdMm / 2, rho = (R * R + L * L) / (2 * R), pts: [number, number][] = [];
    for (let i = 0; i <= 44; i++) { const x = (i / 44) ** 1.5 * L; pts.push([Math.max(0.01, Math.sqrt(rho * rho - (L - x) ** 2) + R - rho), x - L / 2]); }
    pts.push([R - 1.2, L / 2]);
    return lathe(pts);
  }, [r.noseLengthMm, r.upperOdMm]);
  const shoulder = useMemo(() => tubeGeo(r.upperOdMm / 2 - 1.4, 30, 1.4), [r.upperOdMm]);
  return (
    <group>
      <mesh castShadow geometry={geo} material={paint} />
      <mesh geometry={shoulder} material={cream} position={[r.noseLengthMm / 2 + 12, 0, 0]} />
      <mesh castShadow material={cream} position={[r.noseLengthMm / 2 + 26, 0, 0]} rotation={[0, Math.PI / 2, 0]}><circleGeometry args={[r.upperOdMm / 2 - 1.5, 48]} /></mesh>
    </group>
  );
}

export function UpperTube({ r, cut }: { r: RocketConfig; cut: boolean }) {
  const profile = useMemo(() => tubeProfile(r.upperOdMm / 2, r.upperLengthMm, cut ? 1.5 : 0.9), [r.upperOdMm, r.upperLengthMm, cut]);
  const geo = useMemo(() => lathe(profile, 72, cut), [profile, cut]);
  const bay = r.upperLengthMm / 2 - r.bayLengthMm / 2 - 6, R = r.upperOdMm / 2;
  const hole = Math.max(0.9, (r.ventDiameterIn * 25.4) / 2 * 1.6);
  return (
    <group>
      <mesh castShadow receiveShadow geometry={geo} material={kraft()} />
      {cut && <CutEdges profile={profile} mat={sawn} />}
      {Array.from({ length: r.ventCount }, (_, i) => {
        const a = (i / r.ventCount) * Math.PI * 2 + 0.5;
        if (cut && Math.cos(a) * Math.cos(CUT_MID) + Math.sin(a) * Math.sin(CUT_MID) > Math.cos(CUT.span / 2)) return null;
        return <mesh key={i} position={[bay, Math.sin(a) * (R + 0.08), Math.cos(a) * (R + 0.08)]} rotation={[-a, 0, 0]} material={M.black}><circleGeometry args={[hole, 18]} /></mesh>;
      })}
    </group>
  );
}

export function Transition({ r, cut }: { r: RocketConfig; cut: boolean }) {
  const profile = useMemo<Profile>(() => {
    const a = r.upperOdMm / 2, b = r.lowerOdMm / 2, L = r.transitionLengthMm;
    return [[a - 1.4, -L / 2 - 18], [a - 1.4, -L / 2], [a, -L / 2], [b, L / 2], [b - 1.2, L / 2], [b - 1.2, L / 2 + 22], [b - 3, L / 2 + 22], [b - 3, L / 2], [a - 3, -L / 2], [a - 3, -L / 2 - 18], [a - 1.4, -L / 2 - 18]];
  }, [r.upperOdMm, r.lowerOdMm, r.transitionLengthMm]);
  const geo = useMemo(() => lathe(profile, 72, cut), [profile, cut]);
  return <><mesh castShadow geometry={geo} material={cream} />{cut && <CutEdges profile={profile} mat={cream} />}</>;
}

export function LowerTube({ r, cut }: { r: RocketConfig; cut: boolean }) {
  const R = r.lowerOdMm / 2, L = r.lowerLengthMm;
  // The cut stops short of the fins, which need their tube
  const window = cut ? Math.max(0, L - r.finRootMm - 16) : 0;
  const profile = useMemo(() => tubeProfile(R, window, 1.5), [R, window]);
  const geo = useMemo(() => tubeGeo(R, L - window, 0.9), [R, L, window]);
  const open = useMemo(() => (window ? lathe(profile, 72, true) : null), [profile, window]);
  const motor = MOTOR_BY_ID[r.motorId], mr = (motor?.diameterMm ?? 24) / 2 + 0.8;
  const mount = useMemo(() => tubeGeo(mr + 0.6, (motor?.lengthMm ?? 80) + 6, 0.8), [mr, motor?.lengthMm]);
  const rings = useMemo(() => {
    const s = new THREE.Shape(); s.absarc(0, 0, R - 1, 0, Math.PI * 2, false);
    const h = new THREE.Path(); h.absarc(0, 0, mr + 0.6, 0, Math.PI * 2, true); s.holes.push(h);
    const g = new THREE.ExtrudeGeometry(s, { depth: 3, bevelEnabled: false, curveSegments: 40 }); g.rotateY(Math.PI / 2); return g;
  }, [R, mr]);
  const fin = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, 0); s.lineTo(r.finSweepMm, r.finSpanMm); s.lineTo(r.finSweepMm + r.finTipMm, r.finSpanMm); s.lineTo(r.finRootMm, 0); s.lineTo(0, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: 3, bevelEnabled: true, bevelSize: 0.5, bevelThickness: 0.5, bevelSegments: 2 });
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 160, uv.getY(i) / 80);
    g.translate(0, 0, -1.5);
    return g;
  }, [r.finSweepMm, r.finSpanMm, r.finTipMm, r.finRootMm]);
  return (
    <group>
      <mesh castShadow receiveShadow geometry={geo} material={kraft()} position={[window / 2, 0, 0]} />
      {open && <group position={[(window - L) / 2, 0, 0]}><mesh castShadow receiveShadow geometry={open} material={kraft()} /><CutEdges profile={profile} mat={sawn} /></group>}
      <mesh geometry={mount} material={cream} position={[L / 2 - (motor?.lengthMm ?? 80) / 2, 0, 0]} />
      {[8, (motor?.lengthMm ?? 80) - 4].map(d => <mesh key={d} geometry={rings} material={plywood()} position={[L / 2 - d, 0, 0]} />)}
      {Array.from({ length: r.finCount }, (_, i) => (
        <group key={i} rotation={[((i + 0.5) / r.finCount) * Math.PI * 2, 0, 0]}>
          <mesh castShadow receiveShadow geometry={fin} material={plywood()} position={[L / 2 - r.finRootMm - 4, R - 0.4, 0]} />
        </group>
      ))}
      {[-L * 0.12, L * 0.36].map(x => <Cyl key={x} at={[x, R, 0]} r={3.2} h={4.6} mat={M.white} seg={20} />)}
    </group>
  );
}

const MAKER: Record<string, string> = { AeroTech: '#1f3f77', Cesaroni: '#a32b2b', Estes: '#d94a1f', 'Quest Q-Jet': '#2c7a4b' };
export function MotorModel({ r }: { r: RocketConfig }) {
  const m = MOTOR_BY_ID[r.motorId];
  const R = (m?.diameterMm ?? 24) / 2, L = m?.lengthMm ?? 90;
  const mats = useMemo(() => {
    const map = labelTexture(`motor:${r.motorId}`, 80, 34, MAKER[m?.maker ?? ''] ?? '#2b3033', `${r.motorId}-${r.motorDelayS}`, m?.maker ?? '').clone();
    map.wrapS = map.wrapT = THREE.RepeatWrapping; map.center.set(0.5, 0.5); map.rotation = -Math.PI / 2; map.repeat.set(2, 1); map.needsUpdate = true;
    return new THREE.MeshStandardMaterial({ map, roughness: 0.4 });
  }, [r.motorId, r.motorDelayS, m?.maker]);
  return (
    <group>
      <Cyl at={[0, 0, 0]} r={R} h={L} axis="x" mat={M.black} seg={48} />
      <Cyl at={[-L * 0.04, 0, 0]} r={R + 0.12} h={L * 0.68} axis="x" mat={mats} seg={48} />
      <Cyl at={[L / 2 - 1.5, 0, 0]} r={R + 1.6} h={3} axis="x" mat={M.dull} seg={48} />
      <mesh position={[L / 2 + 2, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={M.dark}><cylinderGeometry args={[R * 0.36, R * 0.6, 6, 32, 1, true]} /></mesh>
      <Cyl at={[L / 2 + 0.2, 0, 0]} r={R * 0.34} h={0.6} axis="x" mat={M.black} />
    </group>
  );
}

const nylonStripes = [nylon, new THREE.MeshStandardMaterial({ color: '#f4efe6', roughness: 0.7 })];
export function PackedChute({ r }: { r: RocketConfig }) {
  const R = Math.min(r.lowerOdMm / 2 - 6, 20);
  return (
    <group>
      {Array.from({ length: 5 }, (_, i) => (
        <mesh key={i} castShadow material={nylonStripes[i % 2]} position={[-34 + i * 17, 0, 0]} rotation={[0, 0, Math.PI / 2]} scale={[1, 1, 1 - (i % 2) * 0.06]}><capsuleGeometry args={[R - Math.abs(i - 2) * 1.6, 6, 8, 28]} /></mesh>
      ))}
      <Lead r={1.1} color="#e8dfcd" points={[[44, 0, 0], [52, 6, 6], [50, -8, 9], [58, -4, -8], [62, 8, -2]]} />
    </group>
  );
}

const foam = M.foam;
function Payload({ r, mood, k, gaze, closed, spread }: { r: RocketConfig; mood: Mood; k: React.MutableRefObject<number>; gaze?: React.MutableRefObject<{ x: number; y: number }>; closed: Layout; spread: Layout }) {
  const cup = useMemo(() => {
    const R = r.upperOdMm / 2 - 2.2;
    return lathe([[12, 0], [R, 0], [R, 15], [18.6, 15], [15, 6], [12, 2], [12, 0]], 48);
  }, [r.upperOdMm]);
  return (
    <>
      {EGG_COLORS.slice(0, r.eggCount).map((color, i) => (
        <At key={color} from={closed.eggs[i]} to={spread.eggs[i]} k={k}>
          {/* Upright when the rocket stands on the pad */}
          <group rotation={[0, 0, Math.PI / 2]}><Egg color={color} mood={mood} gaze={gaze} seed={i * 0.61 + 0.2} /></group>
          <mesh geometry={cup} material={foam} position={[EGG.L / 2 + 3, 0, 0]} rotation={[0, Math.PI, 0]} />
        </At>
      ))}
    </>
  );
}

export type ShellMode = 'xray' | 'solid' | 'open';

/** The whole rocket, wrapped around whatever sled is passed in. */
export const RocketModel = memo(function RocketModel({ r, shell, mood, gaze, children, from = 0, pull }: {
  r: RocketConfig; shell: ShellMode; mood: Mood; gaze?: React.MutableRefObject<{ x: number; y: number }>; children?: React.ReactNode; from?: number;
  /** How far apart the pieces are, when something else decides: 0 is closed, 1 is laid out, more moves them away */ pull?: React.MutableRefObject<number>;
}) {
  useScheme();
  const own = useRef(from), k = pull ?? own;
  useFrame(({ invalidate }, dt) => { if (!pull && !damp(own, shell === 'open' ? 1 : 0, 4.6, dt, 0.001)) invalidate(); }, -1);
  const { closed, spread } = useMemo(() => layouts(r), [r]);
  const cut = shell === 'xray';
  const R = r.upperOdMm / 2 - 2.4, half = r.bayLengthMm / 2;
  return (
    <group>
      <At from={closed.nose} to={spread.nose} k={k}><NoseCone r={r} /></At>
      <At from={closed.upper} to={spread.upper} k={k}><UpperTube r={r} cut={cut} /></At>
      <Payload r={r} mood={mood} k={k} gaze={gaze} closed={closed} spread={spread} />
      <Away k={k} by={-420}><Bulkhead x={-half - 4} r={R} /></Away>
      {children}
      <Away k={k} by={420}><Bulkhead x={half + 1} r={R} eye={1} /></Away>
      <At from={closed.trans} to={spread.trans} k={k}><Transition r={r} cut={cut} /></At>
      <At from={closed.chute} to={spread.chute} k={k}><PackedChute r={r} /></At>
      <At from={closed.lower} to={spread.lower} k={k}><LowerTube r={r} cut={cut} /></At>
      <At from={closed.motor} to={spread.motor} k={k}><MotorModel r={r} /></At>
    </group>
  );
});

/** Balance point, pressure point and overall length, drawn under the rocket. */
/** Drawn lines, so they stay readable on a dark bench. */
const RULE = { light: new THREE.MeshBasicMaterial({ color: '#5d6d66', toneMapped: false }), dark: new THREE.MeshBasicMaterial({ color: '#a9bbb3', toneMapped: false }) };

export function Callouts({ r, electronicsG, night }: { r: RocketConfig; electronicsG: number; night: boolean }) {
  const rule = night ? RULE.dark : RULE.light;
  const s = useMemo(() => stability(r, electronicsG), [r, electronicsG]);
  const L = rocketLengthMm(r), x = (mm: number) => mm - s.bayCenterMm, y = -r.upperOdMm / 2 - 26;
  return (
    <group>
      {([['CG', s.cgMm, 'Center of gravity'], ['CP', s.cpMm, 'Center of pressure']] as const).map(([k, at, title]) => (
        <group key={k} position={[x(at), 0, 0]}>
          <mesh position={[0, y / 2 - 4, r.upperOdMm / 2 + 8]} material={k === 'CG' ? rule : M.red}><boxGeometry args={[0.9, -y + 2, 0.9]} /></mesh>
          <Html position={[0, y - 8, r.upperOdMm / 2 + 8]} center zIndexRange={[4, 0]}><div className={`callout ${k.toLowerCase()}`} title={title}>{k}</div></Html>
        </group>
      ))}
      <group position={[x(L / 2), y - 58, r.upperOdMm / 2 + 8]}>
        <mesh material={rule}><boxGeometry args={[L, 0.7, 0.7]} /></mesh>
        {[-1, 1].map(k => <mesh key={k} position={[(k * L) / 2, 0, 0]} material={rule}><boxGeometry args={[0.7, 12, 0.7]} /></mesh>)}
        <Html position={[0, 0, 0]} center zIndexRange={[4, 0]}><div className="callout length">{Math.round(L)} mm</div></Html>
      </group>
    </group>
  );
}

/** Ply stands for the finished rocket. */
export function RocketStand({ r, height }: { r: RocketConfig; height: number }) {
  const { closed } = layouts(r);
  return (
    <group>
      {([[closed.upper - r.upperLengthMm * 0.22, r.upperOdMm / 2], [closed.lower - r.lowerLengthMm * 0.12, r.lowerOdMm / 2]] as const).map(([x, R]) => {
        const s = new THREE.Shape(), w = R + 16;
        s.moveTo(-w, 0); s.lineTo(w, 0); s.lineTo(w * 0.86, height - 4); s.lineTo(R * 0.94, height - 4);
        s.absarc(0, height, R + 0.6, -0.12, Math.PI + 0.12, true); s.lineTo(-w * 0.86, height - 4); s.lineTo(-w, 0);
        return <mesh key={x} castShadow receiveShadow position={[x - 5, 0, 0]} rotation={[0, Math.PI / 2, 0]} material={plywood()}><extrudeGeometry args={[s, { depth: 10, bevelEnabled: false, curveSegments: 40 }]} /></mesh>;
      })}
    </group>
  );
}
