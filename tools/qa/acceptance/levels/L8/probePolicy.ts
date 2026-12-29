/** Owns this level's stationary acceptance observation and optional census setup. */
import type { ProbePolicy } from '../probePolicy';
import { stationaryInputs } from '../stationary';
import { l8Of } from '../../../../../src/levels/L8/access';
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import type { NativeReceipt, Tier } from '../../../accept/probe';

export const probePolicy: ProbePolicy = {
  async enrich() {},
  stationarySeconds: 180,
  passiveHoldSeconds: undefined,
  stationary(world) {
    stationaryInputs(world, () => !!l8Of(world.systems.missions!)?.state.breachedAt);
  },
  prepare(world, policy, tier) {
    if (process.env.L8_NATIVE_PROGRESS) logL8Progress(world, policy, tier);
  },
  observe() {
    return () => {};
  },
};
/** Opt-in L8 progress log (L8_NATIVE_PROGRESS=1) every 30 s of level clock. */
function logL8Progress(world: SimWorld, policy: NativeReceipt['policy'], tier: Tier): void {
  world.events.on('sim.tick', () => {
    if (world.tick % 1800 === 0)
      console.log(
        JSON.stringify({
          nativeProgress: policy,
          tier,
          tick: world.tick,
          at: world.entities.get(1)!.transform,
          hp: world.entities.get(1)!.health.current,
          arenas: l8Of(world.systems.missions!)!.state.arenas.map(a => ({
            id: a.id,
            phase: a.phase,
            turned: a.ids.filter(id => !!world.entities.get(id)?.infected).length,
            living: a.ids.filter(id => (world.entities.get(id)?.health.current ?? 0) > 0).length,
          })),
        }),
      );
  });
}
