import { sandboxMissionId, type SandboxMissionId } from '../../src/sim/missions/types';
// Physics/collision core: the solid registry admits, commits and repairs every body against walls, vehicle hulls and
// other bodies; corpse footprints and blast flights use the same solids. Mission checkpoints snapshot all of it.
import { afterEach, expect, test, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { l4Dressing, levelFourLayouts } from '../../src/levels/L4/layout';
import type { DistrictLayout } from '../../src/content/districts/types';
import { placementColliders } from '../../src/content/districts/placementColliders';
import { levelFourMission } from '../../src/levels/L4/mission';
import { objectiveRingRadius } from '../../src/presentation/markerAnchor';
import { compositions } from '../../src/content/compositions';
import { spawnSetPiece } from '../../src/sim/missions/kit/setPiece';
import type { MissionDef } from '../../src/sim/missions/types';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { allyState } from '../../src/sim/npc/types';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});
async function arena(seed = 1) {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('horde-arena', seed);
  return w;
}
const tick = (w: SimWorld, n = 1) => {
  for (let i = 0; i < n; i++) w.update();
  expect(w.solids.offenders).toEqual([]);
};
function corpse(w: SimWorld, x: number, z = 0) {
  const id = w.systems.infected!.spawn('infected.runner', { x, z }, { state: 'idle' }),
    e = w.entities.get(id)!;
  e.health.current = 0;
  Object.assign(e.infected!, { state: 'dead', deadAt: w.tick - 120, recoverAt: -1 });
  w.systems.infected!.settle(e);
  expect(w.entities.get(id)!.corpse).toBe(true);
  return id;
}

function assertL4ObjectiveClearance() {
  const source = JSON.parse(readFileSync('public/assets/layouts/D-FAIR.layout.json', 'utf8')) as DistrictLayout;
  const layout = levelFourLayouts([source])[0];
  const colliders = placementColliders(layout.placements, layout.colliders);
  const sandbags = l4Dressing.filter(item => item.kind === 'sandbag').length;
  expect(colliders.filter(c => c.id.startsWith('l4-sandbag-')).length).toBeGreaterThanOrEqual(sandbags);

  const mission = levelFourMission((_, name) => {
    const position = layout.anchors[name]?.position;
    if (!position) throw new Error(`Missing L4 marker anchor ${name}`);
    return { x: position[0], y: position[1], z: position[2], radius: 1.2 };
  });
  const markers = [
    ...mission.steps.filter(step => step.waypoint !== false).map(step => step.anchor),
    ...Object.keys(mission.anchors).filter(name => name.startsWith('l4-breach-')),
  ];
  const overlaps = markers.flatMap(name => {
    const anchor = mission.anchors[name];
    return colliders
      .filter(c => {
        if (c.walkable || c.aabb.max[1] < (anchor.y ?? 0) || c.aabb.min[1] > (anchor.y ?? 0) + 1.5) return false;
        const x = Math.max(c.aabb.min[0], Math.min(anchor.x, c.aabb.max[0]));
        const z = Math.max(c.aabb.min[2], Math.min(anchor.z, c.aabb.max[2]));
        return Math.hypot(anchor.x - x, anchor.z - z) < objectiveRingRadius * 1.5;
      })
      .map(c => `${name}: ${c.id}`);
  });
  expect(overlaps).toEqual([]);
  return source;
}

test('admission: parked vehicle hulls exclude bodies, coincident spawns separate, a thin wall never admits a body through it', async () => {
  await assertCorgiRecovery();
  const source = assertL4ObjectiveClearance();
  const camp = new SimWorld();
  worlds.push(camp);
  await camp.init();
  camp.loadComposition(compositions.L4, [source], 1);
  camp.systems.combat!.damage.god = true;
  const courier = camp.entities.get(1)!;
  expect(camp.solids.relocate(courier, { x: -31.5, z: 7.025, y: 0.705 }, 'test.l4-line', 0, false)).toBe(true);
  const runner = camp.entities.get(camp.systems.infected!.spawn('infected.runner', { x: -35.1, z: 7.025 }, { state: 'chase' }))!;
  for (let i = 0; i < 180; i++) {
    tick(camp);
    expect(runner.infected!.vault).toBeUndefined();
    const dx = Math.max(0, Math.abs(runner.transform.x + 33.4) - 0.595),
      dz = Math.max(0, Math.abs(runner.transform.z - 7.025) - 0.7);
    expect(Math.hypot(dx, dz)).toBeGreaterThanOrEqual(runner.combat!.radius - 0.02);
  }
  courier.transform.x = -33.4;
  courier.transform.z = 7.025;
  camp.tick++;
  camp.solids.commit();
  expect(Math.abs(courier.transform.x + 33.4)).toBeGreaterThanOrEqual(0.595 + courier.combat!.radius - 0.02);
  for (const vehicle of ['vehicle.sedan', 'vehicle.school-bus']) {
    const w = await arena();
    const car = w.systems.vehicles!.cars.get(w.systems.vehicles!.spawn(vehicle, { x: 10, z: 0 }))!;
    const e = w.entities.get(w.systems.infected!.spawn('infected.alpha', { x: 12, z: 0 }, { state: 'idle' }))!;
    tick(w, 60);
    expect(car.physics.hullDistance(e.transform.x, e.transform.z), vehicle).toBeGreaterThanOrEqual(e.combat!.radius - 0.02);
  }
  const w = await arena();
  const ids = Array.from({ length: 8 }, () => w.systems.infected!.spawn('infected.alpha', { x: 12, z: 0 }, { state: 'idle' }));
  w.update();
  expect(w.systems.infected!.active).toHaveLength(8);
  for (const a of ids)
    for (const b of ids)
      if (a < b) {
        const ea = w.entities.get(a)!,
          eb = w.entities.get(b)!;
        expect(
          ea.combat!.radius + eb.combat!.radius - Math.hypot(ea.transform.x - eb.transform.x, ea.transform.z - eb.transform.z),
        ).toBeLessThanOrEqual(0.02);
      }
  const t = await arena();
  expect(t.solids.relocate(t.entities.get(1)!, { x: 12, z: 12, y: 0.7 }, 'test.clear-door')).toBe(true);
  t.systems.infected!.nav.setBlocker(987654, { x: 0, z: 0, y: 0.7, halfX: 0.05, halfZ: 10, halfY: 2 }, true);
  const big = t.entities.get(t.systems.infected!.spawn('infected.elephant', { x: -1.3, z: 0 }))!;
  big.combat!.staggerUntil = 600;
  const e = t.entities.get(t.systems.infected!.spawn('infected.runner', { x: -0.41, z: 0 }))!;
  e.combat!.staggerUntil = 600;
  expect(e.transform.x + e.combat!.radius).toBeLessThanOrEqual(-0.049);
  tick(t);
});

test('an unsafe spawn keeps its identity and director slot, then admits once the hulls leave', async () => {
  const w = await arena();
  const tank = spawnSetPiece(w, 'veh.tank', { x: 12, z: 0 });
  for (let i = 0; i < 12; i++)
    spawnSetPiece(w, 'veh.tank', { x: 12 + Math.cos((i * Math.PI) / 6) * 4, z: Math.sin((i * Math.PI) / 6) * 4 });
  const id = w.systems.infected!.spawn('infected.alpha', { x: 12, z: 0 }, { state: 'idle' }),
    e = w.entities.get(id)!;
  expect(e.pendingAdmission).toBeDefined();
  expect(w.systems.infected!.population.living).toBe(1);
  tick(w, 3);
  expect(w.entities.get(id)).toBe(e);
  for (const s of w.entities.iterate()) if (s.kind === 'setpiece') s.hidden = true;
  tank.hidden = true;
  tick(w, 30);
  expect(e.pendingAdmission).toBeUndefined();
  expect(e.hidden).not.toBe(true);
  expect(w.systems.infected!.population.living).toBe(1);
  // Leaving the actor mask invalidates its old reservation. A body recovering
  // inside congestion must queue locally, never return to its pre-down position.
  const r = await arena(),
    recoveredId = r.systems.infected!.spawn('infected.runner', { x: 10, z: 10 }, { state: 'idle' }),
    recovered = r.entities.get(recoveredId)!;
  r.tick++;
  r.solids.commit();
  recovered.health.current = 0;
  r.tick++;
  r.solids.commit();
  Object.assign(recovered.transform, { x: 20, z: 0 });
  spawnSetPiece(r, 'veh.tank', { x: 20, z: 0 });
  for (let i = 0; i < 12; i++)
    spawnSetPiece(r, 'veh.tank', { x: 20 + Math.cos((i * Math.PI) / 6) * 4, z: Math.sin((i * Math.PI) / 6) * 4 });
  recovered.health.current = recovered.health.max;
  r.tick++;
  r.solids.commit();
  expect(recovered.pendingAdmission).toBeDefined();
  expect(Math.hypot(recovered.transform.x - 20, recovered.transform.z)).toBeLessThanOrEqual(4.01);
  expect(r.entities.get(recoveredId)).toBe(recovered);
  expect(r.solids.snapshot().failures).toBe(0);
});

async function closedGateShovesStayOnTheirSide(): Promise<void> {
  for (const shove of ['knockback', 'alpha-throw', 'squeeze', 'nearest-spot', 'infected'] as const) {
    const g = await arena(),
      c = g.entities.get(1)!,
      gate = { x: 12, z: 0, y: 1.5, halfX: 0.25, halfZ: 3.6, halfY: 1.5 };
    g.solids.setBarrier('test.arena-gate', gate);
    g.events.emit({ type: 'world.blocker.changed', tick: g.tick, id: 987656, blocked: true, wall: gate });
    expect(g.solids.relocate(c, { x: 11.36, z: 0, y: 0.705 }, 'test.at-gate', 0, false)).toBe(true);
    tick(g, 2);
    if (shove === 'knockback') g.knockback.apply(c, { x: 1, z: 0 }, 3);
    if (shove === 'alpha-throw') g.knockback.apply(c, { x: 0.96, z: 0.28 }, 6);
    if (shove === 'squeeze') g.solids.setBarrier('test.landed-crate', { x: 10.95, z: 0, y: 1, halfX: 0.5, halfZ: 0.5, halfY: 1 });
    if (shove === 'nearest-spot') {
      g.solids.setBarrier('test.landed-crate', { x: 10.9, z: 0, y: 1, halfX: 0.5, halfZ: 1.5, halfY: 1 });
      c.transform.x = 11.6;
    }
    if (shove === 'infected') {
      const runner = g.entities.get(g.systems.infected!.spawn('infected.runner', { x: 11.3, z: 2 }, { state: 'idle' }))!;
      tick(g, 1);
      g.knockback.apply(runner, { x: 1, z: 0 }, 3.2);
      tick(g, 2);
      expect(runner.transform.x, shove).toBeLessThan(12);
      continue;
    }
    tick(g, 3);
    expect(c.transform.x, shove).toBeLessThan(12 - 0.25);
  }
}

test('the courier: knockback and post-physics writes never cross a thin solid; she can push out of eight bodies', async () => {
  await assertFriendlyColumn();
  const w = await arena(),
    player = w.entities.get(1)!;
  expect(w.solids.relocate(player, { x: 10.8, z: 0, y: 0.705 }, 'test.before-wall', 0, false)).toBe(true);
  const wall = { x: 12, z: 0, y: 0.7, halfX: 0.1, halfZ: 3, halfY: 0.7 };
  w.physics.addBlocker(wall);
  w.systems.infected!.nav.setBlocker(987653, wall, true);
  w.physics.update();
  w.tick++;
  w.solids.commit();
  player.transform.x = 12; // a writer requests a pose inside the wall
  w.tick++;
  w.solids.commit();
  expect(player.transform.x).toBeLessThanOrEqual(11.57);
  expect(w.physics.playerCollider!.translation().x).toBeCloseTo(player.transform.x, 6);
  expect(w.solids.snapshot()).toMatchObject({ failures: 0, pending: 0 });

  const k = await arena();
  k.systems.infected!.nav.setBlocker(987654, { x: 10, z: 0, y: 0.7, halfX: 0.1, halfZ: 3, halfY: 0.7 }, true);
  const alpha = k.entities.get(k.systems.infected!.spawn('infected.alpha', { x: 9, z: 0 }, { state: 'idle' }))!;
  k.knockback.apply(alpha, { x: 1, z: 0 }, 0.6);
  expect(alpha.transform.x + alpha.combat!.radius).toBeLessThanOrEqual(9.9 + 0.02);

  // Walkable stair risers exist in Rapier without a combat-cover/nav wall.
  // A knockback must sweep that geometry too, or the courier lands inside it
  // and ordinary movement cannot escape (L10 console approach).
  const stairs = await arena(),
    stairCourier = stairs.entities.get(1)!;
  expect(stairs.solids.relocate(stairCourier, { x: 10, z: 0, y: 0.705 }, 'test.before-stair', 0, false)).toBe(true);
  const riser = stairs.physics.addBlocker({ x: 12, z: 0, y: 0.65, halfX: 0.15, halfZ: 2, halfY: 0.65 });
  stairs.physics.update();
  stairs.physics.world!.propagateModifiedBodyPositionsToColliders();
  stairs.knockback.apply(stairCourier, { x: 1, z: 0 }, 3);
  stairs.physics.world!.propagateModifiedBodyPositionsToColliders();
  expect(stairCourier.transform.x).toBeLessThan(11.51);
  expect(
    stairs.physics.world!.getCollider(riser)!.contactCollider(stairs.physics.playerCollider!, 0)?.distance ?? 0,
  ).toBeGreaterThanOrEqual(-0.005);

  await closedGateShovesStayOnTheirSide();

  // The shotgun keeps its authored distance, but death positions advance over eight collision-tested ticks.
  for (const blocked of [false, true]) {
    const s = await arena(),
      runner = s.entities.get(s.systems.infected!.spawn('infected.runner', { x: 10, z: 8 }, { state: 'idle' }))!;
    if (blocked) s.systems.infected!.infectedNav.setBlocker(987655, { x: 11, z: 8, y: 0.7, halfX: 0.1, halfZ: 3, halfY: 0.7 }, true);
    s.systems.combat!.damage.apply({
      attackId: 1,
      actionId: 'weapon.shotgun',
      sourceId: 1,
      targetId: runner.id,
      origin: { x: 8, z: 8 },
      direction: { x: 1, z: 0 },
      base: 1000,
      multiplier: 1,
      type: 'bullet',
      knockback: 1.8,
      stagger: 0.5,
    });
    const positions = [10, runner.transform.x];
    // A wall contact splits the natural fall window (39 ticks) into the leg to the wall and the rebound leg.
    expect((runner.knockbackSlide?.ticks ?? 0) + (runner.knockbackSlide?.then?.ticks ?? 0)).toBe(38);
    for (let i = 0; i < 38; i++) {
      tick(s);
      positions.push(runner.transform.x);
    }
    expect(runner.knockbackSlide).toBeUndefined();
    expect(Math.max(...positions.slice(1).map((x, i) => x - positions[i]))).toBeLessThanOrEqual(0.15001);
    if (blocked) expect(runner.transform.x + runner.combat!.radius).toBeLessThanOrEqual(10.92);
    // PO 12-19 natural falls: the authored 1.8 m stays the travel floor; the seeded heading varies it by a few cm.
    else expect(runner.transform.x).toBeCloseTo(11.8, 1);
  }

  const p = await arena(),
    courier = p.entities.get(1)!,
    start = { ...courier.transform };
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    p.entities.get(
      p.systems.infected!.spawn(
        'infected.runner',
        { x: start.x + Math.cos(angle) * 1.1, z: start.z + Math.sin(angle) * 1.1 },
        { state: 'idle' },
      ),
    )!.combat!.staggerUntil = 600;
  }
  p.setInput({ move: { x: 1, z: 0 } });
  tick(p, 120);
  expect(courier.transform.x - start.x).toBeGreaterThan(1.5);
});

async function assertFriendlyColumn() {
  const w = await arena(),
    player = w.entities.get(1)!;
  // A one-person-wide passage has no spare side lane for a yield heuristic.
  // Hold voluntary follower orders to exercise contact even with a stalled group.
  vi.spyOn(w.systems.npcs!, 'update').mockImplementation(() => {});
  for (const z of [-0.51, 0.51]) {
    const wall = { x: 4, z, y: 0.7, halfX: 7, halfZ: 0.1, halfY: 1 };
    w.physics.addBlocker(wall);
    w.systems.infected!.nav.setBlocker(z < 0 ? 987660 : 987661, wall, true);
  }
  const column = Array.from({ length: 8 }, (_, slot) => {
    const e = w.entities.get(w.systems.npcs!.civilians.spawn('office', { x: 1 + slot * 0.74, z: 0 }))!;
    e.civilian!.survivor = { key: `packed-${slot}`, slot, leader: 1, mode: 'follow', cover: false, waitAt: 0, foundAt: 0 };
    if (slot === 1) {
      delete e.civilian!.survivor;
      e.civilian!.ally = allyState('firefighter');
    }
    if (slot === 2) {
      delete e.civilian!.survivor;
      w.systems.npcs!.escorts.attach(e);
      e.escort!.order = 'wait';
      e.escort!.state = 'wait';
    }
    w.solids.remember(e, 'test.packed-column');
    return e;
  });
  w.physics.update();
  w.solids.commit();
  const start = { ...player.transform };
  tick(w, 30);
  expect(
    Math.hypot(player.transform.x - start.x, player.transform.z - start.z),
    'friendly contact cannot displace a stationary courier',
  ).toBeLessThan(0.01);
  w.setInput({ move: { x: 1, z: 0 } });
  for (let frame = 0; frame < 120; frame++) {
    const before = column.map(e => ({ ...e.transform }));
    tick(w);
    column.forEach((e, i) =>
      expect(
        Math.hypot(e.transform.x - before[i].x, e.transform.z - before[i].z),
        'contact plus unchanged neighbour spacing stays continuous',
      ).toBeLessThanOrEqual(0.2),
    );
  }
  expect(player.transform.x - start.x, 'evacuees, allies and waiting escorts cannot seal a narrow lane').toBeGreaterThan(7);
  expect(Math.abs(player.transform.z)).toBeLessThan(0.07);
  // Ordinary panic civilians and turned followers retain their body contact.
  const panic = column[0];
  delete panic.civilian!.survivor;
  panic.civilian!.state = 'flee';
  expect(w.solids.clear(panic.transform, 0.35, 1)).toBe(false);
  const turned = column[4];
  turned.infection = {
    entityId: turned.id,
    progress: 0.5,
    phase: 'stagger',
    tier: 'average',
    startedTick: 0,
    endsTick: 180,
    biteSourceId: 1,
  };
  expect(w.solids.clear(turned.transform, 0.35, 1)).toBe(false);
  // A stationary follower can turn while soft contact overlaps the courier.
  // Its cached proof must lose that exemption immediately, between full audits.
  delete turned.infection;
  Object.assign(turned.transform, player.transform);
  w.solids.remember(turned, 'test.turning-contact');
  w.solids.commit();
  turned.infection = {
    entityId: turned.id,
    progress: 0.5,
    phase: 'stagger',
    tier: 'average',
    startedTick: 0,
    endsTick: 180,
    biteSourceId: 1,
  };
  w.tick++;
  w.solids.commit();
  expect(
    Math.hypot(turned.transform.x - player.transform.x, turned.transform.z - player.transform.z),
    'turning immediately restores hard body contact',
  ).toBeGreaterThanOrEqual(0.68);
  const companion = w.entities.get(w.systems.npcs!.companion.spawn())!;
  expect(w.solids.clear(companion.transform, 0.35, 1), 'a waiting companion is also soft contact').toBe(true);
}

test('corpses: a blast flight stops before a thin wall and lands with its identity; cover protects bodies; checkpoints restore mid-flight exactly', async () => {
  const w = await arena(27);
  w.systems.combat!.damage.god = true;
  const id = corpse(w, 2);
  w.systems.barricades!.spawn({ id: 'landing-wall', groupId: 'g', a: { x: 3, z: -2 }, b: { x: 3, z: 2 }, height: 2, initialHp: 1e6 });
  w.systems.explosions!.blast('explosion.propane', { x: 0, z: 0 }, { fires: false, damage: false });
  const e = w.entities.get(id)!;
  expect(e.corpseBlast).toBeDefined();
  for (let i = 0; i < 300; i++) w.update();
  expect(e.transform.x).toBeGreaterThan(2);
  expect(e.transform.x).toBeLessThanOrEqual(3 - 0.38);
  expect(e.transform.y).toBeCloseTo(0.7, 9);
  expect(w.entities.get(id)).toBe(e);

  const c = await arena(27);
  c.systems.combat!.damage.god = true;
  const covered = corpse(c, 4),
    edge = corpse(c, 5);
  c.systems.barricades!.spawn({ id: 'body-cover', groupId: 'g', a: { x: 3, z: -2 }, b: { x: 3, z: 2 }, height: 2, initialHp: 1e6 });
  c.systems.explosions!.blast('explosion.propane', { x: 0, z: 0 }, { fires: false, damage: false });
  expect(c.entities.get(covered)!.corpseBlast).toBeUndefined();
  expect(c.entities.get(edge)!.corpseBlast).toBeUndefined();

  const mission: MissionDef<SandboxMissionId> = {
    id: sandboxMissionId('corpse-flight'),
    briefing: 'Corpse flight',
    anchors: { spawn: { x: 0, z: 0, radius: 2 } },
    gates: {},
    items: [],
    states: ['never'],
    counters: [],
    checkpoints: ['C'],
    steps: [
      {
        id: 'wait',
        type: 'custom',
        text: 'Wait',
        anchor: 'spawn',
        start: { kind: 'start' },
        complete: { kind: 'state', key: 'never', equals: true },
        fail: [],
      },
    ],
    finish: ['wait'],
    onStart: [],
    onComplete: [],
  };
  const r = await arena(27);
  r.systems.combat!.damage.god = true;
  const m = r.loadMission(mission);
  m.begin();
  const body = corpse(r, 2);
  r.systems.explosions!.blast('explosion.propane', { x: 0, z: 0 }, { fires: false, damage: false });
  for (let i = 0; i < 12; i++) r.update();
  m.checkpoint('C');
  const airborne = { ...r.entities.get(body)!.transform };
  expect(airborne.y).toBeGreaterThan(0.7);
  for (let i = 0; i < 300; i++) r.update();
  const landed = { ...r.entities.get(body)!.transform };
  m.restore('C');
  expect(r.entities.get(body)!.transform).toEqual(airborne);
  for (let i = 0; i < 300; i++) r.update();
  expect(r.entities.get(body)!.transform).toEqual(landed);
  expect(r.entities.get(body)!.corpse).toBe(true);
});

async function assertCorgiRecovery() {
  const w = await arena();
  const dog = w.entities.get(w.systems.npcs!.companion.spawn())!;
  expect(w.solids.relocate(dog, { x: 10, y: 0.3, z: 10 }, 'test.corgi-before-hide', 0, false)).toBe(true);
  w.tick++;
  w.solids.commit();
  const old = { ...dog.transform };
  dog.companion!.state = 'hide';
  w.tick++;
  w.solids.commit();
  Object.assign(dog.transform, { x: 20, z: 10 });
  w.tick++;
  w.solids.commit();
  // Recovery in a crowded passage must never reuse the position the pet had
  // before its collision-free hidden travel. Ordinary local repair still runs.
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4,
      x = 20 + Math.cos(angle) * 1.3,
      z = 10 + Math.sin(angle) * 1.3;
    const id = w.systems.infected!.spawn('infected.alpha', { x, z }, { state: 'idle' }),
      e = w.entities.get(id)!;
    Object.assign(e.transform, { x, z });
    w.solids.remember(e, 'test.recovery-crowd');
  }
  const current = { ...dog.transform };
  dog.companion!.until = w.tick;
  w.systems.npcs!.companion.update();
  expect(dog.companion!.state).toBe('follow');
  w.tick++;
  w.solids.commit();
  expect(Math.hypot(dog.transform.x - current.x, dog.transform.z - current.z)).toBeLessThanOrEqual(4.01);
  expect(Math.hypot(dog.transform.x - old.x, dog.transform.z - old.z)).toBeGreaterThan(6);
  expect(w.solids.snapshot()).toMatchObject({ failures: 0 });
}

test('a swept move stops at every box in the body height band (bench seat, backrest, overhang) but still steps over a kerb', async () => {
  // The sweep ray once ran at body centre height only: a 0.66 m seat and a backrest from 1.14 m passed under/over it
  // while the contact band (and every overlap audit) counted them, so a swept move could end inside a bench.
  const boxes = {
    seat: { y: 0.335, halfY: 0.33 },
    backrest: { y: 1.355, halfY: 0.215 },
    wall: { y: 1, halfY: 1 },
    // An awning/overhead box whose bottom (1.2 m) reaches into the band; one whose bottom (1.4 m) is above it.
    overhang: { y: 2.1, halfY: 0.9 },
    'above-band': { y: 2.2, halfY: 0.8 },
    kerb: { y: 0.05, halfY: 0.05 },
    rotated: { y: 0.335, halfY: 0.33, yaw: Math.PI / 4 },
  };
  for (const [name, band] of Object.entries(boxes)) {
    const w = await arena(),
      c = w.entities.get(1)!;
    expect(w.solids.relocate(c, { x: 10, z: 0, y: 0.705 }, 'test.before-bench', 0, false)).toBe(true);
    w.solids.setBarrier(`test.${name}`, { x: 11.5, z: 0, ...band, halfX: 0.25, halfZ: 1 });
    const radius = c.combat!.radius,
      moved = w.solids.sweep(c, { x: 1, z: 0 }, 3, radius, false, false);
    if (name === 'kerb' || name === 'above-band') {
      expect(moved, name).toBe(3);
      continue;
    }
    // A rotated box presents a corner, so it stops the body further out than its unrotated face would.
    if (name !== 'rotated') expect(moved, name).toBeGreaterThan(1.5 - 0.25 - radius - 0.05);
    expect(moved, name).toBeLessThan(1.5 - 0.25 - radius);
    const end = { ...c.transform, x: c.transform.x + moved };
    expect(w.solids.clear(end, radius, c.id, false, 1e-8), name).toBe(true);
    expect(w.solids.sweep(c, { x: -1, z: 0 }, 3, radius, false, false), `${name}: away`).toBe(3);
  }
  // A parked vehicle hull stops the sweep the same way, and the body can always walk away from it.
  const v = await arena(),
    courier = v.entities.get(1)!;
  expect(v.solids.relocate(courier, { x: 10, z: 0, y: 0.705 }, 'test.before-car', 0, false)).toBe(true);
  v.systems.vehicles!.spawn('vehicle.sedan', { x: 13.5, z: 0 });
  v.update();
  const toCar = v.solids.sweep(courier, { x: 1, z: 0 }, 3, courier.combat!.radius, false, false);
  expect(toCar).toBeLessThan(3);
  expect(
    v.solids.clear({ ...courier.transform, x: courier.transform.x + toCar }, courier.combat!.radius, courier.id, false, 1e-8),
  ).toBe(true);
  expect(v.solids.sweep(courier, { x: -1, z: 0 }, 2, courier.combat!.radius, false, false)).toBe(2);
});

test('a body pressed into or standing inside a box can always sweep out of it, never deeper', async () => {
  // Review P2 (g-sweep-height): the early exit fired only for depth <= 1 mm, so a body pressed deeper into a box (the L4
  // hand-over pose 0.04-0.05 m into a parked hull) started inside the padded box and every sweep returned 0, even away.
  for (const [name, x, halfX] of [
    ['pressed 0.04 m', 0.35 + 0.25 - 0.04, 0.25],
    ['centre inside', 0.1, 0.3],
  ] as const) {
    const w = await arena(),
      c = w.entities.get(1)!;
    expect(w.solids.relocate(c, { x: 10, z: 0, y: 0.705 }, 'test.pressed', 0, false)).toBe(true);
    const radius = c.combat!.radius;
    w.solids.setBarrier('test.bench', { x: 10 + x, z: 0, y: 0.335, halfY: 0.33, halfX, halfZ: 1 });
    expect(w.solids.clear(c.transform, radius, c.id, false, 1e-8), name).toBe(false);
    expect(w.solids.sweep(c, { x: 1, z: 0 }, 1, radius, false, false), `${name}: deeper`).toBe(0);
    expect(w.solids.sweep(c, { x: -1, z: 0 }, 2, radius, false, false), `${name}: away`).toBe(2);
    expect(w.solids.sweep(c, { x: -0.6, z: 0.8 }, 2, radius, false, false), `${name}: away at an angle`).toBe(2);
    expect(w.solids.sweep(c, { x: 0.6, z: 0.8 }, 1, radius, false, false), `${name}: in at an angle`).toBe(0);
  }
});
