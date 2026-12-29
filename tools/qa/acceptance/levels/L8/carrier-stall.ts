import { loadLevel } from '../../../../sim-runner/load';
import { followFrustum } from '../../frustum';
import { LevelEightBot } from '../../../../../src/debug/bot/levels/L8/bot';
import { startCampaign } from '../../../../../src/sim/progression/Campaign';
import { l8Of } from '../../../../../src/levels/L8/access';
for (const seed of [1, 2, 3]) {
  const world = await loadLevel('L8', seed, startCampaign('L8', seed));
  const bot = new LevelEightBot(world, 'complete');
  const zoo = l8Of(world.systems.missions!)!;
  let tracked = 0,
    movedAt = 0,
    longest = 0,
    at = { x: 0, z: 0 };
  for (let i = 0; i < 400 * 60 && !bot.finished; i++) {
    followFrustum(world);
    world.applyInput(bot.sample(), 'keyboard');
    world.update();
    const arena = zoo.state.arenas.find(a => a.id === 'zebra')!;
    const carrier = world.entities.get(arena.carrier);
    if (carrier) {
      if (tracked !== carrier.id || Math.hypot(carrier.transform.x - at.x, carrier.transform.z - at.z) > 0.1) {
        if (tracked) longest = Math.max(longest, world.tick - movedAt);
        tracked = carrier.id;
        movedAt = world.tick;
        at = { x: carrier.transform.x, z: carrier.transform.z };
      }
      if (world.tick % 60 === 0)
        console.log('CARRIER', seed, world.tick, carrier.id, carrier.transform.x, carrier.transform.z, carrier.infected?.state);
    }
    if (arena.phase >= 2) {
      console.log('CARRIER_RESULT', seed, world.tick, arena.phase, longest / 60);
      break;
    }
  }
  await world.dispose();
}
