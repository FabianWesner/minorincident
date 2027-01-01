/** l9-fun-drive (PO 2026-12-16: "no forced stop which makes everything super weird. Just let me drive nicely ... make it a fun level"). */
import { expect, test } from 'vitest';
import { loadLevel } from '../../../tools/sim-runner/load';
import { preset } from '../../../src/sim/progression/Campaign';
import { l9Of } from '../../../src/levels/L9/access';
import { l9Course } from '../../../src/levels/L9/data';
import { placeCar } from '../../../src/levels/L9/driving/course';
import { busRoadTarget } from '../../../src/levels/L9/driving/bus';
import { emptyInput } from '../../../src/core/InputFrame';
import { dHypot } from '../../../src/core/deterministicMath';

const load = () => loadLevel('L9', 1, preset('L9-default'), 0, { quality: 'low' });

test('L9 rail crossing is a drive-through: no hold, mid-crossing checkpoint, the APC keeps its speed', async () => {
  const world = await load();
  try {
    const l9 = l9Of(world.systems.missions!)!,
      d = l9.driving;
    world.systems.missions!.begin();
    for (let i = 0; i < 5; i++) world.update();
    world.systems.combat!.damage.god = true;
    const car = world.systems.vehicles!.cars.get(l9.state.carId)!,
      at = busRoadTarget(d, l9Course.railX - 15),
      next = busRoadTarget(d, l9Course.railX - 10);
    placeCar(d, car, at.x, at.z, -Math.atan2(next.z - at.z, next.x - at.x));
    const gas = emptyInput();
    let slowest = Infinity;
    for (let i = 0; i < 900 && car.entity.transform.x < l9Course.railX + 25; i++) {
      // Follow the road: steer toward the road point 12 m ahead (steer > 0 is the vehicle's own left).
      const p = car.entity.transform,
        aim = busRoadTarget(d, p.x + 8),
        want = -Math.atan2(aim.z - p.z, aim.x - p.x),
        delta = Math.atan2(Math.sin(want - p.yaw), Math.cos(want - p.yaw));
      gas.drive = { throttle: 1, steer: Math.max(-1, Math.min(1, delta * 2)) };
      world.applyInput(gas, 'keyboard');
      world.update();
      expect(d.holding(car.entity.id), `no hold at x ${car.entity.transform.x.toFixed(1)}`).toBe(false);
      if (i > 120) slowest = Math.min(slowest, car.physics.speed);
    }
    expect(car.entity.transform.x, 'the APC drove over the rails').toBeGreaterThan(l9Course.railX + 20);
    expect(d.state.railCrossed).toBe(true);
    expect(world.systems.missions!.state.checkpoint).toBe('mid-crossing');
    expect(slowest, 'no stop at the crossing').toBeGreaterThan(3);
  } finally {
    world.dispose();
  }
}, 120_000);

test('L9: whoever dies a minute into the drive begins again on the river road, not at the start', async () => {
  const world = await load();
  try {
    const mission = world.systems.missions!,
      courier = () => world.entities.get(1)!;
    mission.begin();
    for (let i = 0; i < 5; i++) world.update();
    const d = l9Of(mission)!.driving,
      car = world.systems.vehicles!.cars.get(l9Of(mission)!.state.carId)!,
      at = busRoadTarget(d, l9Course.roadX - 1),
      next = busRoadTarget(d, l9Course.roadX + 4);
    expect(car.entity.transform.x, 'the start line is far behind').toBeLessThan(l9Course.roadX - 300);
    placeCar(d, car, at.x, at.z, -Math.atan2(next.z - at.z, next.x - at.x));
    const gas = emptyInput();
    gas.drive = { throttle: 1, steer: 0 };
    for (let i = 0; i < 300 && mission.state.checkpoint !== 'river-road'; i++) {
      world.applyInput(gas, 'keyboard');
      world.update();
    }
    expect(mission.state.checkpoint).toBe('river-road');
    world.systems.player!.damage(1e6, world.tick, true);
    expect(courier().survivor!.diedAt).not.toBeNull();
    for (let i = 0; i < 900 && courier().survivor!.diedAt !== null; i++) {
      world.applyInput(emptyInput(), 'keyboard');
      world.update();
    }
    expect(courier().survivor!.diedAt).toBeNull();
    expect(Math.abs(courier().transform.x - l9Course.roadX)).toBeLessThan(25);
  } finally {
    world.dispose();
  }
}, 120_000);

test('L9 bridgehead: a short drop-off, and the departing trucks never drive through a vehicle', async () => {
  const world = await load();
  try {
    const l9 = l9Of(world.systems.missions!)!,
      d = l9.driving,
      s = d.state;
    world.systems.missions!.begin();
    for (let i = 0; i < 5; i++) world.update();
    world.systems.combat!.damage.god = true;
    expect(l9Course.evacuation.defendTicks, 'the hand-off is at most 3 s').toBeLessThanOrEqual(180);
    const car = world.systems.vehicles!.cars.get(l9.state.carId)!;
    // The APC parks right in the first truck's departure lane (PO 2026-12-16: "One car is driving through the other").
    const truck = world.entities.get(s.trucks[0])!;
    placeCar(d, car, truck.transform.x, truck.transform.z - 9, Math.PI / 2);
    world.update();
    s.evacuationAt = world.tick - l9Course.evacuation.defendTicks;
    for (let i = 0; i < 30 && !s.evacuationDone; i++) world.update();
    expect(s.evacuationDone).toBe(true);
    const start = truck.transform.z;
    for (let i = 0; i < 600; i++) {
      world.applyInput(emptyInput(), 'keyboard');
      world.update();
      // The truck's nose never enters the parked hull.
      for (const lateral of [-1.43, 0, 1.43])
        expect(car.physics.hullDistance(truck.transform.x + lateral, truck.transform.z - 3.46), `tick ${i}`).toBeGreaterThan(0);
    }
    expect(start - truck.transform.z, 'the blocked truck waits').toBeLessThan(9);
    // The other trucks with a clear lane still leave.
    const moved = s.trucks.slice(1).map(id => dHypot(0, world.entities.get(id)!.transform.z - l9Course.evacuation.truckZ));
    expect(Math.max(...moved), 'a truck with a clear lane departs').toBeGreaterThan(5);
  } finally {
    world.dispose();
  }
}, 120_000);

test('L9 roof gatling: the driver fires it at the cursor while driving, it heats up and kills infected; no weapon slot', async () => {
  const world = await load();
  try {
    const l9 = l9Of(world.systems.missions!)!,
      d = l9.driving;
    world.systems.missions!.begin();
    for (let i = 0; i < 5; i++) world.update();
    world.systems.combat!.damage.god = true;
    const gun = world.systems.vehicleGun!;
    expect(gun, 'the APC carries a roof gatling').toBeTruthy();
    expect(gun.carId).toBe(l9.state.carId);
    const car = world.systems.vehicles!.cars.get(l9.state.carId)!,
      at = busRoadTarget(d, -200);
    placeCar(d, car, at.x, at.z, 0);
    world.update();
    const rack = JSON.stringify(world.entities.get(1)!.weapons);
    const p = car.entity.transform,
      id = world.systems.infected!.spawn('infected.runner', { x: p.x + 14, z: p.z + 3 }, { state: 'idle' }),
      target = world.entities.get(id)!;
    const fire = emptyInput();
    fire.left = { down: false, held: true, up: false };
    for (let i = 0; i < 180 && target.health.current > 0; i++) {
      fire.aimPoint = { x: target.transform.x, z: target.transform.z };
      world.applyInput(fire, 'keyboard');
      world.update();
    }
    expect(target.health.current, 'the gatling kills the runner').toBeLessThanOrEqual(0);
    expect(gun.kills).toBeGreaterThanOrEqual(1);
    expect(gun.rounds).toBeGreaterThan(0);
    expect(gun.heat, 'firing heats the barrels').toBeGreaterThan(0);
    expect(JSON.stringify(world.entities.get(1)!.weapons), 'a vehicle weapon, not an inventory one').toBe(rack);
    // Holding the trigger long enough locks it (heat is the pacing limit).
    for (let i = 0; i < 9 * 60; i++) {
      world.applyInput(fire, 'keyboard');
      world.update();
    }
    expect(gun.locked, 'overheat locks the gun').toBe(true);
  } finally {
    world.dispose();
  }
}, 120_000);

test('L9 smashable props: a light prop rammed at speed flies, tumbles, lands with crash sounds and costs no durability', async () => {
  const world = await load();
  try {
    const l9 = l9Of(world.systems.missions!)!,
      d = l9.driving;
    world.systems.missions!.begin();
    for (let i = 0; i < 5; i++) world.update();
    world.systems.combat!.damage.god = true;
    // A straight leg of the dry shortcut ((-250, -30) to (20, -20)), clear of its ramp, boost strip and chicane.
    const car = world.systems.vehicles!.cars.get(l9.state.carId)!,
      at = { x: -240, z: -30 + (10 * 10) / 270 };
    placeCar(d, car, at.x, at.z, -Math.atan2(10, 270));
    const gas = emptyInput();
    gas.drive = { throttle: 1, steer: 0 };
    for (let i = 0; i < 150; i++) {
      world.applyInput(gas, 'keyboard');
      world.update();
    }
    const p = car.entity.transform,
      ahead = { x: p.x + Math.cos(p.yaw) * 12, z: p.z - Math.sin(p.yaw) * 12 };
    const id = world.systems.vehicles!.obstacles.spawn('bench', ahead),
      item = world.systems.vehicles!.obstacles.items.find(o => o.entity.id === id)!;
    const sounds: number[] = [];
    world.events.on('prop.impact', e => {
      if (e.type === 'prop.impact' && e.sourceId === id) sounds.push(e.impulse);
    });
    const hits: number[] = [];
    world.events.on('vehicle.durability-hit', e => {
      if (e.type === 'vehicle.durability-hit' && e.source === 'obstacle' && e.targetId === id) hits.push(e.targetId);
    });
    const 
      speed = car.physics.speed;
    let peak = 0,
      slowest = Infinity;
    for (let i = 0; i < 360; i++) {
      world.applyInput(gas, 'keyboard');
      world.update();
      if (item.body) peak = Math.max(peak, item.body.translation().y);
      if (item.body && i < 90) slowest = Math.min(slowest, car.physics.speed);
    }
    expect(speed, 'the APC was moving').toBeGreaterThan(6);
    expect(item.body, 'the bench was rammed').toBeTruthy();
    expect(peak, 'it flies up').toBeGreaterThan(1.2);
    expect(item.airborne, `it lands again: y ${item.body!.translation().y.toFixed(2)} v ${JSON.stringify(item.body!.linvel())} peak ${peak.toFixed(2)} car ${JSON.stringify(car.entity.transform)} prop ${JSON.stringify(item.body!.translation())}`).toBeUndefined();
    expect(sounds.length, 'a loud crash and a landing thud').toBeGreaterThanOrEqual(2);
    expect(sounds[0]).toBeGreaterThan(20);
    expect(hits, 'light props are free to smash (no obstacle durability hit)').toEqual([]);
    expect(slowest, 'the APC loses only a little speed').toBeGreaterThan(speed * 0.75);
  } finally {
    world.dispose();
  }
}, 120_000);

test('L9 new jumps: each added ramp on a long straight launches a floored APC into a real airborne arc and lands it', async () => {
  const world = await load();
  try {
    const l9 = l9Of(world.systems.missions!)!,
      d = l9.driving,
      s = d.state;
    world.systems.missions!.begin();
    for (let i = 0; i < 5; i++) world.update();
    world.systems.combat!.damage.god = true;
    const car = world.systems.vehicles!.cars.get(l9.state.carId)!;
    const gas = emptyInput();
    for (const id of ['culvert', 'hardstand', 'hayrick', 'cattle-grid', 'dry-wash', 'spoil-heap']) {
      const ramp = l9Course.ramps.find(r => r.id === id)!;
      placeCar(d, car, ramp.x - 45, ramp.z, 0);
      for (let i = 0; i < 600 && !s.jumped.includes(id); i++) {
        const p = car.entity.transform,
          delta = Math.atan2(Math.sin(-Math.atan2(ramp.z - p.z, ramp.x + 30 - p.x) - p.yaw), Math.cos(-Math.atan2(ramp.z - p.z, ramp.x + 30 - p.x) - p.yaw));
        gas.drive = { throttle: 1, steer: Math.max(-1, Math.min(1, delta * 2)) };
        world.applyInput(gas, 'keyboard');
        world.update();
      }
      const flight = s.airtime?.find(a => a.id === id);
      expect(flight, `${id}: a jump is recorded`).toBeTruthy();
      expect(flight!.ticks, `${id}: airborne for a real arc`).toBeGreaterThanOrEqual(20);
    }
  } finally {
    world.dispose();
  }
}, 180_000);

test('L9 stall shove: a hull held still with the gas down shakes its boarders off and shoves the pile aside, then rolls', async () => {
  const world = await load();
  try {
    const l9 = l9Of(world.systems.missions!)!,
      d = l9.driving;
    world.systems.missions!.begin();
    for (let i = 0; i < 5; i++) world.update();
    world.systems.combat!.damage.god = true;
    const car = world.systems.vehicles!.cars.get(l9.state.carId)!,
      at = busRoadTarget(d, 223),
      next = busRoadTarget(d, 228),
      yaw = -Math.atan2(next.z - at.z, next.x - at.x);
    placeCar(d, car, at.x, at.z, yaw);
    for (let i = 0; i < 40; i++) world.update();
    placeCar(d, car, at.x, at.z, yaw);
    const ai = world.systems.infected!,
      bodies = [1.6, 2.4, 3.2].map((r, i) => ai.spawn('infected.zebra', { x: at.x + 3 + i, z: at.z + (i % 2 ? r : -r) }, { state: 'chase', yaw: 0 }));
    const rider = ai.spawn('infected.alpha', { x: at.x - 1, z: at.z + 3 }, { state: 'chase', alphaType: 'leaper' } as never);
    car.entity.vehicle!.attached.push(rider);
    world.entities.get(rider)!.attachedTo = car.entity.id;
    const gas = emptyInput();
    gas.drive = { throttle: 1, steer: 0 };
    const before = bodies.map(id => world.entities.get(id)!.transform.z);
    const stall = l9Course.shove.ticks;
    for (let i = 0; i < stall + 40; i++) {
      // The pile pins the hull: hold it at a standstill for the shove's stall window.
      if (i < stall) {
        car.physics.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        car.physics.speed = 0;
      }
      world.applyInput(gas, 'keyboard');
      world.update();
      if (i === stall + 1) {
        // Right after the shove (the last tick of the stall window).
        expect(car.entity.vehicle!.attached.length, 'the boarder is shaken off').toBe(0);
        expect(world.entities.get(rider)!.attachedTo, 'it no longer clings').toBeUndefined();
        expect(car.physics.speed, 'the hull rolls on').toBeGreaterThan(1);
        const moved = bodies.map((id, k) => Math.abs(world.entities.get(id)!.transform.z - before[k]));
        expect(Math.max(...moved), 'the pile is shoved sideways').toBeGreaterThan(0.5);
      }
    }
    expect(d.stallTicks, 'the stall counter restarts once the hull rolls').toBeLessThan(stall);
  } finally {
    world.dispose();
  }
}, 120_000);

test('L9 start: a carried APC with no durability left starts full (the zoo never wears it down), a worn one keeps its value', async () => {
  const donor = await load();
  let payload;
  try {
    const l9 = l9Of(donor.systems.missions!)!;
    donor.systems.missions!.begin();
    for (let i = 0; i < 5; i++) donor.update();
    payload = donor.systems.vehicles!.transfer(l9.state.carId);
  } finally {
    donor.dispose();
  }
  for (const [carried, expected] of [[0, 1000], [640, 640]] as const) {
    const save = preset('L9-default');
    save.transport = structuredClone(payload!);
    save.transport.vehicle.health.current = carried;
    const world = await loadLevel('L9', 1, save, 0, { quality: 'low' });
    try {
      for (let i = 0; i < 5; i++) world.update();
      const car = world.entities.get(l9Of(world.systems.missions!)!.state.carId)!;
      expect(car.health.current, `carried ${carried}`).toBe(expected);
    } finally {
      world.dispose();
    }
  }
}, 120_000);
