/** Read-only native trace for G-13/G-22: node --import tsx/esm this-file [seed]. */
import { runLevel } from '../../../../sim-runner/levels';
import { startCampaign } from '../../../../../src/sim/progression/Campaign';
import { l8Of } from '../../../../../src/levels/L8/access';
import { SimObserver } from '../../../accept/observer';
const seed = Number(process.argv[2] ?? 1);
let observer: SimObserver;
await runLevel('L8', 'complete', seed, 1200, 'auto', startCampaign('L8', seed), undefined, 0, {
  beforeBegin(world) {
    observer = new SimObserver(world, 'L8', { acceptance: false, paths: false, followersOnly: true });
    world.events.on('sim.tick', () => {
      if (world.tick % 30) return;
      const player = world.entities.get(1)!;
      const zoo = l8Of(world.systems.missions!);
      if (!zoo?.breached) return;
      const followers = zoo.followers();
      console.log(JSON.stringify({
        tick: world.tick,
        player: player.transform,
        velocity: player.survivor?.velocity,
        followers: followers.map(e => ({
          id: e.id,
          at: e.transform,
          speed: e.motion?.speed,
          slot: e.civilian?.survivor?.slot,
          mode: e.civilian?.survivor?.mode,
          locomotion: e.locomotion,
          path: e.civilian?.path.length,
          gap: Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z),
        })),
      }));
    });
  },
  beforeDispose() {
    console.log('PACE', JSON.stringify(observer.finishThreat().phases));
  },
});
