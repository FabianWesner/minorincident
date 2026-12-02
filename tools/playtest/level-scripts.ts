/** Registers level-owned playtest hooks and shares their browser-safe configuration with the session driver. */
import { walkBridge, routeBeforeCombat } from '../qa/acceptance/levels/L2/playtest';
import {
  captureRoute,
  captureDeparture,
  auditRoster,
  coverDistance as l7CoverDistance,
  groupCue as l7GroupCue,
  collectPickup as l7CollectPickup,
} from '../qa/acceptance/levels/L7/playtest';
import { captureScenes, coverDistance as l3CoverDistance, threatCapture as l3ThreatCapture } from '../qa/acceptance/levels/L3/playtest';
import {
  drive,
  routePath,
  followRoute,
  auditEvacuation,
  stalledObjective,
  observeTilt,
  installStallDeath,
  writeStallDeath,
  cleanupTilt,
} from '../qa/acceptance/levels/L9/playtest';
import {
  combatReach as l10CombatReach,
  fightTravel,
  travelEscapeKeys,
  saveYield,
  pullAway,
  exerciseDeath as l10ExerciseDeath,
  consoleWalk,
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
  coveringTravel,
  dodgeFinale,
  consoleLandmark,
  mandatoryBoss,
  visibleMarkerRecovery,
  progressBand,
} from '../qa/acceptance/levels/L10/playtest';
import { fightEscape, captureHandover } from '../qa/acceptance/levels/L1/playtest';
import {
  fightHold,
  routeScreen,
  captureCorpses,
  visibleRouteRecovery,
  threatCapture as l4ThreatCapture,
} from '../qa/acceptance/levels/L4/playtest';
import {
  combatReach as l5CombatReach,
  holdAgainstContact,
  searchDestination,
  search,
  fireDetour,
  searchConfig,
  captureMetro,
  guardFirst,
  searchScreen,
  approachShotgun,
  writeMetro,
  visibleCuePin,
  startFields,
  auditMetro,
  coverDistance as l5CoverDistance,
  coverTarget,
} from '../qa/acceptance/levels/L5/playtest';
import {
  allyThreatReach,
  combatReach as l6CombatReach,
  visibleGroupThreat,
  fightCrowd,
  captureShield,
  captureRail,
  captureHold,
  exerciseDeath as l6ExerciseDeath,
  installRailAudit,
  closeGate,
  coverRetreat,
  levelStart,
  levelFinish,
  crowdWeapon,
  alarmKeys,
  trackEscort,
  walkExitStairs,
  groupCue as l6GroupCue,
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

/** Registers level-owned decisions used by the real-input session. Missing hooks use the common behavior. */
interface LevelScript {
  crowdWeapon?: typeof crowdWeapon;
  closeRocketBackup?: boolean;
  startFields?: typeof startFields;
  levelStart?: typeof levelStart;
  levelFinish?: typeof levelFinish;
  coverTarget?: typeof coverTarget;
  mandatoryBoss?: typeof mandatoryBoss;
  consoleLandmark?: typeof consoleLandmark;
  dodgeFinale?: typeof dodgeFinale;
  coveringTravel?: typeof coveringTravel;
  coverDistance?: (eyes: Eyes) => number | undefined;
  alarmKeys?: typeof alarmKeys;
  progressBand?: typeof progressBand;
  observationFields?: typeof observationFields;
  combatAudit?: boolean;
  traceCompanion?: boolean;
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
  followRoute?: typeof followRoute;
  routePath?: typeof routePath;
  drive?: typeof drive;
  auditMetro?: typeof auditMetro;
  visibleCuePin?: typeof visibleCuePin;
  writeMetro?: typeof writeMetro;
  guardFirst?: typeof guardFirst;
  captureMetro?: typeof captureMetro;
  searchConfig?: typeof searchConfig;
  fireDetour?: typeof fireDetour;
  search?: typeof search;
  searchDestination?: typeof searchDestination;
  installAudit?: typeof installRailAudit;
  coverRetreat?: typeof coverRetreat;
  groupCue?: typeof l6GroupCue;
  holdGroupMovement?: typeof holdGroupMovement;
  moveToGroup?: typeof moveToGroup;
  holdAuditConfig?: typeof holdAuditConfig;
  loadedPerformance?: typeof loadedPerformance;
  verifyBodies?: typeof verifyBodies;
  progressObservation?: typeof progressObservation;
  walkExitStairs?: typeof walkExitStairs;
  trackEscort?: typeof trackEscort;
  closeGate?: typeof closeGate;
  captureHold?: typeof captureHold;
  captureRail?: typeof captureRail;
  captureShield?: typeof captureShield;
  fightCrowd?: typeof fightCrowd;
  travelEscapeKeys?: typeof travelEscapeKeys;
  exerciseDeath?: typeof l6ExerciseDeath;
  captureEnding?: typeof captureEnding;
  captureHandoverFrom?: typeof captureHandoverFrom;
  endingScreen?: typeof endingScreen;
  watchingEnding?: typeof watchingEnding;
  consoleAction?: typeof consoleAction;
  finishCampaign?: typeof finishCampaign;
  farmhouseDetour?: typeof farmhouseDetour;
  interactConsole?: typeof interactConsole;
  consoleWalk?: typeof consoleWalk;
  pullAway?: typeof pullAway;
  saveYield?: typeof saveYield;
  fightTravel?: typeof fightTravel;
  collectPickup?: typeof l7CollectPickup;
  auditRoster?: typeof auditRoster;
  captureRoute?: typeof captureRoute;
  captureDeparture?: typeof captureDeparture;
  threatCapture?: typeof l3ThreatCapture;
  captureScenes?: typeof captureScenes;
  captureHandover?: typeof captureHandover;
  routeBeforeCombat?: typeof routeBeforeCombat;
  approachShotgun?: typeof approachShotgun;
  searchScreen?: typeof searchScreen;
  walkBridge?: typeof walkBridge;
  fightEscape?: typeof fightEscape;
  visibleRouteRecovery?: typeof visibleRouteRecovery;
  visibleMarkerRecovery?: typeof visibleMarkerRecovery;
  routeScreen?: typeof routeScreen;
  captureCorpses?: typeof captureCorpses;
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
  L1: { fightEscape, captureHandover },
  L2: { walkBridge, routeBeforeCombat },
  L3: { captureScenes, coverDistance: l3CoverDistance, threatCapture: l3ThreatCapture, markerAliases: { 'l3-route': 'l3-zone' } },
  L4: { fightHold, routeScreen, captureCorpses, visibleRouteRecovery, combatAudit: true, threatCapture: l4ThreatCapture },
  L5: {
    traceCompanion: true,
    holdAgainstContact,
    searchDestination,
    search,
    fireDetour,
    searchConfig,
    captureMetro,
    guardFirst,
    searchScreen,
    approachShotgun,
    writeMetro,
    visibleCuePin,
    auditMetro,
    startFields,
    coverDistance: l5CoverDistance,
    coverTarget,
    combatReach: l5CombatReach,
  },
  L6: {
    traceCompanion: true,
    visibleGroupThreat,
    fightCrowd,
    captureShield,
    captureRail,
    captureHold,
    exerciseDeath: l6ExerciseDeath,
    installAudit: installRailAudit,
    closeGate,
    coverRetreat,
    levelStart,
    levelFinish,
    crowdWeapon,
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
    holdGroupMovement,
    moveToGroup,
    combatReach: l6CombatReach,
    allyThreatReach,
  },
  L7: {
    captureRoute,
    captureDeparture,
    auditRoster,
    coverDistance: l7CoverDistance,
    groupCue: l7GroupCue,
    collectPickup: l7CollectPickup,
    closeRocketBackup: true,
  },
  L8: { sidestep, installHandover, reportHandover, waitHandover, assertHandover },
  L9: { drive, routePath, followRoute, auditEvacuation, stalledObjective, observeTilt, installStallDeath, writeStallDeath, cleanupTilt },
  L10: {
    recordInputs: true,
    combatReach: l10CombatReach,
    fightTravel,
    travelEscapeKeys,
    saveYield,
    pullAway,
    exerciseDeath: l10ExerciseDeath,
    consoleWalk,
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
    coveringTravel,
    dodgeFinale,
    consoleLandmark,
    mandatoryBoss,
    visibleMarkerRecovery,
    progressBand,
  },
};
export const levelScript = (level: string | null): LevelScript => (level ? scripts[level] : undefined) ?? {};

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

/** Initializes optional level-specific session configuration, including validation. */
export const searchConfiguration = (visibleOnly: boolean) =>
  Object.values(scripts).flatMap(script => (script.searchConfig ? [script.searchConfig(visibleOnly)] : []))[0];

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
