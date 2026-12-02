import { expect } from 'vitest';
import { playHaleCharge } from './l8Finale';
import { readFile } from 'node:fs/promises';
import { Box3, BoxGeometry, Group, Mesh, MeshBasicNodeMaterial, Vector3 } from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { emptyInput } from '../../src/core/InputFrame';
import { LevelEightBot } from '../../src/levels/L8/debug/LevelEightBot';
import { zooExitGate, poseZooExitGate } from '../../src/levels/L8/views/zooExitGate';
import { k9VestModel } from '../../src/render/characters/K9Vest';
import { survivorName } from '../../src/sim/missions/survivorName';
import { loadLevel } from '../qa/invariants/world';
import { observeAttackStarts } from '../../tools/qa/threat/attackStarts';
import { l8Of } from '../../src/levels/L8/access';

function gateGeometry(): void {
  const root = new Group(),
    source = new BoxGeometry(0.12, 2.6, 2.7);
  const lintelGeometry = new BoxGeometry(0.35, 0.3, 6.6);
  const left = new Mesh(source),
    right = new Mesh(source),
    lintel = new Mesh(lintelGeometry);
  left.position.set(116, 1.6, 78.65);
  right.position.set(116, 1.6, 81.35);
  lintel.position.set(116, 4.15, 80);
  root.add(left, right, lintel);
  const split = zooExitGate(root);
  expect(split.leaves.map(leaf => leaf.children.length)).toEqual([1, 1]);
  expect(left.geometry.index!.count).toBe(0);
  expect(right.geometry.index!.count).toBe(0);
  expect(lintel.geometry.index!.count).toBe(36);
  expect(source.index!.count).toBe(36);
  poseZooExitGate(split.leaves, 1);
  expect(new Box3().setFromObject(split.leaves[0]).max.z).toBeLessThan(78);
  expect(new Box3().setFromObject(split.leaves[1]).min.z).toBeGreaterThan(82);
  split.geometry.forEach(geometry => geometry.dispose());
  source.dispose();
  lintelGeometry.dispose();
  const dog = new Group(),
    body = new Group(),
    clothGeometry = new BoxGeometry(0.6, 0.3, 0.5);
  body.name = 'body';
  body.position.y = 0.6;
  dog.add(body);
  const clothMaterial = new MeshBasicNodeMaterial();
  clothMaterial.name = 'pal_navy';
  const cloth = new Mesh(clothGeometry, clothMaterial);
  body.add(cloth);
  const vest = k9VestModel(dog, 0.47);
  expect(new Box3().setFromObject(vest).getSize(new Vector3()).z).toBeCloseTo(0.47);
  expect(cloth.geometry).toBe(clothGeometry);
  vest.traverse(node => {
    if (node instanceof Mesh) {
      node.geometry.dispose();
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) material.dispose();
    }
  });
  clothGeometry.dispose();
  clothMaterial.dispose();
}

/** Real input for the tour/breach, then isolated boarding to exercise the story controller without another full combat run. */
export async function checkL8Story(): Promise<void> {
  gateGeometry();
  const bytes = await readFile('public/assets/models/inf.dog-k9.lod1.glb');
  const dogModel = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(bytes).buffer, '');
  const vest = k9VestModel(dogModel.scene, 0.47),
    vestSize = new Box3().setFromObject(vest).getSize(new Vector3());
  expect(vest.children.length, 'the shipped police vest has drawable palette primitives').toBeGreaterThan(0);
  expect(vestSize.z).toBeCloseTo(0.47);
  expect(vestSize.x).toBeGreaterThan(0.4);
  expect(vestSize.y).toBeGreaterThan(0.15);
  for (const model of [vest, dogModel.scene])
    model.traverse(node => {
      if (node instanceof Mesh) {
        node.geometry.dispose();
        for (const material of Array.isArray(node.material) ? node.material : [node.material]) material.dispose();
      }
    });
  const world = await loadLevel('L8', 1808),
    mission = world.systems.missions!,
    zoo = l8Of(mission)!,
    lines: string[] = [];
  const watchedAnimalId = zoo.state.animals[5],
    turns: { tick: number; infectedId: number }[] = [];
  const habitats: Record<string, { minX: number; maxX: number; minZ: number; maxZ: number }> = {
    lion: { minX: -82, maxX: -38, minZ: -52, maxZ: -12 },
    gorilla: { minX: 38, maxX: 82, minZ: -52, maxZ: -12 },
    lioness: { minX: -82, maxX: -38, minZ: -52, maxZ: -12 },
    elephant: { minX: -82, maxX: -38, minZ: 12, maxZ: 52 },
    zebra: { minX: 38, maxX: 82, minZ: 12, maxZ: 52 },
    flamingo: { minX: -14, maxX: 14, minZ: -52, maxZ: -12 },
    monkey: { minX: -20, maxX: -10.48, minZ: 20, maxZ: 31.9 },
  };
  const off = world.events.on('dialogue.line', event => {
    if (event.type === 'dialogue.line') lines.push(event.id);
  });
  const offTurn = world.events.on('civilian.turned', event => {
    if (event.type === 'civilian.turned' && event.id === watchedAnimalId) turns.push({ tick: event.tick, infectedId: event.infectedId });
  });
  try {
    const bot = new LevelEightBot(world);
    const cast = [zoo.state.keeperId, zoo.state.haleId, zoo.state.reyesId];
    let calmHealthy = true,
      leadGap = 0;
    const plaza = mission.def.anchors['l8-route'];
    let plazaGroup = '';
    // The calm lasts through Nadia's one-way route to the zoo entry gate.
    for (let i = 0; i < 10800 && !mission.state.states.breached; i++) {
      world.applyInput(bot.sample(), 'keyboard');
      world.update();
      const nadia = world.entities.get(zoo.state.keeperId)!;
      if (!zoo.state.guideDone && !zoo.state.guideWaiting)
        leadGap = Math.max(
          leadGap,
          Math.hypot(nadia.transform.x - world.entities.get(1)!.transform.x, nadia.transform.z - world.entities.get(1)!.transform.z),
        );
      if (zoo.state.guideDone === 2 && !plazaGroup && world.tick - zoo.state.guideArrivedAt > 600) {
        const group = zoo
          .roster()
          .map(id => world.entities.get(id)!)
          .filter(e => e.health.current > 0);
        const inside = group.filter(e => Math.hypot(e.transform.x - plaza.x, e.transform.z - plaza.z) <= (plaza.radius ?? 6)).length;
        plazaGroup = `${inside}/${group.length}`;
        expect(inside / group.length, 'the group settles inside the plaza ring').toBeGreaterThanOrEqual(0.9);
        expect(Math.hypot(nadia.transform.x - plaza.x, nadia.transform.z - plaza.z), 'Nadia stands inside the ring').toBeLessThanOrEqual(
          plaza.radius ?? 6,
        );
      }
      for (const id of zoo.state.animals) {
        const animal = world.entities.get(id)!;
        if (!mission.state.states.breached) {
          if (animal.infected || animal.infection || animal.health.current <= 0) calmHealthy = false;
          const species = animal.civilian?.enclosureAnimal,
            bounds = species && habitats[species];
          if (
            !bounds ||
            animal.transform.x < bounds.minX - 0.1 ||
            animal.transform.x > bounds.maxX + 0.1 ||
            animal.transform.z < bounds.minZ - 0.1 ||
            animal.transform.z > bounds.maxZ + 0.1
          )
            throw new Error(
              `Healthy zoo animal ${id} left its ${species ?? 'unknown'} enclosure at ${animal.transform.x.toFixed(2)}, ${animal.transform.z.toFixed(2)} on calm tick ${i}`,
            );
        }
      }
    }
    expect(calmHealthy, 'no animal turns or dies before the alarm').toBe(true);
    // PO 2026-11-26: no guided tour; the gates break 20 s after arrival.
    expect(leadGap).toBe(0);
    expect(zoo.state.guideDone, 'the tour is skipped').toBe(1);
    expect(world.tick - zoo.state.startedAt, 'breach 20 s after arrival').toBeLessThanOrEqual(20 * 60 + 2);
    expect(lines).toEqual(expect.arrayContaining(['L8.nadia-path', 'L8.nadia-safe']));
    expect(mission.state.states.breached).toBe(true);

    const openingAttacks: number[] = [];
    observeAttackStarts(world, (_source, target, tick) => {
      if (zoo.protecting() && (target === 1 || zoo.roster().includes(target))) openingAttacks.push(tick);
    });
    world.systems.combat!.damage.god = true;
    world.applyInput(emptyInput(), 'keyboard');
    for (let i = 0; i < 1800; i++) world.update();
    expect(openingAttacks.length, 'at least six attacks per minute during the 30 s hold').toBeGreaterThanOrEqual(3);
    expect(openingAttacks[0] - zoo.state.startedAt, 'first attack within 35 s of arrival').toBeLessThanOrEqual(35 * 60);
    expect(zoo.protecting(), 'the hold ends after 30 s').toBe(false);
    expect(world.entities.get(zoo.state.dogId)?.infected?.variant).toBe('inf.dog-k9');
    expect(
      zoo.state.arrivals.some(arrival => arrival.id === zoo.state.dogId && arrival.outlet === 0),
      'K9 enters through the broken gate',
    ).toBe(true);
    const bird = world.entities.get(watchedAnimalId),
      runner = world.entities.get(zoo.state.animalInterceptionId);
    expect(
      bird?.archetype,
      `flamingo turns in the first 30 s; bird=${JSON.stringify({ at: bird?.transform, state: bird?.civilian?.state, infection: bird?.infection })}; runner=${JSON.stringify({ at: runner?.transform, emerging: runner?.emerging })}`,
    ).toBe('infected.flamingo');
    const unturned = zoo.state.arenas
      .flatMap(arena => arena.ids.map(id => ({ arena: arena.id, id, animal: world.entities.get(id) })))
      .filter(({ animal }) => animal && !animal.infected && !animal.infection && animal.health.current > 0);
    expect(
      unturned.map(({ arena, id, animal }) => `${arena}:${id}:${animal?.civilian?.state}`),
      'all living zoo animals begin turning at the breach',
    ).toEqual([]);
    expect(zoo.state.keeperAttacked, 'the pond keeper is pulled down, independently of Nadia').toBe(true);
    const turn = turns[0];
    if (!turn) throw new Error('Opening flamingo has no same-ID turn event');
    expect(turn.infectedId).toBe(watchedAnimalId);

    const sam = zoo.state.roster.map(id => world.entities.get(id)).find(e => e?.civilian?.survivor?.key === 'sam');
    if (sam) sam.health.current = 0;
    zoo.update();
    expect(world.entities.get(zoo.state.reyesId)!.civilian!.survivor!.key).toBe('reyes');
    expect(zoo.passengers()).toContain(zoo.state.reyesId);
    expect(survivorName(world.entities.get(zoo.state.reyesId)!)).toBe('Private Reyes');

    mission.state.steps.sanctuary.status = 'completed';
    mission.state.steps.escape.status = 'active';
    world.tick = Math.max(world.tick, zoo.state.breachedAt + (zoo.state.protectAway ?? 0) + 1801);
    const player = world.entities.get(1)!,
      carId = zoo.state.carId,
      car = world.entities.get(carId)!,
      ids = zoo.passengers().filter(id => id !== zoo.state.haleId);
    Object.assign(player.transform, zoo.door());
    player.health.current = player.health.max;
    // The pen starts with Hale at its approach, away from the vehicle door.
    // Engagement must stage him inside rather than wait for the locked exit.
    const hale = world.entities.get(zoo.state.haleId)!,
      halePost = { x: 96, z: 36 };
    Object.assign(hale.transform, halePost);
    hale.civilian!.ally!.run = null;
    hale.civilian!.ally!.post = halePost;
    mission.state.phase = 'playing';
    car.health.current = car.health.max;
    car.vehicle!.damage = 'normal';
    car.vehicle!.driver = null;
    car.vehicle!.passengers = ids.map((id, seat) => ({
      id,
      seat: seat % world.systems.vehicles!.cars.get(carId)!.physics.def.transport!.seats.length,
      phase: 'seated' as const,
      started: world.tick,
      pauseUntil: 0,
      from: { ...world.entities.get(id)!.transform },
    }));
    world.systems.vehicles!.active = null;
    expect(zoo.canBoardDriver()).toBe(false);
    expect([...world.entities.iterate()].some(e => e.archetype === 'infected.mega-alpha' || e.infected?.variant === 'inf.mega-alpha')).toBe(
      false,
    );
    for (const arena of zoo.state.arenas) arena.phase = 3;
    const charge = playHaleCharge(world);
    expect(charge.distance).toBeLessThan(12);
    expect(charge.move).toBe('elephant.charge');
    expect(mission.state.states['hale-keys']).toBe(true);
    expect(mission.state.states['hale-fallen']).toBe(true);
    expect(world.entities.get(zoo.state.haleId)!.health.current).toBe(0);
    expect(lines).toContain('L8.hale-dying');
    expect(lines).toContain('L8.courier-elephant');
    expect(zoo.canBoardDriver()).toBe(true);
    car.vehicle!.driver = 1;
    world.systems.vehicles!.active = carId;
    zoo.update();
    expect(lines).toContain('L8.departure');
    expect([...world.entities.iterate()].some(e => e.archetype === 'infected.mega-alpha' || e.infected?.variant === 'inf.mega-alpha')).toBe(
      false,
    );
    expect(car.vehicle!.passengers!.map(seat => seat.id)).toEqual(ids);

    world.storyLock = { scripted: null, skip: false };
    mission.restore('sanctuary');
    expect(world.storyLock).toBeNull();
    expect([zoo.state.keeperId, zoo.state.haleId, zoo.state.reyesId]).toEqual(cast);
    for (const id of cast) expect(world.entities.get(id)!.health.current).toBeGreaterThan(0);
    expect(zoo.state.greetingAt - world.tick).toBe(540); // after the gate beat (soldier line, then the HUD line)
  } finally {
    off();
    offTurn();
    world.dispose();
  }
}
