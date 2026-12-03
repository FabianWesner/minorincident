/** Owns the level's route choices and physical pickup/interaction policy. */
import { approachShotgun } from './playtest';
import { visibleCuePin } from './playtest';
import { ordinaryNavigationPolicy, type NavigationPolicy } from '../../../../playtest/navigation-policy';
import { groupTarget } from './playtest';
export const navigationPolicy: NavigationPolicy = {
  ...ordinaryNavigationPolicy,
  async act(event) {
    return event.phase === 'approach' ? approachShotgun(event.eyes, event.services) : false;
  },
  async locate(phase, eyes, page) {
    if (phase === 'cue') return { screen: null, cue: await visibleCuePin(page) };
    return ordinaryNavigationPolicy.locate(phase, eyes, page);
  },
  decide(eyes, visibleOnly) {
    return { ...ordinaryNavigationPolicy.decide(eyes, visibleOnly), groupTarget: groupTarget(eyes) };
  },
};
