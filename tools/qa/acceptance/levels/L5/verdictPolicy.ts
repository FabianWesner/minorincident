import { meanRows } from './meanRows';
import { lookTarget } from './targets';
/** Owns this level's threat verdict evidence and exceptions. */
import { ordinaryVerdict, type VerdictPolicy } from '../verdictPolicy';
export const verdictPolicy: VerdictPolicy = {
  ...ordinaryVerdict,
  meanRows,
  multiSeedPace: true,
  paceRunCount: 10,
  multiSeedRate: true,
  skilledFloor: { key: lookTarget.window, rate: lookTarget.perMinute },

};
