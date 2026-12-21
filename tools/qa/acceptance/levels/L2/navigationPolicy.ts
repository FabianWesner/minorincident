/** Owns the level's route choices and physical pickup/interaction policy. */
import { ordinaryNavigationPolicy, type NavigationPolicy } from '../../../../playtest/navigation-policy';
import { walkBridge, routeBeforeCombat } from './playtest';
export const navigationPolicy: NavigationPolicy = {
  ...ordinaryNavigationPolicy,
  async locate(phase, eyes, page) {
    // The rack has a dedicated world ring during the dispatch wait, with no minimap pin.
    if (phase !== 'cue' || eyes.step !== 'calm' || eyes.player?.weapons.includes('weapon.fire-axe'))
      return ordinaryNavigationPolicy.locate(phase, eyes, page);
    const pin = await page.evaluate(() => {
      const mission = window.__SCENE__!.game.world.systems.missions;
      if (mission?.state.steps.axe?.status !== 'active') return null;
      const rack = mission.anchor('l2-axe-rack');
      return rack ? { x: rack.x, y: rack.y ?? 0, z: rack.z, from: 'fire axe ring' } : null;
    });
    return { screen: null, cue: { handled: true, pin } };
  },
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
