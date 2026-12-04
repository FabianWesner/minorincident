import { l10PursuitOf } from '../../../../../src/levels/L10/services';
import type { ThreatSample } from '../../../../playtest/threat-observer-policy';

export const threatSample: ThreatSample = ({ w }) => {
  const pursuit = l10PursuitOf(w);
  return {
    mega: pursuit ? structuredClone({ ...pursuit.state, entity: pursuit.entity()?.transform }) : null,
  };
};
