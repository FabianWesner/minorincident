/** Owns the level's route choices and physical pickup/interaction policy. */
import { ordinaryNavigationPolicy, type NavigationPolicy } from '../../../../playtest/navigation-policy';
import { groupCue, groupTarget, collectPickup } from './playtest';
export const navigationPolicy: NavigationPolicy = {
  ...ordinaryNavigationPolicy,
  decide(eyes, visibleOnly) {
    return { ...ordinaryNavigationPolicy.decide(eyes, visibleOnly), groupTarget: groupCue(eyes) ?? groupTarget(eyes) };
  },
  async act(event) {
    if (event.phase === 'pickup') return !!(await collectPickup(event.eyes, event.services));
    return false;
  },
};
