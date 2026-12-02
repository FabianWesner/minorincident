/** Shared headless QA lifecycle, report collection and disposal; routes live in each level QA package. */
import { heldAction } from '../../src/sim/progression/selection';
import { levelIds, type LevelId } from '../../src/sim/level/level';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import type { CampaignSave } from '../../src/sim/progression/Campaign';
import { loadLevel, LevelRunStopped, type LevelRunHooks } from './load';
import type { MissionResult } from '../../src/sim/missions/types';
import type { L3StreetChoice } from '../qa/acceptance/levels/L3/bot';
import type { CureRegionTiming } from '../qa/acceptance/levels/L10/runner';
import { levelQa } from '../qa/acceptance/levels/registry';
import { dHypot } from '../../src/core/deterministicMath';
export type RunnerLevel = LevelId;
/** Playable campaign order; L7 now participates in the ordinary mission graph. */
export const runnerLevels: readonly RunnerLevel[] = levelIds;
export type CompletionPolicy = 'complete' | 'typical' | 'newbie';
/** Same contract for individual levels and the fast completion battery. Times are simulation seconds. */
export interface LevelReport {
  collision?: ReturnType<SimWorld['solids']['snapshot']>;
  level: RunnerLevel;
  policy: CompletionPolicy;
  seed: number;
  completed: boolean;
  timerRemaining?: number;
  runovers?: number;
  smashed?: number;
  maxConcurrentInfected?: number;
  regions?: CureRegionTiming[];
  /** Whole-run count: the bounded event log can evict release before credits finish. */
  cureReleases?: number;
  time: number;
  deaths: number;
  kills: number;
  damageTaken: number;
  survivorsSaved?: number;
  survivorsTotal?: number;
  failures: Record<string, number>;
  objectiveTimeline: { id: string; t: number }[];
  furthestObjective: string | null;
  activeObjectives: string[];
  outcome: 'complete' | 'stalled' | 'tick-budget' | 'load-error' | 'mission-failed';
  blocker: null | {
    objective: string | null;
    detail: string;
    player?: { x: number; z: number };
    distance?: number;
    actors?: Record<string, { x: number; z: number; hp: number; state?: string; driver?: number | null; speed?: number; yaw?: number }>;
  };
}
const distance = (a: { x: number; z: number }, b: { x: number; z: number }) => dHypot(a.x - b.x, a.z - b.z);
/** Inputs and ordinary Begin/Retry/Skip menu actions only; no teleport, loadout injection or cheats. */
export async function runLevel(
  level: RunnerLevel,
  policy: CompletionPolicy,
  seed: number,
  maxSeconds = levelQa(level).native.maxSeconds,
  street: L3StreetChoice = 'auto',
  campaign?: CampaignSave,
  onComplete?: (world: SimWorld, result: MissionResult) => void,
  props: -4 | 0 | 4 = 0,
  hooks?: LevelRunHooks,
): Promise<LevelReport> {
  if (policy === 'typical' && !levelQa(level).native.typical)
    throw new RangeError(`Typical policy is calibrated only for L6, L7 and L9 (received ${level})`);
  const report = createLevelReport(level, policy, seed);
  let world: SimWorld;
  try {
    world = await loadLevel(level, seed, campaign, props, hooks);
  } catch (error) {
    report.outcome = 'load-error';
    report.failures['load-error'] = 1;
    report.blocker = { objective: null, detail: String(error) };
    return report;
  }
  try {
    if (hooks?.stopWhen || hooks?.onTick) {
      const update = world.update.bind(world);
      world.update = (...args: Parameters<typeof world.update>) => {
        if (hooks.stopWhen?.(world)) throw new LevelRunStopped();
        const result = update(...args);
        hooks.onTick?.(world);
        return result;
      };
    }
    const native = levelQa(level).native;
    if (native.ownReport) return native.run({ world, report, maxSeconds, street, hooks, onComplete });
    const mission = world.systems.missions!;
    const stops = [
      world.events.on('mission.failed', e => {
        if (e.type === 'mission.failed') report.failures[e.reason] = (report.failures[e.reason] ?? 0) + 1;
      }),
      world.events.on('player.died', () => {
        report.failures['player-died'] = (report.failures['player-died'] ?? 0) + 1;
      }),
      world.events.on('objective.completed', e => {
        if (e.type === 'objective.completed') report.objectiveTimeline.push({ id: e.id, t: world.tick / 60 });
      }),
    ];
    native.run({ world, report, maxSeconds, street, hooks, onComplete });
    stops.forEach(stop => stop());
    world.clearInput();
    report.completed = mission.state.phase === 'result' || mission.state.phase === 'progression';
    if (report.completed) report.outcome = 'complete';
    report.time = mission.state.stats.time;
    report.deaths = mission.state.stats.deaths;
    report.kills = mission.state.stats.kills;
    report.damageTaken = mission.state.stats.damage;
    report.activeObjectives = mission.def.steps.filter(s => mission.state.steps[s.id].status === 'active').map(s => s.id);
    native.finish?.({ world, report, maxSeconds, street, hooks, onComplete });
    report.furthestObjective = report.activeObjectives[0] ?? report.objectiveTimeline.at(-1)?.id ?? report.furthestObjective;
    if (!report.completed) annotateBlocker(world, report);
    if (report.completed && onComplete) onComplete(world, mission.state.result!);
    if (campaign && report.completed && !onComplete) {
      campaign.results ??= {};
      campaign.results[level] = structuredClone(mission.state.result!);
      const weapons = world.entities.get(1)!.weapons!;
      campaign.racks = { LEFT: weapons.LEFT.rack.map(s => s.id), RIGHT: weapons.RIGHT.rack.map(s => s.id) };
      campaign.selectedAction = heldAction(weapons);
      campaign.ownedActions = [...new Set([...campaign.ownedActions, ...campaign.racks.LEFT, ...campaign.racks.RIGHT])];
      native.carry?.({ world, report, maxSeconds, street, hooks, onComplete }, campaign);
    }
    return report;
  } finally {
    report.collision = world.solids.snapshot();
    // A level can finish while an authored tunnel arrival is still walking to
    // clear ground. Retained admission requests are valid deferred encounters;
    // penetration failures, rather than the existence of a queue, fail the run.
    if (report.collision.failures) {
      report.failures['collision-invariant'] = report.collision.failures;
      report.completed = false;
      report.outcome = 'mission-failed';
      report.blocker = { objective: report.furthestObjective, detail: JSON.stringify(report.collision) };
    }
    try {
      hooks?.beforeDispose?.(world);
    } finally {
      world.dispose();
    }
  }
}

function annotateBlocker(world: SimWorld, report: LevelReport): void {
  const mission = world.systems.missions!;

  const step = mission.def.steps.find(s => s.id === report.furthestObjective),
    player = world.entities.get(1)!,
    anchor = step ? mission.def.anchors[step.anchor] : null;
  const actors = Object.fromEntries(
    Object.entries(mission.state.actors)
      .filter(([, entity]) => world.entities.get(entity))
      .map(([id, entity]) => {
        const e = world.entities.get(entity)!;
        return [
          id,
          {
            x: e.transform.x,
            z: e.transform.z,
            hp: e.health.current,
            state: e.escort?.state ?? e.interactable?.hint ?? e.vehicle?.damage,
            ...(e.vehicle ? { driver: e.vehicle.driver, speed: e.vehicle.speed, yaw: e.transform.yaw } : {}),
          },
        ];
      }),
  );
  report.failures[report.outcome] = (report.failures[report.outcome] ?? 0) + 1;
  report.blocker = {
    objective: step?.id ?? null,
    detail: mission.state.failure ?? `${report.outcome}: ${step?.text ?? 'no active objective'}`,
    player: { x: player.transform.x, z: player.transform.z },
    ...(anchor ? { distance: distance(player.transform, anchor) } : {}),
    actors,
  };
}

function createLevelReport(level: RunnerLevel, policy: CompletionPolicy, seed: number): LevelReport {
  return {
    level,
    policy,
    seed,
    completed: false,
    time: 0,
    deaths: 0,
    kills: 0,
    damageTaken: 0,
    failures: {},
    objectiveTimeline: [],
    furthestObjective: null,
    activeObjectives: [],
    outcome: 'tick-budget',
    blocker: null,
  };
}
