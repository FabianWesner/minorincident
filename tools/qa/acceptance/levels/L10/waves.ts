import { l10EncountersOf } from '../../../../../src/levels/L10/services';
import type { LevelWaveHook, WaveHookContext } from '../../../threat/waveHooks';

/** L10 wave hooks start the dispersal cohort on the authored charge announcement. */
export const l10WaveHooks: LevelWaveHook = {
  afterTick({ world, identity, wave, findWave, add }: WaveHookContext): void {
    const state = world.systems.missions!.state;
    if (!state.states['charge-active']) return;
    const opening = !findWave('dispersal-assault');
    const cohort = wave('dispersal-assault', world.tick, 'L10 charge-active (not first spawn)');
    if (opening) {
      const player = world.entities.get(1)!;
      for (const e of world.systems.infected!.active)
        if (
          e.health.current > 0 &&
          !e.hidden &&
          !e.infected?.hidden &&
          !e.pendingAdmission &&
          !e.infected?.pursuit &&
          Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) <= 30
        )
          add(cohort, e.id, `opening/${identity(e)}`);
    }
    for (const [key, id] of Object.entries(l10EncountersOf(world)!.state.spawned))
      if (key.startsWith('dispersal-assault:')) add(cohort, id, key);
  },
};

import type { WavePolicy } from '../../../threat/waveHooks';
export const wavePolicy: WavePolicy = { hooks: l10WaveHooks, shared: false, acceptance: [{ prefix: 'dispersal-assault', exact: true }] };
