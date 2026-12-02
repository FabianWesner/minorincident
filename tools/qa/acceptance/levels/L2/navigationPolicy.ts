/** Owns the level's route choices and physical pickup/interaction policy. */
import { ordinaryNavigationPolicy, type NavigationPolicy } from '../../../../playtest/navigation-policy';
import { walkBridge, routeBeforeCombat } from './playtest';
export const navigationPolicy: NavigationPolicy = {
  ...ordinaryNavigationPolicy,
  fork() {
    let waypoint = 0,
      walkLogged = false,
      lastPosition: { x: number; z: number } | null = null;
    return {
      ...navigationPolicy,
      reset() {
        waypoint = 0;
        walkLogged = false;
        lastPosition = null;
      },
      async act(event) {
        if (event.phase !== 'route') return false;
        const state = { ...event.state, waypoint, walkLogged, lastPosition };
        const handled = await walkBridge(event.eyes, { ...event.services, state });
        ({ waypoint, walkLogged, lastPosition } = state);
        Object.assign(event.state, { navPos: state.navPos, sideStep: state.sideStep, navLog: state.navLog });
        return handled;
      },
    };
  },
  decide(eyes, visibleOnly) {
    return { ...ordinaryNavigationPolicy.decide(eyes, visibleOnly), routeBeforeCombat: routeBeforeCombat(eyes) };
  },
};
