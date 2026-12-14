import { describe, expect, it, vi } from 'vitest';
import { NavGrid } from '../../../src/sim/nav/NavGrid';
import { settleLanding } from '../../../src/levels/L8/arenas/tactics';
import type { L8BossArenas } from '../../../src/levels/L8/L8BossArenas';
import type { EntitySnapshot } from '../../../src/sim/world/types';

/** Orchestrator decision 2026-12-14 (g-l8-globals round 5, L8-06 seed 3): an arena leap, lunge or vault lands only on a spot
 * the courier can reach (clear nav; near her, a body-clear line to her), otherwise on the nearest such spot. */
const wall = (x: number, z: number, halfX: number, halfZ: number) => ({ x, z, y: 1, halfX, halfZ, halfY: 1 });

function landing(walls: ReturnType<typeof wall>[], lion: { x: number; z: number }) {
  const courier = { id: 1, transform: { x: 0, y: 0.7, z: 0 } } as EntitySnapshot;
  const e = { id: 58, transform: { ...lion, y: 0.7 }, health: { current: 500 }, combat: { radius: 0.6 }, archetype: 'infected.lion' } as unknown as EntitySnapshot;
  const find = vi.fn(() => ({ x: 1.5, y: 0.7, z: 0 })),
    relocate = vi.fn();
  const arenas = {
    w: {
      entities: { get: (id: number) => (id === 1 ? courier : e) },
      systems: { infected: { nav: new NavGrid({ width: 40, depth: 40 }, walls, 0.65) } },
      solids: { find, relocate },
    },
  } as unknown as L8BossArenas;
  settleLanding(arenas, e, 'l8.arena-landing');
  return { find, relocate };
}

describe('L8 arena landing', () => {
  it('keeps a landing beside her in the open', () => {
    expect(landing([], { x: 2, z: 0 }).relocate).not.toHaveBeenCalled();
  });

  it('moves a landing 2 m from her behind a prop to the nearest spot she can reach', () => {
    const { find, relocate } = landing([wall(1, 0, 0.3, 1.5)], { x: 2, z: 0 });
    // Searched within 4 m, with her line of reach required (reachableFromPlayer).
    expect(find).toHaveBeenCalledWith(expect.objectContaining({ x: 2, z: 0 }), expect.any(Number), 58, 4, true, 0, true);
    expect(relocate).toHaveBeenCalledWith(expect.anything(), { x: 1.5, y: 0.7, z: 0 }, 'l8.arena-landing', 0);
  });

  it('moves a landing inside a blocked nav cell even when it is far from her', () => {
    expect(landing([wall(15, 0, 1, 1)], { x: 15, z: 0 }).relocate).toHaveBeenCalled();
  });

  it('keeps a far landing on clear ground behind cover (it walks round)', () => {
    expect(landing([wall(8, 0, 0.3, 3)], { x: 12, z: 0 }).relocate).not.toHaveBeenCalled();
  });
});
