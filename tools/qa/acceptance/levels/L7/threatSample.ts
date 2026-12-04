import { l7EncountersOf } from '../../../../../src/levels/L7/services';
import type { ThreatSample } from '../../../../playtest/threat-observer-policy';

export const threatSample: ThreatSample = ({ w }) => {
  const encounters = l7EncountersOf(w);
  return {
    followerAlarm: encounters?.state.alarm,
    group: encounters?.corridorGroup?.(),
  };
};
