/** Projects the level's follower alarm and corridor group into the shared browser samples. */
import { l7EncountersOf } from '../../../../../src/levels/L7/services';
import type { ThreatSample } from '../../../../playtest/threat-observer-policy';
export const threatSample: ThreatSample = ({ w }) => {
  if (w.scenario !== 'L7') return {};
  const encounters = l7EncountersOf(w);
  return { followerAlarm: encounters?.state.alarm, group: encounters?.corridorGroup() };
};
