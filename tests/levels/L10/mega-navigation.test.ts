import { expect, test } from 'vitest';
import { checkRouteSolids, checkUnloadedDetour } from '../../helpers/megaBuildingOverlap';
import { SimWorld } from '../../../src/sim/root/SimWorld';
import { NavGrid } from '../../../src/sim/nav/NavGrid';
import type { EntitySnapshot } from '../../../src/sim/world/types';
import type { Mission } from '../../../src/sim/missions/Mission';
import { bindL10LabFixture } from '../../../src/levels/L10/labFixtures';
import { installMegaPursuit } from '../../../src/levels/L10/mega/install';

async function fixture(): Promise<SimWorld> {
  const world = new SimWorld();
  await world.init();
  world.loadScenario('horde-arena');
  bindL10LabFixture(world);
  return world;
}

test('holding the finale position still permits an authored coarse recovery leg', async () => {
  const world = await fixture();
  const mission = world.systems.missions;
  try {
    const pursuit = installMegaPursuit(world, {
      introduceTick: null,
      resident: () => true,
      route: {
        nodes: [{ id: 'start', x: -10, z: 0 }, { id: 'around', x: -10, z: 35 }, { id: 'player', x: 600, z: 0 }],
        links: [['start', 'around'], ['around', 'player']],
      },
    });
    const mega = world.entities.get(pursuit.introduce({ x: -10, z: 0 }))!;
    const grid = new NavGrid({ width: 80, depth: 80 }, [{ x: 0, z: 0, y: 1, halfX: 1, halfZ: 40, halfY: 1 }], 1.05);
    const navigation = pursuit as unknown as {
      coarseRouteFallback: boolean;
      coarseGridAt(at: { x: number; z: number }): NavGrid;
      coarseNavigate(entity: EntitySnapshot, budget: number, farHidden: boolean): void;
    };
    world.systems.missions = { controller: { worldFlag: (flag: string) => flag === 'holdingPosition' } } as unknown as Mission;
    pursuit.state.target = { x: 600, z: 0 };
    pursuit.state.route = ['around', 'player'];
    navigation.coarseRouteFallback = true;
    navigation.coarseGridAt = () => grid;
    for (let tick = 0; tick < 60; tick++) {
      world.tick++;
      navigation.coarseNavigate(mega, 0.05, true);
    }
    expect(mega.transform.z).toBeGreaterThan(2);
    expect(Math.abs(mega.transform.x + 10)).toBeLessThan(0.2);
    expect(grid.clear(mega.transform.x, mega.transform.z, 1.05)).toBe(true);
  } finally {
    world.systems.missions = mission;
    world.dispose();
  }
});

test('a hidden pursuer walks out of newly streamed scenery before becoming solid', async () => {
  const world = await fixture();
  try {
    const pursuit = installMegaPursuit(world, { introduceTick: null, resident: () => true });
    const mega = world.entities.get(pursuit.introduce({ x: -8, z: 0 }))!;
    const wall = { x: 0, z: 0, y: 1, halfX: 1, halfZ: 1, halfY: 1 };
    world.solids.setBarrier('streamed-pursuit-prop', wall);
    world.events.emit({ type: 'world.blocker.changed', tick: world.tick, id: 987659, blocked: true, wall });
    Object.assign(mega.transform, { x: 0, z: 0 });
    mega.infected!.hidden = true;
    pursuit.state.mode = 'coarse';
    world.solids.forget(mega);
    pursuit.drive(mega);
    expect(mega.infected!.hidden).toBe(true);
    for (let tick = 0; tick < 300 && mega.infected!.hidden; tick++) {
      world.update();
      if (!mega.infected!.hidden) expect(pursuit.grid.clear(mega.transform.x, mega.transform.z, pursuit.radius)).toBe(true);
    }
    expect(mega.infected!.hidden).toBe(false);
    expect(world.solids.failures).toBe(0);
  } finally {
    world.dispose();
  }
});

test('every pursuit link clears the district solids at Mega clearance', checkRouteSolids);
test('the nonresident pursuit walks around a solid on the farm approach', checkUnloadedDetour);
