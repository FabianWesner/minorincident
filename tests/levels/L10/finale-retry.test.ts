import { expect, test } from 'vitest';
import { emptyInput } from '../../../src/core/InputFrame';
import { l10EncountersOf, l10PursuitOf } from '../../../src/levels/L10/services';
import { decodeSave } from '../../../src/sim/progression/Save';
import { readFixture } from '../../../tools/qa/fixture-io';
import { followFrustum } from '../../../tools/qa/acceptance/frustum';
import { loadLevel } from '../../../tools/sim-runner/load';
import type { SimWorld } from '../../../src/sim/root/SimWorld';

const livingOrdinary = (world: SimWorld): number =>
  [...world.entities.iterate()].filter(
    e => e.infected && !e.corpse && !e.infected.pursuit && (e.health.current > 0 || (e.infected.recoverAt ?? -1) >= 0),
  ).length;

function tick(world: SimWorld, n: number, interact = false): void {
  for (let i = 0; i < n; i++) {
    const frame = emptyInput();
    frame.interact = interact && i % 2 === 0;
    followFrustum(world, 1);
    world.applyInput(frame, 'keyboard');
    world.update();
  }
}

async function finaleWorld(): Promise<{ world: SimWorld; consoleAt: { x: number; z: number } }> {
  const fixture = readFixture('tests/fixtures/saves/qa/l10-dispersal-console.json.gz');
  const decoded = decodeSave(JSON.stringify(fixture.campaign));
  if (decoded.status !== 'ok') throw new Error('fixture decode');
  const world = await loadLevel('L10', 1, decoded.save);
  const mission = world.systems.missions!;
  mission.loadResume(decoded.save.levelResume!);
  const consoleAt = mission.def.anchors['cure-console'];
  const player = world.entities.get(1)!;
  Object.assign(player.transform, { x: consoleAt.x + 1.2, z: consoleAt.z });
  world.physics.playerBody!.setTranslation({ x: consoleAt.x + 1.2, y: player.transform.y, z: consoleAt.z }, true);
  tick(world, 120, true);
  expect(mission.state.states['charge-active']).toBe(true);
  return { world, consoleAt };
}

function dieAndWait(world: SimWorld): void {
  world.systems.player!.damage(1e6, world.tick, true);
  for (let i = 0; i < 1200 && world.entities.get(1)!.survivor!.diedAt !== null; i++) {
    tick(world, 1);
    world.entities.get(1)!.health.current = world.entities.get(1)!.health.max;
  }
  expect(world.entities.get(1)!.survivor!.diedAt).toBeNull();
}

test('L10 finale Mega Alpha has 30% more health than its shared regular Alpha tuning', async () => {
  const world = await loadLevel('L10', 1);
  try {
    const id = l10PursuitOf(world)!.introduce({ x: 580, z: -12.5 });
    const mega = world.entities.get(id)!,
      alpha = world.entities.get(
        world.systems.infected!.spawn('infected.alpha', { x: 580, z: -12.5 }, { encounterRegion: 'industrial-area' }),
      )!;
    expect(mega.health.max).toBe(3900);
    expect(mega.health.current).toBe(3900);
    expect(alpha.health.max).toBe(300);
    expect(alpha.health.max).not.toBe(mega.health.max);
  } finally {
    world.dispose();
  }
}, 30_000);

test('L10 finale retry restores the Mega and re-admits the finale infected instead of an empty arena', async () => {
  const { world } = await finaleWorld();
  try {
    world.debug.god = true;
    tick(world, 600);
    world.debug.god = false;
    dieAndWait(world);
    const hold = world.respawnRing!;
    while (world.tick < hold.until) {
      world.entities.get(1)!.health.current = world.entities.get(1)!.health.max;
      tick(world, 1);
    }
    tick(world, 180);
    expect(l10PursuitOf(world)!.alive()).toBe(true);
    expect(l10PursuitOf(world)!.entity()).toBeDefined();
    expect(livingOrdinary(world)).toBeGreaterThan(0);
    const state = l10EncountersOf(world)!.state;
    expect(Object.entries(state.spawned).some(([key, id]) => key.startsWith('dispersal-trickle:') && (world.entities.get(id)?.health.current ?? 0) > 0)).toBe(true);
    for (const [key, id] of Object.entries(state.spawned))
      if ((key.startsWith('dispersal-assault:') || key.startsWith('dispersal-trickle:')) && id !== -1)
        expect(world.entities.get(id), `restored ${key} references a live record`).toBeDefined();
  } finally {
    world.dispose();
  }
}, 60_000);

test('L10 release-ready retry keeps the killed Mega and still sends the light finale trickle', async () => {
  const { world } = await finaleWorld();
  try {
    world.debug.god = true;
    tick(world, 600);
    const mission = world.systems.missions!,
      mega = l10PursuitOf(world)!.entity()!;
    for (let i = 0; i < 40 && mega.health.current > 0; i++)
      world.systems.combat!.damage.apply({
        attackId: 9000 + i,
        actionId: 'weapon.rocket-launcher',
        sourceId: 1,
        targetId: mega.id,
        origin: world.entities.get(1)!.transform,
        direction: { x: 1, z: 0 },
        base: 180,
        multiplier: 1,
        radius: 5,
        type: 'explosive',
        direct: true,
        knockback: 0,
        stagger: 0,
      });
    tick(world, 30);
    expect(mission.state.states['mega-dead']).toBe(true);
    mission.state.counters['charge-ticks'] = 3600;
    tick(world, 2);
    expect(mission.state.steps.release.status).toBe('active');
    world.debug.god = false;
    dieAndWait(world);
    expect(l10PursuitOf(world)!.alive()).toBe(false);
    const hold = world.respawnRing!;
    while (world.tick < hold.until) {
      world.entities.get(1)!.health.current = world.entities.get(1)!.health.max;
      tick(world, 1);
    }
    tick(world, 120);
    expect(livingOrdinary(world)).toBeGreaterThan(0);
    expect(
      Object.entries(l10EncountersOf(world)!.state.spawned).some(
        ([key, id]) => key.startsWith('dispersal-trickle:') && (world.entities.get(id)?.health.current ?? 0) > 0,
      ),
    ).toBe(true);
  } finally {
    world.dispose();
  }
}, 60_000);
