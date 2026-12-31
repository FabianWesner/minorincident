import { expect, test } from 'vitest';
import { loadLevel } from '../../tools/sim-runner/load';
import { startCampaign } from '../../src/sim/progression/Campaign';
import { emptyInput } from '../../src/core/InputFrame';
import { missionControls } from '../../src/sim/missions/controls';
import { solidObject, walkThroughObjects } from '../../src/data/objectCollision';
import { pushableProps } from '../../src/data/pushableProps';

/** Walk with real input frames for `ticks`; the courier uses the ordinary movement/body path. */
function walk(world: Awaited<ReturnType<typeof loadLevel>>, move: { x: number; z: number }, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    world.applyInput({ ...emptyInput(), move }, 'keyboard');
    world.update();
  }
}

test('a pushable crate in the L2 market blocks the courier and moves when walked into', async () => {
  const world = await loadLevel('L2', 1, startCampaign('L2', 1));
  try {
    const crate = world.systems.props!.items.find(item => item.id === 'D-GROVE/prop.crates:1315')!;
    expect(crate, 'the L2 market crate is a movable physics prop').toBeDefined();
    expect(solidObject('prop.crates')).toBe(true);
    // Before its middle: past a corner she slides off it (tests/engine/courier-push.test.ts).
    const start = [crate.pose.p[0] - 1.1, crate.pose.p[2] + 0.3] as const;
    expect(world.solids.clear({ x: start[0], y: 0.7, z: start[1] }, 0.35, 1, false, 0)).toBe(true);
    missionControls(world).teleport('player', { x: start[0], z: start[1] });
    const before = [...crate.pose.p] as [number, number, number];
    walk(world, { x: 1, z: 0 }, 90);
    const courier = world.entities.get(1)!.transform;
    expect(crate.pose.p[0] - before[0], 'walking into the crate pushes it ahead').toBeGreaterThan(0.2);
    expect(courier.x, 'the courier does not pass through the crate').toBeLessThan(crate.pose.p[0] + 0.2);
  } finally {
    world.dispose();
  }
}, 120_000);

test('the courier cannot walk into a MUST BLOCK static prop', async () => {
  const world = await loadLevel('L2', 1, startCampaign('L2', 1));
  try {
    const vending = world.systems.districts!.districts[0].layout.placements.find(
      p => p.assetId === 'prop.vending-machine' && p.minTier <= 1 && p.maxTier >= 1,
    )!;
    expect(vending).toBeDefined();
    expect(solidObject('prop.vending-machine')).toBe(true);
    const box = world.systems.districts!.districts[0].decay.colliders.find(
      c => c.id.startsWith(`${vending.id}/`) && !c.walkable,
    )!.aabb;
    const startX = vending.position[0] - 2.1;
    expect(world.solids.clear({ x: startX, y: 0.7, z: vending.position[2] }, 0.35, 1, false, 0)).toBe(true);
    missionControls(world).teleport('player', { x: startX, z: vending.position[2] });
    const courier = world.entities.get(1)!.transform;
    let penetrated = false,
      touched = false;
    for (let i = 0; i < 120; i++) {
      world.applyInput({ ...emptyInput(), move: { x: 1, z: 0 } }, 'keyboard');
      world.update();
      const inside = courier.x > box.min[0] && courier.x < box.max[0] && courier.z > box.min[2] && courier.z < box.max[2];
      if (inside) penetrated = true;
      if (Math.hypot(Math.max(box.min[0] - courier.x, 0, courier.x - box.max[0]), Math.max(box.min[2] - courier.z, 0, courier.z - box.max[2])) < 0.45)
        touched = true;
    }
    expect(touched, 'the courier reaches the vending machine collider').toBe(true);
    expect(penetrated, 'the courier slides round the solid prop instead of walking through it').toBe(false);
  } finally {
    world.dispose();
  }
}, 120_000);

test('flat clutter is walk-through and heavy furniture blocks without being player-pushable', async () => {
  const world = await loadLevel('L2', 1, startCampaign('L2', 1));
  try {
    for (const assetId of ['prop.carpet', 'prop.pallet', 'decay.dropped-belongings']) {
      expect(walkThroughObjects.has(assetId), assetId).toBe(true);
      expect(solidObject(assetId), assetId).toBe(false);
      const placements = world.systems.districts!.districts.flatMap(d => d.decay.placements).filter(p => p.assetId === assetId);
      expect(placements.length, `L2 has ${assetId}`).toBeGreaterThan(0);
      for (const p of placements) {
        expect(world.systems.props!.items.some(i => i.id.endsWith(`/${p.id}`)), `${p.id} is not a physics body`).toBe(false);
        const colliders = world.systems.districts!.districts.flatMap(d => d.decay.colliders);
        expect(
          colliders.some(c => !c.walkable && (c.id === p.id || c.id.startsWith(`${p.id}/`))),
          `${p.id} has no static collider`,
        ).toBe(false);
      }
    }
    for (const assetId of ['prop.bench', 'prop.barricade', 'decay.furniture-barricade', 'prop.dumpster', 'prop.crowd-fence']) {
      expect(solidObject(assetId), assetId).toBe(true);
      expect(pushableProps[assetId]?.class, `${assetId} is heavy`).toBe('heavy');
      expect(pushableProps[assetId]?.pushable, `${assetId} is not player-pushable`).toBe(false);
    }
    // A heavy bench is still a blocking PropSystem hull (vehicles can hit it), but walking into it does not slide it.
    const approach = world.systems.props!.items
      .filter(i => i.assetId === 'prop.bench' && !i.fixed)
      .flatMap(bench => [-1, 1].map(direction => ({ bench, direction })))
      .find(({ bench, direction }) =>
        [1.6, 0.8].every(distance =>
          world.solids.clear({ x: bench.pose.p[0] + direction * distance, y: 0.7, z: bench.pose.p[2] }, 0.35, 1, false, 0),
        ),
      )!;
    expect(approach, 'L2 has a loose bench with a clear approach').toBeDefined();
    const { bench, direction } = approach;
    const startX = bench.pose.p[0] + direction * 1.6;
    missionControls(world).teleport('player', { x: startX, z: bench.pose.p[2] });
    const before = [...bench.pose.p];
    walk(world, { x: -direction, z: 0 }, 60);
    expect(bench.pose.p[0], 'the bench blocks the courier without moving').toBeCloseTo(before[0], 4);
    expect(world.entities.get(1)!.transform.x * direction, 'the courier stays on the approach side').toBeLessThan(
      bench.pose.p[0] * direction,
    );
  } finally {
    world.dispose();
  }
}, 120_000);

test('walk-through litter stays non-solid and does not block the courier', async () => {
  const world = await loadLevel('L2', 1, startCampaign('L2', 1));
  try {
    const glass = world.systems.districts!.districts[0].layout.placements.find(
      p => p.assetId === 'decay.broken-glass' && p.id === 'decay.broken-glass:1317',
    )!;
    expect(glass).toBeDefined();
    expect(walkThroughObjects.has('decay.broken-glass')).toBe(true);
    expect(solidObject('decay.broken-glass')).toBe(false);
    expect(
      world.systems.districts!.districts[0].pushables.some(p => p.id === glass.id),
      'walk-through litter is not a physics prop',
    ).toBe(false);
    const startX = glass.position[0] - 1.4;
    expect(world.solids.clear({ x: startX, y: 0.7, z: glass.position[2] }, 0.35, 1, false, 0)).toBe(true);
    missionControls(world).teleport('player', { x: startX, z: glass.position[2] });
    walk(world, { x: 1, z: 0 }, 60);
    const courier = world.entities.get(1)!.transform;
    expect(courier.x, 'the courier walks straight across the broken glass').toBeGreaterThan(glass.position[0] + 0.5);
  } finally {
    world.dispose();
  }
}, 120_000);
