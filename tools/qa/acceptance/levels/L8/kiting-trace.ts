/** Native kiting audit with read-only attack/contact trace. */
import { runLevel } from '../../../../sim-runner/levels';
import { startCampaign } from '../../../../../src/sim/progression/Campaign';
import { installKitingPolicy, finishKitingReceipt, type KitingReceipt } from '../../../threat/kiting';
import { LevelRunStopped } from '../../../../sim-runner/load';
const seed = Number(process.argv[2] ?? 1);
const receipt: KitingReceipt = { kitingSeconds: 0, attacks: 0, attacksPerMinute: 0, samples: 0 };
let complete = () => false;
try {
  await runLevel('L8', 'complete', seed, 1200, 'auto', startCampaign('L8', seed), undefined, 0, {
    beforeBegin(world) {
      complete = installKitingPolicy(world, receipt, 'L8');
      world.events.on('telegraph', event => {
        if (receipt.diagnostics?.startTick) console.log('TELEGRAPH', JSON.stringify(event));
      });
      world.events.on('infected.attack', event => {
        if (receipt.diagnostics?.startTick) console.log('HIT', JSON.stringify(event));
      });
      world.events.on('sim.tick', () => {
        if (!receipt.diagnostics?.startTick || world.tick % 6) return;
        const player = world.entities.get(1)!;
        console.log(JSON.stringify({ tick: world.tick, player: player.transform, velocity: player.survivor?.velocity,
          infected: world.systems.infected!.active.filter(e => Math.hypot(e.transform.x-player.transform.x,e.transform.z-player.transform.z) < 35)
            .map(e => ({ id: e.id, at: e.transform, hp: e.health.current, brain: e.infected, motion: e.motion })) }));
      });
    },
    stopWhen: () => complete(),
    beforeDispose() { console.log('KITING', JSON.stringify(finishKitingReceipt(receipt))); },
  });
} catch (error) {
  if (!(error instanceof LevelRunStopped)) throw error;
}
