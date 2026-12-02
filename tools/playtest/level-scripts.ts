/** Registers level-owned playtest hooks and shares their browser-safe configuration with the session driver. */
import { walkBridge, routeBeforeCombat } from '../qa/acceptance/levels/L2/playtest';
import {
  createCaptures as l7Captures,
  auditRoster,
  coverDistance as l7CoverDistance,
  groupCue as l7GroupCue,
  groupTarget as l7GroupTarget,
  collectPickup as l7CollectPickup,
} from '../qa/acceptance/levels/L7/playtest';
import {
  createCaptures as l3Captures,
  coverDistance as l3CoverDistance,
  threatCapture as l3ThreatCapture,
} from '../qa/acceptance/levels/L3/playtest';
import {
  drive,
  createDrivingRoute,
  canShootVehicleObjective,
  auditEvacuation,
  stalledObjective,
  observeTilt,
  installStallDeath,
  writeStallDeath,
  cleanupTilt,
} from '../qa/acceptance/levels/L9/playtest';
import {
  combatReach as l10CombatReach,
  priorityThreat,
  fightTravel,
  travelEscapeKeys,
  saveYield,
  createMovementExercises,
  createDeathExercise as l10DeathExercise,
  interactConsole,
  farmhouseDetour,
  captureHandoverFrom,
  captureEnding,
  endingScreen,
  watchingEnding,
  consoleAction,
  finishCampaign,
  collectPickup as l10CollectPickup,
  coverDistance as l10CoverDistance,
  recoverCoverTravel,
  dodgeFinale,
  consoleLandmark,
  mandatoryBoss,
  visibleMarkerRecovery,
  progressBand,
} from '../qa/acceptance/levels/L10/playtest';
import { fightEscape, createCaptures as l1Captures } from '../qa/acceptance/levels/L1/playtest';
import {
  fightHold,
  routeScreen,
  createCaptures as l4Captures,
  visibleRouteGoal,
  threatCapture as l4ThreatCapture,
} from '../qa/acceptance/levels/L4/playtest';
import {
  combatReach as l5CombatReach,
  combatWeapon as l5CombatWeapon,
  holdAgainstContact,
  searchDestination,
  createSearchController,
  fireDetour,
  createCaptures as l5Captures,
  createGuardExercise,
  approachShotgun,
  writeMetro,
  visibleCuePin,
  auditMetro,
  coverDistance as l5CoverDistance,
  coverTarget,
  groupTarget as l5GroupTarget,
} from '../qa/acceptance/levels/L5/playtest';
import {
  allyThreatReach,
  combatReach as l6CombatReach,
  visibleGroupThreat,
  createCrowdController,
  fightUnarmed,
  canCoverUnarmed,
  createEscortClearance,
  createCaptures as l6Captures,
  createDeathExercise as l6DeathExercise,
  installRailAudit,
  closeGate,
  levelStart,
  levelFinish,
  alarmKeys,
  trackEscort,
  walkExitStairs,
  groupCue as l6GroupCue,
  groupTarget as l6GroupTarget,
  holdGroupMovement,
  moveToGroup,
  loadedPerformance,
  verifyBodies,
  progressObservation,
  cleanupRail,
  cleanupHold,
  observationFields,
  holdAuditConfig,
} from '../qa/acceptance/levels/L6/playtest';
import { sidestep, installHandover, reportHandover, waitHandover, assertHandover } from '../qa/acceptance/levels/L8/playtest';
import type { Eyes } from './eyes';
import { selectCombatWeapon } from './combat';

/** Registers level-owned decisions used by the real-input session. Missing hooks use the common behavior. */
interface LevelScript {
  createCaptures?: () => import('./capture-context').LevelCaptures;
  createSearchController?: typeof createSearchController;
  combatWeapon?: typeof selectCombatWeapon;
  priorityThreat?: typeof priorityThreat;
  createCrowdController?: typeof createCrowdController;
  fightUnarmed?: typeof fightUnarmed;
  canCoverUnarmed?: typeof canCoverUnarmed;
  createEscortClearance?: typeof createEscortClearance;
  closeRocketBackup?: boolean;
  levelStart?: typeof levelStart;
  levelFinish?: typeof levelFinish;
  coverTarget?: typeof coverTarget;
  mandatoryBoss?: typeof mandatoryBoss;
  consoleLandmark?: typeof consoleLandmark;
  dodgeFinale?: typeof dodgeFinale;
  recoverCoverTravel?: typeof recoverCoverTravel;
  coverDistance?: (eyes: Eyes) => number | undefined;
  alarmKeys?: typeof alarmKeys;
  progressBand?: typeof progressBand;
  observationFields?: typeof observationFields;
  combatAudit?: boolean;
  traceCompanion?: boolean;
  companionStateKey?: 'l5' | 'l6';
  recordInputs?: boolean;
  markerAliases?: Record<string, string>;
  combatReach?: (eyes: Eyes, ranged: boolean) => number | undefined;
  allyThreatReach?: number;
  cleanupTilt?: typeof cleanupTilt;
  cleanupRail?: typeof cleanupRail;
  cleanupHold?: typeof cleanupHold;
  installStallDeath?: typeof installStallDeath;
  writeStallDeath?: typeof writeStallDeath;
  observeTilt?: typeof observeTilt;
  auditEvacuation?: typeof auditEvacuation;
  stalledObjective?: { kind: string; text: string };
  createDrivingRoute?: typeof createDrivingRoute;
  canShootVehicleObjective?: typeof canShootVehicleObjective;
  drive?: typeof drive;
  auditMetro?: typeof auditMetro;
  visibleCuePin?: typeof visibleCuePin;
  writeMetro?: typeof writeMetro;
  createGuardExercise?: typeof createGuardExercise;
  fireDetour?: typeof fireDetour;
  searchDestination?: typeof searchDestination;
  installAudit?: typeof installRailAudit;
  groupCue?: typeof l6GroupCue;
  groupTarget?: typeof l6GroupTarget;
  holdGroupMovement?: typeof holdGroupMovement;
  moveToGroup?: typeof moveToGroup;
  holdAuditConfig?: typeof holdAuditConfig;
  loadedPerformance?: typeof loadedPerformance;
  verifyBodies?: typeof verifyBodies;
  progressObservation?: typeof progressObservation;
  walkExitStairs?: typeof walkExitStairs;
  trackEscort?: typeof trackEscort;
  closeGate?: typeof closeGate;
  travelEscapeKeys?: typeof travelEscapeKeys;
  createDeathExercise?: typeof l6DeathExercise;
  captureEnding?: typeof captureEnding;
  captureHandoverFrom?: typeof captureHandoverFrom;
  endingScreen?: typeof endingScreen;
  watchingEnding?: typeof watchingEnding;
  consoleAction?: typeof consoleAction;
  finishCampaign?: typeof finishCampaign;
  farmhouseDetour?: typeof farmhouseDetour;
  interactConsole?: typeof interactConsole;
  createMovementExercises?: typeof createMovementExercises;
  saveYield?: typeof saveYield;
  fightTravel?: typeof fightTravel;
  collectPickup?: typeof l7CollectPickup;
  auditRoster?: typeof auditRoster;
  threatCapture?: typeof l3ThreatCapture;
  routeBeforeCombat?: typeof routeBeforeCombat;
  approachShotgun?: typeof approachShotgun;
  walkBridge?: typeof walkBridge;
  fightEscape?: typeof fightEscape;
  visibleRouteGoal?: typeof visibleRouteGoal;
  visibleMarkerRecovery?: typeof visibleMarkerRecovery;
  routeScreen?: typeof routeScreen;
  fightHold?: typeof fightHold;
  holdAgainstContact?: (eyes: Eyes) => boolean;
  visibleGroupThreat?: typeof visibleGroupThreat;
  waitHandover?: typeof waitHandover;
  assertHandover?: typeof assertHandover;
  installHandover?: typeof installHandover;
  reportHandover?: typeof reportHandover;
  sidestep?: typeof sidestep;
}
const scripts: Record<string, LevelScript> = {
  L1: { fightEscape, createCaptures: l1Captures },
  L2: { walkBridge, routeBeforeCombat },
  L3: {
    createCaptures: l3Captures,
    coverDistance: l3CoverDistance,
    threatCapture: l3ThreatCapture,
    markerAliases: { 'l3-route': 'l3-zone' },
  },
  L4: { fightHold, routeScreen, createCaptures: l4Captures, visibleRouteGoal, combatAudit: true, threatCapture: l4ThreatCapture },
  L5: {
    traceCompanion: true,
    companionStateKey: 'l5',
    holdAgainstContact,
    searchDestination,
    createSearchController,
    fireDetour,
    createCaptures: l5Captures,
    createGuardExercise,
    approachShotgun,
    writeMetro,
    visibleCuePin,
    auditMetro,
    coverDistance: l5CoverDistance,
    coverTarget,
    groupTarget: l5GroupTarget,
    combatReach: l5CombatReach,
    combatWeapon: l5CombatWeapon,
  },
  L6: {
    traceCompanion: true,
    companionStateKey: 'l6',
    visibleGroupThreat,
    createCrowdController,
    fightUnarmed,
    canCoverUnarmed,
    createEscortClearance,
    createCaptures: l6Captures,
    createDeathExercise: l6DeathExercise,
    installAudit: installRailAudit,
    closeGate,
    levelStart,
    levelFinish,
    alarmKeys,
    trackEscort,
    walkExitStairs,
    loadedPerformance,
    verifyBodies,
    progressObservation,
    cleanupRail,
    cleanupHold,
    observationFields,
    holdAuditConfig,
    groupCue: l6GroupCue,
    groupTarget: l6GroupTarget,
    holdGroupMovement,
    moveToGroup,
    combatReach: l6CombatReach,
    allyThreatReach,
  },
  L7: {
    combatWeapon: selectCombatWeapon,
    createCaptures: l7Captures,
    auditRoster,
    coverDistance: l7CoverDistance,
    groupCue: l7GroupCue,
    groupTarget: l7GroupTarget,
    collectPickup: l7CollectPickup,
    closeRocketBackup: true,
  },
  L8: { combatWeapon: selectCombatWeapon, sidestep, installHandover, reportHandover, waitHandover, assertHandover },
  L9: {
    drive,
    createDrivingRoute,
    canShootVehicleObjective,
    auditEvacuation,
    stalledObjective,
    observeTilt,
    installStallDeath,
    writeStallDeath,
    cleanupTilt,
  },
  L10: {
    combatWeapon: selectCombatWeapon,
    recordInputs: true,
    combatReach: l10CombatReach,
    priorityThreat,
    fightTravel,
    travelEscapeKeys,
    saveYield,
    createMovementExercises,
    createDeathExercise: l10DeathExercise,
    interactConsole,
    farmhouseDetour,
    captureHandoverFrom,
    captureEnding,
    endingScreen,
    watchingEnding,
    consoleAction,
    finishCampaign,
    collectPickup: l10CollectPickup,
    closeRocketBackup: true,
    coverDistance: l10CoverDistance,
    recoverCoverTravel,
    dodgeFinale,
    consoleLandmark,
    mandatoryBoss,
    visibleMarkerRecovery,
    progressBand,
  },
};
export const levelScript = (level: string | null): LevelScript => (level ? scripts[level] : undefined) ?? {};

/** Creates independent per-level capture schedules for one browser session. */
export function createLevelCaptures() {
  const captures = Object.fromEntries(Object.entries(scripts).map(([level, script]) => [level, script.createCaptures?.()]));
  return (level: string | null) => (level ? captures[level] : undefined);
}

/** Creates independent per-level death exercises for one browser session. */
export function createLevelDeathExercises() {
  const exercises = Object.fromEntries(Object.entries(scripts).map(([level, script]) => [level, script.createDeathExercise?.()]));
  return (level: string | null) => (level ? exercises[level] : undefined);
}

/** Creates independent per-level guard exercises for one browser session. */
export function createLevelGuardExercises() {
  const exercises = Object.fromEntries(Object.entries(scripts).map(([level, script]) => [level, script.createGuardExercise?.()]));
  return (level: string | null) => (level ? exercises[level] : undefined);
}

/** Creates independent per-level movement exercises for one browser session. */
export function createLevelMovementExercises() {
  const exercises = Object.fromEntries(Object.entries(scripts).map(([level, script]) => [level, script.createMovementExercises?.()]));
  return (level: string | null) => (level ? exercises[level] : undefined);
}

/** Creates route followers only for levels included in the requested session. */
export function createLevelDrivingRoutes(options: import('./types').SessionOptions) {
  const routes = Object.fromEntries(options.levels.map(level => [level, scripts[level]?.createDrivingRoute?.(options)]));
  return (level: string | null) => (level ? routes[level] : undefined);
}

/** Creates independent per-level crowd controllers for one browser session. */
export function createLevelCrowdControllers() {
  const controllers = Object.fromEntries(Object.entries(scripts).map(([level, script]) => [level, script.createCrowdController?.()]));
  return (level: string | null) => (level ? controllers[level] : undefined);
}

/** Ordered mission-state sources used by the companion trace. */
export const companionStateKeys = Object.values(scripts).flatMap(script => (script.companionStateKey ? [script.companionStateKey] : []));

/** Supplies serializable level settings to browser-side instrumentation. */
export const browserLevelConfig = Object.fromEntries(
  Object.entries(scripts).map(([level, script]) => [
    level,
    {
      combatAudit: !!script.combatAudit,
      traceCompanion: !!script.traceCompanion,
      recordInputs: !!script.recordInputs,
      markerAliases: script.markerAliases ?? {},
    },
  ]),
) as Record<string, { combatAudit: boolean; traceCompanion: boolean; recordInputs: boolean; markerAliases: Record<string, string> }>;

/** Creates per-level search controllers and validates their configuration before launch. */
export function createLevelSearchControllers(visibleOnly: boolean) {
  const controllers = Object.fromEntries(
    Object.entries(scripts).map(([level, script]) => [level, script.createSearchController?.(visibleOnly)]),
  );
  return {
    get: (level: string | null) => (level ? controllers[level] : undefined),
    reset: () => {
      for (const controller of Object.values(controllers)) controller?.reset();
    },
  };
}

/** Installs enabled level audits before navigation. */
export async function installLevelAudits(page: import('playwright').Page): Promise<void> {
  for (const script of Object.values(scripts)) await script.installAudit?.(page);
}

/** Refreshes enabled page-side level audits before each observation. */
export async function observeLevelAudits(page: import('playwright').Page): Promise<void> {
  for (const script of Object.values(scripts)) await script.observeTilt?.(page);
}

/** Writes enabled level-specific diagnostic artifacts. */
export async function writeLevelArtifacts(page: import('playwright').Page, out: string, tag: string): Promise<void> {
  for (const script of Object.values(scripts)) await script.writeStallDeath?.(page, out, tag);
}

/** Flushes one enabled level audit at its original cleanup position. */
export async function cleanupLevelAudit(
  kind: 'cleanupTilt' | 'cleanupRail' | 'cleanupHold',
  page: import('playwright').Page,
  out: string,
  tag: string,
  log: (entry: object) => void,
): Promise<void> {
  for (const script of Object.values(scripts)) await script[kind]?.(page, out, tag, log);
}

/** Writes the enabled metro timing artifact at the reporting boundary. */
export async function writeMetroArtifact(page: import('playwright').Page, out: string, tag: string): Promise<void> {
  for (const script of Object.values(scripts)) await script.writeMetro?.(page, out, tag);
}

/** Supplies registered observer settings independent of the current level. */
export function levelObserverConfig() {
  return Object.values(scripts).flatMap(script => (script.holdAuditConfig ? [script.holdAuditConfig()] : []))[0];
}

/** Installs and evaluates registered cross-level handover audits. */
export async function installLevelHandover(page: import('playwright').Page): Promise<void> {
  for (const script of Object.values(scripts)) await script.installHandover?.(page);
}
export async function reportLevelHandover(page: import('playwright').Page, out: string, tag: string): Promise<boolean> {
  for (const script of Object.values(scripts)) if (script.reportHandover && !(await script.reportHandover(page, out, tag))) return false;
  return true;
}

/** Waits for and validates registered handover checks. */
export async function waitLevelHandover(page: import('playwright').Page): Promise<void> {
  for (const script of Object.values(scripts)) await script.waitHandover?.(page);
}
export function assertLevelHandover(ready: boolean): void {
  for (const script of Object.values(scripts)) script.assertHandover?.(ready);
}
