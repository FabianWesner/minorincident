/** l2-bike (PO 2026-12-17: "L2 has the bike, let me use it, why not..."): the courier's cargo bike that L1 left in town is
 * the rideable L1 bicycle in L2 (same mount, ride, dismount), placed where L1 left it, or across from the station when the
 * save has no record or that spot is an L2 set piece. Boarding Engine 3 needs her on foot: riding into the boarding ring
 * steps her off, the bike stays parked at the station, and the truck ride still reaches the market. */
import { expect, test } from 'vitest';
import { loadLevel } from '../../../tools/sim-runner/load';
import { startCampaign } from '../../../src/sim/progression/Campaign';
import { relocatePlayer } from '../../../src/sim/missions/kit/placement';
import { l2BikeFallback } from '../../../src/levels/L2/continuity';
import type { TownAftermath } from '../../../src/sim/district/continuity';
import type { SimWorld } from '../../../src/sim/root/SimWorld';

const withBike = (bike: TownAftermath['bike']) => {
  const campaign = startCampaign('L2', 1);
  campaign.world = { ...campaign.world, L1: { version: 1, props: [], dumpsters: [], gatesClosed: [], bodies: [], bike } };
  return campaign;
};
const bikeAt = (world: SimWorld) => world.systems.vehicles!.bicycle.entity!.transform;
const near = (world: SimWorld, x: number, z: number) => Math.hypot(bikeAt(world).x - x, bikeAt(world).z - z);

test('the L2 bike stands where L1 left it, else across from the station', async () => {
  const fresh = await loadLevel('L2', 1, startCampaign('L2', 1));
  try {
    expect(near(fresh, l2BikeFallback.x, l2BikeFallback.z), 'no L1 record: fallback spot').toBeLessThan(1.5);
    expect(fresh.systems.vehicles!.bicycle.parkPoints, 'no L1 parcel stop in L2').toEqual([]);
  } finally {
    fresh.dispose();
  }
  // A pavement spot south of the station block and one on the station apron (set piece).
  const street = await loadLevel('L2', 1, withBike({ x: -73, z: 27, yaw: 0 }));
  try {
    expect(near(street, -73, 27), 'L1 record').toBeLessThan(2);
    expect(street.entities.get(1)!.transform.x, 'courier still starts at the station').toBeLessThan(-68);
  } finally {
    street.dispose();
  }
  const apron = await loadLevel('L2', 1, withBike({ x: -70, z: 40, yaw: 0 }));
  try {
    expect(near(apron, l2BikeFallback.x, l2BikeFallback.z), 'record on the truck apron: fallback').toBeLessThan(1.5);
  } finally {
    apron.dispose();
  }
}, 120_000);

test('mount, ride into the boarding ring, auto-dismount, the truck still reaches the market', async () => {
  const world = await loadLevel('L2', 1, startCampaign('L2', 1));
  try {
    const bike = world.systems.vehicles!.bicycle,
      player = world.entities.get(1)!,
      missions = world.systems.missions!,
      l2 = () => missions.state.l2!;
    // setInput patches the held frame: every step states interact explicitly (a held E would dismount again).
    const step = (frame: Parameters<SimWorld['setInput']>[0] = { move: { x: 0, z: 0 } }) => {
      world.setInput({ interact: false, ...frame });
      world.update();
    };
    // Mount exactly like L1: beside the parked bike, E.
    relocatePlayer(world, bikeAt(world).x + 1.2, bikeAt(world).z);
    step({ interact: true });
    step();
    expect(bike.riding, 'E mounts').toBe(true);
    // The alarm sounds; she rides (pedal physics, not a teleport of the ride) north up the apron into the boarding ring.
    missions.completeObjective('calm');
    relocatePlayer(world, -70.1, 46);
    bike.entity!.bicycle!.heading = -Math.PI / 2;
    const ring = missions.def.anchors['l2-board'];
    let peak = 0;
    for (let i = 0; i < 600 && !l2().seated; i++) {
      const dx = ring.x + 0.5 - player.transform.x,
        dz = ring.z - player.transform.z,
        d = Math.hypot(dx, dz);
      step(d < 0.8 ? { move: { x: 0, z: 0 }, interact: i % 2 === 0 } : { move: { x: dx / d, z: dz / d } });
      if (!l2().seated) expect(bike.riding, `still riding at tick ${i}`).toBe(true);
      peak = Math.max(peak, Math.abs(bike.entity!.bicycle!.speed));
    }
    expect(peak, 'pedalled up to riding speed').toBeGreaterThan(3);
    expect(l2().seated, 'boarded').toBe(true);
    expect(bike.riding, 'boarding steps her off the bike').toBe(false);
    expect(player.riding, 'no rider link left').toBeUndefined();
    const parked = { ...bikeAt(world) };
    expect(Math.hypot(parked.x - ring.x, parked.z - ring.z), 'bike parked at the station').toBeLessThan(4);
    for (let i = 0; i < 60 * 90 && l2().phase !== 'arrived' && l2().phase !== 'doors'; i++) step();
    expect(['arrived', 'doors'], 'Engine 3 reached the market').toContain(l2().phase);
    expect(Math.hypot(bikeAt(world).x - parked.x, bikeAt(world).z - parked.z), 'the bike stays where she left it').toBeLessThan(0.01);
  } finally {
    world.dispose();
  }
}, 120_000);
