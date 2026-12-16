/** l2-fire-engine (PO 2026-12-16, PROD L2: "L2 is hanging here" / "there is a bank stopping the car" / "I restarted the level
 * and ended there"): a bench the courier had moved in L1 was carried into L2 by the town aftermath and restored in front of
 * the fire engine on the station apron. The truck brakes for physics props in its footprint, so the rescue never left.
 * Fresh level assembly must reset carried props that land on a road and drop the ones inside the level's set-piece
 * exclusions, measured with the prop's own footprint against the truck's real swept body. */
import { expect, test } from 'vitest';
import { loadLevel } from '../../../tools/sim-runner/load';
import { startCampaign } from '../../../src/sim/progression/Campaign';
import { l2TruckPath } from '../../../src/levels/L2/data';
import { L2TruckDrive, truckBodyOverlap, truckPoseAt } from '../../../src/levels/L2/L2TruckDrive';
import { SimPhase } from '../../../src/core/EventBus';
import { emptyInput } from '../../../src/core/InputFrame';
import { vehicleDef } from '../../../src/data/vehicles';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { TownAftermath } from '../../../src/sim/district/continuity';

/** Every pushable whose footprint the authored truck route reaches (the same test and margin the driver brakes on). */
function propsOnRoute(world: SimWorld): string[] {
  const truck = vehicleDef('vehicle.fire-engine'),
    hits: string[] = [];
  for (const item of world.systems.props!.items) {
    const e = world.entities.get(item.entityId);
    if (!e || e.hidden) continue;
    const p = item.collider.translation();
    const pose = l2TruckPath.find(
      q => Math.abs(q.x - p.x) < 8 && Math.abs(q.z - p.z) < 8 && truckBodyOverlap(q, truck.length, truck.width, e, world, 0.4),
    );
    if (pose) hits.push(`${item.id} at ${p.x.toFixed(2)},${p.z.toFixed(2)} (route s ${pose.s.toFixed(1)}, ${pose.section})`);
  }
  return hits;
}

const quarter = (yaw: number): [number, number, number, number] => [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];

test('carried L1 props never restore into the L2 fire engine route', async () => {
  const fresh = await loadLevel('L2', 1, startCampaign('L2', 1));
  const homes = new Map(fresh.systems.props!.items.map(i => [i.id, i.pose.p[1]]));
  expect(propsOnRoute(fresh), 'authored L2 pushables stay off the truck route').toEqual([]);
  fresh.dispose();
  // The PO's spot (apron corner in front of the cab, beside the lamp) and the junction kerbs, where a centre 3 m off the
  // route centreline still reaches into the turning truck's outer sweep.
  const spots: [string, number, number, number][] = [
    ['D-GROVE/prop.bench:1302', -66.2, 32.6, 0.6],
    ['D-GROVE/prop.trash-bin:760', -38, -35, 0],
    ['D-GROVE/prop.sprinkler:315', -26, -25.5, Math.PI / 2],
    ['D-GROVE/prop.trash-bin:1291', -34.5, 34, Math.PI / 4],
  ];
  const aftermath: TownAftermath = {
    version: 1,
    props: spots.map(([id, x, z, yaw]) => ({ id, p: [x, homes.get(id) ?? 0.5, z], q: quarter(yaw) })),
    dumpsters: [],
    gatesClosed: [],
    bodies: [],
    bike: null,
  };
  for (const [id] of spots) expect(homes.has(id), `${id} is an L2 pushable`).toBe(true);
  const campaign = startCampaign('L2', 1);
  campaign.world = { ...campaign.world, L1: aftermath };
  const world = await loadLevel('L2', 1, campaign);
  try {
    expect(propsOnRoute(world), 'carried props on the truck route').toEqual([]);
  } finally {
    world.dispose();
  }
}, 120_000);

test('a loose bench pushed onto the route mid-level does not hold the fire engine for good', async () => {
  const world = await loadLevel('L2', 1, startCampaign('L2', 1));
  try {
    const l2 = (world.systems.missions!.state as { l2?: { truckId: number } }).l2!;
    const state = { truckId: l2.truckId, rideS: 0, rideV: 0 },
      driver = new L2TruckDrive(world, state);
    driver.prepare();
    // The base-layout bench of the Elm Street pavement, dropped across the right lane 20 m down the route.
    const bench = world.systems.props!.items.find(i => i.id === 'D-GROVE/prop.bench:1302')!;
    const at = truckPoseAt(20);
    bench.body.setTranslation({ x: at.x, y: bench.pose.p[1], z: at.z }, true);
    bench.body.setRotation({ x: 0, y: Math.sin(0.3), z: 0, w: Math.cos(0.3) }, true);
    world.systems.props!.mirror(bench);
    let held = 0;
    world.events.on('sim.tick', () => void driver.step(), SimPhase.missions);
    for (let i = 0; i < 40 * 60 && state.rideS < 30; i++) {
      world.applyInput(emptyInput(), 'keyboard');
      world.update();
      if (state.rideV < 0.05) held++;
    }
    expect(state.rideS, `the truck passed the bench (stood ${(held / 60).toFixed(1)} s)`).toBeGreaterThanOrEqual(30);
    expect(held, 'the bench really stood in the way (the truck stopped for it first)').toBeGreaterThan(30);
  } finally {
    world.dispose();
  }
}, 120_000);
