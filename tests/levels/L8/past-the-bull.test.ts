/**
 * The dead elephant of seed 2 (2027-01-02): his rump against the lorry in his yard, and she in the corner between them. She gets
 * out of it and to the APC; the yard is never closed by him, because every gap of it is wider than he is long.
 */
import { expect, test } from 'vitest';
import { LevelEightBot } from '../../../src/debug/bot/levels/L8/bot';
import { l8Of } from '../../../src/levels/L8/access';
import { missionControls } from '../../../src/sim/missions/controls';
import { loadLevel } from '../../../tools/sim-runner/load';

test('she gets round the dead elephant that lies against the lorry', async () => {
  const world = await loadLevel('L8', 1);
  try {
    const zoo = l8Of(world.systems.missions!)!;
    world.systems.missions!.begin();
    zoo.advance();
    // The opening hold is over, the group is sealed in and on its way out.
    Object.assign(zoo.state, { sealedAt: 1, breachedAt: -2000 });
    const { steps } = world.systems.missions!.state;
    steps.sanctuary.status = 'completed';
    steps.escape.status = 'active';
    for (const arena of zoo.state.arenas) arena.phase = 3;
    const her = world.entities.get(1)!.transform;
    missionControls(world).teleport(1, { x: 104, z: 50 });
    world.update();
    const at = { x: 102.36, z: 59.68 },
      bull = world.entities.get(world.systems.infected!.spawn('infected.elephant', at, { state: 'idle' }))!;
    zoo.state.arenas.find(a => a.id === 'elephant')!.ids = [bull.id];
    bull.health.current = 0;
    for (let tick = 0; tick < 60; tick++) world.update();
    Object.assign(bull.transform, at, { yaw: 1.86 });
    world.spatial.set(bull.id, at.x, at.z);
    Object.assign(her, { x: 101.5, z: 56.82 });
    const bot = new LevelEightBot(world);
    for (let tick = 0; tick < 15 * 60 && her.z < 66; tick++) {
      world.applyInput(bot.sample(), 'keyboard');
      world.update();
      world.entities.get(1)!.health.current = 100;
    }
    expect(her.z, 'north of the yard').toBeGreaterThan(66);
  } finally {
    world.dispose();
  }
}, 120_000);
