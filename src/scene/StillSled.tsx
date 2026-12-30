import { useMemo } from 'react';
import type { Project } from '../types';
import { CATALOG_BY_ID } from '../catalog';
import { boardOf } from '../rocket/config';
import { partIsOnBoard, wireRun } from '../electrical/harness';
import { PartModel } from './PartModel';
import { Board } from './Sled';
import { WireMesh } from './Wires';

const off = { on: false, level: 0, closed: true };

/** A sled that only needs to be looked at. */
export function StillSled({ project, loose = false }: { project: Project; loose?: boolean }) {
  const board = boardOf(project), sheet = project.sheets[0];
  const runs = useMemo(() => sheet.wires.flatMap(w => wireRun(sheet, w, board) ?? []), [sheet, board]);
  return (
    <group>
      <Board board={board} />
      {sheet.components.map(c => {
        if (!c.bench || !CATALOG_BY_ID[c.definitionId]) return null;
        const on = partIsOnBoard(c, board);
        if (!on && !loose) return null;
        return <group key={c.id} position={[c.bench.u, on ? (c.bench.side * board.thickness) / 2 : -34, c.bench.v]} rotation={[on && c.bench.side === -1 ? Math.PI : 0, 0, 0]}><group rotation={[0, (-c.bench.rot * Math.PI) / 180, 0]}><PartModel id={c.definitionId} live={off} /></group></group>;
      })}
      {runs.filter(r => r.frame === 'board' || loose).map(r => <group key={r.wire.id} position={[0, r.frame === 'world' ? -34 : 0, 0]}><WireMesh run={r} active={false} flow={0} /></group>)}
    </group>
  );
}
