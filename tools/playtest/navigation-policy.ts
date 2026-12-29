import type { Body } from './eyes';
import type { SessionOptions } from './types';
import type { VehicleRecovery, VehicleRouteRecovery } from './driving';
import type { Page } from 'playwright';
/** Level navigation decisions and interactions; the shared driver executes ordinary route movement and recovery. */
import type { Eyes } from './eyes';
import type { SessionCombatContext } from './fight';
export interface NavigationDecision {
  stalledObjective: { kind: string; text: string } | null;
  routeBeforeCombat: boolean;
  groupTarget: { x: number; z: number } | null;
  holdGroupMovement: boolean;
  routeGoal: { x: number; z: number } | null;
  markerRecovery: boolean;
}
export interface NavigationInteraction {
  phase: 'pickup' | 'interact';
  eyes: Eyes;
  state: { lastE: number };
  services: Pick<SessionCombatContext, 'page' | 'press' | 'log' | 'goalScreen' | 'wasdToward'> & {
    releaseAim(): Promise<void>;
    hold(ms: number): Promise<unknown>;
    atRing: boolean;
    ranged: RegExp;
  };
}
type RouteServices = Pick<SessionCombatContext, 'page' | 'press' | 'wasdToward' | 'log'> & {
  releaseAim(): Promise<void>;
  hold(ms: number): Promise<unknown>;
  assist(what: string, data?: object): void;
};
export type NavigationAction =
  | NavigationInteraction
  | {
      phase: 'route';
      eyes: Eyes;
      state: { navPos: { x: number; z: number; wall: number }; sideStep: number; navLog: number };
      services: RouteServices & { visibleOnly: boolean; marketCrowd: boolean; run: { assists: number; deaths: number } };
    }
  | {
      phase: 'detour';
      eyes: Eyes;
      state: { aimHeld: number | null; navLog: number };
      services: RouteServices & { ranged: RegExp; travel: SessionCombatContext['travelEscapeKeys'] };
    };
export interface NavigationGroupAction {
  phase: 'group';
  eyes: Eyes;
  state: { navLog: number };
  services: RouteServices & {
    ring: { x: number; y: number; z: number } | null;
    ringDist: number | null;
    observedSeconds: number;
    groupTarget: { x: number; z: number } | null;
    nextPhase(): number;
    frame(): number;
  };
}
export interface NavigationLocation {
  screen: { x: number; y: number } | null;
  cue: { handled: boolean; pin: { x: number; y: number; z: number; from: string } | null } | null;
}
export interface NavigationLandmarkAction {
  phase: 'landmark';
  eyes: Eyes;
  state: {
    console: { x: number; z: number } | null;
    fetchHint: { x: number; z: number } | null;
    escort: { id: number; x: number; z: number } | null;
  };
  services: Pick<SessionCombatContext, 'page' | 'ring' | 'log'> & {
    run: { assists: number };
    assist(what: string, data?: object): void;
    markerRing(): Promise<{ x: number; y: number; z: number } | null>;
  };
}
export interface NavigationApproachAction {
  phase: 'approach';
  eyes: Eyes;
  services: Pick<SessionCombatContext, 'log' | 'walkTowardScreenPoint'> & { hold(ms: number): Promise<unknown> };
}
export interface NavigationDriveAction {
  phase: 'drive';
  eyes: Eyes;
  goal: { x: number; z: number };
  services: {
    vehicleRecovery: VehicleRecovery;
    vehicleRouteRecovery: VehicleRouteRecovery;
    log(entry: object): void;
    press(keys: string[]): Promise<void>;
  };
}
export interface NavigationVehicleRouteAction {
  phase: 'vehicle-route';
  eyes: Eyes;
  services: {
    ring: { x: number; z: number } | null;
    run: { assists: number };
    assist(what: string, data?: object): void;
    drive(eyes: Eyes, goal: { x: number; z: number }): Promise<void>;
  };
}
export interface NavigationPolicy {
  locate(phase: 'screen' | 'cue', eyes: Eyes, page: Page): Promise<NavigationLocation>;
  fork(options?: SessionOptions): NavigationPolicy;
  escape(
    eyes: Eyes,
    threat: Body,
    destination: { x: number; z: number } | null,
    services: Pick<SessionCombatContext, 'page' | 'awayKeys'> & { nextPhase(): number },
  ): Promise<string[]>;
  reset(): void;
  decide(eyes: Eyes, visibleOnly: boolean): NavigationDecision;
  act(
    event:
      | NavigationAction
      | NavigationGroupAction
      | NavigationLandmarkAction
      | NavigationApproachAction
      | NavigationDriveAction
      | NavigationVehicleRouteAction,
  ): Promise<boolean>;
}
export function ordinaryNavigationDecision(): NavigationDecision {
  return {
    stalledObjective: null,
    routeBeforeCombat: false,
    groupTarget: null,
    holdGroupMovement: false,
    routeGoal: null,
    markerRecovery: false,
  };
}
export const ordinaryNavigationPolicy: NavigationPolicy = {
  fork() {
    return this;
  },
  reset() {},
  async escape(eyes, threat, _destination, services) {
    return services.awayKeys(eyes, threat);
  },
  async locate() {
    return { screen: null, cue: null };
  },
  decide: ordinaryNavigationDecision,
  async act() {
    return false;
  },
};
