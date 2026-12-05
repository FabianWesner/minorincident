import { bridgeWindow } from './targets';
/** Owns this level's threat verdict evidence and exceptions. */
import { ordinaryVerdict, type VerdictPolicy } from '../verdictPolicy';
export const verdictPolicy: VerdictPolicy = {
  ...ordinaryVerdict,
  skilledFloor: { key: bridgeWindow.window, rate: bridgeWindow.perMinute },
};
