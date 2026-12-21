/**
 * PO 2026-12-21: after the siren, infected pick the nearest threatening human they sense; a live soldier nearby (or firing)
 * counts like the courier, and an infected already fighting a soldier keeps his melee target.
 */
import { expect, test } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { l4Of } from '../../../src/levels/L4/access';
import { l4 } from '../../../src/levels/L4/data';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../src/sim/world/types';

const spot = { x: 60, z: 43 };

async function setup(): Promise<{ world: SimWorld; war: NonNullable<ReturnType<typeof l4Of>>; soldier: EntitySnapshot }> {
  const { world, mission } = await loadMission('L4', 1);
  mission.loadCheckpoint('turn');
  const war = l4Of(mission)!,
    ai = world.systems.infected!;
  for (const e of [...ai.active]) ai.release(e);
  // Freeze the war controller during this perception unit scene; the siren flag enables L4's threat senses.
  war.s.phase = 'plaza';
  war.s.arrivedAt = 0;
  war.s.gunAt = 0;
  war.s.turnAt = 0;
  war.s.sirenAt = world.tick;
  const soldier = world.entities.get(
    war.s.soldierIds.find(id => id !== war.s.qmId && war.human(world.entities.get(id)))!,
  )!;
  Object.assign(soldier.transform, { x: spot.x + 3, z: spot.z, y: 0.7 });
  Object.assign(soldier.civilian!, {
    ally: { ...soldier.civilian!.ally!, post: { x: spot.x + 3, z: spot.z }, hold: true, engaged: true, run: null },
    schedule: [{ activity: 'look', anchor: 'l4/post', target: { x: spot.x + 3, z: spot.z }, facing: { x: spot.x + 4, z: spot.z }, ticks: 60 * 60 * 6 }],
    scheduleStep: 0,
    activityUntil: 0,
  });
  soldier.health.current = soldier.health.max = 400;
  // Hold the ally AI still for the perception scene (shooting would flinch the test infected before it strikes).
  soldier.civilian!.knockedUntil = world.tick + 1_000_000_000;
  const player = world.entities.get(1)!;
  Object.assign(player.transform, { x: spot.x + 12, z: spot.z, y: 0.7 });
  world.physics.playerBody!.setTranslation(player.transform, true);
  return { world, war, soldier };
}

test('L4 after the siren: a soldier in range draws an infected over a farther courier, even out of its sight cone', async () => {
  const { world, soldier } = await setup();
  try {
    const ai = world.systems.infected!;
    const id = ai.spawn('infected.runner', { x: spot.x, z: spot.z }, { state: 'idle', yaw: Math.PI }),
      infected = world.entities.get(id)!;
    infected.health.current = infected.health.max = 10_000;
    expect(infected.infected!.human, 'runner uses the shared human brain').toBeDefined();
    for (let t = 0; t < 90 && infected.infected!.human!.targetId !== soldier.id; t++) world.update();
    expect(infected.infected!.human!.targetId, 'nearest sensed soldier becomes the target').toBe(soldier.id);
    expect(infected.infected!.human!.mode).toBe('chase');
    // The courier stands farther and out of the chase choice; the soldier is the threat the infected picked.
    expect(Math.hypot(world.entities.get(1)!.transform.x - spot.x, world.entities.get(1)!.transform.z - spot.z)).toBeGreaterThan(
      Math.hypot(soldier.transform.x - spot.x, soldier.transform.z - spot.z),
    );
    expect(l4.opening.threat.shotM).toBeGreaterThanOrEqual(l4.opening.threat.nearM);
  } finally {
    world.dispose();
  }
}, 120_000);

test('L4 after the siren: an infected in melee with a soldier keeps fighting him when the courier is closer', async () => {
  const { world, soldier } = await setup();
  try {
    const ai = world.systems.infected!,
      player = world.entities.get(1)!;
    const id = ai.spawn('infected.runner', { x: spot.x, z: spot.z }, { state: 'chase' }),
      infected = world.entities.get(id)!,
      brain = infected.infected!.human!;
    infected.health.current = infected.health.max = 10_000;
    const bites: number[] = [],
      playerHits: number[] = [];
    world.events.on('outbreak.bite', e => {
      if (e.type === 'outbreak.bite' && e.sourceId === id) bites.push(e.targetId);
    });
    world.events.on('player.damaged', e => {
      if (e.type === 'player.damaged') playerHits.push(e.amount);
    });
    for (let t = 0; t < 240 && brain.mode !== 'bite'; t++) world.update();
    expect(brain.mode, 'infected locks onto the soldier in melee').toBe('bite');
    expect(brain.biteTargetId).toBe(soldier.id);
    // The courier steps right beside the infected while the melee hold is committed.
    Object.assign(player.transform, { x: spot.x - 0.6, z: spot.z, y: 0.7 });
    world.physics.playerBody!.setTranslation(player.transform, true);
    expect(world.systems.infected!.hearing.humans.get(1), 'courier is a valid nearby target').toBeDefined();
    for (let t = 0; t < 120 && !bites.length; t++) world.update();
    expect(bites, 'the committed melee bite lands on the soldier').toContain(soldier.id);
    expect(bites).not.toContain(1);
    expect(playerHits).toEqual([]);
  } finally {
    world.dispose();
  }
}, 120_000);
