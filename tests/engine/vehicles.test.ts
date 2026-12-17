import { installVehicleDurability } from '../../src/levels/L9/durability';
// Vehicle core: one Rapier vehicle body and one enter/drive/exit flow serve the bike, cars, bus, APC and tank in five levels.
import { rebaseTicks } from '../../src/core/ticks';
import { setPieceTicks } from '../../src/levels/L9/LevelNineSetPieces';
import { expect, test } from 'vitest';
import { playHaleCharge } from '../helpers/l8Finale';
import * as RAPIER from '@dimforge/rapier3d-compat';
import { vehicleDef, vehicles } from '../../src/data/vehicles';
import { emptyInput } from '../../src/core/InputFrame';
import { Physics } from '../../src/physics/Physics';
import { VehicleBody } from '../../src/sim/vehicles/VehicleBody';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { loadLevel } from '../../tools/sim-runner/load';
import { missionControls } from '../../src/sim/missions/controls';
import { preset } from '../../src/sim/progression/Campaign';
import { objectiveText } from '../../src/presentation/objectiveText';
import { markerAnchor } from '../../src/presentation/markerAnchor';
import type { PropSnapshot } from '../../src/sim/interact/PropSystem';
import { decodeSave, validateSave } from '../../src/sim/progression/Save';
import { readFixture } from '../../tools/qa/fixture-io';
import { l9Course } from '../../src/levels/L9/data';
import { emptySetPieces, type L9ScriptedAlpha } from '../../src/levels/L9/LevelNineSetPieces';
import { busRoadTarget } from '../../src/levels/L9/driving/bus';
import { l9Of } from '../../src/levels/L9/access';
import { l8Of } from '../../src/levels/L8/access';
import { testInternals as outbreakInternals } from '../../src/sim/outbreak/Outbreak';
import { testInternals as vehiclesInternals } from '../../src/sim/vehicles/Vehicles';
import { testInternals as l9Internals } from '../../src/levels/L9/LevelNineDriving';
import { spawnDummy } from '../../src/debug/dummies';

async function car(id = 'vehicle.sedan') {
  const physics = new Physics();
  await physics.init();
  physics.load({ name: 'vehicle-test', ground: { width: 1000, depth: 1000 }, player: { x: -400, y: 0.7, z: -400 } });
  const body = new VehicleBody(vehicleDef(id), physics.world!, { x: 0, z: 0 });
  return {
    physics,
    car: body,
    tick: () => {
      body.prePhysics();
      physics.update();
      body.postPhysics();
    },
  };
}

test('handling: deterministic scripted drives, speed-dependent steering for every vehicle, braking before reverse, flip recovery', async () => {
  const runs = [];
  for (let run = 0; run < 2; run++) {
    const s = await car();
    try {
      for (let i = 0; i < 900; i++) {
        Object.assign(s.car.intent, { throttle: i % 600 > 500 ? 0 : 1, brake: i % 600 > 500, steer: Math.sin(i / 90) * 0.6 });
        s.tick();
      }
      expect(s.car.speed).toBeGreaterThan(5);
      runs.push({ ...s.car.transform });
    } finally {
      s.physics.dispose();
    }
  }
  for (const key of ['x', 'y', 'z', 'yaw'] as const) expect(Math.abs(runs[1][key] - runs[0][key])).toBeLessThanOrEqual(1e-4);

  for (const { id } of vehicles) {
    const s = await car(id);
    try {
      for (let i = 0; i < 60; i++) s.tick();
      s.car.intent.steer = 1;
      for (let i = 0; i < 90; i++) {
        s.car.speed = 1;
        s.car.prePhysics();
      }
      const slow = s.car.steeringAngle;
      for (let i = 0; i < 90; i++) {
        s.car.speed = s.car.def.topSpeed;
        s.car.prePhysics();
      }
      expect(s.car.steeringAngle, id).toBeLessThan(slow * 0.7);
    } finally {
      s.physics.dispose();
    }
  }

  const r = await car();
  try {
    for (let i = 0; i < 60; i++) r.tick();
    Object.assign(r.car.intent, { throttle: 1, brake: false });
    for (let i = 0; i < 180; i++) r.tick();
    r.car.intent.throttle = -1;
    r.tick();
    expect(r.car.braking).toBe(true);
    expect(r.car.forwardSpeed).toBeGreaterThan(0);
    for (let i = 0; i < 240; i++) r.tick();
    expect(r.car.forwardSpeed).toBeLessThan(-4);
    expect(r.car.speed).toBeLessThanOrEqual(r.car.def.handling.reverseSpeed + 0.1);
  } finally {
    r.physics.dispose();
  }

  const f = await car('vehicle.school-bus');
  try {
    for (let i = 0; i < 60; i++) f.tick();
    f.car.body.setRotation({ x: 1, y: 0, z: 0, w: 0 }, true);
    f.car.body.setTranslation({ x: 0, y: 0.4, z: 0 }, true);
    for (let i = 0; i < 179; i++) {
      f.car.body.setLinvel({ x: 5, y: 0, z: 0 }, true);
      f.tick();
      expect(f.car.recoverFlip()).toBe(false);
    }
    f.tick();
    expect(f.car.recoverFlip()).toBe(true);
    for (let i = 0; i < 600; i++) {
      f.tick();
      f.car.recoverFlip();
    }
    expect(f.car.upsideDown).toBe(false);
    expect(f.car.wheels.filter(w => w.contact)).toHaveLength(4);
  } finally {
    f.physics.dispose();
  }
});

test('enter, drive and exit: door dwell, input ownership (no attacks while driving), capsule-safe exit on the free side', async () => {
  const world = new SimWorld();
  await world.init();
  world.loadScenario('drive-course');
  try {
    for (let i = 0; i < 35; i++) world.update();
    expect(world.systems.vehicles!.active).toBeNull();
    world.update();
    expect(world.systems.vehicles!.active).toBe(2);
    expect(world.getEntity(1)!.hidden).toBe(true);
    expect(world.physics.playerCollider!.isEnabled()).toBe(false);
    const frame = emptyInput();
    frame.move.x = 1;
    frame.drive = { throttle: 1, steer: 0 };
    frame.left.down = frame.left.held = true;
    world.applyInput(frame, 'keyboard');
    for (let i = 0; i < 240; i++) world.update();
    const vehicle = world.systems.vehicles!.cars.get(2)!;
    expect(vehicle.physics.speed).toBeGreaterThan(14.4);
    expect(world.entities.get(1)!.transform.x).toBe(vehicle.entity.transform.x);
    expect(world.events.events().some(e => e.type === 'combat.attack')).toBe(false);
    const p = vehicle.entity.transform;
    world.physics.world!.createCollider(RAPIER.ColliderDesc.cuboid(1.6, 1, 0.3).setTranslation(p.x, 1, p.z + 1.45));
    world.physics.world!.step();
    Object.assign(world.entities.get(1)!.survivor!, {
      scriptedClip: 'crawl',
      knockdown: { started: 0, until: 120 },
      attack: { started: 0, endsAt: 120 },
    });
    expect(world.systems.vehicles!.exit()).toBe(true);
    const exit = world.getEntity(1)!;
    expect(exit.survivor!.scriptedClip, 'vehicle exit releases any scripted pose before on-foot movement').toBeUndefined();
    expect(exit.survivor!.knockdown).toBeUndefined();
    expect(exit.survivor!.attack).toBeUndefined();
    expect(exit.survivor!.animation).toBe('idle');
    expect(exit.hidden).toBe(false);
    expect(exit.transform.z).toBeLessThan(p.z);
    expect(
      world.physics.world!.intersectionWithShape(
        exit.transform,
        { x: 0, y: 0, z: 0, w: 1 },
        new RAPIER.Capsule(0.35, 0.35),
        undefined,
        undefined,
        world.physics.playerCollider!,
      ),
    ).toBeNull();
    world.loadScenario('empty');
    expect(world.physics.bodyCount).toBe(2);
  } finally {
    world.dispose();
  }
}, 400_000);

test("car controls are vehicle-relative: A steers to the vehicle's own left in every heading", screenRelativeSteering, 120_000);

test('vehicles shove props deterministically', async () => {
  const shoved = await vehicleShovesProps();
  expect(await vehicleShovesProps(), 'vehicle-to-prop simulation repeats exactly').toEqual(shoved);
}, 120_000);

test('bike: standing beside it never mounts; walking up and stopping, or E, does', bikeMountIntent, 120_000);

test('motorbike: mount, ride and dismount with the courier loadout and the dog', motorbikeRide, 120_000);

test('motorbike: a death after a checkpoint restored a smaller rack keeps the selection valid', motorbikeRackReplacedWhileRiding, 120_000);

test('roadblock devices: the face interaction opens them', roadblockFaceInteraction, 120_000);

test('L8 zoo: the evacuation objective stays at the real doorway while the vehicle is struck', zooParkedBoarding, 120_000);

test('L8 zoo: the checkpoint handoff of the evacuation vehicle completes natively', zooCheckpointHandoff, 120_000);

test('APC: boarders threaten an exposed hatch occupant; the closed cab protects the driver', apcBoarders, 120_000);

test('L9: the pursuing bus stops short of the braked APC during the evacuation hold', l9BusVsParkedApc, 120_000);

test('L9: the bus commits to its telegraphed lane; overshoots damage and finally stop it', l9BusTelegraphAndWreck, 120_000);

test('L9: APC ram rule (ordinary infected free, heavies cost a little) and breakout from a fence pack', l9FloorApcThroughPile, 120_000);

test('L9: corgi and Sam board a diagonally parked APC from several approach sides', l9CompanionsBoardDiagonalApc, 120_000);

test('vehicles run over infected', vehicleRunOver, 120_000);

test('L9: leaper pounces and thrower debris become ordinary smashable road obstacles', l9ThrowerUsesRoadObstacle, 120_000);

test('L9: bridge checkpoint restarts leave a clear lane ahead of the APC', l9CheckpointLanes, 120_000);

test('L9: the bridge-gate wall and bay start the evacuation; hand-off hatch boarders are spaced', l9BayAndHatch, 120_000);

test(
  'L9: vehicle ownership, hatch pose and evacuation objective survive death, F toggles and resume',
  l9HatchCheckpointAndEvacuation,
  120_000,
);

test('L9: an evacuee pushed out during boarding retries instead of stalling the objective', l9InterruptedBoarding, 120_000);

test('L9: crowded evacuation saves finish through the timed fallback', l9CrowdedEvacuationFixtures, 120_000);

// A pushed evacuee can leave the truck during the boarding animation.
// The arrival dwell must be abandoned so native navigation can retry instead
// of leaving the objective at 3/4 forever.
async function l9InterruptedBoarding(): Promise<void> {
  for (const [seed, quality] of [
    [1, 'low'],
    [42, 'high'],
  ] as const) {
    const world = await loadLevel('L9', seed, preset('L9-default'), 0, { quality });
    try {
      const l9 = l9Of(world.systems.missions!)!,
        car = world.systems.vehicles!.cars.get(l9.state.carId)!;
      let s = l9.driving.state;
      expect(world.systems.missions!.state.phase).toBe('playing');
      Object.assign(car.entity.transform, { x: l9Course.evacuation.x, z: 0 });
      car.physics.body.setTranslation(car.entity.transform, true);
      car.physics.previous.x = car.entity.transform.x;
      world.update();
      s = l9.driving.state;
      expect(s.evacuationAt, 'stopped APC starts the native evacuation and checkpoint').not.toBeNull();
      const truckPositions = s.trucks.map(id => world.entities.get(id)!.transform);
      expect(
        truckPositions.map(({ x, z }) => [x, z]),
        `seed ${seed} ${quality}: the evacuation trucks use the north-side staging shoulder`,
      ).toEqual([
        [450, 20],
        [459, 20],
        [468, 20],
      ]);
      // Military truck bounds rotate with yaw=PI/2: 1.429 m across x and
      // 3.4633 m along z. Keep every spot clear of the bridgehead furniture,
      // including the low sandbag row that the old z=10 cab visibly crossed.
      const halfX = 1.429,
        halfZ = 3.4633;
      const separated = (truck: { x: number; z: number }, obstacle: { x: number; z: number; halfX: number; halfZ: number }) =>
        Math.abs(truck.x - obstacle.x) >= halfX + obstacle.halfX || Math.abs(truck.z - obstacle.z) >= halfZ + obstacle.halfZ;
      const bridgehead = [
        ...Array.from({ length: 13 }, (_, i) => ({ x: 445 + i * 2, z: 8, halfX: 0.85, halfZ: 0.45 })),
        ...Array.from({ length: 13 }, (_, i) => ({ x: 445 + i * 2, z: -8, halfX: 0.85, halfZ: 0.45 })),
        { x: 453, z: 9, halfX: 3, halfZ: 2 }, // EVACUATION / STOP board and post
        { x: 446, z: 12, halfX: 0.3, halfZ: 0.3 },
        { x: 466, z: 12, halfX: 0.3, halfZ: 0.3 },
        { x: 440, z: 11, halfX: 0.35, halfZ: 1.2 },
        { x: 440, z: -11, halfX: 0.35, halfZ: 1.2 }, // gate-side fences
      ];
      for (const [i, truck] of truckPositions.entries()) {
        for (const obstacle of bridgehead)
          expect(
            separated(truck, obstacle),
            `truck ${i + 1} at ${truck.x},${truck.z} clears bridgehead obstacle ${obstacle.x},${obstacle.z}`,
          ).toBe(true);
        for (const obstacle of world.systems.vehicles!.obstacles.items.filter(item => !item.broken)) {
          expect(
            separated(truck, { ...obstacle.entity.transform, halfX: obstacle.halfX, halfZ: obstacle.halfZ }),
            `truck ${i + 1} at ${truck.x},${truck.z} clears collision obstacle ${obstacle.entity.id}`,
          ).toBe(true);
        }
        expect(Math.abs(truck.z) - halfZ, `truck ${i + 1} does not occupy the APC stop road`).toBeGreaterThan(8);
      }
      const evacuees = s.roster.filter(id => id !== s.samId);
      expect(evacuees).toHaveLength(4);
      const last = evacuees[3]!;
      if (seed === 42) {
        world.systems.player!.damage(1000, world.tick, true);
        for (let i = 0; i < 360 && world.entities.get(1)!.health.current <= 0; i++) world.update();
        for (let i = 0; i < 3; i++) world.update();
        s = l9.driving.state;
        expect(world.entities.get(1)!.health.current, 'evac-point checkpoint restores the courier').toBeGreaterThan(0);
        expect(s.evacuationAt, 'evacuation remains active after the checkpoint restore').not.toBeNull();
      }
      for (const [i, id] of evacuees.slice(0, 3).entries()) {
        const actor = world.entities.get(id)!;
        actor.hidden = true;
        actor.passengerOf = s.trucks[i % 3];
        world.systems.vehicles!.cars.get(car.entity.id)!.entity.vehicle!.passengers = car.entity.vehicle!.passengers!.filter(
          p => p.id !== id,
        );
        world.spatial.delete(id);
        s.evacuated.push(id);
      }
      const actor = world.entities.get(last)!;
      // The live car (after the seed-42 checkpoint restore `car` is a stale object): she is out of the APC, so the crash impact
      // (92d5aa750 puts every listed passenger down at the far bank) must not relocate her.
      const liveHull = world.systems.vehicles!.cars.get(car.entity.id)!.entity.vehicle!;
      liveHull.passengers = liveHull.passengers!.filter(p => p.id !== last);
      // Native fixture for the post-defense fallback: the normal route window
      // has elapsed and this survivor is well away from the truck row.
      actor.hidden = false;
      delete actor.passengerOf;
      actor.transform.x = 446;
      actor.transform.z = 13;
      world.spatial.set(last, actor.transform.x, actor.transform.z);
      // l9-evac-redesign: inside the hand-off countdown, past the visible-sprint fallback point.
      s.evacuationAt = world.tick - l9Course.evacuation.fallbackTicks - 30;
      // Interrupted disembark has not entered the walking roster yet.
      s.evacuating = s.evacuating.filter(id => id !== last);
      const grabber = world.systems.infected!.spawn('infected.runner', { x: actor.transform.x, z: actor.transform.z }, { state: 'chase' });
      actor.civilian!.state = 'grabbed';
      actor.civilian!.attacker = grabber;
      actor.civilian!.entered = world.tick;
      actor.civilian!.until = world.tick + 90;
      world.systems.npcs!.civilians.release(grabber);
      Object.assign(world.entities.get(grabber)!.infected!.human!, { mode: 'bite', biteTargetId: last });
      const outbreak = world.systems.npcs!.civilians.outbreak!;
      // Exercise the production hold handler at both sides of the deadline;
      // ordinary AI movement or guard fire must not make this pass early.
      actor.civilian!.until = world.tick + 1000;
      actor.civilian!.entered = world.tick - 179;
      // Publish the evacuation clocks as the production AI phase does before the private hold seam.
      world.systems.infected!.events.emit({ type: 'brains.ready', tick: world.tick });
      outbreakInternals(outbreak).held(actor);
      expect(actor.civilian!.state).toBe('grabbed');
      actor.civilian!.entered--;
      outbreakInternals(outbreak).held(actor);
      expect(actor.civilian!.state, 'post-defense struggle releases at three seconds').toBe('flee');
      expect(world.entities.get(grabber)!.health.current, 'escape leaves the attacker alive').toBeGreaterThan(0);
      s.evacuating.push(last);
      const beforeFallback = { x: actor.transform.x, z: actor.transform.z };
      expect(l9.driving.text()).toContain('Survivors out · gate opens in 0:');
      world.update();
      expect(actor.hidden, 'fallback survivor stays visible while walking').toBe(false);
      expect(
        Math.hypot(actor.transform.x - beforeFallback.x, actor.transform.z - beforeFallback.z),
        'fallback visibly moves the survivor toward the truck',
      ).toBeGreaterThan(0);
      // l9-fun-drive: the 3 s drop-off ends while she still walks; the driver then pulls away to the bridge (east), clearing the bay.
      const drive = emptyInput();
      drive.drive = { throttle: 1, steer: 0 };
      for (let i = 0; i < 1200 && !(s.evacuationDone && s.evacuated.includes(last)); i++) {
        world.applyInput(s.evacuationDone ? drive : emptyInput(), 'keyboard');
        world.update();
      }
      expect(s.evacuated, `seed ${seed} ${quality}: fallback survivor reaches a truck`).toContain(last);
      expect(s.evacuationDone, `seed ${seed} ${quality}: the gate opens when the countdown ends`).toBe(true);
      expect(s.checkpoints, 'the gate opening records the bridge checkpoint').toContain('bridge');
    } finally {
      world.dispose();
    }
  }
}

async function vehicleRunOver(): Promise<void> {
  const world = new SimWorld();
  await world.init();
  world.loadScenario('combat-arena', 1);
  try {
    const player = world.entities.get(1)!;
    const targetId = spawnDummy(world, 'infected.dummy', { x: player.transform.x, z: player.transform.z }, { hp: 100 });
    const target = world.entities.get(targetId)!;
    const carId = world.systems.vehicles!.spawn('vehicle.sedan', { x: target.transform.x, z: target.transform.z });
    const car = world.systems.vehicles!.cars.get(carId)!;
    Object.assign(car.entity.transform, { yaw: 0 });
    car.entity.vehicle!.driver = 1;
    car.physics.speed = 15;
    car.physics.intent.throttle = 1;
    car.physics.intent.brake = false;
    vehiclesInternals(world.systems.vehicles!).infected(car);
    expect(target.health.current, 'driving-speed contact kills a regular infected').toBe(0);
    expect(target.squashed && target.corpse, 'the run-over leaves a persistent squashed corpse').toBe(true);
    expect(
      world.events.events().some(e => e.type === 'vehicle.infected-hit' && e.targetId === targetId && e.runOver),
      'the audio event distinguishes a wheel pass',
    ).toBe(true);
    expect(target.combat?.reaction?.groundDeath, 'the run-over skips a launch ragdoll').toBe(true);
  } finally {
    world.dispose();
  }
}

async function l9ThrowerUsesRoadObstacle(): Promise<void> {
  const world = await loadLevel('L9', 1, preset('L9-default'));
  try {
    world.systems.missions!.begin();
    const l9 = l9Of(world.systems.missions!)!,
      car = world.systems.vehicles!.cars.get(l9.state.carId)!;
    const p = car.entity.transform,
      x = p.x + 20;
    const id = world.systems.infected!.spawn('infected.alpha', { x, z: 12 }, { alphaType: 'thrower', state: 'chase' });
    const alpha = world.entities.get(id)!;
    const road = world.systems.vehicles!.obstacles.spawn('barricade', { x, z: 0 });
    const offRoad = world.systems.vehicles!.obstacles.spawn('trash-can', { x, z: 12 });
    const state = emptySetPieces(),
      actor: L9ScriptedAlpha = { id, role: 'thrower', piece: 'test', phase: 'cool', at: world.tick, post: { x, z: 12 }, uses: 0 };
    state.alphas.push(actor);
    const originalVisible = world.systems.combat!.query.visible;
    world.systems.combat!.query.visible = () => true;
    try {
      l9.driving.setPieces['alpha'](state, actor);
    } finally {
      world.systems.combat!.query.visible = originalVisible;
    }
    expect(actor.throwPropId).toBe(road);
    expect(world.systems.vehicles!.obstacles.items.find(o => o.entity.id === offRoad)?.airborne).toBeFalsy();
    expect(world.entities.get(road)!.transform.y).toBe(0.5);
    expect(alpha.infected!.specialAttack?.stage).toBe('telegraph');
    rebaseTicks(state, setPieceTicks, 7);
    l9.driving.setPieces.restore(state);
    expect(actor.throwPropId, 'checkpoint timing adjustment preserves the reserved obstacle').toBe(road);
    expect(actor.at).toBe(world.tick + 48 + 7);
    world.tick = actor.at;
    l9.driving.setPieces['alpha'](state, actor);
    expect(state.flights).toHaveLength(1);
    expect(state.flights[0].obstacleId).toBe(road);
    expect(state.flights[0].from).toEqual({ x, z: 0 });
    expect(world.entities.get(road)!.transform.y, 'flight starts at its resting height').toBe(0.5);
  } finally {
    world.dispose();
  }
}

async function roadblockFaceInteraction(): Promise<void> {
  const world = new SimWorld();
  await world.init();
  world.loadScenario('combat-arena', 1);
  try {
    const devices = world.systems.interactables!,
      player = world.entities.get(1)!;
    const gate = devices.spawn('gate', { x: 0, z: 0 }, { halfX: 0.2, halfZ: 40, radius: 2 });
    devices.block(gate, { x: 0, y: 0.7, z: 0, halfX: 0.2, halfY: 1.2, halfZ: 40 }, { faceReach: true });
    Object.assign(player.transform, { x: 1, z: 20 });
    devices.update({ ...emptyInput(), interact: true });
    expect(world.entities.get(gate)!.interactable!.open).toBe(true);
    devices.update(emptyInput());
    const normal = devices.spawn('gate', { x: 10, z: 0 }, { halfX: 0.2, halfZ: 40, radius: 2 });
    Object.assign(player.transform, { x: 11, z: 20 });
    devices.update({ ...emptyInput(), interact: true });
    expect(world.entities.get(normal)!.interactable!.open).toBe(false);
  } finally {
    world.dispose();
  }
}

// The preserved s124/s126 crowded saves exercise the timed fallback against
// the dense native state that originally delayed the last healthy survivor.
async function l9CrowdedEvacuationFixtures(): Promise<void> {
  for (const name of ['s124-l9-crowded-trucks.json.br', 's126-s125-l9-stalled-trucks.json.br', 's136-b110-l9-road-loop.json.br']) {
    const decoded = decodeSave(JSON.stringify(readFixture(`tests/fixtures/saves/qa/${name}`).campaign));
    if (decoded.status !== 'ok') throw new Error(`${name} does not decode`);
    const world = await loadLevel('L9', 1, decoded.save, 0, { quality: 'high' });
    try {
      const l9 = l9Of(world.systems.missions!)!,
        s = l9.driving.state;
      expect(s.evacuationAt, `${name}: fixture is inside its evacuation`).not.toBeNull();
      // The archived batch-110 save was written after its boarding wait. It
      // proves completed state survives loading, not the earlier deadline.
      if (name === 's136-b110-l9-road-loop.json.br') {
        expect(s.evacuationDone).toBe(true);
        for (let i = 0; i < 300; i++) world.update();
        expect(s.evacuationDone).toBe(true);
        continue;
      }
      // l9-fun-drive: these saves were written inside the old 25 s hold; the 3 s drop-off is already over, so the hand-off
      // completes on the first ticks after loading (and otherwise within 20 s of its end).
      const deadline = Math.max(world.tick + 60, s.evacuationAt! + l9Course.evacuation.defendTicks + 1200);
      for (let i = 0; world.tick < deadline && !s.evacuationDone; i++) world.update();
      expect(s.evacuationDone, `${name}: evacuation completes by 20 s after defense`).toBe(true);
    } finally {
      world.dispose();
    }
  }
}

// PO rail retry/end UAT: active vehicle ownership, hatch pose, and the evacuation's
// actionable objective must remain coherent through death, F toggles, impact and resume.
async function l9HatchCheckpointAndEvacuation(): Promise<void> {
  const world = await loadLevel('L9', 1, preset('L9-default'), 0, { quality: 'low' });
  try {
    const l9 = l9Of(world.systems.missions!)!;
    let s = l9.driving.state,
      car = world.systems.vehicles!.cars.get(l9.state.carId)!;
    world.systems.missions!.begin();
    Object.assign(car.entity.transform, { x: l9Course.railX + 1, z: 0 });
    car.physics.body.setTranslation(car.entity.transform, true);
    car.physics.previous.x = car.entity.transform.x;
    world.update();
    world.update();
    expect(world.systems.missions!.state.checkpoint, 'crossing the rails records the mid-crossing retry point').toBe('mid-crossing');
    expect(l9.driving.holding(car.entity.id), 'l9-fun-drive (PO 2026-12-16): the rail crossing never holds the APC').toBe(false);
    expect(l9.driving.hatch, 'driving through, the hatch stays shut').toBe(false);
    // The remaining hatch is the stopped bridgehead/repair hold: open it here to test the retry path.
    const hold = () => {
      s.evacuationAt = world.tick;
      s.evacuationDone = false;
      s.hatchOpen = true;
    };
    hold();
    world.update();
    expect(l9.driving.hatch, 'a hold opens the hatch while the courier remains the driver').toBe(true);
    expect(world.entities.get(1)!.passengerOf, 'hatch pose retains APC ownership').toBe(car.entity.id);

    world.systems.player!.damage(1000, world.tick, true);
    for (let i = 0; i < 360 && world.entities.get(1)!.survivor!.diedAt !== null; i++) world.update();
    for (let i = 0; i < 3; i++) world.update();
    expect(world.systems.vehicles!.active, 'checkpoint retry restores driver seat').toBe(car.entity.id);
    car = world.systems.vehicles!.cars.get(l9.state.carId)!;
    s = l9.driving.state;
    expect(l9.driving.hatch, 'the mid-crossing retry resumes the drive: no hold, hatch shut').toBe(false);
    expect(world.entities.get(1)!.passengerOf, 'restored courier is never on foot in the hatch').toBe(car.entity.id);

    const toggle = (interact: boolean) => world.applyInput({ ...emptyInput(), interact }, 'keyboard');
    for (const age of [0, 1, 2]) {
      hold();
      toggle(false);
      world.update();
      s.evacuationAt = world.tick;
      s.hatchInteractHeld = false;
      // PO 2026-11-25: during a hold E climbs out to fight on foot, and E at the door gets back in.
      toggle(true);
      world.update();
      toggle(false);
      world.update();
      expect(world.systems.vehicles!.active, `E climbs out of the hatch at hold ${age}`).toBe(null);
      expect(world.entities.get(1)!.passengerOf, 'on foot beside the APC').toBeUndefined();
      // l9-evac-redesign (PO 2026-11-30: "I also cannot re-enter the car easily"): E works from behind the hull, not only at the door.
      const c = car.entity.transform,
        behind = {
          x: c.x - Math.cos(c.yaw) * (car.physics.def.length / 2 + 1.2),
          z: c.z + Math.sin(c.yaw) * (car.physics.def.length / 2 + 1.2),
        };
      const goBehind = () => {
        Object.assign(world.entities.get(1)!.transform, behind);
        world.physics.playerBody!.setTranslation({ ...behind, y: world.entities.get(1)!.transform.y }, true);
      };
      goBehind();
      for (let i = 0; i < 125; i++) {
        s.evacuationAt = world.tick;
        world.update();
      }
      goBehind();
      expect(world.systems.vehicles!.canInteract(), 'the E prompt shows behind the hull').toBe(true);
      for (let i = 0; i < 240 && world.systems.vehicles!.active === null; i++) {
        s.evacuationAt = world.tick;
        toggle(true);
        world.update();
      }
      toggle(false);
      world.update();
      expect(world.systems.vehicles!.active, `E at the door gets back in at hold ${age}`).toBe(car.entity.id);
      s.hatchOpen = true;
      for (let i = 0; i < 30 && !l9.driving.hatch; i++) world.update();
      expect(l9.driving.hatch, `the hatch is open again at hold ${age}`).toBe(true);
    }

    hold();
    world.applyInput(emptyInput(), 'keyboard');
    world.update();
    // Simulate a vehicle shove/knockback transform; the hatch controller owns
    // the courier's position again on the next pose pass.
    Object.assign(world.entities.get(1)!.transform, {
      x: car.entity.transform.x + 3,
      y: car.entity.transform.y + 0.1,
      z: car.entity.transform.z + 3,
    });
    l9.driving.poseHatch();
    expect(world.entities.get(1)!.transform.y).toBeCloseTo(car.entity.transform.y + 1.1, 4);
    expect(world.entities.get(1)!.passengerOf).toBe(car.entity.id);

    s.evacuationAt = null;
    world.applyInput(emptyInput(), 'keyboard');
    world.update();
    const drive = emptyInput();
    drive.drive = { throttle: 1, steer: 0 };
    world.applyInput(drive, 'keyboard');
    for (let i = 0; i < 300; i++) world.update();
    expect(car.physics.speed, 'APC accepts drive input after the hold').toBeGreaterThan(1);

    s.evacuationAt = world.tick;
    s.evacuationDone = false;
    // l9-evac-redesign: one fixed countdown with a bar, the survivor count and the action.
    expect(l9.driving.text()).toContain(`gate opens in 0:${String(l9Course.evacuation.defendTicks / 60).padStart(2, '0')} [■■■■■■■■■■]`);
    expect(l9.driving.text()).toContain('Survivors out');
    world.tick += 60;
    expect(l9.driving.text()).toContain(`gate opens in 0:${String(l9Course.evacuation.defendTicks / 60 - 1).padStart(2, '0')}`);
    s.evacuated.push(s.roster.find(id => id !== s.samId)!);
    expect(l9.driving.text()).toContain('1/');
    world.tick -= 60;
    s.evacuationAt -= l9Course.evacuation.defendTicks;
    expect(l9.driving.text()).toContain('gate opens in 0:00');
    s.evacuationDone = true;
    expect(l9.driving.text()).toContain('drive onto the bridge');

    const courier = world.entities.get(1)!;
    Object.assign(courier.survivor!, {
      animation: 'knockdown',
      attack: { started: 0, endsAt: 120 },
      knockdown: { started: 0, until: 120 },
    });
    Object.assign(l9.state, { phase: 'dazed', startedAt: world.tick - 120, dazedAt: world.tick - 120 });
    l9.update();
    expect(courier.survivor!.scriptedClip, 'the L9 clean rise uses the face-down get-up').toBe('get-up-prone');
    expect(courier.survivor!.knockdown).toBeUndefined();
    expect(courier.survivor!.attack).toBeUndefined();
    expect(courier.survivor!.animation).toBe('idle');
    world.tick += 60;
    l9.update();
    expect(courier.survivor!.scriptedClip, 'get-up releases into ordinary on-foot pose layers').toBeUndefined();
  } finally {
    world.dispose();
  }
}

// r33-l9polish: (a) the bridge-gate wall spans +-34 m, so an APC cannot slip round its open end (was 13 m); an APC that stops anywhere
// in the bay box (here 30 m north of the lane) still starts the evacuation. (b) A held hatch: infected climb aboard at most
// one per boardSpacing ticks, so four boarders cannot pile up and kill the courier in 3 s.
async function l9BayAndHatch(): Promise<void> {
  const world = await loadLevel('L9', 1, preset('L9-default'), 0, { quality: 'low' });
  try {
    const l9 = l9Of(world.systems.missions!)!,
      vehicles = world.systems.vehicles!,
      car = vehicles.cars.get(l9.state.carId)!,
      s = l9.driving.state;
    world.systems.missions!.begin();
    for (let i = 0; i < 5; i++) world.update();
    const wall = world.systems.interactables!.walls.find(w => w.entityId === s.bridgeGateId);
    expect(wall?.halfZ, 'bridge-gate wall reaches +-34 m').toBeGreaterThanOrEqual(34);
    const pose = { x: 452, z: 30, y: car.physics.def.suspension + car.physics.def.wheelRadius + 0.15, yaw: 0 };
    Object.assign(car.entity.transform, pose);
    Object.assign(car.physics.previous, pose);
    car.physics.body.setTranslation(pose, true);
    car.physics.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    car.physics.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    for (let i = 0; i < 90; i++) world.update();
    expect(s.evacuationAt, 'evacuation starts from the bay corner, not only the 11 m radius').not.toBeNull();
    // Hatch pacing: while held the vehicle carries the boarding spacing; the climb-aboard clock follows each boarder.
    world.update();
    expect(car.entity.vehicle!.boardSpacing, 'the bridgehead hand-off keeps boarders spaced at the open hatch').toBeGreaterThanOrEqual(150);
    s.evacuationDone = true;
    world.update();
    expect(car.entity.vehicle!.boardSpacing, 'after the hand-off the spacing is gone').toBe(0);
  } finally {
    world.dispose();
  }
}

// r30-l9bridge (r28-vqa P2): the L9 `bridge` checkpoint restarted the APC beside the chasing school bus. After restoring each L9
// checkpoint fixture (resume) and after a death at the bridge (retry), nothing solid lies within 8 m ahead of the APC on its route
// (east to the bridge deck), and the bus is not within 30 m of the bridge restart.
async function l9CheckpointLanes(): Promise<void> {
  for (const name of ['l9-at-bridge.json.br', 'l9-before-rail-stall.json.gz', 'l9-bridge-approach-census.json.br']) {
    const decoded = decodeSave(JSON.stringify(readFixture(`tests/fixtures/saves/qa/${name}`).campaign));
    if (decoded.status !== 'ok') throw new Error(`${name} does not decode`);
    const world = await loadLevel('L9', 1, decoded.save, 0, { quality: 'low' });
    try {
      const l9 = l9Of(world.systems.missions!)!,
        s = l9.driving.state;
      const live = structuredClone(decoded.save);
      live.l9Crash = l9.save();
      expect(validateSave(live), `${name}: live L9 snapshot validates immediately after restore`).toBe(true);
      live.settings.quality = 'low';
      expect(validateSave(live), `${name}: settings-change candidate validates`).toBe(true);
      const bridge = name.startsWith('l9-at-bridge') || name.startsWith('l9-bridge-approach');
      expect(l9.driving.laneClear(8, bridge ? 0 : undefined, bridge), `${name}: 8 m of clear route ahead of the restored APC`).toBe(true);
      if (!bridge) continue;
      expect(s.evacuationDone).toBe(true);
      expect(l9.driving.laneClear(8), 'bridge resume: clear along the APC heading too').toBe(true);
      // A restore rebuilds the vehicle bodies, so look the cars up each time.
      const gap = () => {
        const bus = world.systems.vehicles!.cars.get(s.busId)!,
          apc = world.systems.vehicles!.cars.get(l9.state.carId)!;
        return Math.hypot(bus.entity.transform.x - apc.entity.transform.x, bus.entity.transform.z - apc.entity.transform.z);
      };
      expect(gap(), 'bridge resume: the bus starts well behind the APC').toBeGreaterThanOrEqual(30);
      let respawned = false;
      world.events.on('player.respawned', () => {
        respawned = true;
      });
      for (let i = 0; i < 400; i++) world.update();
      world.systems.player!.damage(1000, world.tick, true);
      for (let i = 0; i < 900 && !respawned; i++) world.update();
      expect(respawned, 'the courier respawns at the bridge checkpoint').toBe(true);
      for (let i = 0; i < 5; i++) world.update();
      live.l9Crash = l9.save();
      expect(validateSave(live), `${name}: live retry snapshot validates after death`).toBe(true);
      expect(l9.driving.laneClear(8), 'bridge retry: clear lane ahead').toBe(true);
      expect(gap(), 'bridge retry: the bus starts well behind the APC').toBeGreaterThanOrEqual(30);
      expect(world.systems.vehicles!.active, 'bridge retry: the courier is still driving the APC').toBe(l9.state.carId);
    } finally {
      world.dispose();
    }
  }
}

// L9 evacuation hold: before the fix the pursuing bus kept full throttle against the braked APC
// (2.4 m first shove, then a 0.2 m/s creep, about 10 m over the hold). It must now stop short.
async function l9BusVsParkedApc(): Promise<void> {
  const world = await loadLevel('L9', 1, preset('L9-default'), 0, { quality: 'low' });
  try {
    const l9 = l9Of(world.systems.missions!)!,
      s = l9.driving.state,
      apc = world.systems.vehicles!.cars.get(l9.state.carId)!;
    world.systems.missions!.begin();
    const put = (v: typeof apc, x: number, z: number) => {
      const pose = { x, z, y: v.physics.def.suspension + v.physics.def.wheelRadius + 0.15, yaw: 0 };
      Object.assign(v.entity.transform, pose);
      Object.assign(v.physics.previous, pose);
      v.physics.body.setTranslation(pose, true);
      v.physics.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      v.physics.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      v.physics.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    };
    const bus = world.systems.vehicles!.cars.get(s.busId)!;
    put(apc, 450, 0);
    put(bus, 390, 0);
    // Same activation the mission performs once the bus reaches the road behind the APC.
    bus.physics.body.setEnabled(true);
    bus.entity.hidden = false;
    bus.entity.vehicle!.braced = false;
    world.systems.vehicles!.autopilot.set(s.busId, l9Internals(l9.driving).busIntent);
    s.busLineAt = world.tick;
    for (let i = 0; i < 90; i++) world.update();
    expect(s.evacuationAt, 'evacuation hold started').not.toBeNull();
    const x0 = apc.entity.transform.x,
      z0 = apc.entity.transform.z;
    let moved = 0,
      closest = Infinity;
    for (let i = 0; i < 1800; i++) {
      world.update();
      moved = Math.max(moved, Math.hypot(apc.entity.transform.x - x0, apc.entity.transform.z - z0));
      closest = Math.min(closest, apc.entity.transform.x - bus.entity.transform.x);
    }
    // l9-evac-redesign (PO 2026-11-30 "the bus is not doing anything"): the guards stop the chase at the gate as a burning wreck.
    expect(s.busStoppedAt, 'the guards stop the bus during the hand-off').not.toBeNull();
    expect(bus.entity.transform.x, 'the bus stays outside the evacuation gate').toBeLessThan(l9Course.gate.x - 8);
    expect(bus.entity.vehicle!.damage, 'the stopped bus reads as a burning wreck').toBe('burning');
    expect(closest, 'the bus never reaches the parked APC').toBeGreaterThan(apc.physics.def.length / 2 + bus.physics.def.length / 2 + 7);
    expect(moved, 'APC displacement over the hand-off with the bus pursuing').toBeLessThanOrEqual(1.5);
  } finally {
    world.dispose();
  }
}

// The bus commits to one lane during its 1.5 s warning. A driver who leaves
// that lane takes no APC damage; repeated overshoots damage and finally stop it.
async function l9BusTelegraphAndWreck(): Promise<void> {
  const world = await loadLevel('L9', 1, preset('L9-default'), 0, { quality: 'low' });
  try {
    const l9 = l9Of(world.systems.missions!)!,
      s = l9.driving.state,
      apc = world.systems.vehicles!.cars.get(l9.state.carId)!,
      bus = world.systems.vehicles!.cars.get(s.busId)!;
    world.systems.missions!.begin();
    world.update();
    s.busLineAt = world.tick;
    bus.entity.hidden = false;
    bus.physics.body.setEnabled(true);
    Object.assign(bus.entity.transform, { x: 170, z: 0 });
    Object.assign(apc.entity.transform, { x: 200, z: 0 });
    bus.physics.speed = 5;
    apc.physics.speed = 5;
    l9.driving.update();
    expect(s.busRamAt, 'the bus announces its ram 90 ticks ahead').toBe(world.tick + 90);
    expect(l9.driving.text(), 'the HUD names the incoming ram and dodge').toContain('School bus lining up a ram · dodge now! 2 s');
    expect(
      world.events.events(world.tick - 1).some(e => e.type === 'telegraph' && e.sourceId === bus.entity.id && e.duration === 1.5),
      'the bus draws a 1.5 s red road-lane tell',
    ).toBe(true);
    expect(
      world.events.events(world.tick - 1).some(e => e.type === 'vehicle.sound' && e.sourceId === bus.entity.id && e.phase === 'horn'),
      'the bus sounds its horn',
    ).toBe(true);
    const armor = apc.entity.health.current,
      busHealth = bus.entity.health.current;
    Object.assign(apc.entity.transform, { z: 6 });
    for (let i = 0; i < 3; i++) {
      s.busRamAt = world.tick;
      s.busRamZ = 0;
      l9.driving.update();
    }
    expect(apc.entity.health.current, 'the driver dodges the locked ram lane without taking a hit').toBe(armor);
    expect(bus.entity.health.current, 'three missed rams wreck the bus').toBe(busHealth - 1200);
    expect(s.busStoppedAt, 'the wrecked bus stops its pursuit').not.toBeNull();
    // A driver who never dodges still survives the bus encounter: three capped
    // hits cost 120 armour from the APC, leaving its broader mission intact.
    s.busStoppedAt = null;
    s.busRams = 0;
    s.busHitAt = -1000;
    s.busRamAt = 0;
    const passiveArmor = apc.entity.health.current;
    bus.entity.health.current = bus.entity.health.max;
    for (let i = 0; i < 3; i++) {
      // Establish a real native contact before resolving the telegraphed hit.
      for (const [v, x] of [
        [apc, 200],
        [bus, 200 - (apc.physics.def.length + bus.physics.def.length) / 2 + 0.01],
      ] as const) {
        const pose = { x, y: 1, z: 6, yaw: 0 };
        Object.assign(v.entity.transform, pose);
        v.physics.body.setTranslation(pose, true);
        v.physics.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
        v.physics.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        v.physics.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      }
      world.physics.world!.step();
      s.busRamAt = world.tick;
      s.busRamZ = 6;
      l9.driving.update();
    }
    expect(apc.entity.health.current, 'a passive driver survives the bus ram cap').toBe(passiveArmor - 120);
    expect(apc.entity.health.current, 'the bus cannot destroy the APC on its own').toBeGreaterThan(0);
  } finally {
    world.dispose();
  }
}

// APC ram rule: ordinary infected cost no durability; heavies cost a small amount and never stall the hull.
async function l9FloorApcThroughPile(): Promise<void> {
  const world = await loadLevel('L9', 1, preset('L9-default'), 0, { quality: 'low' });
  try {
    const l9 = l9Of(world.systems.missions!)!,
      vehicles = world.systems.vehicles!,
      car = vehicles.cars.get(l9.state.carId)!;
    world.systems.missions!.begin();
    for (let i = 0; i < 5; i++) world.update();
    // The asphalt now bends; start on its long shallow segment and point
    // along it so the cruise-speed assertion measures ramming on road.
    const x0 = 60,
      z0 = -325 - 10 / 60,
      yaw = Math.atan2(5, 300),
      pose = { x: x0, z: z0, y: car.physics.def.suspension + car.physics.def.wheelRadius + 0.15, yaw };
    Object.assign(car.entity.transform, pose);
    Object.assign(car.physics.previous, pose);
    car.physics.body.setTranslation(pose, true);
    car.physics.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
    car.physics.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    car.physics.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    for (let i = 0; i < 30; i++) world.update();
    const entrySpeed = car.physics.def.topSpeed * 0.8;
    car.physics.body.setLinvel({ x: entrySpeed * Math.cos(yaw), y: 0, z: -entrySpeed * Math.sin(yaw) }, true);
    car.physics.postPhysics();
    const types = ['infected.brute', 'infected.runner', 'infected.armored', 'infected.sprinter', 'infected.crawler', 'infected.dog'];
    for (let i = 0; i < types.length; i++)
      world.systems.infected!.spawn(types[i], { x: x0 + car.physics.def.length / 2 + 1, z: z0 + (i - 2.5) * 0.65 }, { state: 'chase' });
    const contacts: { before: number; after: number; target: string | undefined }[] = [];
    let contactSeen = false,
      clearSince = -1,
      recoveryTicks = Infinity,
      minContactSpeed = Infinity;
    world.events.on('vehicle.durability-hit', e => {
      if (e.type === 'vehicle.durability-hit' && e.source === 'contact')
        contacts.push({ before: e.before, after: e.after, target: world.entities.get(e.targetId)?.archetype });
    });
    const drive = emptyInput();
    drive.drive = { throttle: 1, steer: 0 };
    drive.brake = false;
    let top = 0;
    for (let i = 0; i < 600; i++) {
      // l9-fun-drive-2: the road bends (S-bend at x 150-230); keep to the asphalt as a driver would.
      const p = car.entity.transform,
        aim = busRoadTarget(l9.driving, p.x + 14),
        want = -Math.atan2(aim.z - p.z, aim.x - p.x);
      drive.drive.steer = Math.max(-1, Math.min(1, 2 * Math.atan2(Math.sin(want - p.yaw), Math.cos(want - p.yaw))));
      world.applyInput(drive, 'keyboard');
      world.update();
      if (i >= 360) top = Math.max(top, car.physics.speed);
      const touching = [...world.entities.iterate()].some(
        e =>
          e.kind === 'infected' &&
          (e.health.current > 0 || (e.infected?.recoverAt ?? -1) >= 0) &&
          !e.attachedTo &&
          car.physics.hullDistance(e.transform.x, e.transform.z) <= (e.combat?.radius ?? 0.4) + 0.02,
      );
      if (touching) minContactSpeed = Math.min(minContactSpeed, car.physics.speed);
      if (touching) {
        contactSeen = true;
        clearSince = -1;
      } else if (contactSeen && clearSince < 0) clearSince = world.tick;
      if (clearSince >= 0 && car.physics.speed >= car.physics.def.topSpeed * 0.9)
        recoveryTicks = Math.min(recoveryTicks, world.tick - clearSince);
    }
    expect(car.entity.health.current).toBeGreaterThan(0);
    expect(contacts.length, 'the probe contacts infected').toBeGreaterThanOrEqual(1);
    expect(minContactSpeed, 'never below half of entry cruise speed during contact').toBeGreaterThanOrEqual(entrySpeed * 0.5);
    expect(recoveryTicks, 'returns above 90% cruise speed within six seconds after clearing the pack').toBeLessThanOrEqual(360);
    expect(
      contacts.some(hit => hit.target === 'infected.runner' && hit.before === hit.after),
      'ordinary infected do not cost armour',
    ).toBe(true);
    expect(
      contacts.some(hit => hit.target === 'infected.brute' && hit.before - hit.after === 10),
      'heavy impact costs 10 armour',
    ).toBe(true);
    expect(
      Math.hypot(car.entity.transform.x - x0, car.entity.transform.z - z0),
      'progress through six infected in 10 s',
    ).toBeGreaterThanOrEqual(15);
    expect(top, 'keeps cruise speed once clear').toBeGreaterThanOrEqual(car.physics.def.topSpeed * 0.9);
  } finally {
    world.dispose();
  }
  await l9FloorApcPackAtFence();
}

// r29-l9pin (r28-vqa: 0.3 m in 56 s at (-265.7, -15.4), ~50 infected, boarders on the hull): nose against a yard fence inside a dense
// mixed pack. The stuck recovery reverse was cancelled by heavy stalls (heavy onsets during the reverse forced throttle 0 + brake),
// and with right lock held it swung the nose back into the fence. Holding forward (straight or right) must break out within 6 s.
async function l9FloorApcPackAtFence(): Promise<void> {
  for (const steer of [0, 1]) {
    const world = await loadLevel('L9', 1, preset('L9-default'), 0, { quality: 'low' });
    try {
      const l9 = l9Of(world.systems.missions!)!,
        vehicles = world.systems.vehicles!,
        car = vehicles.cars.get(l9.state.carId)!;
      world.systems.missions!.begin();
      for (let i = 0; i < 5; i++) world.update();
      vehicles.damage(car.entity.id, car.entity.health.max);
      // The regenerated curved route moved the former yard and its fence; l9-fun-drive-2's re-dress (route S-bends) moved the
      // scatter again: use the current picket fence at (-286.6, -31.0), the nose 4.4 m short of it as before.
      const x0 = -286.6,
        z0 = -26.6,
        yaw = 1.45,
        pose = { x: x0, z: z0, y: car.physics.def.suspension + car.physics.def.wheelRadius + 0.15, yaw };
      Object.assign(car.entity.transform, pose);
      Object.assign(car.physics.previous, pose);
      car.physics.body.setTranslation(pose, true);
      car.physics.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
      car.physics.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      car.physics.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      for (let i = 0; i < 30; i++) world.update();
      const c = Math.cos(yaw),
        s = Math.sin(yaw),
        L = car.physics.def.length / 2,
        W = car.physics.def.width / 2;
      const at = (along: number, side: number) => ({ x: x0 + c * along + s * side, z: z0 - s * along + c * side });
      const mix = [
        'infected.runner',
        'infected.dog',
        'infected.sprinter',
        'infected.runner',
        'infected.screamer',
        'infected.zebra',
        'infected.runner',
        'infected.brute',
        'infected.dog',
        'infected.armored',
      ];
      for (let n = 0, ring = 0; n < 50; ring++) {
        const hx = L + 0.9 + ring * 0.9,
          hz = W + 0.9 + ring * 0.9,
          perimeter = 4 * (hx + hz),
          count = Math.floor(perimeter);
        for (let k = 0; k < count && n < 50; k++, n++) {
          const t = (k / count) * perimeter;
          const p =
            t < 2 * hx
              ? at(-hx + t, hz)
              : t < 2 * hx + 2 * hz
                ? at(hx, hz - (t - 2 * hx))
                : t < 4 * hx + 2 * hz
                  ? at(hx - (t - 2 * hx - 2 * hz), -hz)
                  : at(-hx, -hz + (t - 4 * hx - 2 * hz));
          world.systems.infected!.spawn(mix[n % mix.length], p, { state: 'chase' });
        }
      }
      for (let i = 0; i < 4; i++)
        world.systems.infected!.spawn('infected.runner', at(-L * 0.5 + (i >> 1) * 0.8, (i % 2 ? 1 : -1) * (W + 0.35)), { state: 'chase' });
      const drive = emptyInput();
      drive.drive = { throttle: 1, steer };
      drive.brake = false;
      let away = 0,
        top = 0,
        boarded = 0;
      const hp = car.entity.health.current;
      let billed = 0;
      world.events.on('vehicle.durability-hit', () => {
        billed++;
      });
      for (let i = 0; i < 360; i++) {
        world.applyInput(drive, 'keyboard');
        world.update();
        away = Math.max(away, Math.hypot(car.entity.transform.x - x0, car.entity.transform.z - z0));
        top = Math.max(top, car.physics.speed);
        boarded = Math.max(boarded, car.entity.vehicle!.attached.length);
      }
      expect(hp, 'fixture is the lowest damage state').toBe(0);
      expect(boarded, `boarders still climb on (steer ${steer})`).toBeGreaterThanOrEqual(4);
      expect(billed, `the pack still bills durability (steer ${steer})`).toBeGreaterThan(10);
      expect(away, `breaks off the fence inside the pack within 6 s (steer ${steer}; was 0.5 m)`).toBeGreaterThanOrEqual(3);
      expect(top, `moves at >= 2 m/s while breaking out (steer ${steer})`).toBeGreaterThanOrEqual(2);
    } finally {
      world.dispose();
    }
  }
}

// r32-l9fun (PO 11-10 "real fight action not just dumb zombies"): on the road detour a leaper pounce lands on the hull, tears at it
// until a handbrake throws it off (alive, knocked down), and a thrower lobs debris that lands on the APC's lane as ordinary,
// smashable road obstacles (collider live, nothing left airborne).
// r27-l9board: a diagonally parked APC puts the passenger door inside the hull's nav margin; the corgi halted 1.3 m short of it
// (boarding radius 1.2 m) and the evacuation never completed. Corgi and Sam must now seat from several approach sides.
async function l9CompanionsBoardDiagonalApc(): Promise<void> {
  for (const yaw of [-0.85, 0.85]) {
    const world = await loadLevel('L9', 1, preset('L9-default'), 0, { quality: 'low' });
    try {
      const l9 = l9Of(world.systems.missions!)!,
        s = l9.driving.state,
        apc = world.systems.vehicles!.cars.get(l9.state.carId)!;
      world.systems.missions!.begin();
      const pose = { x: 451, z: 1, y: apc.physics.def.suspension + apc.physics.def.wheelRadius + 0.15, yaw };
      Object.assign(apc.entity.transform, pose);
      Object.assign(apc.physics.previous, pose);
      apc.physics.body.setTranslation(pose, true);
      apc.physics.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
      apc.physics.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      apc.physics.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      const corgi = [...world.entities.iterate()].find(e => e.companion)!,
        sam = world.entities.get(s.samId)!;
      Object.assign(corgi.transform, { x: 444, z: -1 });
      Object.assign(sam.transform, { x: 445, z: 6 });
      // Both start outside the vehicle, as when the courier arrives at the evacuation point.
      apc.entity.vehicle!.passengers = (apc.entity.vehicle!.passengers ?? []).filter(p => p.id !== corgi.id && p.id !== sam.id);
      for (const e of [corgi, sam]) {
        delete e.passengerOf;
        e.hidden = false;
      }
      world.spatial.set(corgi.id, 444, -1);
      world.spatial.set(sam.id, 445, 6);
      for (let i = 0; i < 1200 && !(s.evacuationAt !== null && corgi.passengerOf !== undefined && sam.passengerOf !== undefined); i++)
        world.update();
      expect(
        s.evacuationAt,
        `evacuation hold started (yaw ${yaw}, apc ${JSON.stringify(apc.entity.transform)} speed ${apc.physics.speed})`,
      ).not.toBeNull();
      expect(corgi.passengerOf, `corgi boards the APC parked at yaw ${yaw}`).toBe(apc.entity.id);
      expect(sam.passengerOf, `Sam boards the APC parked at yaw ${yaw}`).toBe(apc.entity.id);
    } finally {
      world.dispose();
    }
  }
}

// L9 boarders threaten an exposed hatch occupant; the closed cab protects the driver.
async function apcBoarders(): Promise<void> {
  const world = await loadLevel('L9', 1, preset('L9-default'));
  try {
    const id = l9Of(world.systems.missions!)!.state.carId,
      car = world.systems.vehicles!.cars.get(id)!;
    const dogId = world.systems.infected!.spawn(
      'infected.dog',
      { x: car.entity.transform.x, z: car.entity.transform.z + car.physics.def.width / 2 + 0.4 },
      { state: 'chase' },
    );
    const dog = world.entities.get(dogId)!;
    Object.assign(dog.transform, {
      x: car.entity.transform.x,
      y: car.entity.transform.y + 0.7,
      z: car.entity.transform.z + car.physics.def.width / 2 + 0.4,
    });
    world.spatial.set(dogId, dog.transform.x, dog.transform.z);
    for (let i = 0; i < 30 && !car.entity.vehicle!.attached.includes(dogId); i++) world.update();
    expect(car.entity.vehicle!.attached, 'a dog that reaches the hull boards it').toContain(dogId);
    expect(car.entity.vehicle!.attached, 'a hull slot is reserved once').toHaveLength(1);
    const climbAt = car.entity.vehicle!.apcBoarders![dogId].startedAt;
    for (let i = 0; i < 90; i++) world.update();
    expect(car.entity.vehicle!.apcBoarders![dogId].startedAt, 'overlap does not restart the climb').toBe(climbAt);
    for (let i = 0; i < 240; i++) world.update();
    expect(world.entities.get(1)!.health.current, 'the closed cab protects its driver').toBe(world.entities.get(1)!.health.max);
    Object.assign(l9Of(world.systems.missions!)!.driving.state, { evacuationAt: world.tick, evacuationDone: false, hatchOpen: true });
    for (let i = 0; i < 120 && world.entities.get(1)!.health.current === world.entities.get(1)!.health.max; i++) world.update();
    expect(world.entities.get(1)!.health.current, 'a climbed boarder bites an exposed hatch occupant').toBeLessThan(
      world.entities.get(1)!.health.max,
    );
    const turn = emptyInput();
    turn.drive = { throttle: 1, steer: 1 };
    car.physics.body.setLinvel({ x: 8, y: 0, z: 0 }, true);
    car.physics.body.setAngvel({ x: 0, y: 1, z: 0 }, true);
    world.applyInput(turn, 'keyboard');
    world.update();
    expect(car.entity.vehicle!.attached, 'a sharp turn shakes the dog off').not.toContain(dogId);
    expect(dog.attachedTo).toBeUndefined();
    car.physics.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    car.physics.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    car.physics.postPhysics();
    Object.assign(l9Of(world.systems.missions!)!.driving.state, { evacuationAt: world.tick, evacuationDone: false, hatchOpen: true });
    const targetId = world.systems.infected!.spawn(
      'infected.runner',
      { x: car.entity.transform.x + 12, z: car.entity.transform.z },
      { state: 'chase' },
    );
    const target = world.entities.get(targetId)!;
    for (let i = 0; i < 120 && target.health.current === target.health.max; i++) {
      const origin = world.entities.get(1)!.transform,
        dx = target.transform.x - origin.x,
        dz = target.transform.z - origin.z,
        length = Math.hypot(dx, dz) || 1;
      world.applyInput(
        {
          ...emptyInput(),
          brake: true,
          selectedWeaponKey: 3, // the army MG (L9 carries no assault rifle)
          aim: { x: dx / length, z: dz / length },
          aimSource: 'keyboard',
          activeAttack: true,
          left: { down: true, held: true, up: false },
        },
        'keyboard',
      );
      world.update();
    }
    expect(target.health.current, 'carried hatch fire actually reaches ground enemies').toBeLessThan(target.health.max);
    const wheelRotation = car.physics.wheels[0].rotation;
    const roll = { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 };
    world.systems.vehicles!.scriptPose(id, { ...car.entity.transform, yaw: 0 }, 3, roll);
    expect(car.physics.speed, 'scripted departure retains its speed').toBe(3);
    expect(car.physics.wheels[0].rotation, 'scripted departure turns its wheels').toBeGreaterThan(wheelRotation);
    expect(car.physics.rotation, 'scripted crash retains the whole-hull roll').toEqual(roll);
    const boarderId = world.systems.infected!.spawn(
      'infected.runner',
      { x: car.entity.transform.x, z: car.entity.transform.z },
      { state: 'chase', offNav: true },
    );
    const boarder = world.entities.get(boarderId)!;
    boarder.attachedTo = id;
    car.entity.vehicle!.attached.push(boarderId);
    world.systems.vehicles!.destroyScripted(id, { x: 527.5, y: 0.72, z: 2.6, yaw: 0 }, 'l9.bridge-collapse');
    expect(boarder.corpse, 'crash preserves the boarder as a corpse').toBe(true);
    expect(boarder.hidden, 'crash does not hide the corpse').toBe(false);
    expect(world.entities.get(boarderId), 'crash retains the same entity').toBe(boarder);
    expect(boarder.attachedTo).toBeUndefined();
  } finally {
    world.dispose();
  }
}

/** Vehicle-relative car controls (PO 2026-11-10): throttle > 0 = W, < 0 = S (brake, then reverse), steer > 0 = A = the vehicle's own left. */
async function screenRelativeSteering(): Promise<void> {
  const world = new SimWorld();
  await world.init();
  world.loadScenario('drive-course');
  try {
    for (let i = 0; i < 36; i++) world.update();
    const car = world.systems.vehicles!.cars.get(2)!;
    // A turns the vehicle to its own left at speed in every heading; D to its right. The screen/camera has no say.
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      for (const side of [1, -1]) {
        car.physics.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
        car.physics.body.setLinvel({ x: Math.cos(yaw) * 6, y: 0, z: -Math.sin(yaw) * 6 }, true);
        car.physics.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        car.physics.postPhysics();
        const turn = emptyInput();
        turn.drive = { throttle: 1, steer: side };
        const before = car.entity.transform.yaw;
        for (let i = 0; i < 30; i++) {
          world.applyInput(turn, 'keyboard');
          world.update();
        }
        const change = Math.atan2(Math.sin(car.entity.transform.yaw - before), Math.cos(car.entity.transform.yaw - before));
        expect(
          Math.sign(change),
          `${side > 0 ? 'A' : 'D'} turns the vehicle ${side > 0 ? 'left' : 'right'} heading ${yaw.toFixed(2)}`,
        ).toBe(side);
        expect(Math.abs(change)).toBeGreaterThan(0.1);
      }
    }
    // S at speed brakes first, then reverses.
    car.physics.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    car.physics.body.setLinvel({ x: 6, y: 0, z: 0 }, true);
    car.physics.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    car.physics.postPhysics();
    const back = emptyInput();
    back.drive = { throttle: -1, steer: 0 };
    world.applyInput(back, 'keyboard');
    world.update();
    expect(car.physics.intent.throttle).toBeLessThan(0);
    expect(car.physics.braking, 'forward momentum brakes before reversing').toBe(true);
    for (let i = 0; i < 360 && car.physics.forwardSpeed > -0.5; i++) {
      world.applyInput(back, 'keyboard');
      world.update();
    }
    expect(car.physics.forwardSpeed, 'holding S past standstill reverses').toBeLessThan(-0.5);
    // A while reversing: the front wheels point left, so the car backs up to the right (nose swings clockwise), like a real car.
    const rev = emptyInput();
    rev.drive = { throttle: -1, steer: 1 };
    const before = car.entity.transform.yaw;
    for (let i = 0; i < 60; i++) {
      world.applyInput(rev, 'keyboard');
      world.update();
    }
    const swing = Math.atan2(Math.sin(car.entity.transform.yaw - before), Math.cos(car.entity.transform.yaw - before));
    expect(swing, 'reversing with the wheels left rotates the vehicle clockwise (right)').toBeLessThan(0);
  } finally {
    world.dispose();
  }
}

async function vehicleShovesProps(): Promise<PropSnapshot> {
  const world = new SimWorld();
  await world.init();
  world.loadScenario('prop-yard');
  try {
    const barrierId = world.systems.vehicles!.obstacles.spawn('jersey-barrier', { x: 60, z: 20 });
    const barrier = world.systems.vehicles!.obstacles.items.find(item => item.entity.id === barrierId)!;
    world.systems.vehicles!.obstacles.ram(barrier, { x: 12, y: 0, z: 0 }, world.tick);
    for (let i = 0; i < 60; i++) world.update();
    expect(world.entities.get(barrierId)?.health.current, 'rammed barriers keep their identity and remain in the world').toBeGreaterThan(0);
    expect(barrier.body?.isDynamic(), 'rammed barriers become physics bodies').toBe(true);
    expect(barrier.entity.transform.x, 'the barrier tumbles away from the bumper').toBeGreaterThan(61);
    const coneId = world.systems.hazards!.spawn('cone', { x: 65, z: 20 });
    const cone = world.entities.get(coneId)!;
    world.systems.vehicles!.obstacles.ramDestructible(cone, 0.5, 0.15, { x: 10, y: 0, z: 0 }, world.tick);
    expect(cone.health.current, 'map cone retains health after a vehicle ram').toBe(cone.health.max);
    expect(world.systems.interactables!.walls.some(w => w.entityId === coneId)).toBe(false);
    for (let i = 0; i < 60; i++) world.update();
    const movedX = cone.transform.x;
    world.systems.vehicles!.obstacles.rebuild();
    const restoredCone = world.systems.vehicles!.obstacles.items.find(o => o.entity.id === coneId)!;
    expect(restoredCone.entity.transform.x, 'collider rebuild retains displaced map prop pose').toBe(movedX);
    expect(restoredCone.body!.linvel().y, 'rebuild does not launch the cone again').toBe(0);
    expect(cone.destructible!.broken).toBe(false);
    const prop = world.systems.props!.spawn({
      id: 'ram-test-wreck',
      assetId: 'veh.wreck',
      position: [0, 0, 0],
      yaw: 0,
      scale: [1, 1, 1],
      minTier: 0,
      maxTier: 5,
      allowRoad: true,
      lightGroup: '',
      visualAabb: { min: [-2.2, 0, -0.9], max: [2.2, 1.8, 0.9] },
    });
    world.systems.props!.updateNavigation();
    const id = world.systems.vehicles!.spawn('vehicle.military-apc', { x: -4.9, z: 0 });
    const car = world.systems.vehicles!.cars.get(id)!;
    world.systems.vehicles!.active = id;
    world.systems.props!.prePhysics();
    expect(prop.body.linvel().x, 'released throttle does not move a resting prop').toBe(0);
    installVehicleDurability(world, car.entity.id);
    Object.assign(car.physics.intent, { throttle: 1, brake: false });
    world.systems.props!.prePhysics();
    expect(prop.body.linvel().x, 'held APC throttle pushes an authored prop from rest').toBeGreaterThan(0);
    expect(world.entities.get(prop.entityId)?.health.current, 'pushing preserves the prop').toBeGreaterThan(0);
    car.entity.vehicle!.floor = false;
    prop.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    car.physics.body.setLinvel({ x: 18, y: 0, z: 0 }, true);
    car.physics.postPhysics();
    world.systems.props!.prePhysics();
    expect(prop.body.isSleeping()).toBe(false);
    expect(prop.body.linvel().x).toBeGreaterThan(0);
    expect(world.systems.props!.navWalls.has(prop.entityId)).toBe(false);
    prop.body.setLinvel({ x: 30, y: 0, z: 0 }, true);
    world.systems.props!.prePhysics();
    expect(prop.body.linvel().x, 'a prop already escaping the bumper gets no additional impulse').toBe(30);
    const drums = world.systems.props!.spawn({
      id: 'ram-test-drum-stack',
      assetId: 'prop.cure-drum-stack',
      position: [10, 0, 0],
      yaw: 0,
      scale: [1, 1, 1],
      minTier: 0,
      maxTier: 5,
      allowRoad: true,
      lightGroup: '',
      visualAabb: { min: [-0.65, 0, -0.55], max: [0.65, 2.2, 0.55] },
    });
    world.systems.props!.updateNavigation();
    const secondId = world.systems.vehicles!.spawn('vehicle.military-apc', { x: 6.5, z: 0 });
    const secondCar = world.systems.vehicles!.cars.get(secondId)!;
    world.systems.vehicles!.active = secondId;
    secondCar.physics.body.setLinvel({ x: 18, y: 0, z: 0 }, true);
    secondCar.physics.postPhysics();
    world.systems.props!.prePhysics();
    expect(drums.body.isSleeping()).toBe(false);
    expect(drums.body.linvel().x).toBeGreaterThan(0);
    expect(world.systems.props!.navWalls.has(drums.entityId)).toBe(false);
    const reverseProp = world.systems.props!.spawn({
      id: 'ram-test-parked-sedan',
      assetId: 'veh.sedan-blue',
      position: [20, 0, 0],
      yaw: 0,
      scale: [1, 1, 1],
      minTier: 0,
      maxTier: 5,
      allowRoad: true,
      lightGroup: '',
      visualAabb: { min: [-2.2, 0, -0.9], max: [2.2, 1.8, 0.9] },
    });
    const player = world.entities.get(1)!,
      playerPose = { ...player.transform };
    world.systems.vehicles!.active = null;
    world.systems.props!.shoulderPush = true;
    Object.assign(player.transform, { x: 18, z: 0 });
    world.systems.props!.pushSpeed({ ...emptyInput(), move: { x: 1, z: 0 } });
    expect(reverseProp.body.isFixed(), 'vehicle-only props retain their authored on-foot restriction').toBe(true);
    Object.assign(player.transform, playerPose);
    world.systems.props!.shoulderPush = false;
    const reverseId = world.systems.vehicles!.spawn('vehicle.military-apc', { x: 24.95, z: 0 });
    const reverseCar = world.systems.vehicles!.cars.get(reverseId)!;
    world.systems.vehicles!.active = reverseId;
    reverseCar.physics.body.setLinvel({ x: -18, y: 0, z: 0 }, true);
    reverseCar.physics.postPhysics();
    world.systems.props!.prePhysics();
    expect(reverseProp.body.linvel().x, 'reverse contact pushes a parked car behind the APC').toBeLessThan(0);
    const near = world.systems.props!.spawn({
      id: 'ram-test-nearby',
      assetId: 'veh.wreck',
      position: [40, 0, 0],
      yaw: Math.PI / 2,
      scale: [1, 1, 1],
      minTier: 0,
      maxTier: 5,
      allowRoad: true,
      lightGroup: '',
      visualAabb: { min: [-0.9, 0, -2.2], max: [0.9, 1.8, 2.2] },
    });
    const nearbyId = world.systems.vehicles!.spawn('vehicle.military-apc', { x: 35.5, z: 0 });
    const nearbyCar = world.systems.vehicles!.cars.get(nearbyId)!;
    world.systems.vehicles!.active = nearbyId;
    nearbyCar.physics.body.setLinvel({ x: 18, y: 0, z: 0 }, true);
    nearbyCar.physics.postPhysics();
    world.systems.props!.prePhysics();
    expect(near.body.isSleeping(), 'a nearby elongated prop stays asleep before hull contact').toBe(true);
    for (const [assetId, x, halfX] of [
      ['prop.traffic-cone', 0, 0.24],
      ['prop.folding-chair', 10, 0.33],
    ] as const) {
      const small = world.systems.props!.spawn({
        id: `ram-test-${assetId}`,
        assetId,
        position: [x, 0, 10],
        yaw: 0,
        scale: [1, 1, 1],
        minTier: 0,
        maxTier: 5,
        allowRoad: true,
        lightGroup: '',
        visualAabb: { min: [x - halfX, 0, 9.5], max: [x + halfX, 1.1, 10.5] },
      });
      const sedanId = world.systems.vehicles!.spawn('vehicle.sedan', {
        x: x - vehicleDef('vehicle.sedan').length / 2 - halfX + 0.05,
        z: 10,
      });
      const sedan = world.systems.vehicles!.cars.get(sedanId)!;
      world.systems.vehicles!.active = sedanId;
      sedan.physics.body.setLinvel({ x: 8, y: 0, z: 0 }, true);
      sedan.physics.postPhysics();
      world.systems.props!.prePhysics();
      expect(small.body.linvel().x, `${assetId} moves when the lower sedan bumper reaches it`).toBeGreaterThan(0);
    }
    for (const [index, yaw, direction, lateral] of [
      [0, 0, 1, 1],
      [1, Math.PI / 2, 1, -1],
      [2, Math.PI, -1, 1],
      [3, -Math.PI / 2, -1, -1],
    ] as const) {
      const world = new SimWorld();
      await world.init();
      world.loadScenario('prop-yard');
      try {
        for (const item of world.systems.props!.items) item.body.setEnabled(false);
        world.physics.playerCollider!.setEnabled(false);
        const x = -30 + index * 20,
          z = 35,
          c = Math.cos(yaw),
          s = Math.sin(yaw);
        const px = x + c * direction * 5 + s * lateral,
          pz = z - s * direction * 5 + c * lateral;
        const item = world.systems.props!.spawn({
          id: `l9-heading-${index}`,
          assetId: 'prop.trash-bin',
          position: [px, 0, pz],
          yaw: yaw + 0.7,
          scale: [1, 1, 1],
          minTier: 0,
          maxTier: 5,
          allowRoad: true,
          lightGroup: '',
          visualAabb: { min: [px - 0.5, 0, pz - 0.5], max: [px + 0.5, 1.5, pz + 0.5] },
        });
        const id = world.systems.vehicles!.spawn('vehicle.military-apc', { x, z }, yaw),
          car = world.systems.vehicles!.cars.get(id)!;
        const hullShape = new RAPIER.Cuboid(car.physics.def.length / 2, 1.05, car.physics.def.width / 2);
        installVehicleDurability(world, car.entity.id);
        world.systems.vehicles!.active = id;
        car.physics.body.setLinvel({ x: c * direction * 18, y: 0, z: -s * direction * 18 }, true);
        car.physics.postPhysics();
        for (let tick = 0; tick < 45; tick++) {
          world.update();
          world.physics.world!.propagateModifiedBodyPositionsToColliders();
          const t = car.physics.body.translation(),
            q = car.physics.body.rotation();
          expect(t.y, `heading ${yaw}, direction ${direction}: stays on the test ground`).toBeGreaterThan(0.3);
          expect(
            t.y,
            `heading ${yaw}, direction ${direction}, tick ${tick}: grounded; position ${JSON.stringify(t)} velocity ${JSON.stringify(car.physics.body.linvel())}`,
          ).toBeLessThan(1.5);
          const center = {
            x: t.x + 1.5 * (q.x * q.y - q.w * q.z),
            y: t.y + 0.75 * (1 - 2 * (q.x * q.x + q.z * q.z)),
            z: t.z + 1.5 * (q.y * q.z + q.w * q.x),
          };
          const contact = item.collider.contactShape(hullShape, center, q, 0);
          expect(
            contact?.distance ?? 0,
            `heading ${yaw}, direction ${direction}, tick ${tick}; pose ${JSON.stringify(item.pose.p)} body ${JSON.stringify(item.body.translation())} car ${JSON.stringify(t)} gap ${car.physics.hullDistance(item.pose.p[0], item.pose.p[2])}`,
          ).toBeGreaterThanOrEqual(-0.03);
        }
        expect(
          Math.hypot(item.body.translation().x - px, item.body.translation().z - pz),
          `heading ${yaw}, direction ${direction}: contact displaces the bin; car ${JSON.stringify(car.entity.transform)} speed ${car.physics.speed}`,
        ).toBeGreaterThan(0.1);
      } finally {
        world.dispose();
      }
    }
    // L9 speed contact fixture: repeatedly assert that a pushable never crosses
    // the oriented APC hull, including the first tick when Rapier wakes it.
    for (const car of world.systems.vehicles!.cars.values()) car.physics.body.setEnabled(false);
    for (const item of world.systems.props!.items) item.body.setEnabled(false);
    const cluster = ['prop.traffic-cone', 'prop.trash-bin', 'prop.recycling-bin'] as const;
    const clusterItems = cluster.map((assetId, i) =>
      world.systems.props!.spawn({
        id: `l9-hull-${i}`,
        assetId,
        position: [-15, 0, -30 + (i - 1) * 0.7],
        yaw: 0,
        scale: [1, 1, 1],
        minTier: 0,
        maxTier: 5,
        allowRoad: true,
        lightGroup: '',
        visualAabb: { min: [-15.5, 0, -30 + (i - 1) * 0.7 - 0.35], max: [-14.5, 1.2, -30 + (i - 1) * 0.7 + 0.35] },
      }),
    );
    const fixtureId = world.systems.vehicles!.spawn('vehicle.military-apc', { x: -20, z: -30 });
    const fixture = world.systems.vehicles!.cars.get(fixtureId)!;
    world.systems.vehicles!.active = fixtureId;
    installVehicleDurability(world, fixture.entity.id);
    const barricadeId = world.systems.vehicles!.obstacles.spawn('barricade', { x: -13, z: -30 });
    const barricade = world.systems.vehicles!.obstacles.items.find(item => item.entity.id === barricadeId)!;
    const authoredId = world.systems.hazards!.spawn('barricade', { x: -9, z: -30 });
    const hullShape = new RAPIER.Cuboid(fixture.physics.def.length / 2, 1.05, fixture.physics.def.width / 2);
    fixture.physics.body.setLinvel({ x: 18, y: 0, z: 0 }, true);
    fixture.physics.postPhysics();
    const clusterDrive = emptyInput();
    clusterDrive.drive = { throttle: 1, steer: 0 };
    clusterDrive.brake = false;
    for (let tick = 0; tick < 90; tick++) {
      world.applyInput(clusterDrive, 'keyboard');
      world.update();
      world.physics.world!.propagateModifiedBodyPositionsToColliders();
      const yaw = fixture.entity.transform.yaw,
        c = Math.cos(yaw),
        s = Math.sin(yaw),
        p = fixture.entity.transform;
      expect(p.y, `cluster tick ${tick}: APC stays on the test ground`).toBeGreaterThan(0.3);
      expect(p.y, `cluster tick ${tick}: APC remains grounded`).toBeLessThan(1.5);
      for (const prop of clusterItems) {
        const contact = fixture.physics.collider.contactCollider(prop.collider, 0);
        expect(contact?.distance ?? 0, `tick ${tick}: ${prop.id} collider penetration`).toBeGreaterThanOrEqual(-0.03);
        const tallContact = prop.collider.contactShape(hullShape, { x: p.x, y: p.y + 0.75, z: p.z }, fixture.physics.body.rotation(), 0);
        expect(tallContact?.distance ?? 0, `tick ${tick}: ${prop.id} tall hull penetration`).toBeGreaterThanOrEqual(-0.03);
        const q = prop.body.translation(),
          dx = q.x - p.x,
          dz = q.z - p.z;
        const localX = dx * c - dz * s,
          localZ = dx * s + dz * c;
        expect(
          Math.abs(localX) <= fixture.physics.def.length / 2 && Math.abs(localZ) <= fixture.physics.def.width / 2,
          `tick ${tick}: ${prop.id} stays outside the APC hull`,
        ).toBe(false);
      }
      const b = barricade.body?.translation() ?? barricade.entity.transform,
        dx = b.x - p.x,
        dz = b.z - p.z;
      const barrierContact = fixture.physics.collider.contactCollider(barricade.collider, 0);
      expect(barrierContact?.distance ?? 0, `tick ${tick}: barricade collider penetration`).toBeGreaterThanOrEqual(-0.03);
      const tallBarrierContact = barricade.collider.contactShape(
        hullShape,
        { x: p.x, y: p.y + 0.75, z: p.z },
        fixture.physics.body.rotation(),
        0,
      );
      expect(tallBarrierContact?.distance ?? 0, `tick ${tick}: barricade tall hull penetration`).toBeGreaterThanOrEqual(-0.03);
      expect(
        Math.abs(dx * c - dz * s) <= fixture.physics.def.length / 2 && Math.abs(dx * s + dz * c) <= fixture.physics.def.width / 2,
        `tick ${tick}: barricade stays outside the APC hull`,
      ).toBe(false);
      const authored = world.systems.vehicles!.obstacles.items.find(item => item.entity.id === authoredId);
      if (authored?.body) {
        const q = authored.body.translation(),
          ax = q.x - p.x,
          az = q.z - p.z;
        expect(
          Math.abs(ax * c - az * s) <= fixture.physics.def.length / 2 && Math.abs(ax * s + az * c) <= fixture.physics.def.width / 2,
          `tick ${tick}: authored barricade stays outside the APC hull`,
        ).toBe(false);
      }
    }
    expect(fixture.entity.transform.x, 'APC passes the barricade starting position').toBeGreaterThan(-13);
    expect(barricade.body, 'APC contact releases the barricade').toBeDefined();
    expect(
      world.systems.vehicles!.obstacles.items.find(item => item.entity.id === authoredId)?.body,
      'APC contact releases the authored barricade',
    ).toBeDefined();
    for (let i = 0; i < 60; i++) world.update();
    expect(world.systems.props!.items.filter(p => p.awake).length).toBeLessThanOrEqual(world.systems.props!.awakeBudget);
    return world.systems.props!.snapshot();
  } finally {
    world.dispose();
  }
}

// The zoo's fixed objective must remain at the real doorway while rockets and
// infected strike the evacuation vehicle. Checkpoint rebuilds need the same hold.
async function zooParkedBoarding(): Promise<void> {
  const world = await loadLevel('L8', 1);
  try {
    const mission = world.systems.missions!,
      zoo = l8Of(mission)!,
      vehicles = world.systems.vehicles!;
    mission.begin();
    const advance = (ticks: number) => {
      for (let i = 0; i < ticks; i++) world.update();
    };
    expect(mission.state.steps.sanctuary.status).toBe('active');
    expect(mission.state.steps.escape.status).toBe('pending');
    const preBreachDoor = vehicles.passengerDoor(zoo.state.carId);
    missionControls(world).teleport(1, preBreachDoor);
    world.applyInput({ ...emptyInput(), interact: true }, 'keyboard');
    advance(1);
    expect(vehicles.active, 'APC cannot be entered during the sanctuary objective').toBeNull();
    expect(vehicles.canInteract(), 'APC offers no enter prompt before the breach').toBe(false);
    expect(zoo.canDrive(), 'APC cannot be driven before the breach').toBe(false);
    expect(zoo.boarding(), 'survivors cannot queue at the APC before the breach').toBe(false);
    expect(mission.state.steps.depart.status).toBe('pending');
    world.tick = zoo.state.startedAt + 10 * 60;
    advance(1);
    expect(mission.state.steps.sanctuary.status).toBe('active');
    expect(mission.state.steps.escape.status).toBe('pending');
    expect(mission.state.marker).toBe('l8-route');
    const ring = { ...mission.anchor('l8-route') };
    expect(ring).toMatchObject(mission.def.anchors['zoo-gate']);
    expect(markerAnchor(mission)).toMatchObject({ x: ring.x, z: ring.z });
    expect(mission.state.steps.depart.status).toBe('pending');
    mission.restore('sanctuary');
    expect(mission.state.marker).toBe('l8-route');
    const restored = mission.anchor('l8-route');
    expect(restored).toMatchObject(mission.def.anchors['zoo-gate']);
    expect(mission.state.steps.escape.status).toBe('pending');
    missionControls(world).teleport(1, zoo.door());
    // The breach completes sanctuary even when the courier is away from the entry gate.
    world.tick = zoo.state.startedAt + 20 * 60 - 1;
    advance(1);
    expect(mission.state.states.breached).toBe(true);
    expect(mission.state.steps.sanctuary.status).toBe('completed');
    expect(mission.state.checkpoint, 'APC camping must not award the escape-route checkpoint').toBe('breach');
    expect(zoo.boarding()).toBe(false);
    expect(zoo.canBoardDriver()).toBe(false);
    expect(mission.state.steps.escape.status).toBe('active');
    missionControls(world).teleport(1, mission.def.anchors['zoo-gate']);
    advance(1);
    expect(mission.state.steps.sanctuary.status).toBe('completed');
    expect(mission.state.steps.escape.status).toBe('active');
    // L8-02 (2026-11-29): no destination marker while she holds the group's spot; the ring returns once she leaves it.
    expect(mission.state.marker, 'no marker while holding the arrival group').toBeNull();
    expect(['Stay with the group', 'Protect the group!']).toContain(objectiveText(mission, mission.def.steps[1].text));
    missionControls(world).teleport(1, mission.def.anchors['central-plaza']);
    advance(1);
    expect(mission.state.marker, 'away from the group the ring calls her back').toBe('l8-route');
    world.tick = zoo.state.breachedAt + (zoo.state.protectAway ?? 0) + 1800;
    advance(1);
    // r33-l8route: the marker is the route node (back to the plaza until the doors shut, then the pond gate), never an arena across a fence.
    expect(mission.state.marker).toBe('l8-route');
    expect(zoo.state.escapeObjectiveText).toMatch(/^(Back to the plaza|Return to the plaza|Enter the flamingo pond)/);
    for (const restored of [false, true]) {
      if (restored) mission.restore('sanctuary');
      advance(60);
      const car = vehicles.cars.get(zoo.state.carId)!,
        before = { ...car.entity.transform };
      car.physics.body.applyImpulse({ x: car.physics.def.mass * 2, y: car.physics.def.mass * 4, z: car.physics.def.mass }, true);
      car.physics.body.applyTorqueImpulse({ x: 0, y: car.physics.def.mass, z: 0 }, true);
      advance(120);
      expect(
        Math.hypot(car.entity.transform.x - before.x, car.entity.transform.z - before.z),
        `parked APC after restore=${restored}`,
      ).toBeLessThan(0.01);
      expect(Math.abs(car.entity.transform.yaw - before.yaw)).toBeLessThan(0.001);
      expect(Math.hypot(zoo.door().x - mission.anchor('exit').x, zoo.door().z - mission.anchor('exit').z)).toBeLessThan(0.3);
      const health = car.entity.health.current;
      vehicles.damage(car.entity.id, 10);
      expect(car.entity.health.current, 'parking does not protect durability').toBe(health - 10);
    }
    const car = vehicles.cars.get(zoo.state.carId)!;
    // This parking/transport fixture isolates the completed-arena commander
    // and boarding beats; normal progression gates the same step behind all six fights.
    for (const arena of zoo.state.arenas) arena.phase = 3;
    mission.state.steps.sanctuary.status = 'completed';
    mission.state.steps.escape.status = 'active';
    mission.setState('breached', true);
    zoo.state.breachedAt = world.tick - 1800;
    zoo.state.nextWave = Number.MAX_SAFE_INTEGER;
    missionControls(world).teleport(1, mission.def.anchors['central-plaza']);
    advance(1);
    // This isolated parking/transport fixture starts after the command-post retreat.
    const hale = world.entities.get(zoo.state.haleId)!,
      halePost = { x: zoo.door().x - 0.7, z: zoo.door().z + 1.2 };
    missionControls(world).teleport(hale.id, halePost);
    hale.civilian!.ally!.post = halePost;
    hale.civilian!.ally!.hold = true;
    missionControls(world).teleport(1, zoo.door());
    world.applyInput({ ...emptyInput(), interact: true }, 'keyboard');
    advance(1);
    expect(vehicles.active, 'courier can keep covering passengers instead of boarding early').toBeNull();
    const shown = () => objectiveText(mission, mission.def.steps.find(step => step.id === 'escape')!.text);
    expect(shown()).toMatch(/^Cover the survivors while they board · \d+\/\d+ aboard/);
    // PO 2026-11-30: while anyone is still away from the APC, the line the player reads names how many and how far.
    const far = world.entities.get(zoo.passengers().find(id => id !== hale.id)!)!,
      farAt = { ...far.transform };
    missionControls(world).teleport(far.id, mission.def.anchors['central-plaza']);
    advance(1);
    expect(shown()).toMatch(/aboard · \d+ still coming, farthest \d+ m away$/);
    missionControls(world).teleport(far.id, farAt);
    // A cage fight with a remaining count adds it to the same line.
    const statusText = zoo.bosses.statusText;
    zoo.bosses.statusText = () => 'Flamingos · 3 left';
    expect(shown()).toMatch(/aboard.* · 3 left$/);
    zoo.bosses.statusText = statusText;
    world.applyInput(emptyInput(), 'keyboard');
    advance(60);
    expect(vehicles.active, 'standing at the door does not remove cover fire either').toBeNull();
    const charge = playHaleCharge(world);
    expect(charge.distance).toBeLessThan(12);
    expect(charge.move).toBe('elephant.charge');
    missionControls(world).teleport(1, { x: zoo.door().x - 4, z: zoo.door().z + 2 });
    const entry = vehicles.passengerDoor(car.entity.id);
    for (const id of zoo.passengers()) {
      missionControls(world).teleport(id, entry);
      expect(vehicles.boardPassenger(car.entity.id, id)).toBe(true);
    }
    for (
      let i = 0;
      i < 24 * 60 &&
      zoo.passengers().some(id => !car.entity.vehicle!.passengers?.some(passenger => passenger.id === id && passenger.phase === 'seated'));
      i++
    )
      advance(1);
    expect(zoo.passengers()).toHaveLength(14);
    expect(
      zoo.passengers().every(id => car.entity.vehicle!.passengers?.some(passenger => passenger.id === id && passenger.phase === 'seated')),
      'all fourteen passengers have completed the boarding animation',
    ).toBe(true);
    // The failed ordering: the elephant is already down and the Hale charge
    // never happened, so Hale remains alive without the story flag.
    mission.setState('elephant-fallen', true);
    const haleActor = world.entities.get(zoo.state.haleId)!;
    haleActor.health.current = haleActor.health.max;
    haleActor.civilian!.state = 'calm';
    mission.setState('hale-keys', false);
    mission.setState('hale-fallen', false);
    expect(zoo.canBoardDriver(), '14/14 seated with Hale alive still unlocks the driver door').toBe(true);
    mission.setState('hale-fallen', true);
    expect(zoo.canBoardDriver(), '14/14 seated also unlocks when Hale has fallen').toBe(true);
    mission.setState('hale-fallen', false);
    expect(mission.state.marker, '14/14 keeps the driver-door marker active').toBe('exit');
    expect(zoo.state.escapeObjectiveText).toBe('Board the armored vehicle · 14/14 aboard');
    expect(Math.hypot(mission.anchor('exit').x - zoo.door().x, mission.anchor('exit').z - zoo.door().z)).toBeLessThan(0.3);
    advance(60);
    // A nearby resident can join while the queue finishes. The driver stays
    // locked until every newly joined living passenger is seated as well.
    for (const id of zoo.passengers())
      if (!car.entity.vehicle!.passengers?.some(p => p.id === id)) {
        missionControls(world).teleport(id, entry);
        expect(vehicles.boardPassenger(car.entity.id, id)).toBe(true);
      }
    for (let i = 0; i < 24 * 60 && !zoo.canBoardDriver(); i++) advance(1);
    expect(zoo.canBoardDriver()).toBe(true);
    missionControls(world).teleport(1, zoo.door());
    world.applyInput({ ...emptyInput(), interact: true }, 'keyboard');
    advance(1);
    expect(vehicles.active, 'E at the driver door enters with the complete group and Hale alive').toBe(car.entity.id);
    world.applyInput(emptyInput(), 'keyboard');
    advance(480);
    expect(mission.state.states.departed, 'the APC handoff completes within eight seconds without Hale falling').toBe(true);
    expect(zoo.canDrive(), 'complete living group boards at the fixed destination').toBe(true);
    expect(car.entity.vehicle!.scripted, 'the zoo departure owns the vehicle before handover').toBe(true);
    const save = preset('L9-default');
    save.transport = vehicles.transfer(car.entity.id);
    const next = await loadLevel('L9', 1, save);
    try {
      const arrived = next.systems.vehicles!.cars.get(car.entity.id)!,
        start = { ...arrived.entity.transform };
      expect(arrived.entity.vehicle!.scripted, 'L9 releases the scripted departure and restores driving').toBeUndefined();
      expect(arrived.entity.health.current).toBe(car.entity.health.current);
      next.applyInput({ ...emptyInput(), drive: { throttle: 1, steer: 0 } }, 'keyboard');
      for (let i = 0; i < 90; i++) next.update();
      expect(
        Math.hypot(arrived.entity.transform.x - start.x, arrived.entity.transform.z - start.z),
        'same APC drives after handover',
      ).toBeGreaterThan(0.5);
    } finally {
      next.dispose();
    }
  } finally {
    world.dispose();
  }
}

// Restore the QA route that exposed the handoff lock, then isolate its completed
// combat outcome. Boarding animations and driver interaction remain native.
async function zooCheckpointHandoff(): Promise<void> {
  const fixture = readFixture('tests/fixtures/saves/qa/l8-elephant-apc-yard-engaged.json.gz');
  for (const quality of ['high', 'low'] as const)
    for (const fallen of [false, true]) {
      const world = await loadLevel('L8', 1, fixture.campaign, 0, { quality });
      try {
        const mission = world.systems.missions!;
        mission.loadResume(fixture.resume as Parameters<typeof mission.loadResume>[0]);
        const zoo = l8Of(mission)!,
          vehicles = world.systems.vehicles!,
          car = world.entities.get(zoo.state.carId)!;
        world.systems.combat!.damage.god = true;
        for (const arena of zoo.state.arenas) arena.phase = 3;
        zoo.bosses.updateGates();
        const elephant = zoo.state.arenas.find(arena => arena.id === 'elephant')!;
        for (const id of elephant.ids) {
          const actor = world.entities.get(id);
          if (actor) {
            actor.health.current = 0;
            actor.corpse = true;
            if (actor.infected) actor.infected.recoverAt = -1;
          }
        }
        mission.setState('elephant-fallen', true);
        mission.setState('hale-keys', fallen);
        mission.setState('hale-fallen', fallen);
        zoo.state.haleFallAt = 0;
        const hale = world.entities.get(zoo.state.haleId)!;
        hale.health.current = fallen ? 0 : hale.health.max;
        hale.civilian!.state = fallen ? 'finished' : 'calm';
        // Refresh the cached living roster after the fixture changes Hale's health.
        world.update();
        const group = zoo.passengers();
        expect(group).toHaveLength(fallen ? 30 : 31);
        missionControls(world).teleport(1, { x: zoo.door().x - 4, z: zoo.door().z + 2 });
        for (const id of group) {
          if (world.entities.get(id)!.passengerOf !== undefined) continue;
          missionControls(world).teleport(id, vehicles.passengerDoor(car.id));
          expect(
            vehicles.boardPassenger(car.id, id),
            `passenger ${id} at ${JSON.stringify(world.entities.get(id)!.transform)}; door ${JSON.stringify(vehicles.passengerDoor(car.id))}`,
          ).toBe(true);
        }
        world.applyInput(emptyInput(), 'keyboard');
        for (let tick = 0; tick < 61; tick++) world.update();
        expect(zoo.canBoardDriver(), `${quality}, Hale fallen=${fallen}`).toBe(true);
        expect(objectiveText(mission, mission.def.steps.find(step => step.id === 'escape')!.text)).toBe(
          `Board the armored vehicle · ${group.length}/${group.length} aboard`,
        );
        expect(mission.state.marker).toBe('exit');
        missionControls(world).teleport(1, zoo.door());
        world.applyInput({ ...emptyInput(), interact: true }, 'keyboard');
        world.update();
        expect(vehicles.active).toBe(car.id);
        world.applyInput(emptyInput(), 'keyboard');
        for (let tick = 0; tick < 900 && !mission.state.states.departed; tick++) world.update();
        expect(mission.state.states.departed, `${quality}, Hale fallen=${fallen}: departure within 15 s`).toBe(true);
      } finally {
        world.dispose();
      }
    }
}

// r2-bike (L1 depot): standing still where a story beat left her beside the parked cargo bike never mounts it; walking up
// to the bike and stopping (stand-to-mount 0.4 s, spec E19 5.10) and E still do.
async function bikeMountIntent(): Promise<void> {
  const world = new SimWorld();
  await world.init();
  world.loadScenario('survivor', 1);
  try {
    const bike = world.systems.vehicles!.bicycle,
      player = world.entities.get(1)!;
    bike.spawn({ x: player.transform.x + 1, z: player.transform.z }, Math.PI / 2);
    const still = () => {
      world.setInput({ move: { x: 0, z: 0 }, interact: false });
      world.update();
    };
    const near = () => Math.hypot(player.transform.x - bike.entity!.transform.x, player.transform.z - bike.entity!.transform.z);
    expect(near()).toBeLessThan(1.5);
    for (let i = 0; i < 120; i++) still();
    expect(bike.riding, 'idle beside the bike').toBe(false);
    world.setInput({ move: { x: -1, z: 0 } });
    for (let i = 0; i < 50 && near() < 2.5; i++) world.update();
    for (let i = 0; i < 30; i++) still();
    expect(near()).toBeGreaterThan(2);
    for (let i = 0; i < 90 && near() > 1.2; i++) {
      world.setInput({ move: { x: 1, z: 0 } });
      world.update();
    }
    for (let i = 0; i < 40 && !bike.riding; i++) still();
    expect(bike.riding, 'walked up and stopped').toBe(true);
    world.setInput({ interact: true });
    world.update();
    world.setInput({ interact: false });
    world.update();
    expect(bike.riding, 'E dismounts').toBe(false);
  } finally {
    world.dispose();
  }
}

async function motorbikeRackReplacedWhileRiding(): Promise<void> {
  // L10-15 (2026-11-29): a mortal death on the motorbike leg dismounts after the checkpoint restored a
  // smaller rack; the pre-ride selection index pointed past it and the next input threw in Loadout.input.
  const world = new SimWorld();
  await world.init();
  world.loadScenario('combat-arena', 1);
  try {
    const bike = world.systems.vehicles!.bicycle,
      player = world.entities.get(1)!;
    world.systems.combat!.setLoadout(['weapon.bat', 'weapon.shotgun', 'weapon.handgun'], ['weapon.kick', 'weapon.crowbar']);
    player.weapons!.LEFT.index = 1;
    player.weapons!.RIGHT.index = 1;
    player.weapons!.selectedSide = 'RIGHT';
    bike.spawnMotorbike({ x: player.transform.x + 1, z: player.transform.z }, Math.PI / 2);
    world.setInput({ interact: true });
    world.update();
    world.setInput({ interact: false });
    expect(bike.riding).toBe(true);
    expect(player.weapons!.LEFT.index, 'mounting selects the handgun').toBe(2);
    world.systems.combat!.setLoadout(['weapon.fists'], ['weapon.kick']);
    world.setInput({ interact: true });
    world.update();
    world.setInput({ interact: false });
    expect(bike.riding, 'E dismounts').toBe(false);
    for (const side of ['LEFT', 'RIGHT'] as const)
      expect(player.weapons![side].index, `${side} index stays inside the replaced rack`).toBeLessThan(player.weapons![side].rack.length);
    expect(() => {
      for (let i = 0; i < 5; i++) {
        world.setInput({ selectedWeaponKey: 1 });
        world.update();
      }
    }).not.toThrow();
    // An unchanged rack still gets the pre-ride selection back.
    world.systems.combat!.setLoadout(['weapon.bat', 'weapon.shotgun', 'weapon.handgun'], ['weapon.kick', 'weapon.crowbar']);
    player.weapons!.LEFT.index = 1;
    player.weapons!.RIGHT.index = 1;
    player.weapons!.selectedSide = 'RIGHT';
    world.tick += 30;
    Object.assign(bike.entity!.transform, { x: player.transform.x + 1, z: player.transform.z });
    bike.entity!.bicycle!.lockUntil = 0;
    world.setInput({ interact: true });
    world.update();
    world.setInput({ interact: false });
    expect(bike.riding).toBe(true);
    world.setInput({ interact: true });
    world.update();
    world.setInput({ interact: false });
    expect(bike.riding).toBe(false);
    expect([player.weapons!.selectedSide, player.weapons!.LEFT.index, player.weapons!.RIGHT.index]).toEqual(['RIGHT', 1, 1]);
  } finally {
    world.dispose();
  }
}

async function motorbikeRide(): Promise<void> {
  const world = new SimWorld();
  await world.init();
  world.loadScenario('combat-arena', 1);
  try {
    const bike = world.systems.vehicles!.bicycle,
      player = world.entities.get(1)!;
    world.systems.combat!.setLoadout(['weapon.handgun'], ['weapon.shotgun']);
    const dogEntity = world.entities.create({
      kind: 'companion',
      archetype: 'char.corgi',
      faction: 'survivor',
      transform: { x: player.transform.x, y: 0, z: player.transform.z + 2, yaw: 0 },
      health: { current: 100, max: 100 },
      companion: { state: 'follow', courage: 100, until: 0, barkAt: 0, hurtAt: 0, pickup: null, path: [], goal: -1, pathIndex: 0 },
    });
    const dogId = dogEntity.id;
    bike.spawnMotorbike({ x: player.transform.x + 1, z: player.transform.z }, Math.PI / 2);
    bike.entity!.transform.x = player.transform.x + 1.6;
    expect(bike.canInteract(), 'an upright motorbike can be reached from its outer edge').toBe(true);
    bike.entity!.transform.x = player.transform.x + 1.8;
    expect(bike.canInteract(), 'the upright motorbike interaction remains local').toBe(false);
    bike.entity!.transform.x = player.transform.x + 1;
    world.setInput({ interact: true });
    world.update();
    world.setInput({ interact: false });
    expect(bike.riding).toBe(true);
    const dog = world.entities.get(dogId)!;
    expect(dog.passengerOf).toBe(bike.entity!.id);
    const target = spawnDummy(world, 'infected.dummy', { x: player.transform.x + 5, z: player.transform.z }, { hp: 1000 });
    for (let i = 0; i < 30; i++) {
      world.setInput({ aim: { x: 1, z: 0 }, left: { down: i === 0, held: true, up: false } });
      world.update();
    }
    expect(world.events.events().some(e => e.type === 'combat.hit' && e.targetId === target)).toBe(true);
    world.entities.get(target)!.hidden = true;
    for (const entity of world.entities.iterate())
      if (entity.infected) {
        entity.hidden = true;
        entity.infected.hidden = true;
      }
    const beforeOtherWeapon = world.events.events().filter(e => e.type === 'combat.attack').length;
    world.setInput({ right: { down: true, held: true, up: false }, selectedWeaponKey: 2 });
    world.update();
    expect(world.events.events().filter(e => e.type === 'combat.attack')).toHaveLength(beforeOtherWeapon);
    expect(player.weapons!.selectedSide).toBe('LEFT');
    let peakSpeed = 0,
      travel = 0,
      previous = { x: player.transform.x, z: player.transform.z };
    for (let i = 0; i < 1200; i++) {
      world.setInput({ drive: { throttle: 1, steer: 0.65 } });
      world.update();
      const p = player.transform;
      travel += Math.hypot(p.x - previous.x, p.z - previous.z);
      previous = { x: p.x, z: p.z };
      peakSpeed = Math.max(peakSpeed, bike.entity!.bicycle!.speed);
    }
    expect(travel).toBeGreaterThan(100);
    expect(peakSpeed).toBeGreaterThan(8);
    expect(peakSpeed).toBeLessThanOrEqual(9.5);
    const infected = world.entities.get(target)!;
    infected.hidden = false;
    infected.infected = { hidden: false } as NonNullable<typeof infected.infected>;
    Object.assign(infected.transform, { x: player.transform.x, z: player.transform.z });
    bike.filter(emptyInput());
    expect(bike.riding, 'contact alone does not knock the motorbike rider off').toBe(true);
    const hit = {
      type: 'combat.hit' as const,
      tick: world.tick,
      attackId: 1,
      actionId: 'infected.attack',
      sourceId: target,
      targetId: player.id,
      position: { ...player.transform },
      direction: { x: 1, z: 0 },
      knockback: 0,
      damageType: 'melee' as const,
    };
    world.events.emit({ ...hit, amount: 10 });
    expect(bike.riding, 'a light hit leaves the rider mounted').toBe(true);
    world.events.emit({ ...hit, amount: 20 });
    expect(bike.riding, 'an ordinary infected hit does not knock the motorbike rider off').toBe(true);
    infected.archetype = 'infected.brute';
    world.events.emit({ ...hit, amount: 10 });
    expect(bike.riding, 'a light heavy-infected hit does not knock the motorbike rider off').toBe(true);
    world.events.emit({ ...hit, amount: 20 });
    expect(bike.riding, 'a heavy infected hit can knock the motorbike rider off').toBe(false);
    expect(infected.health.current).toBeGreaterThan(0);
    expect(dog.passengerOf).toBeUndefined();
    infected.hidden = true;
    infected.infected.hidden = true;
    world.tick += 20;
    const fallen = bike.entity!;
    Object.assign(fallen.transform, { x: player.transform.x + 2.5, z: player.transform.z });
    expect(bike.canInteract(), 'a fallen motorbike is recoverable within its crash parking radius').toBe(true);
    const wall = world.physics.world!.createCollider(
      RAPIER.ColliderDesc.cuboid(0.1, 1, 2).setTranslation(player.transform.x + 1.25, 0.7, player.transform.z),
    );
    world.physics.world!.step();
    expect(bike.canInteract(), 'a wall prevents remote recovery').toBe(false);
    world.physics.world!.removeCollider(wall, true);
    world.physics.world!.step();
    for (const descriptor of [RAPIER.RigidBodyDesc.dynamic(), RAPIER.RigidBodyDesc.kinematicPositionBased()]) {
      const body = world.physics.world!.createRigidBody(descriptor.setTranslation(player.transform.x + 1.25, 0.7, player.transform.z));
      world.physics.world!.createCollider(RAPIER.ColliderDesc.cuboid(0.1, 1, 2), body);
      world.physics.world!.step();
      expect(bike.canInteract(), 'a solid body prevents remote recovery').toBe(false);
      world.physics.world!.removeRigidBody(body);
      world.physics.world!.step();
    }
    bike.filter({ ...emptyInput(), interact: true });
    expect(bike.riding, 'rider remounts after the knock-off lockout').toBe(true);
    expect(dog.passengerOf).toBe(bike.entity!.id);
    world.setInput({ interact: true });
    world.update();
    world.setInput({ interact: false });
    expect(bike.riding).toBe(false);
    expect(dog.passengerOf).toBeUndefined();
    const impactAt = { x: player.transform.x, z: player.transform.z };
    const motorbike = bike.entity!;
    Object.assign(motorbike.bicycle!, { mounted: true, speed: 8, heading: 0 });
    player.riding = motorbike.id;
    world.systems.player!.locomotion.reset();
    bike.filter(emptyInput());
    expect(bike.riding, 'slow movement without a solid ahead does not cause a crash dismount').toBe(true);
    world.physics.world!.createCollider(RAPIER.ColliderDesc.cuboid(3, 1, 3).setTranslation(impactAt.x, 0.7, impactAt.z));
    world.physics.world!.step();
    Object.assign(player.transform, { x: impactAt.x, z: impactAt.z });
    world.physics.playerBody!.setTranslation({ x: impactAt.x, y: player.transform.y, z: impactAt.z }, true);
    Object.assign(motorbike.transform, impactAt);
    Object.assign(motorbike.bicycle!, { mounted: true, speed: 8, heading: 0 });
    player.riding = motorbike.id;
    world.systems.player!.locomotion.reset();
    bike.filter(emptyInput());
    expect(bike.riding, 'a motorbike crash into a solid at speed dismounts the rider').toBe(false);
  } finally {
    world.dispose();
  }
}
