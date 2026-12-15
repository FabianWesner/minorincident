import { describe, expect, it } from 'vitest';
import { NavGrid } from '../../src/sim/nav/NavGrid';
import { FollowerNavs } from '../../src/sim/followers/navs';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import { PropSystem } from '../../src/sim/interact/PropSystem';

/** g-l8-campaign: a 0.3 m debris crate thrown into the L8 primate door (1.6 m) closed the separated followers' body grid,
 * and 37 survivors stood outside the yard for the rest of the level. A light loose prop away from its placement stays open
 * on that grid (the follower shoves it when it stalls there), as on the courier's walker grid; a prop at home still blocks. */
const crate = { x: 0, z: 0, y: 0.1, halfX: 0.15, halfZ: 0.15, halfY: 0.1 };

function navsWith(displaced: boolean) {
  // A 1.6 m door: two walls with the crate in the gap between them.
  const walls = [
    { x: 0, z: -3, y: 1, halfX: 0.3, halfZ: 2.2, halfY: 1 },
    { x: 0, z: 3, y: 1, halfX: 0.3, halfZ: 2.2, halfY: 1 },
  ];
  const nav = new NavGrid({ width: 20, depth: 20 }, walls, 0.35, { x: 0, z: 0 });
  nav.setBlocker(7, crate, true);
  const item = { entityId: 7, fixed: false, braced: false, metadata: {}, home: { p: [displaced ? 4 : 0, 0, 0] }, pose: { p: [0, 0, 0] } };
  const props = {
    items: [item],
    navWalls: new Map([[7, crate]]),
    looseDisplaced: (i: typeof item) => Math.hypot(i.pose.p[0] - i.home.p[0], i.pose.p[2] - i.home.p[2]) > 1,
  };
  const world = { tick: 100, systems: { infected: { nav }, props } } as unknown as SimWorld;
  return { nav, body: new FollowerNavs(world).body() };
}

describe('follower body grid and loose props', () => {
  it('routes through the door past a thrown crate', () => {
    const { nav, body } = navsWith(true);
    expect(nav.clear(0, 0, 0.4)).toBe(false);
    expect(body.clear(0, 0, 0.4)).toBe(true);
    const out: number[] = [];
    expect(body.path(body.startCell({ x: -4, z: 0 }, 0.4), body.startCell({ x: 4, z: 0 }, 0.4), out, 100000)).toBe(true);
  });

  it('keeps a prop at its placement closed', () => {
    const { body } = navsWith(false);
    expect(body.clear(0, 0, 0.4)).toBe(false);
  });
});

describe('PropSystem.looseDisplaced', () => {
  const looseDisplaced = (item: object) => PropSystem.prototype.looseDisplaced.call({} as PropSystem, item as never);
  const at = (moved: number, extra: object = {}) => ({
    fixed: false,
    braced: false,
    metadata: {},
    home: { p: [0, 0, 0] },
    pose: { p: [moved, 0, 0] },
    ...extra,
  });
  it('counts a loose prop moved more than 1 m from its placement', () => {
    expect(looseDisplaced(at(1.5))).toBe(true);
    expect(looseDisplaced(at(0.9))).toBe(false);
  });
  it('never counts fixed, braced or heavy props', () => {
    expect(looseDisplaced(at(3, { fixed: true }))).toBe(false);
    expect(looseDisplaced(at(3, { braced: true }))).toBe(false);
    expect(looseDisplaced(at(3, { metadata: { class: 'heavy' } }))).toBe(false);
  });
});
