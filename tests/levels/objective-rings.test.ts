import { expect, test } from 'vitest';
import { loadMission } from '../../tools/sim-runner/load';
import { objectiveRingRadius } from '../../src/presentation/markerAnchor';
import { commandPostPosts } from '../../src/levels/L3/views/commandPost';
import { solidsOf } from '../helpers/placementSweep';
import { levelIds } from '../../src/sim/level/level';

// PO 12-17 (L3): "L3 first checkpoint. One of the pavilion's posts is right at my checkpoint, which is unfortunate." No solid
// (>= 45 cm tall, buildings/kits/interiors aside) and no render-only post may stand inside the drawn objective ring of any
// objective that has a place (reach/interact/collect anchors, optional ringed pickups), on every level.
type Pt = readonly [number, number];
const margin = 0.1;

function distanceToPoly([x, z]: Pt, poly: readonly Pt[]): number {
  let inside = false,
    best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j],
      [bx, bz] = poly[i];
    if (az > z !== bz > z && x < ((ax - bx) * (z - bz)) / (az - bz) + bx) inside = !inside;
    const dx = bx - ax,
      dz = bz - az,
      t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return inside ? 0 : best;
}

/** Render-only solids of a level view that never reach the layout (they are not colliders, but they read as an obstacle). */
const viewPosts: Partial<Record<string, { id: string; at: Pt; radius: number }[]>> = {
  L3: commandPostPosts.map((at, i) => ({ id: `l3-pavilion-post-${i}`, at, radius: 0.15 })),
};

test.each([...levelIds])(
  '%s: no solid stands inside an objective ring',
  async level => {
    const { mission } = await loadMission(level, 1);
    const rings = new Map<string, Pt>();
    for (const step of mission.def.steps) {
      const anchor = step.anchor ? mission.def.anchors[step.anchor] : undefined;
      if (!anchor || step.waypoint === false || (step.optional && !step.ring)) continue;
      rings.set(step.anchor, [anchor.x, anchor.z]);
    }
    const solids = solidsOf(level);
    const hits: string[] = [];
    for (const [name, at] of rings) {
      for (const s of solids)
        if (distanceToPoly(at, s.poly) < objectiveRingRadius + margin) hits.push(`${name}: ${s.id}`);
      for (const p of viewPosts[level] ?? [])
        if (Math.hypot(at[0] - p.at[0], at[1] - p.at[1]) < objectiveRingRadius + margin + p.radius) hits.push(`${name}: ${p.id}`);
    }
    expect([...new Set(hits)]).toEqual([]);
  },
  180_000,
);
