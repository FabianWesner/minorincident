/** Projects the level's rendered threat and objective evidence into shared browser samples. */
import type { ThreatSample } from '../../../../playtest/threat-observer-policy';
export const threatSample: ThreatSample = ({ g, w, m }) => {
  return {
    worldMarkerVisible: w.scenario === 'L8' && !m.state.states.breached ? (g.view.diagnostics().snapshot().missionMarker?.visible ?? false) : undefined,
  };
};
