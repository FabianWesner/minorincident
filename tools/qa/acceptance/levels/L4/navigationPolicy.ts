import { routeScreen } from './playtest';
/** Owns the level's route choices and physical pickup/interaction policy. */
import { ordinaryNavigationPolicy, type NavigationPolicy } from '../../../../playtest/navigation-policy';
import { visibleRouteGoal } from './playtest';
export const navigationPolicy: NavigationPolicy = {
  ...ordinaryNavigationPolicy,
  async locate(phase, eyes, page) {
    if (phase === 'screen') return { screen: await routeScreen(eyes, page), cue: null };
    return ordinaryNavigationPolicy.locate(phase, eyes, page);
  },
  decide(eyes, visibleOnly) {
    return { ...ordinaryNavigationPolicy.decide(eyes, visibleOnly), routeGoal: visibleRouteGoal(eyes) };
  },
};
