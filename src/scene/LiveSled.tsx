import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { ComponentInstance, Project } from '../types';
import { CATALOG_BY_ID } from '../catalog';
import { bodyOf } from '../catalog/bodies';
import { solveCircuit } from '../electrical/circuit';
import { partIsOnBoard, wireRun, type Run } from '../electrical/harness';
import { boardOf } from '../rocket/config';
import { flows, liveOf } from './Bench';
import { reducedMotion } from './kit';
import { PartModel, type Live } from './PartModel';
import { Board, Corners } from './Sled';
import { GrowWire } from './Wires';

const NONE: ReadonlySet<string> = new Set(), OFF: Live = { on: false, level: 0, closed: true };
/** The order someone would add parts in: power first, then the boards, then the small ones. */
const rank = (c: ComponentInstance) => { const d = CATALOG_BY_ID[c.definitionId]; return d?.isSource ? 0 : d?.switchKind ? 1 : d?.isRegulator ? 2 : bodyOf(c.definitionId).w < 14 ? 4 : 3; };
const ORDER: Record<Run['role'], number> = { power: 0, ground: 1 } as Record<Run['role'], number>;

/** A part that floats above its place until it is wanted, then drops in and settles with a small bounce. */
function Dropping({ c, y, i, rise, wanted, landed, live, bad, start }: { c: ComponentInstance; y: number; i: number; rise: number; wanted: () => boolean; landed: Map<string, boolean>; live: Live; bad: boolean; start: boolean }) {
  const ref = useRef<THREE.Group>(null), s = useRef({ y: start ? 0 : rise, v: 0 }), b = c.bench!, f = bodyOf(c.definitionId);
  useFrame(({ clock }, dt) => {
    const p = s.current, down = wanted(), t = clock.elapsedTime, still = reducedMotion();
    const to = down ? 0 : rise + (still ? 0 : Math.sin(t * 1.1 + i * 1.7) * 2.2);
    if (still) { p.y = to; p.v = 0; } else for (let left = Math.min(dt, 0.05); left > 0; left -= 0.008) {
      const h = Math.min(left, 0.008);
      p.v += ((to - p.y) * (down ? 150 : 46) - p.v * (down ? 17 : 11)) * h; p.y += p.v * h;
      if (down && p.y < 0) { p.y = -p.y * 0.3; p.v = -p.v * 0.32; }
    }
    if (down && Math.abs(p.y) < 0.02 && Math.abs(p.v) < 0.6) { p.y = 0; p.v = 0; }
    landed.set(c.id, down && p.y < 1.2);
    const lift = Math.min(1, p.y / Math.max(1, rise));
    ref.current!.position.y = p.y;
    ref.current!.rotation.set(Math.sin(i * 2.4) * 0.16 * lift, Math.cos(i * 1.9) * 0.22 * lift, Math.cos(i * 3.1) * 0.14 * lift);
  });
  return (
    <group position={[b.u, y, b.v]} rotation={[b.side === -1 ? Math.PI : 0, 0, 0]}>
      <group rotation={[0, (-b.rot * Math.PI) / 180, 0]}>
        {bad && <Corners w={f.w} d={f.d} bad />}
        <group ref={ref}><PartModel id={c.definitionId} live={live} /></group>
      </group>
    </group>
  );
}

/** A sled whose parts and wires come and go. `part` and `wire` are asked every frame whether each one should be in place. */
export function LiveSled({ project, part, wire, power, bad, ready = true, spread = 1 }: {
  project: Project; part: (i: number, of: number) => boolean; wire: (i: number, of: number, run: Run) => boolean; power: boolean; /** Definition of a part to mark in red */ bad?: string; /** Start with everything in place */ ready?: boolean; /** How high the parts float */ spread?: number;
}) {
  const board = useMemo(() => boardOf(project), [project]), sheet = project.sheets[0];
  const parts = useMemo(() => sheet.components.filter(c => c.bench && CATALOG_BY_ID[c.definitionId] && partIsOnBoard(c, board)).sort((a, b) => rank(a) - rank(b) || a.bench!.u - b.bench!.u), [sheet, board]);
  const runs = useMemo(() => sheet.wires.flatMap(w => wireRun(sheet, w, board) ?? []).filter(r => r.frame === 'board').sort((a, b) => (ORDER[a.role] ?? 2) - (ORDER[b.role] ?? 2)), [sheet, board]);
  const sol = useMemo(() => solveCircuit(sheet, { open: NONE }), [sheet]), flow = useMemo(() => flows(sheet, runs, sol), [sheet, runs, sol]);
  const landed = useMemo(() => new Map<string, boolean>(parts.map(c => [c.id, ready])), [parts, ready]);
  return (
    <group>
      <Board board={board} />
      {parts.map((c, i) => (
        <Dropping key={c.id} c={c} i={i} y={(c.bench!.side * board.thickness) / 2} rise={(24 + ((i * 37) % 5) * 9) * spread} start={ready} wanted={() => part(i, parts.length)} landed={landed} live={power ? liveOf(c, sol, NONE) : OFF} bad={bad === c.definitionId} />
      ))}
      {runs.map((r, i) => <GrowWire key={r.wire.id} run={r} start={ready ? 1 : 0} flow={power ? flow.get(r.wire.id) ?? 0 : 0} wanted={() => wire(i, runs.length, r) && !!landed.get(r.from.componentId) && !!landed.get(r.to.componentId)} />)}
    </group>
  );
}
