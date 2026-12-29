/** Owns the native wave clocks and admission identities for this level. */
import type { LevelWaveHook } from '../../../threat/waveHooks';
export const waveHooks: LevelWaveHook = {
  afterTick({ world: w, wave: ensureWave, add }) {
    const state = w.systems.missions!.state,
      t = w.tick;
    const station = state.l3;
    if (station)
      for (const group of new Set(station.waves.map(q => q.wave))) {
        const entries = station.waves.filter(q => q.wave === group),
          start = Math.min(...entries.map(q => q.at));
        if (t < start || (station.phase !== 'attack' && !entries.some(q => q.id))) continue;
        const wave = ensureWave(`station-${group}`, start, 'L3 scheduled wave.at (before admission)', entries.length);
        wave.scheduledUntil = Math.max(...entries.map(q => q.at));
        for (const [i, q] of entries.entries()) add(wave, q.id, String(i));
      }
  },
};

import type { WavePolicy } from '../../../threat/waveHooks';
export const wavePolicy: WavePolicy = { hooks: waveHooks, shared: true, acceptance: [{ prefix: 'station-', exact: false }] };
