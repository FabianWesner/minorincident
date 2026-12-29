/** Owns the native wave clocks and admission identities for this level. */
import type { LevelWaveHook } from '../../../threat/waveHooks';
export const waveHooks: LevelWaveHook = {
  bind({ world, wave }) {
    world.events.on('l2.doorsOpen', e => {
      if (e.type === 'l2.doorsOpen') wave('market-ambush', e.tick, 'l2.doorsOpen');
    });
  },
  afterTick({ world: w, wave: ensureWave, add }) {
    const state = w.systems.missions!.state;
    const rescue = state.l2;
    if (rescue?.doorsOpenAt) {
      const wave = ensureWave('market-ambush', rescue.doorsOpenAt, 'l2.doorsOpen', rescue.ambush.length);
      for (const [i, q] of rescue.ambush.entries()) add(wave, q.id, String(i));
    }
  },
};

import type { WavePolicy } from '../../../threat/waveHooks';
export const wavePolicy: WavePolicy = { hooks: waveHooks, shared: true, acceptance: [{ prefix: 'market-ambush', exact: true }] };
