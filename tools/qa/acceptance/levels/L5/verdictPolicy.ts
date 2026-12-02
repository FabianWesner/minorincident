import { lookTarget } from './targets';
/** Owns this level's threat verdict evidence and exceptions. */
import { ordinaryVerdict, type VerdictPolicy } from '../verdictPolicy';
export const verdictPolicy: VerdictPolicy = {
  ...ordinaryVerdict,
  multiSeedPace: true,
  skilledFloor: { key: lookTarget.window, rate: lookTarget.perMinute },
};
