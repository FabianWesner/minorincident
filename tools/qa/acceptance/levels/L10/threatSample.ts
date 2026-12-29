/** Projects the level's Mega pursuit state into the shared browser samples. */
import { l10PursuitOf } from '../../../../../src/levels/L10/services';
import type { ThreatSample } from '../../../../playtest/threat-observer-policy';
export const threatSample: ThreatSample = ({ w }) => {
  const pursuit = l10PursuitOf(w);
  return pursuit ? { mega: structuredClone({ ...pursuit.state, entity: pursuit.entity()?.transform }) } : { mega: null };
};
