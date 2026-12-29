import { expect, test } from 'vitest';
import { loadLevel } from '../../tools/sim-runner/load';
import { preset } from '../../src/sim/progression/Campaign';
import { levelIds, type LevelId } from '../../src/sim/level/level';
import type { Placement } from '../../src/content/districts/types';
import { belongsOffRoad, laneHit, obstaclePolys, type Lane } from '../../src/content/districts/laneClearance';
import { driveLanes } from '../helpers/placementSweep';
import crossingRoutes from '../../layouts/D-CROSSING/routes.json' with { type: 'json' };

// PO 2026-12-17 (L9, PROD 0dacdd823): "This gas station is in the middle of the road; it's placed wrong." The station was a sim
// set piece (`spawnSetPiece`), which the layout placement sweep (placement-sweep.test.ts) never sees. This sweep loads every level
// natively and checks the buildings and kits the level spawns itself against the drivable lanes of its districts, plus the L9
// routes' authored detours (routes.json), which the APC drives too.
const setPieceAsset = /^(bld|kit)\./;
/** Kits authored to sit on the road (the level crossing is the road). */
const roadKit = /^kit\.(rail-crossing|crossing-crash)$/;

function detourLanes(district: string): Lane[] {
  if (district !== 'D-CROSSING') return [];
  return crossingRoutes.routes.flatMap(r =>
    r.detour
      .slice(1)
      .map((b, i) => ({ a: r.detour[i] as [number, number], b: b as [number, number], half: r.width / 2, id: `${r.id}-detour` })),
  );
}

test.each([...levelIds] as LevelId[])(
  '%s: no level-spawned building or kit stands on a drivable lane',
  async level => {
    let campaign: ReturnType<typeof preset> | undefined;
    try {
      campaign = preset(`${level}-default` as Parameters<typeof preset>[0]);
    } catch {
      campaign = undefined; // the first level starts without a progression preset
    }
    const world = await loadLevel(level, 1, campaign, 0, { quality: 'low' });
    try {
      world.systems.missions?.begin();
      for (let i = 0; i < 5; i++) world.update();
      const lanes: Lane[] = [];
      for (const d of world.systems.districts?.districts ?? []) {
        const [ox, oz] = d.origin;
        for (const l of [...driveLanes(level, d.layout), ...detourLanes(d.layout.district)])
          lanes.push({ ...l, a: [l.a[0] + ox, l.a[1] + oz], b: [l.b[0] + ox, l.b[1] + oz] });
      }
      const found: string[] = [];
      for (const e of world.entities.iterate()) {
        if (e.kind !== 'setpiece' || !setPieceAsset.test(e.archetype) || roadKit.test(e.archetype)) continue;
        const { x, z, yaw } = e.transform;
        const p: Placement = {
          id: `${e.archetype}:setpiece-${e.id}`,
          assetId: e.archetype,
          position: [x, 0, z],
          yaw,
          scale: [1, 1, 1],
          minTier: 0,
          maxTier: 6,
          allowRoad: false,
          lightGroup: 'decor',
          visualAabb: { min: [x - 0.5, 0, z - 0.5], max: [x + 0.5, 1, z + 0.5] },
        };
        if (!belongsOffRoad(p)) continue;
        const hit = laneHit(obstaclePolys(p), lanes);
        if (hit) found.push(`${e.archetype} at (${x.toFixed(1)}, ${z.toFixed(1)}) on lane ${hit.id}`);
      }
      expect(found).toEqual([]);
    } finally {
      world.dispose();
    }
  },
  180_000,
);
