import { previousLevel } from '../../src/sim/level/level';
import { isLevelId } from '../../src/sim/level/levelRegistry';
/** Indexes level-owned playtest packages and creates their independent session policies and browser settings. */
import { ordinaryCompanion, companionProbeInitScript } from './companion-probe';
import { ordinarySearch } from './search-policy';
import type { LevelScript } from './playtest-policy';
import { playtestScript as script1 } from '../qa/acceptance/levels/L1/playtestPolicy';
import { playtestScript as script2 } from '../qa/acceptance/levels/L2/playtestPolicy';
import { playtestScript as script3 } from '../qa/acceptance/levels/L3/playtestPolicy';
import { playtestScript as script4 } from '../qa/acceptance/levels/L4/playtestPolicy';
import { playtestScript as script5 } from '../qa/acceptance/levels/L5/playtestPolicy';
import { playtestScript as script6 } from '../qa/acceptance/levels/L6/playtestPolicy';
import { playtestScript as script7 } from '../qa/acceptance/levels/L7/playtestPolicy';
import { playtestScript as script8 } from '../qa/acceptance/levels/L8/playtestPolicy';
import { playtestScript as script9 } from '../qa/acceptance/levels/L9/playtestPolicy';
import { playtestScript as script10 } from '../qa/acceptance/levels/L10/playtestPolicy';
import { ordinaryExercisePolicy, type ExercisePolicy } from './exercise-policy';
import { ordinaryCaptures } from './capture-context';
import { ordinaryEndingPolicy, type EndingPolicy } from './ending-policy';
import { ordinaryLifecyclePolicy } from './lifecycle-policy';
import { ordinaryNavigationPolicy, type NavigationPolicy } from './navigation-policy';
import { ordinaryCombatPolicy, type CombatPolicy } from './combat-policy';

const scripts: Record<string, LevelScript> = Object.fromEntries(
  [script1, script2, script3, script4, script5, script6, script7, script8, script9, script10].map(script => [script.id, script]),
);
export const levelScript = (level: string | null): LevelScript =>
  (level ? scripts[level] : undefined) ?? {
    companion: ordinaryCompanion,
    search: ordinarySearch,
    combat: ordinaryCombatPolicy,
    navigation: ordinaryNavigationPolicy,
    exercises: ordinaryExercisePolicy,
    captures: ordinaryCaptures,
    ending: ordinaryEndingPolicy,
    lifecycle: ordinaryLifecyclePolicy,
  };

/** Creates independent per-level capture schedules for one browser session. */
export function createLevelCaptures() {
  const captures = Object.fromEntries(Object.entries(scripts).map(([level, script]) => [level, script.captures()]));
  const fallback = ordinaryCaptures();
  return (level: string | null) => (level ? captures[level] : undefined) ?? fallback;
}

/** Creates independent per-level diagnostic exercise state for one browser session. */
export function createLevelExercises() {
  const policies = Object.fromEntries(Object.entries(scripts).map(([level, script]) => [level, script.exercises.fork()]));
  return (level: string | null): ExercisePolicy => (level ? policies[level] : undefined) ?? ordinaryExercisePolicy;
}

/** Creates independent stateful combat policies for one browser session. */
export function createLevelCombatPolicies() {
  const policies = Object.fromEntries(Object.entries(scripts).map(([level, script]) => [level, script.combat.fork()]));
  return (level: string | null): CombatPolicy => (level ? policies[level] : undefined) ?? ordinaryCombatPolicy;
}

/** Browser installer for companion observations supplied by the registered level packages. */
export const companionProbeScript = companionProbeInitScript(Object.values(scripts).map(script => script.companion));

/** Supplies serializable level settings to browser-side instrumentation. */
export const browserLevelConfig = Object.fromEntries(
  Object.entries(scripts).map(([level, script]) => [
    level,
    {
      combatAudit: script.lifecycle.settings().combatAudit,
      traceCompanion: script.lifecycle.settings().traceCompanion,
      recordInputs: script.lifecycle.settings().recordInputs,
      traceEvents: script.lifecycle.settings().traceEvents,
      markerAliases: script.lifecycle.settings().markerAliases,
    },
  ]),
) as Record<
  string,
  {
    combatAudit: boolean;
    traceCompanion: boolean;
    recordInputs: boolean;
    traceEvents: readonly import('../../src/sim/world/types').GameEvent['type'][];
    markerAliases: Record<string, string>;
  }
>;

/** Creates per-level search controllers and validates their configuration before launch. */
export function createLevelSearchControllers(visibleOnly: boolean) {
  const controllers = Object.fromEntries(Object.entries(scripts).map(([level, script]) => [level, script.search(visibleOnly)]));
  return {
    get: (level: string | null) => (level ? controllers[level] : undefined),
    reset: () => {
      for (const controller of Object.values(controllers)) controller?.reset();
    },
  };
}

/** Installs enabled level audits before navigation. */
export async function installLevelAudits(page: import('playwright').Page): Promise<void> {
  for (const script of Object.values(scripts)) await script.lifecycle.setup({ phase: 'observers', page });
}

/** Refreshes enabled page-side level audits before each observation. */
export async function observeLevelAudits(page: import('playwright').Page): Promise<void> {
  for (const script of Object.values(scripts)) await script.lifecycle.sample({ phase: 'frame', page });
}

/** Writes enabled level-specific diagnostic artifacts. */
export async function writeLevelArtifacts(page: import('playwright').Page, out: string, tag: string): Promise<void> {
  for (const script of Object.values(scripts)) await script.lifecycle.report({ phase: 'artifacts', page, out, tag });
}

/** Flushes one enabled level audit at its original cleanup position. */
export async function cleanupLevelAudit(
  kind: 'cleanupTilt' | 'cleanupRail' | 'cleanupHold',
  page: import('playwright').Page,
  out: string,
  tag: string,
  log: (entry: object) => void,
): Promise<void> {
  for (const script of Object.values(scripts))
    await script.lifecycle.report({
      phase: kind === 'cleanupTilt' ? 'geometry' : kind === 'cleanupRail' ? 'rail' : 'hold',
      page,
      out,
      tag,
      log,
    });
}

/** Writes the enabled metro timing artifact at the reporting boundary. */
export async function writeMetroArtifact(page: import('playwright').Page, out: string, tag: string): Promise<void> {
  for (const script of Object.values(scripts)) await script.lifecycle.report({ phase: 'metro', page, out, tag });
}

/** Supplies registered observer settings independent of the current level. */
export function levelObserverConfig() {
  return Object.values(scripts).flatMap(script => (script.lifecycle.settings().observer ? [script.lifecycle.settings().observer!] : []))[0];
}

/** Installs and evaluates registered cross-level handover audits. */
export async function installLevelHandover(page: import('playwright').Page): Promise<void> {
  for (const [id, script] of Object.entries(scripts))
    await script.lifecycle.handover({ phase: 'install', page, previous: isLevelId(id) ? previousLevel(id) : undefined });
}
export async function reportLevelHandover(page: import('playwright').Page, out: string, tag: string): Promise<boolean> {
  for (const script of Object.values(scripts)) if (!(await script.lifecycle.handover({ phase: 'report', page, out, tag }))) return false;
  return true;
}

/** Waits for and validates registered handover checks. */
export async function waitLevelHandover(page: import('playwright').Page): Promise<void> {
  for (const script of Object.values(scripts)) await script.lifecycle.handover({ phase: 'wait', page });
}
export async function assertLevelHandover(ready: boolean): Promise<void> {
  for (const script of Object.values(scripts)) await script.lifecycle.handover({ phase: 'assert', ready });
}

/** Creates the level navigation policies and their route state for one browser session. */
export function createLevelNavigationPolicies(options: import('./types').SessionOptions) {
  const policies = Object.fromEntries(Object.entries(scripts).map(([level, script]) => [level, script.navigation.fork(options)]));
  return (level: string | null): NavigationPolicy => (level ? policies[level] : undefined) ?? ordinaryNavigationPolicy;
}

/** Creates the ending policy and evidence state for each level in one browser session. */
export function createLevelEndingPolicies() {
  const policies = Object.fromEntries(Object.entries(scripts).map(([level, script]) => [level, script.ending.fork()]));
  return (level: string | null): EndingPolicy => (level ? policies[level] : undefined) ?? ordinaryEndingPolicy;
}

/** Serializable ledger factories supplied by the registered playtest packages. */
export const levelLedgerFactories = () => [...new Set(Object.values(scripts).flatMap(script => script.lifecycle.settings().ledgers))];

export const levelThreatObservers = () => Object.values(scripts).flatMap(script => script.lifecycle.settings().threatObservers);

export const sessionCliOptions = () =>
  Object.assign({}, ...Object.values(scripts).map(s => s.lifecycle.settings().cli.options)) as import('node:util').ParseArgsOptionsConfig;
export const readSessionCli = (values: Record<string, string | boolean | undefined>, levels: readonly string[]) =>
  Object.assign({}, ...Object.values(scripts).map(s => s.lifecycle.settings().cli.read(values, levels))) as Partial<
    import('./types').SessionOptions
  >;
export const campaignLevelRange = () => {
  const ids = Object.keys(scripts);
  return `${ids[0]}-${ids.at(-1)}`;
};

export const levelSoftlockFactories = () => Object.values(scripts).flatMap(script => script.lifecycle.settings().softlocks);

export const levelThreatSamples = () => Object.values(scripts).flatMap(script => script.lifecycle.settings().threatSamples);

export const browserLookConfig: Record<string, import('./eyes').LookSettings> = Object.fromEntries(
  Object.entries(scripts).map(([id, script]) => [id, script.lifecycle.settings().look]),
);
