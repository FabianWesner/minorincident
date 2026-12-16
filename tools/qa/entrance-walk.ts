/**
 * Native walk test through the three entrances the art lane redrew (Astra 12-15): the greengrocer's entrance steps
 * (bld.supermarket / bld.supermarket.hollow, top tread 0.49 m), the carriage-house garage opening (bld.garage-detached)
 * and the zoo ticket-gate passage (bld.zoo-gate). For every placement of those assets in a level the courier is put in
 * front of the entrance (asset frame) and walks straight at it with real movement input (god mode, no crowd needed); the
 * report gives where she ended, how high she stands and whether she reached the goal.
 *
 *   npx tsx tools/qa/entrance-walk.ts [--levels L1,L2,L8] [--out test-results/entrance-walk/report.json]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { emptyInput } from '../../src/core/InputFrame';
import type { LevelId } from '../../src/sim/level/level';
import { loadLevel } from '../sim-runner/load';
import { placePoint } from './collision-audit';
import { survivor } from '../../src/data/survivor';

/** Asset-frame walk per entrance: start, goal, the radius that counts as arrived and the floor height expected there. */
export const entrances: Record<string, { from: [number, number]; to: [number, number]; reach: number; floor?: number }> = {
  // Steps x 3.8..4.4 in front of the façade at x 3.7 (closed door): end on the top tread (0.49 m).
  'bld.supermarket': { from: [6.5, 0], to: [3.9, 0], reach: 0.45, floor: 0.45 },
  'bld.supermarket.hollow': { from: [6.5, 0], to: [3.9, 0], reach: 0.45, floor: 0.45 },
  // The bat's garage: in through the open carriage door (x 1.2..1.8) to the workbench side.
  'bld.garage-detached': { from: [4.5, 0], to: [-0.4, 0], reach: 0.6 },
  // Through the whole passage (|z| < 1.1) from the west to the east end.
  'bld.zoo-gate': { from: [-7, 0], to: [7, 0], reach: 0.6 },
};

export interface EntranceWalk {
  level: string;
  placement: string;
  assetId: string;
  reachable: boolean;
  goal: [number, number];
  end: [number, number, number];
  miss: number;
  ok: boolean;
}

export async function walkEntrances(level: LevelId): Promise<EntranceWalk[]> {
  const world = await loadLevel(level, 1),
    districts = world.systems.districts!,
    reached = districts.nav.flood(districts.playerStart),
    player = world.entities.get(1)!;
  world.debug.god = true;
  const out: EntranceWalk[] = [];
  for (const d of districts.districts)
    for (const p of d.decay.placements) {
      const walk = entrances[p.collisionId ?? p.assetId] ?? entrances[p.assetId];
      if (!walk) continue;
      const a = placePoint(p, d.origin, [walk.from[0], 0, walk.from[1]]),
        b = placePoint(p, d.origin, [walk.to[0], 0, walk.to[1]]);
      world.systems.chunks?.update([a[0], a[2]], [0, 0]);
      const reachable = reached[districts.nav.index(a[0], a[2])] === 1;
      const y = districts.groundBelow(a[0], a[2], 2, 0) + survivor.height / 2 + 0.05;
      Object.assign(player.transform, { x: a[0], y, z: a[2] });
      world.physics.playerBody!.setTranslation({ x: a[0], y, z: a[2] }, true);
      let miss = Infinity;
      for (let i = 0; i < 60 * 8; i++) {
        const dx = b[0] - player.transform.x,
          dz = b[2] - player.transform.z;
        miss = Math.hypot(dx, dz);
        const frame = emptyInput();
        if (miss > 0.1) frame.move = { x: dx / miss, z: dz / miss };
        world.applyInput(frame, 'keyboard');
        world.update();
        if (miss < 0.1) break;
      }
      const floor = player.transform.y - survivor.height / 2;
      out.push({
        level,
        placement: p.id,
        assetId: p.collisionId ?? p.assetId,
        reachable,
        goal: [+b[0].toFixed(2), +b[2].toFixed(2)],
        end: [+player.transform.x.toFixed(2), +player.transform.y.toFixed(2), +player.transform.z.toFixed(2)],
        miss: +miss.toFixed(2),
        ok: miss <= walk.reach && (walk.floor === undefined || floor >= walk.floor - 0.1),
      });
    }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values } = parseArgs({
    options: {
      levels: { type: 'string', default: 'L1,L2,L3,L4,L5,L6,L7,L8' },
      out: { type: 'string', default: 'test-results/entrance-walk/report.json' },
    },
  });
  const rows: EntranceWalk[] = [];
  for (const level of values.levels.split(',') as LevelId[]) {
    const r = await walkEntrances(level);
    for (const row of r) console.log(JSON.stringify(row));
    rows.push(...r);
  }
  mkdirSync(dirname(values.out), { recursive: true });
  writeFileSync(values.out, JSON.stringify(rows, null, 1));
}
