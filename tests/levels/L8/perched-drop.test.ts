import { describe, expect, it } from 'vitest';
import { NavGrid } from '../../../src/sim/nav/NavGrid';
import { setArenaBoss, type L8ArenaBoss } from '../../../src/levels/L8/actorState';
import { monkeyRoofDrop } from '../../../src/levels/L8/data/bosses';
// census first: it loads the level registry, which constructs the L8 probe (import cycle otherwise).
import { PathProbe } from '../../../tools/qa/accept/census';
import { L8Probe, perchedDropPoint } from '../../../tools/qa/acceptance/levels/L8/probe';
import type { EntitySnapshot } from '../../../src/sim/world/types';
import type { SimWorld } from '../../../src/sim/root/SimWorld';

/** Orchestrator decision 2026-12-14 (g-l8-globals round 5): a monkey perched on the primate roof is measured from its fixed
 * drop point. It counts as reachable only when that drop point has a bounded (2.5x) path to the courier. */
const wall = (x: number, z: number, halfX: number, halfZ: number) => ({ x, z, y: 1, halfX, halfZ, halfY: 1 });
const courier = { x: -16.65, z: 21.75 };

function perchedMonkey(boss: Partial<L8ArenaBoss> = {}): EntitySnapshot {
  const e = { id: 61, transform: { x: -12, y: 4.8, z: 13.4 }, combat: { radius: 0.35 }, infected: {} } as unknown as EntitySnapshot;
  setArenaBoss(e, { arena: 'monkey', slot: 2, engaged: true, exposedUntil: 0, readyAt: 0, roof: true, ...boss });
  return e;
}

/** The observer's bounded sample for one body: start at the probe's entrance point when it gives one. */
function boundedReach(grid: NavGrid, e: EntitySnapshot): boolean {
  const { authored, entrance } = new L8Probe().authoredRoute({} as SimWorld, e);
  const routed = entrance ? { ...e, transform: { ...e.transform, x: entrance.ox, z: entrance.oz } } : e;
  return new PathProbe().query(grid, routed, courier, 2.5, authored);
}

describe('L8-06 perched roof monkey', () => {
  it('is measured from the fixed drop point, only while perched', () => {
    expect(perchedDropPoint(perchedMonkey())).toEqual({ x: monkeyRoofDrop.x, z: monkeyRoofDrop.z });
    const climbing = perchedMonkey({ traversal: { start: 0, from: { x: -6, y: 0.7, z: 14 }, to: { x: -12, y: 4.8, z: 12.5 }, roof: true } });
    expect(perchedDropPoint(climbing)).toBeUndefined();
    expect(perchedDropPoint(perchedMonkey({ arena: 'gorilla' }))).toBeUndefined();
    expect(perchedDropPoint(perchedMonkey({ roof: false }))).toBeUndefined();
  });

  it('counts when the drop point has a reasonable path to her', () => {
    const open = new NavGrid({ width: 60, depth: 60 }, [wall(-12, 13, 2, 3)], 0.65, { x: -10, z: 20 });
    expect(boundedReach(open, perchedMonkey())).toBe(true);
  });

  it('still fails when the drop point itself is fenced off from her', () => {
    // A closed 6 x 6 m pen around the drop point: no path at any length.
    const fenced = new NavGrid(
      { width: 60, depth: 60 },
      [wall(-6, 11, 3.3, 0.3), wall(-6, 17, 3.3, 0.3), wall(-9, 14, 0.3, 3.3), wall(-3, 14, 0.3, 3.3)],
      0.65,
      { x: -10, z: 20 },
    );
    expect(boundedReach(fenced, perchedMonkey())).toBe(false);
    // A long detour (one long fence between the drop point and her, open only at its far ends) is not a reasonable path
    // either: the 2.5x stretch bound still applies.
    const detour = new NavGrid({ width: 120, depth: 80 }, [wall(-10, 17, 30, 0.3)], 0.65, { x: -10, z: 20 });
    expect(boundedReach(detour, perchedMonkey())).toBe(false);
  });
});
