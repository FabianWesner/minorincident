/** Owns crossing route state, vehicle steering and the driving-only stall verdict. */
import { ordinaryNavigationPolicy, type NavigationPolicy } from '../../../../playtest/navigation-policy';
import { drive, createDrivingRoute, stalledObjective } from './playtest';
export const navigationPolicy: NavigationPolicy = {
  ...ordinaryNavigationPolicy,
  decide(eyes, visibleOnly) {
    return { ...ordinaryNavigationPolicy.decide(eyes, visibleOnly), stalledObjective };
  },
  fork(options) {
    if (!options || !options.levels.includes('L9')) return navigationPolicy;
    const route = createDrivingRoute(options);
    return {
      ...navigationPolicy,
      async act(event) {
        if (event.phase === 'vehicle-route') return route(event.eyes, event.services);
        return navigationPolicy.act(event);
      },
    };
  },
  async act(event) {
    return event.phase === 'drive' ? drive(event.eyes, event.goal, event.services) : false;
  },
};
