import { travelEscapeKeys } from './playtest';
/** Owns the level's route choices and physical pickup/interaction policy. */
import { ordinaryNavigationPolicy, type NavigationPolicy } from '../../../../playtest/navigation-policy';
import { consoleLandmark, farmhouseDetour, visibleMarkerRecovery, collectPickup, interactConsole } from './playtest';
export const navigationPolicy: NavigationPolicy = {
  ...ordinaryNavigationPolicy,
  escape: travelEscapeKeys,
  decide(eyes, visibleOnly) {
    return { ...ordinaryNavigationPolicy.decide(eyes, visibleOnly), markerRecovery: visibleMarkerRecovery(visibleOnly) };
  },
  async act(event) {
    if (event.phase === 'landmark') {
      await consoleLandmark(event.eyes, { ...event.services, state: event.state });
      return false;
    }
    if (event.phase === 'detour') return farmhouseDetour(event.eyes, { ...event.services, state: event.state });
    if (event.phase === 'pickup') return !!(await collectPickup(event.eyes, event.services));
    if (event.phase === 'interact') return !!(await interactConsole(event.eyes, { ...event.services, state: event.state }));
    return false;
  },
};
