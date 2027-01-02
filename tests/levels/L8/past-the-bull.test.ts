/**
 * The dead elephant in his yard (2027-01-02). Seed 2: his rump against the lorry, and she in the corner between them; the bot took
 * him for a circle and stood there for the rest of the level. Seed 8: dead between the north wall and the log barrier he shut her
 * in, and seven of eight directions did not move her. She gets on in both places.
 */
import { expect, test } from 'vitest';
import { LevelEightBot } from '../../../src/debug/bot/levels/L8/bot';
import { bullRise } from '../../../src/levels/L8/views/bullCrossing';
import { l8Of } from '../../../src/levels/L8/access';
import { missionControls } from '../../../src/sim/missions/controls';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { loadLevel } from '../../../tools/sim-runner/load';

/** The last fight is won, the bull lies at `at`, and she stands at `her`. */
async function yard(at: { x: number; z: number; yaw: number }, her: { x: number; z: number }): Promise<SimWorld> {
  const world = await loadLevel('L8', 1),
    mission = world.systems.missions!,
    zoo = l8Of(mission)!;
  mission.begin();
  zoo.advance();
  // The opening hold is over, the group is sealed in and on its way out.
  Object.assign(zoo.state, { sealedAt: 1, breachedAt: -2000 });
  mission.state.steps.sanctuary.status = 'completed';
  mission.state.steps.escape.status = 'active';
  for (const arena of zoo.state.arenas) arena.phase = 3;
  missionControls(world).teleport(1, { x: 104, z: 50 });
  world.update();
  const bull = world.entities.get(world.systems.infected!.spawn('infected.elephant', at, { state: 'idle' }))!;
  zoo.state.arenas.find(a => a.id === 'elephant')!.ids = [bull.id];
  bull.health.current = 0;
  for (let tick = 0; tick < 60; tick++) world.update();
  Object.assign(bull.transform, at);
  world.spatial.set(bull.id, at.x, at.z);
  Object.assign(world.entities.get(1)!.transform, her);
  return world;
}

test('the bot gets round him where he lies against the lorry', async () => {
  const world = await yard({ x: 102.36, z: 59.68, yaw: 1.86 }, { x: 101.5, z: 56.82 });
  try {
    const bot = new LevelEightBot(world),
      her = world.entities.get(1)!;
    for (let tick = 0; tick < 15 * 60 && her.transform.z < 66; tick++) {
      world.applyInput(bot.sample(), 'keyboard');
      world.update();
      her.health.current = 100;
    }
    expect(her.transform.z, 'north of the yard').toBeGreaterThan(66);
  } finally {
    world.dispose();
  }
}, 120_000);

test('shut in between him, the wall and the barrier, she pushes on towards the gate and gets across him', async () => {
  const world = await yard({ x: 104.4, z: 64.3, yaw: -1.27 }, { x: 106.6, z: 66.3 });
  try {
    const her = world.entities.get(1)!;
    let highest = 0;
    for (let tick = 0; tick < 4 * 60; tick++) {
      world.setInput({ move: { x: -1, z: 0 } });
      world.update();
      const rise = bullRise(world);
      if (tick < 45) expect(rise).toBe(0);
      highest = Math.max(highest, rise);
      her.health.current = 100;
    }
    expect(highest).toBeGreaterThan(1);
    expect(bullRise(world)).toBe(0);
    expect(her.transform.x).toBeLessThan(101);
  } finally {
    world.dispose();
  }
}, 120_000);

test('where there is a way round him nobody walks through him', async () => {
  const world = await yard({ x: 94, z: 56, yaw: 0 }, { x: 94, z: 53 });
  try {
    const her = world.entities.get(1)!;
    let nearest = Infinity;
    for (let tick = 0; tick < 4 * 60; tick++) {
      world.setInput({ move: { x: 0, z: 1 } });
      world.update();
      her.health.current = 100;
      const { x, z } = her.transform;
      expect(bullRise(world)).toBe(0);
      nearest = Math.min(nearest, Math.hypot(Math.max(0, Math.abs(x - 94) - 1.5), z - 56));
    }
    expect(nearest).toBeGreaterThan(1.3);
  } finally {
    world.dispose();
  }
}, 120_000);
