/** Registry for level-owned threat-wave events and admissions. */
import type { RunnerLevel } from '../../../sim-runner/levels';
import type { LevelWaveHook } from '../../threat/waveHooks';
import { l4WaveHooks } from './L4/waves';
import { l6WaveHooks } from './L6/waves';
import { l8WaveHooks } from './L8/waves';
import { l10WaveHooks } from './L10/waves';

export const levelWaveHooks: Partial<Record<RunnerLevel, LevelWaveHook>> = {
  L4: l4WaveHooks,
  L6: l6WaveHooks,
  L8: l8WaveHooks,
  L10: l10WaveHooks,
};
