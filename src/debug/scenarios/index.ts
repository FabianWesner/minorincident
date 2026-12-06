/**
 * QA scenario registry: the named fixture arenas (Scene Lab, perf probes, lookdev, engine-test fixtures) and their extra
 * setup. Importing this module registers every definition with the simulation's scenario loader
 * (src/sim/district/loader.ts) and every setup with src/sim/world/scenarioSetups.ts. Only QA builds (main.ts, behind
 * __QA_HOOKS__), tests (tests/setup/scenarios.ts) and headless tools import it, so the public bundle contains none of it.
 */
import { registerScenarios } from '../../sim/district/loader';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { QualityTier } from '../../core/Quality';
import type { AnyMissionDef } from '../../sim/missions/types';
import { barricadeScenarios } from './barricades';
import { blastScenarios } from './blasts';
import { combatArena } from './combat-arena';
import { driveCourse } from './drive-course';
import { infectedScenarios } from './infected';
import { interactYard } from './interact-yard';
import { lookdev } from './lookdev';
import { missionSandbox } from './mission-sandbox';
import { npcScenarios } from './npc';
import { installPerformanceLevel, performanceLevels, performanceScenarios } from './performance';
import { survivorScenarios } from './survivor';
import { vfxScenarios } from './vfx';
import { weatherKinds } from '../../data/weather';

// Later spreads win: the order keeps the precedence of the old lookup chain (barricades first, vfx last).
registerScenarios({
  ...vfxScenarios,
  ...infectedScenarios,
  ...survivorScenarios,
  ...npcScenarios,
  ...performanceScenarios,
  ...blastScenarios,
  ...barricadeScenarios,
  lookdev,
  'combat-arena': combatArena,
  'mission-sandbox': { ...combatArena, name: 'mission-sandbox' },
  'interact-yard': interactYard,
  'drive-course': driveCourse,
  'weather-lab': { ...combatArena, name: 'weather-lab', weatherTimeline: weatherKinds.filter(k => k !== 'none').map((kind, i) => ({ tick: i * 600, kind })) },
  'storm-street': { ...combatArena, name: 'storm-street', weatherTimeline: [{ tick: 0, kind: 'thunderstorm' }] },
});

/** QA-only scenario hooks (src/debug/scenarios): perf probes that load a campaign level, and missions loaded on a sandbox arena. */
export interface QaScenarioHooks {
  /** A perf probe name: the campaign level it loads and the camera photo spot ('' for none). */
  levelProbe(name: string): { level: string; spot: string } | undefined;
  installLevelProbe(world: SimWorld, tier: QualityTier, name: string): void;
  /** The mission a sandbox arena loads on top of its scenario. */
  mission(name: string): AnyMissionDef | undefined;
}

/** The Game-side hooks of the QA scenarios: perf probes that load a campaign level, and the sandbox mission. */
export const qaScenarioHooks: QaScenarioHooks = {
  levelProbe: name => performanceLevels()[name],
  installLevelProbe: installPerformanceLevel,
  mission: name => (name === 'mission-sandbox' ? missionSandbox() : undefined),
};
