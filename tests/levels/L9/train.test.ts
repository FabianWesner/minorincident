/** l9-train (PO 2026-12-17: "A burning, wrecked train that just keeps going in a circle. I can't stop it ... if I get in its way, it
 * will run me over and shove me aside, and do heavy damage to my car."). */
import { expect, test } from 'vitest';
import { loadLevel } from '../../../tools/sim-runner/load';
import { preset } from '../../../src/sim/progression/Campaign';
import { l9Of } from '../../../src/levels/L9/access';
import { placeCar } from '../../../src/levels/L9/driving/course';
import { emptyInput } from '../../../src/core/InputFrame';
import { aheadOfNose, boxOverlap, railCrossings, railDistance, trainCars, trainLoopLength, trainTuning } from '../../../src/levels/L9/driving/trainLoop';

const load = () => loadLevel('L9', 1, preset('L9-default'), 0, { quality: 'low' });

test('L9 train loop: closed, crossings square-on, layout cleared, one crossing kit per route crossing', async () => {
  // Closed: the pose is continuous over the lap seam and repeats each lap.
  const a = trainCars(0),
    b = trainCars((trainLoopLength / trainTuning.speedMs) * 60);
  for (const [i, c] of a.entries()) expect(Math.hypot(c.x - b[i].x, c.z - b[i].z)).toBeLessThan(1e-6);
  expect(railCrossings.filter(c => c.line).map(c => c.route).sort()).toEqual(
    ['countryside', 'countryside', 'dry-shortcut', 'dry-shortcut', 'road', 'road'],
  );
  const world = await load();
  try {
    for (const district of world.systems.districts!.districts)
      for (const p of district.layout.placements)
        if (p.visualAabb && district.layout.district === 'D-CROSSING') {
          const cx = (p.visualAabb.min[0] + p.visualAabb.max[0]) / 2,
            cz = (p.visualAabb.min[2] + p.visualAabb.max[2]) / 2;
          expect(railDistance(cx, cz), `${p.id} stands on the rails`).toBeGreaterThan(2);
        }
    const placed = [...world.entities.iterate()].filter(e => e.archetype === 'kit.rail-crossing');
    expect(placed.map(e => Math.round(e.transform.x)).sort((x, y) => x - y)).toEqual([60, 60, 60, 245, 245, 245]);
  } finally {
    world.dispose();
  }
}, 120_000);

test('L9 train: an APC parked on the crossing is shoved aside with ~30 % hull damage, once; the train never slows', async () => {
  const world = await load();
  try {
    const l9 = l9Of(world.systems.missions!)!,
      d = l9.driving;
    world.systems.missions!.begin();
    for (let i = 0; i < 5; i++) world.update();
    world.systems.combat!.damage.god = true;
    const car = world.systems.vehicles!.cars.get(l9.state.carId)!;
    const road = railCrossings.find(c => c.route === 'road' && c.line && c.x === trainTuning.x1)!;
    placeCar(d, car, road.x, road.z, 0);
    const before = car.entity.health.current,
      arrive = world.tick + Math.ceil((aheadOfNose(world.tick, road.s) / trainTuning.speedMs) * 60);
    const brake = emptyInput();
    brake.drive = { throttle: 0, steer: 0 };
    brake.brake = true;
    let overlapAfter = 0;
    for (let i = 0; world.tick < arrive + 300 && i < 3000; i++) {
      world.applyInput(brake, 'keyboard');
      world.update();
      if (world.tick > arrive + 30) {
        const p = car.entity.transform,
          hull = { x: p.x, z: p.z, dx: Math.cos(p.yaw), dz: -Math.sin(p.yaw), halfLength: car.physics.def.length / 2, halfWidth: car.physics.def.width / 2 };
        if (trainCars(world.tick).some(c => (boxOverlap(c, hull)?.depth ?? 0) > 0.3)) overlapAfter++;
      }
    }
    const hits = d.state.trainHits ?? [];
    expect(hits.filter(h => h.target === 'apc'), 'one hit per pass').toHaveLength(1);
    const lost = (before - car.entity.health.current) / car.entity.health.max;
    expect(lost).toBeGreaterThan(0.25);
    expect(lost).toBeLessThan(0.36);
    expect(railDistance(car.entity.transform.x, car.entity.transform.z), 'shoved off the track').toBeGreaterThan(trainTuning.halfWidthM + 1);
    expect(overlapAfter, 'never left inside the train').toBe(0);
  } finally {
    world.dispose();
  }
}, 180_000);

test('L9 train: infected on the track are smashed aside, no hit is recorded for them', async () => {
  const world = await load();
  try {
    const l9 = l9Of(world.systems.missions!)!,
      d = l9.driving;
    world.systems.missions!.begin();
    for (let i = 0; i < 5; i++) world.update();
    const leg = railCrossings.find(c => c.route === 'dry-shortcut' && c.line && c.x === trainTuning.x1)!;
    const s = leg.s + 40;
    const ticks = Math.ceil((aheadOfNose(world.tick, s) / trainTuning.speedMs) * 60);
    // Let the world run until the nose is ~4 s from the spot, then put an infected on the rails.
    for (let i = 0; i < ticks - 240; i++) world.update();
    const id = world.systems.infected!.spawn('infected.runner', { x: trainTuning.x1, z: leg.z + 40 }, { state: 'idle', offNav: true });
    for (let i = 0; i < 360; i++) world.update();
    const e = world.entities.get(id);
    expect(!e || e.health.current <= 0, 'the infected on the rails is dead').toBe(true);
    expect(d.state.trainHits?.length ?? 0).toBe(0);
  } finally {
    world.dispose();
  }
}, 180_000);

test('L9 train: the courier on foot on the rails is knocked flying with heavy damage, once', async () => {
  const world = await load();
  try {
    const l9 = l9Of(world.systems.missions!)!,
      d = l9.driving;
    world.systems.missions!.begin();
    for (let i = 0; i < 5; i++) world.update();
    const car = world.systems.vehicles!.cars.get(l9.state.carId)!;
    car.entity.vehicle!.exitOpen = true;
    expect(world.systems.vehicles!.exit(car)).toBe(true);
    for (let i = 0; i < 90; i++) world.update();
    const player = world.entities.get(1)!;
    const leg = railCrossings.find(c => c.route === 'dry-shortcut' && !c.line && c.x === trainTuning.x1)!;
    const spot = { x: trainTuning.x1, y: player.transform.y, z: leg.z + 30 };
    const ticks = Math.ceil((aheadOfNose(world.tick, leg.s + 30) / trainTuning.speedMs) * 60);
    let hp = 0;
    for (let i = 0; i < ticks + 120; i++) {
      if (i < ticks - 60) {
        Object.assign(player.transform, spot);
        world.physics.playerBody!.setTranslation(spot, true);
        hp = player.health.current;
      }
      world.update();
    }
    const hits = (d.state.trainHits ?? []).filter(h => h.target === 'courier');
    expect(hits).toHaveLength(1);
    expect((hp - player.health.current) / player.health.max).toBeGreaterThan(0.4);
    expect(railDistance(player.transform.x, player.transform.z), 'thrown off the rails').toBeGreaterThan(trainTuning.halfWidthM);
  } finally {
    world.dispose();
  }
}, 180_000);
