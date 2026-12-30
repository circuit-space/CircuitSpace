import { memo, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CATALOG_BY_ID } from '../catalog';
import { BOARD_LIFT, BOARD_THICKNESS, BOARD_TOP, bodyOf, pinLocals, type Bit, type Body } from '../catalog/bodies';
import { Box, Cyl, Lead, M, damp, roundedBox, slab } from './kit';
import { boardTexture, flagTexture, labelTexture, lcdTexture, markTexture } from './textures';

/** What a part is doing right now, from the circuit solver. */
export interface Live {
  on: boolean;
  /** 0 to 1: brightness of a lamp or LED,  */
  level: number;
  closed: boolean;
}
const OFF: Live = { on: false, level: 0, closed: true };

type Props = { id: string; live?: Live; color?: string };

export const PartModel = memo(function PartModel({ id, live = OFF, color }: Props) {
  const body = bodyOf(id);
  const P = SHAPES[body.kind] ?? Board;
  return <P id={id} body={body} live={live} tint={color} />;
});

type ShapeProps = { id: string; body: Body; live: Live; tint?: string };

const glowMats = new Map<string, THREE.MeshStandardMaterial>();
function glow(color: string, level: number) {
  const step = Math.round(Math.min(1, level) * 8);
  const key = `${color}${step}`;
  let m = glowMats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.25, transparent: true, opacity: 0.82 + step * 0.0225, emissive: color, emissiveIntensity: step ? 0.5 + step * 0.34 : 0.04, toneMapped: step === 0 });
    glowMats.set(key, m);
  }
  return m;
}

const markMats = new Map<string, THREE.MeshStandardMaterial>();
function markMaterial(text: string) {
  let m = markMats.get(text);
  if (!m) { m = new THREE.MeshStandardMaterial({ map: markTexture(text), transparent: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }); markMats.set(text, m); }
  return m;
}

const boardMats = new Map<string, THREE.MeshStandardMaterial[]>();
function boardMaterials(id: string, body: Body) {
  let m = boardMats.get(id);
  if (!m) {
    m = [
      new THREE.MeshStandardMaterial({ map: boardTexture(id), roughness: 0.42, metalness: 0.05 }),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(body.color ?? '#1d6b46').offsetHSL(0, -0.15, 0.1), roughness: 0.7 }),
    ];
    boardMats.set(id, m);
  }
  return m;
}

const legCache = new Map<string, THREE.InstancedMesh>();
/** Gull-wing legs around a chip, as one draw call. */
function Legs({ w, d }: { w: number; d: number }) {
  const mesh = useMemo(() => {
    const key = `${w}|${d}`;
    const hit = legCache.get(key);
    if (hit) return hit.clone();
    const nx = Math.max(2, Math.floor((w - 0.8) / 0.9)), nz = d >= 5 ? Math.max(2, Math.floor((d - 0.8) / 0.9)) : 0;
    const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.36, 0.3, 0.8), M.tin, (nx + nz) * 2);
    const o = new THREE.Object3D();
    let i = 0;
    for (const s of [-1, 1]) {
      for (let k = 0; k < nx; k++) { o.position.set((k - (nx - 1) / 2) * 0.9, 0.15, s * (d / 2 + 0.25)); o.rotation.set(0, 0, 0); o.updateMatrix(); inst.setMatrixAt(i++, o.matrix); }
      for (let k = 0; k < nz; k++) { o.position.set(s * (w / 2 + 0.25), 0.15, (k - (nz - 1) / 2) * 0.9); o.rotation.set(0, Math.PI / 2, 0); o.updateMatrix(); inst.setMatrixAt(i++, o.matrix); }
    }
    legCache.set(key, inst);
    return inst;
  }, [w, d]);
  return <primitive object={mesh} />;
}

function BitModel({ bit, live }: { bit: Bit; live: Live }) {
  const y = BOARD_TOP;
  switch (bit.t) {
    case 'chip': return (
      <group position={[bit.x, y, bit.z]}>
        <Box at={[0, 0.12, 0]} size={[bit.w, bit.h ?? 1.2, bit.d]} mat={M.chip} r={0.14} />
        <Legs w={bit.w} d={bit.d} />
        <mesh position={[-bit.w / 2 + 0.75, (bit.h ?? 1.2) + 0.125, -bit.d / 2 + 0.75]} rotation={[-Math.PI / 2, 0, 0]} material={M.dull}><circleGeometry args={[0.28, 16]} /></mesh>
        {bit.mark && <mesh position={[0, (bit.h ?? 1.2) + 0.13, 0]} rotation={[-Math.PI / 2, 0, 0]} material={markMaterial(bit.mark)}><planeGeometry args={[bit.w * 0.84, bit.w * 0.42]} /></mesh>}
      </group>
    );
    case 'can': return <Box at={[bit.x, y, bit.z]} size={[bit.w, bit.h ?? 2.4, bit.d]} mat={M.tin} r={0.3} />;
    case 'patch': return (
      <group position={[bit.x, y, bit.z]}>
        <Box at={[0, 0, 0]} size={[bit.w, 4, bit.w]} mat={M.ceramic} r={0.35} />
        <mesh position={[0, 4.03, 0]} rotation={[-Math.PI / 2, 0, 0]} material={M.tin}><planeGeometry args={[bit.w * 0.76, bit.w * 0.76]} /></mesh>
        <mesh position={[bit.w * 0.08, 4.05, bit.w * 0.04]} rotation={[-Math.PI / 2, 0, 0]} material={M.dull}><circleGeometry args={[0.8, 20]} /></mesh>
      </group>
    );
    case 'usb': return (
      <group position={[bit.x, y, bit.z]}>
        <Box at={[0, 0, 0]} size={[7.4, 3.2, 8.9]} mat={M.steel} r={1.1} />
        <mesh position={[-3.72, 1.6, 0]} rotation={[0, -Math.PI / 2, 0]} material={M.black}><planeGeometry args={[7.4, 1.7]} /></mesh>
      </group>
    );
    case 'term': {
      const pins = pinCount(bit.pins.length);
      return (
        <group position={[bit.x, y, bit.z]}>
          <Box at={[0, 0, 0]} size={[7, 8, pins * termPitch(bit.pins.length)]} mat={M.blue} r={0.5} />
          {bit.pins.map((p, i) => {
            const z = (i - (bit.pins.length - 1) / 2) * termPitch(bit.pins.length);
            return (
              <group key={p} position={[0, 0, z]}>
                <Cyl at={[-Math.sign(bit.x) * 0.4, 7.5, 0]} r={1.35} h={0.7} mat={M.dull} />
                <Box at={[-Math.sign(bit.x) * 0.4, 8.12, 0]} size={[2.2, 0.12, 0.42]} mat={M.black} r={0.05} />
                <mesh position={[Math.sign(bit.x) * 3.53, 3.2, 0]} rotation={[0, (Math.sign(bit.x) * Math.PI) / 2, 0]} material={M.black}><circleGeometry args={[1.15, 20]} /></mesh>
              </group>
            );
          })}
        </group>
      );
    }
    case 'led': return (
      <mesh position={[bit.x, y + 0.45, bit.z]} geometry={roundedBox(1.8, 0.9, 1.1, 0.25)} material={glow(bit.c, live.on ? 1 : 0)} />
    );
    case 'cap': return (
      <group position={[bit.x, y, bit.z]}>
        <Cyl at={[0, 0, 0]} r={bit.r} h={bit.h} mat={M.tin} />
        <Box at={[0, 0, 0]} size={[bit.r * 2.2, 0.7, bit.r * 2.2]} mat={M.black} r={0.2} />
        <Box at={[-bit.r * 0.62, bit.h - 0.02, 0]} size={[bit.r * 0.5, 0.06, bit.r * 1.3]} mat={M.black} r={0.02} />
      </group>
    );
    case 'coil': return (
      <group position={[bit.x, y, bit.z]}>
        <Box at={[0, 0, 0]} size={[bit.w, 3, bit.w]} mat={M.dark} r={0.8} />
        <Cyl at={[0, 3, 0]} r={bit.w * 0.36} h={0.08} mat={M.copper} />
      </group>
    );
    case 'buzz': return (
      <group position={[bit.x, y, bit.z]}>
        <Cyl at={[0, 0, 0]} r={bit.r} h={5.4} mat={M.black} />
        <Cyl at={[0, 5.36, 0]} r={bit.r * 0.24} h={0.1} mat={M.dull} />
      </group>
    );
    case 'btn': return (
      <group position={[bit.x, y, bit.z]}>
        <Box at={[0, 0, 0]} size={[3.6, 1.6, 3.6]} mat={M.tin} r={0.25} />
        <Cyl at={[0, 1.6, 0]} r={0.95} h={0.7} mat={M.black} />
      </group>
    );
    case 'sd': return (
      <group position={[bit.x, y, bit.z]}>
        <Box at={[0, 0, 0]} size={[14.5, 1.9, 14]} mat={M.steel} r={0.3} />
        <Box at={[4.6, 0.5, 0]} size={[9, 0.8, 11]} mat={M.black} r={0.3} />
      </group>
    );
    case 'baro': return (
      <group position={[bit.x, y, bit.z]}>
        <Box at={[0, 0, 0]} size={[3.4, 1.5, 3]} mat={M.tin} r={0.3} />
        <Cyl at={[0.6, 1.49, 0.4]} r={0.32} h={0.04} mat={M.black} />
      </group>
    );
    case 'cell': return (
      <group position={[bit.x, y, bit.z]}>
        <Cyl at={[0, 0.2, 0]} r={bit.r} h={2.6} mat={M.steel} seg={40} />
        <Box at={[0, 2.8, 0]} size={[bit.r * 1.6, 0.3, 2.4]} mat={M.gold} r={0.12} />
      </group>
    );
    case 'ant': {
      const s = Math.sign(bit.x) || 1;
      return (
        <group position={[bit.x, y, bit.z]}>
          <Cyl at={[0, 0, 0]} r={1.5} h={1.6} mat={M.gold} />
          <Lead r={0.55} color="#24282a" points={[[0, 1.6, 0], [s * 4, 5, 0], [s * 7, bit.len * 0.35, 0], [s * 5, bit.len * 0.62, 0]]} />
        </group>
      );
    }
  }
}
const termPitch = (n: number) => (n > 2 ? 4.4 : 5);
const pinCount = (n: number) => n;

function Board({ id, body, live }: ShapeProps) {
  const pins = pinLocals(id);
  const def = CATALOG_BY_ID[id];
  const flat = (def?.pins ?? []).filter(p => pins[p.id][1] < 5.5);
  const rows = [1, -1].map(s => flat.filter(p => Math.sign(pins[p.id][2]) === s)).filter(r => r.length);
  const corners: [number, number, number][] = body.w > 34 && !rows.length ? [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => [a * (body.w / 2 - 2.2), b * (body.d / 2 - 2.2), 1.1]) : [];
  return (
    <group>
      {rows.map((row, i) => {
        const xs = row.map(p => pins[p.id][0]);
        const x0 = Math.min(...xs) - 1.27, x1 = Math.max(...xs) + 1.27;
        return <Box key={i} at={[(x0 + x1) / 2, 0, pins[row[0].id][2]]} size={[x1 - x0, BOARD_LIFT, 2.5]} mat={M.black} r={0.2} />;
      })}
      {!rows.length && [[-1, -1], [1, 1], [-1, 1], [1, -1]].map(([a, b]) => (
        <Cyl key={`${a}${b}`} at={[a * (body.w / 2 - 2.2), 0, b * (body.d / 2 - 2.2)]} r={1.5} h={BOARD_LIFT} mat={M.nylon} seg={16} />
      ))}
      <mesh castShadow receiveShadow position={[0, BOARD_LIFT, 0]} geometry={slab(body.w, body.d, BOARD_THICKNESS, 1.4, corners)} material={boardMaterials(id, body)} />
      {flat.map(p => <group key={p.id}><Cyl at={[pins[p.id][0], BOARD_TOP, pins[p.id][2]]} r={0.84} r2={0.42} h={0.46} mat={M.tin} seg={14} /><Cyl at={[pins[p.id][0], BOARD_TOP - 0.2, pins[p.id][2]]} r={0.36} h={1.1} mat={M.gold} seg={10} /></group>)}
      {body.bits?.map((b, i) => <BitModel key={i} bit={b} live={live} />)}
    </group>
  );
}

const wrapMats = new Map<string, THREE.MeshStandardMaterial[]>();
/** Six box faces with a printed label on top. */
function wrapped(key: string, w: number, d: number, base: string, title: string, sub: string, ink?: string, band?: string, metal = 0.1) {
  let m = wrapMats.get(key);
  if (!m) {
    const side = new THREE.MeshStandardMaterial({ color: base, roughness: 0.38, metalness: metal });
    const top = new THREE.MeshStandardMaterial({ map: labelTexture(key, w, d, base, title, sub, ink, band), roughness: 0.36, metalness: metal });
    m = [side, side, top, side, side, side];
    wrapMats.set(key, m);
  }
  return m;
}

function Lipo({ id, body }: ShapeProps) {
  const { w, d, h } = body;
  const [title, cap] = [body.silk!.split(' ')[0] + ' LiPo', body.silk!.split(' ').slice(1).join(' ')];
  const p = body.pins!;
  const light = body.color === '#9aa7ad';
  return (
    <group>
      <Box at={[0, 0, 0]} size={[w, h, d]} r={Math.min(h * 0.32, 2.6)} mat={wrapped(id, w, d, body.color!, title, cap, light ? '#1d2628' : '#fff', light ? '#f2541b' : '#ffc531', light ? 0.5 : 0.08)} />
      <Box at={[-w / 2 + 1.2, h * 0.12, 0]} size={[2.6, h * 0.76, d * 0.94]} mat={M.gold} r={0.6} />
      {(['pos', 'neg'] as const).map((k, i) => (
        <Lead key={k} r={0.75} color={i ? '#22272a' : '#d8352a'} points={[[w / 2 - 1, h * 0.5, p[k][2] * 1.4], [w / 2 + 3, h * 0.72, p[k][2] * 1.5], [p[k][0] - 3, p[k][1] + 0.6, p[k][2]], [p[k][0], p[k][1], p[k][2]]]} />
      ))}
      <Box at={[p.pos[0] + 1.6, p.pos[1] - 2.2, 0]} size={[5.2, 4.4, Math.abs(p.pos[2]) * 2 + 3.2]} mat={M.white} r={0.5} />
    </group>
  );
}

function NineVolt({ id, body }: ShapeProps) {
  const p = body.pins!;
  return (
    <group>
      <Box at={[0, 0, 0]} size={[body.w - 3, body.h, body.d]} r={1.8} mat={wrapped(id, body.w, body.d, '#262a2c', '9 V alkaline', '550 mAh', '#ffffff', '#c98b4c', 0.45)} />
      <Box at={[body.w / 2 - 1.2, 1, 0]} size={[3.4, body.h - 2, body.d - 2]} mat={M.dull} r={0.6} />
      <Box at={[body.w / 2 + 1.4, 1.4, 0]} size={[2, body.h - 2.8, 21]} mat={M.black} r={0.8} />
      {(['pos', 'neg'] as const).map((k, i) => <Cyl key={k} at={[p[k][0], p[k][1], p[k][2]]} r={i ? 3.2 : 2.6} h={1.6} axis="x" mat={M.dull} />)}
    </group>
  );
}

function Cell({ body }: ShapeProps) {
  const r = body.d / 2;
  const wrap = useMemo(() => new THREE.MeshStandardMaterial({ color: body.color, roughness: 0.35 }), [body.color]);
  return (
    <group>
      <Cyl at={[0, r, 0]} r={r} h={body.w - 2} axis="x" mat={wrap} seg={44} />
      <Cyl at={[body.w / 2 - 0.8, r, 0]} r={r * 0.42} h={2.2} axis="x" mat={M.steel} />
      <Cyl at={[-body.w / 2 + 0.7, r, 0]} r={r * 0.94} h={0.8} axis="x" mat={M.steel} seg={44} />
      {[-1, 1].map(s => <Box key={s} at={[s * 23, 0, 0]} size={[7, r * 0.8, body.d + 1]} mat={M.dark} r={0.8} />)}
    </group>
  );
}

function Servo({ body, live }: ShapeProps) {
  const horn = useRef<THREE.Group>(null);
  const angle = useRef(0);
  const big = body.w > 40;
  const { d, h } = body;
  const L = big ? 40 : 23, deep = d * 0.76;
  const shell = useMemo(() => new THREE.MeshStandardMaterial({ color: body.color, roughness: 0.32, transparent: !big, opacity: big ? 1 : 0.94 }), [body.color, big]);
  useFrame(({ clock, invalidate }, dt) => {
    // While powered, sweep the way a servo test does
    const done = damp(angle, live.on ? Math.sin(clock.elapsedTime * 1.6) * 0.7 : 0, 9, dt);
    if (horn.current) horn.current.rotation.z = angle.current;
    if (live.on || !done) invalidate();
  });
  const zBack = -d / 2 + deep / 2;
  return (
    <group>
      <Box at={[0, 0, zBack]} size={[L, h, deep]} r={0.7} mat={shell} />
      <Box at={[0, h * 0.06, zBack + deep * 0.22]} size={[body.w, h * 0.88, 2.4]} r={0.6} mat={shell} />
      {[-1, 1].map(s => <Cyl key={s} at={[s * (body.w / 2 - 2.3), h / 2, zBack + deep * 0.22]} r={1.1} h={2.6} axis="z" mat={M.black} />)}
      <Cyl at={[-L * 0.24, h / 2, zBack + deep / 2 + 1.2]} r={h * 0.44} h={2.6} axis="z" mat={shell} />
      <Cyl at={[-L * 0.24, h / 2, zBack + deep / 2 + 3.2]} r={h * 0.2} h={2.4} axis="z" mat={M.brass} />
      <group ref={horn} position={[-L * 0.24, h / 2, zBack + deep / 2 + 4]}>
        <mesh castShadow geometry={roundedBox(big ? 26 : 17, big ? 6 : 4, 1.5, 0.7)} material={M.white} position={[big ? 7 : 4.6, 0, 0]} />
        <Cyl at={[0, 0, 0.4]} r={big ? 4 : 2.8} h={2.2} axis="z" mat={M.white} />
        <Cyl at={[0, 0, 1.6]} r={1} h={0.4} axis="z" mat={M.dull} />
      </group>
      {[[0, '#d8352a'], [2.6, '#6b4326'], [-2.6, '#f08a24']].map(([z, c]) => (
        <Lead key={c} r={0.7} color={c as string} points={[[-L / 2 + 1, 4, (z as number) * 0.5 + zBack - deep * 0.2], [-L / 2 - 2, 4.4, (z as number) * 0.8], [-body.w / 2 - 4, 3, z as number]]} />
      ))}
      <Box at={[-body.w / 2 - 4, 1.6, 0]} size={[4, 2.8, 8]} mat={M.black} r={0.3} />
    </group>
  );
}

function Buzzer({ body }: ShapeProps) {
  return (
    <group>
      <Cyl at={[0, 0, 0]} r={7} h={body.h} mat={M.black} seg={40} />
      <Cyl at={[0, body.h, 0]} r={1.5} h={0.06} mat={M.dull} />
      {[-3.8, 3.8].map(x => <Lead key={x} r={0.42} mat={M.tin} points={[[x, 0.5, 5], [x, 0.6, 6.6], [x, 1, 7.6]]} />)}
    </group>
  );
}

function Led({ id, body, live, tint }: ShapeProps) {
  const lit = live.level;
  const lens = glow(tint ?? body.color!, lit);
  return (
    <group>
      <Cyl at={[0, 2, 0]} r={2.9} h={1} mat={lens} />
      <Cyl at={[0, 3, 0]} r={2.5} h={4} mat={lens} />
      <mesh position={[0, 7, 0]} material={lens}><sphereGeometry args={[2.5, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
      {lit > 0.05 && <pointLight position={[0, 8, 0]} color={tint ?? body.color} intensity={lit * 34} distance={8} decay={1.8} />}
      {CATALOG_BY_ID[id].pins.map(p => { const at = body.pins![p.id]; return <Lead key={p.id} r={0.3} mat={M.tin} points={[[at[0] * 0.8, 2.4, 0], [at[0], 1, 0.6], [at[0], 0.7, 2], at]} />; })}
    </group>
  );
}

const BANDS = ['#1b1b1b', '#6a3f1e', '#c5321f', '#e9762b', '#efcf3a', '#3a8f4b', '#2d5fb3', '#7d4aa8', '#8a8f91', '#f2f2f2'];
function Axial({ id, body }: ShapeProps) {
  const isR = id.includes('resistor');
  const value = id === 'pullup_resistor' ? 4700 : 10000;
  const digits = String(value);
  const bands = [BANDS[Number(digits[0])], BANDS[Number(digits[1])], BANDS[digits.length - 2], '#c9a24c'];
  const skin = useMemo(() => new THREE.MeshStandardMaterial({ color: body.color, roughness: 0.5 }), [body.color]);
  const pins = Object.values(body.pins!);
  return (
    <group>
      <Lead r={0.34} mat={M.tin} points={[[pins[0][0], pins[0][1], 0], [-5.4, 1.9, 0], [0, 2, 0], [5.4, 1.9, 0], [pins[1][0], pins[1][1], 0]]} />
      <Cyl at={[0, 2, 0]} r={isR ? 1.15 : 1.3} h={6.4} axis="x" mat={skin} />
      {isR && [-1, 1].map(s => <Cyl key={s} at={[s * 2.5, 2, 0]} r={1.38} h={1.7} axis="x" mat={skin} />)}
      {isR ? bands.map((c, i) => <Cyl key={i} at={[[-2.5, -1, 0.3, 2.5][i], 2, 0]} r={i === 0 || i === 3 ? 1.41 : 1.18} h={0.6} axis="x" mat={bandMat(c)} />)
        : <Cyl at={[2.3, 2, 0]} r={1.33} h={0.8} axis="x" mat={M.tin} />}
    </group>
  );
}
const bandMats = new Map<string, THREE.MeshStandardMaterial>();
const bandMat = (c: string) => { if (!bandMats.has(c)) bandMats.set(c, new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 })); return bandMats.get(c)!; };

function Legged({ body, children }: { body: Body; children: React.ReactNode }) {
  return <group>{children}{Object.entries(body.pins!).map(([k, at]) => <Lead key={k} r={0.36} mat={M.tin} points={[[at[0], 2.6, 0], [at[0], 1.1, 0.7], [at[0], 0.7, 2], at]} />)}</group>;
}
const Radial = ({ body }: ShapeProps) => (
  <Legged body={body}>
    <Cyl at={[0, 1.4, 0]} r={3.8} h={10.4} mat={bandMat(body.color!)} seg={36} />
    <Cyl at={[0, 11.75, 0]} r={3.2} h={0.1} mat={M.tin} seg={36} />
    <Box at={[3.55, 2, 0]} size={[0.7, 9, 2.2]} mat={M.white} r={0.2} />
  </Legged>
);
const To92 = ({ body }: ShapeProps) => (
  <Legged body={body}><mesh castShadow position={[0, 5.4, 0]} material={M.black}><cylinderGeometry args={[2.4, 2.4, 4.8, 28, 1, false, -Math.PI * 0.32, Math.PI * 1.64]} /></mesh><Box at={[0, 3, 1.1]} size={[3.6, 4.8, 1.2]} mat={M.black} r={0.2} /></Legged>
);
const To220 = ({ body }: ShapeProps) => (
  <Legged body={body}>
    <Box at={[0, 2.6, 0]} size={[10, 9, 4.4]} mat={M.black} r={0.3} />
    <Box at={[0, 2.6, -1.6]} size={[10, 15.6, 1.2]} mat={M.tin} r={0.3} />
    <Cyl at={[0, 15, -1.6]} r={1.8} h={1.4} axis="z" mat={M.dark} />
  </Legged>
);

function useSlide(target: number, speed = 14) {
  const ref = useRef<THREE.Group>(null);
  const v = useRef(target);
  useFrame(({ invalidate }, dt) => {
    if (v.current !== target && !damp(v, target, speed, dt, 0.004)) invalidate();
    if (ref.current) ref.current.userData.v = v.current;
  });
  return { ref, v };
}

function Slide({ body, live }: ShapeProps) {
  const { v } = useSlide(live.closed ? 1 : 0);
  const knob = useRef<THREE.Group>(null);
  useFrame(() => { if (knob.current) knob.current.position.x = -2.6 + v.current * 5.2; });
  return (
    <group>
      <Box at={[0, 0, 0]} size={[body.w, 6, body.d]} mat={M.tin} r={0.5} />
      <Box at={[0, 5.95, 0]} size={[12, 0.3, 4.6]} mat={M.black} r={0.1} />
      <group ref={knob}><Box at={[0, 6, 0]} size={[5, 4.6, 3.6]} mat={M.black} r={0.5} /></group>
      {[-8, 8].map(x => <Box key={x} at={[x, 1.6, body.d / 2]} size={[1.8, 2.8, 1.6]} mat={M.tin} r={0.2} />)}
    </group>
  );
}

function Screw({ live }: ShapeProps) {
  const { v } = useSlide(live.closed ? 1 : 0, 7);
  const screw = useRef<THREE.Group>(null);
  useFrame(() => { if (screw.current) { screw.current.position.y = 2.6 * (1 - v.current); screw.current.rotation.y = v.current * Math.PI * 5; } });
  return (
    <group>
      <Box at={[0, 0, 0]} size={[20, 3, 12]} mat={M.nylon} r={0.8} />
      <Box at={[-6, 3, 0]} size={[7, 3.4, 10]} mat={M.brass} r={0.4} />
      <Box at={[6, 3, 0]} size={[7, 3.4, 10]} mat={M.brass} r={0.4} />
      <group ref={screw}>
        <Cyl at={[0, 1, 0]} r={1.5} h={6} mat={M.steel} />
        <Cyl at={[0, 6.4, 0]} r={4.4} h={2.6} mat={M.steel} seg={36} />
        <Box at={[0, 8.72, 0]} size={[6.8, 0.34, 1]} mat={M.black} r={0.1} />
        <Box at={[0, 8.72, 0]} size={[1, 0.34, 6.8]} mat={M.black} r={0.1} />
      </group>
      {[-8, 8].map(x => <Cyl key={x} at={[x, 6.4, 0]} r={1.3} h={0.8} mat={M.dull} />)}
    </group>
  );
}

const flagMat = () => { let m = flagRef.m; if (!m) m = flagRef.m = new THREE.MeshStandardMaterial({ map: flagTexture(), roughness: 0.8, side: THREE.DoubleSide }); return m; };
const flagRef: { m?: THREE.MeshStandardMaterial } = {};
function PullPin({ live }: ShapeProps) {
  const { v } = useSlide(live.closed ? 1 : 0, 7);
  const pin = useRef<THREE.Group>(null);
  useFrame(() => { if (pin.current) { pin.current.position.z = -v.current * 34; pin.current.position.y = Math.sin(v.current * Math.PI) * 3; pin.current.visible = v.current < 0.985; } });
  const cloth = useMemo(() => {
    const g = new THREE.PlaneGeometry(44, 8, 18, 1);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) + 22) * 0.22) * 1.5);
    g.computeVertexNormals();
    return g;
  }, []);
  return (
    <group>
      <Box at={[0, 0, 0]} size={[24, 9, 13]} mat={M.dark} r={1.2} />
      <Box at={[0, 9, 0]} size={[15, 0.3, 8]} mat={M.orange} r={0.1} />
      <Cyl at={[0, 4.6, -6.6]} r={1.6} h={0.6} axis="z" mat={M.dull} />
      {[-9.5, 9.5].map(x => <Box key={x} at={[x, 2.4, 6.6]} size={[2.4, 3.2, 1.8]} mat={M.tin} r={0.2} />)}
      <group ref={pin}>
        <Cyl at={[0, 4.6, -9]} r={0.9} h={14} axis="z" mat={M.steel} />
        <mesh position={[0, 4.6, -18]} rotation={[Math.PI / 2, 0, 0]} material={M.steel}><torusGeometry args={[3, 0.55, 10, 28]} /></mesh>
        <mesh castShadow position={[22, 2.4, -21]} rotation={[-Math.PI / 2 + 0.12, 0, 0]} geometry={cloth} material={flagMat()} />
      </group>
    </group>
  );
}

function Lamp({ body, live, tint }: ShapeProps) {
  const c = tint ?? body.color!;
  return (
    <group>
      <Cyl at={[0, 0, 0]} r={6} h={4} mat={M.steel} seg={40} />
      <mesh position={[0, 4, 0]} material={glow(c, live.level)}><sphereGeometry args={[4.8, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
      {live.level > 0.05 && <pointLight position={[0, 12, 0]} color={c} intensity={live.level * 54} distance={11} decay={1.8} />}
      {[-3, 3].map(x => <Box key={x} at={[x, 0.8, 6]} size={[1.8, 2.4, 1.4]} mat={M.tin} r={0.2} />)}
    </group>
  );
}

const Fuse = () => (
  <group>
    <Box at={[0, 0, 0]} size={[26, 2.4, 8]} mat={M.black} r={0.6} />
    {[-9.6, 9.6].map(x => <group key={x}><Box at={[x, 2.2, 0]} size={[4.6, 3, 5.6]} mat={M.brass} r={0.4} /><Cyl at={[x, 5.4, 0]} r={2.75} h={5} axis="x" mat={M.tin} /></group>)}
    <Cyl at={[0, 5.4, 0]} r={2.5} h={15} axis="x" mat={M.glass} />
    <Lead r={0.22} mat={M.tin} points={[[-8, 5.4, 0], [-3, 5.1, 0], [3, 5.6, 0], [8, 5.4, 0]]} />
  </group>
);

const Terminal = ({ body }: ShapeProps) => (
  <group>
    <Box at={[0, 0, 0]} size={[body.w, body.h - 1, body.d]} mat={M.green} r={0.5} />
    {Object.entries(body.pins!).map(([k, at]) => (
      <group key={k}>
        <Cyl at={[at[0], body.h - 1.2, -0.6]} r={1.7} h={0.8} mat={M.dull} />
        <Box at={[at[0], body.h - 0.46, -0.6]} size={[2.8, 0.12, 0.5]} mat={M.black} r={0.05} />
        <mesh position={[at[0], 5, body.d / 2 + 0.04]} material={M.black}><circleGeometry args={[1.5, 20]} /></mesh>
      </group>
    ))}
  </group>
);
const Jst = ({ body }: ShapeProps) => (
  <group>
    <Box at={[0, 0, 0]} size={[body.w, body.h, body.d]} mat={M.white} r={0.5} />
    {Object.entries(body.pins!).map(([k, at]) => <Box key={k} at={[at[0], at[1] - 0.6, body.d / 2]} size={[0.9, 1.2, 1]} mat={M.gold} r={0.1} />)}
  </group>
);
const Header = ({ body }: ShapeProps) => (
  <group>
    <Box at={[0, 0, 0]} size={[body.w, 2.6, body.d]} mat={M.black} r={0.3} />
    {Object.entries(body.pins!).map(([k, at]) => <Box key={k} at={[at[0], 1, 0]} size={[0.64, 7.6, 0.64]} mat={M.gold} r={0.1} />)}
  </group>
);
const Barrel = ({ body }: ShapeProps) => (
  <group>
    <Box at={[0, 0, 0]} size={[body.w, body.h - 0.4, body.d]} mat={M.black} r={0.7} />
    <Cyl at={[body.w / 2 + 0.1, 5.6, 0]} r={3.3} h={0.6} axis="x" mat={M.dull} />
    <Cyl at={[body.w / 2 + 0.3, 5.6, 0]} r={1} h={1} axis="x" mat={M.gold} />
    {Object.entries(body.pins!).map(([k, at]) => <Box key={k} at={[at[0], at[1] - 0.8, at[2]]} size={[1.6, 1.6, 1.6]} mat={M.tin} r={0.2} />)}
  </group>
);
const Usb = ({ body }: ShapeProps) => (
  <group>
    <Box at={[0, 0, 0]} size={[body.w, 1.4, body.d]} mat={M.blue} r={0.4} />
    <Box at={[-3, 1.4, 0]} size={[7.4, 3.2, 8.9]} mat={M.steel} r={1.1} />
    {Object.entries(body.pins!).map(([k, at]) => <Cyl key={k} at={[at[0], 1.2, at[2]]} r={0.5} h={0.8} mat={M.gold} seg={12} />)}
  </group>
);

const lcdMat = (text: string, unit: string) => new THREE.MeshStandardMaterial({ map: lcdTexture(text, unit), roughness: 0.2 });
function AltiCase({ body }: ShapeProps) {
  const shell = bandMat(body.color!);
  const lcd = useMemo(() => lcdMat('800', 'ft'), []);
  return (
    <group>
      <Box at={[0, 0, 0]} size={[body.w, body.h - 1, body.d]} mat={shell} r={3.4} />
      <Box at={[0, body.h - 1.4, 0]} size={[body.w - 5, 0.9, body.d - 4]} mat={M.black} r={0.4} />
      <mesh position={[-4, body.h - 0.44, 0]} rotation={[-Math.PI / 2, 0, 0]} material={lcd}><planeGeometry args={[24, 11]} /></mesh>
      <Cyl at={[15.5, body.h - 0.6, 0]} r={3} h={0.7} mat={shell} />
      <mesh position={[-body.w / 2 - 1, body.h * 0.5, 0]} rotation={[0, 0, 0]} material={M.steel}><torusGeometry args={[2.6, 0.5, 10, 24]} /></mesh>
    </group>
  );
}
function ChuteRelease({ body }: ShapeProps) {
  const lcd = useMemo(() => lcdMat('400', 'ft'), []);
  return (
    <group>
      <Box at={[0, 0, 0]} size={[body.w, body.h - 0.6, body.d]} mat={M.dark} r={3.4} />
      <Box at={[0, body.h - 0.9, 0]} size={[body.w - 7, 0.6, body.d - 7]} mat={M.black} r={0.3} />
      <mesh position={[-7, body.h - 0.24, 0]} rotation={[-Math.PI / 2, 0, 0]} material={lcd}><planeGeometry args={[22, 12]} /></mesh>
      {[-5, 5].map(z => <Cyl key={z} at={[14, body.h - 0.4, z]} r={2.6} h={0.8} mat={M.orange} />)}
      <Cyl at={[body.w / 2, body.h * 0.45, 8]} r={1.4} h={7} axis="x" mat={M.steel} />
      <mesh position={[0, body.h * 0.42, body.d / 2 + 2.4]} material={M.rubber} rotation={[Math.PI / 2, 0, 0]} scale={[1, 0.24, 1]}><torusGeometry args={[25, 1.1, 8, 48]} /></mesh>
    </group>
  );
}

const SHAPES: Record<Body['kind'], (p: ShapeProps) => React.ReactNode> = {
  pcb: Board, lipo: Lipo, '9v': NineVolt, cell: Cell, servo: Servo, buzzer: Buzzer, led: Led, axial: Axial, radial: Radial,
  to92: To92, to220: To220, slide: Slide, screw: Screw, pullpin: PullPin, lamp: Lamp, fuse: Fuse,
  terminal: Terminal, jst: Jst, header: Header, barrel: Barrel, usb: Usb,
  alticase: AltiCase, chuterelease: ChuteRelease,
};
