/**
 * Level-specific layers for `npm run diag -- map --png`: each entry draws authored data of one level on top of the
 * walkability map and returns text notes. Shared map code stays level-agnostic; add a level here, never in cli.ts.
 */
import {
  l8ConnectorGates,
  l8EncounterGates,
  l8PathWalls,
  l8PlazaGates,
  l8Route,
  l8YardGates,
  l8YardWalls,
} from '../../src/levels/L8/data/bosses';
import type { LevelId } from '../../src/sim/level/level';

type Xz = { x: number; z: number };
export interface Canvas {
  set(x: number, y: number, color: number[]): void;
  toPx(x: number, z: number): [number, number];
  line(a: Xz, b: Xz, color: number[], width?: number): void;
}

function rect(canvas: Canvas, r: { x0: number; z0: number; x1: number; z1: number }, color: number[]): void {
  const corners = [
    { x: r.x0, z: r.z0 },
    { x: r.x1, z: r.z0 },
    { x: r.x1, z: r.z1 },
    { x: r.x0, z: r.z1 },
  ];
  corners.forEach((corner, i) => canvas.line(corner, corners[(i + 1) % 4]!, color, 1));
}
const gate = (canvas: Canvas, g: Xz & { halfX: number; halfZ: number }, color: number[]) =>
  rect(canvas, { x0: g.x - g.halfX, z0: g.z - g.halfZ, x1: g.x + g.halfX, z1: g.z + g.halfZ }, color);

/** L8: authored player route (zones, entry/exit gates, walk length per stage) and every scripted gate/wall. */
function l8(canvas: Canvas): string[] {
  const colors = [
    [230, 60, 60],
    [230, 140, 30],
    [200, 180, 0],
    [40, 160, 60],
    [40, 120, 220],
    [150, 60, 200],
  ];
  const notes: string[] = [];
  let total = 0,
    prev: Xz | null = null;
  l8Route.forEach((stage, i) => {
    const color = colors[i % colors.length]!;
    rect(canvas, stage.zone, color);
    if (stage.entry) gate(canvas, stage.entry, [0, 0, 0]);
    if (stage.exit) gate(canvas, stage.exit, [255, 255, 255]);
    const points = [...(prev ? [prev] : []), ...stage.nodes];
    let length = 0;
    for (let k = 1; k < points.length; k++) {
      canvas.line(points[k - 1]!, points[k]!, color);
      length += Math.hypot(points[k]!.x - points[k - 1]!.x, points[k]!.z - points[k - 1]!.z);
    }
    total += length;
    notes.push(`${stage.id}: walk ${length.toFixed(0)} m to entry; zone ${JSON.stringify(stage.zone)}; exit ${JSON.stringify(stage.exit)}`);
    prev = stage.exit ? { x: stage.exit.x, z: stage.exit.z } : stage.nodes.at(-1)!;
  });
  for (const g of l8YardGates) gate(canvas, g, [255, 0, 255]);
  for (const g of l8YardWalls) gate(canvas, g, [0, 100, 255]);
  for (const g of l8PathWalls) gate(canvas, g, [255, 50, 160]);
  for (const g of l8ConnectorGates) gate(canvas, g, [255, 110, 0]);
  for (const g of Object.values(l8PlazaGates)) gate(canvas, g, [0, 200, 200]);
  for (const g of Object.values(l8EncounterGates)) gate(canvas, g, [150, 50, 50]);
  notes.push(`authored route total ${total.toFixed(2)} m`);
  return notes;
}

export const overlays: Partial<Record<LevelId, (canvas: Canvas) => string[]>> = { L8: l8 };
