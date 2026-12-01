import '../../src/levels/install';
import { strikeAt, visibleThreats } from '../../src/debug/bot/helpers';
import { LevelNineBot } from '../../src/debug/bot/LevelNineBot';
import { LevelEightBot } from '../../src/debug/bot/LevelEightBot';
import { LevelSixBot, type L6Profile } from '../../src/debug/bot/LevelSixBot';
import { LevelThreeBot, type L3StreetChoice } from '../../src/debug/bot/LevelThreeBot';
import { LevelFourBot, type L4Profile } from '../../src/debug/bot/LevelFourBot';
import { LevelFiveBot } from '../../src/debug/bot/LevelFiveBot';
import { runL2 } from './l2Bots';
import { followFrustum } from './l3Bots';
import { preset, reservedCampaignIds, type CampaignSave } from '../../src/sim/progression/Campaign';
import { applyCampaign } from '../../src/sim/progression/apply';
import { heldAction } from '../../src/sim/progression/selection';
import { readFileSync } from 'node:fs';
import { Rng } from '../../src/core/Rng';
import { emptyInput, type InputFrame } from '../../src/input/InputFrame';
import { compositions } from '../../src/content/compositions';
import { resolveCampaignMission } from '../../src/sim/missions/campaignMission';
import { levelIds, type LevelId } from '../../src/sim/missions/level';
import { levelPackage } from '../../src/sim/missions/levelRegistry';
import type { Trigger } from '../../src/sim/missions/types';
import { SimWorld } from '../../src/sim/world/SimWorld';
import type { MissionResult } from '../../src/sim/missions/types';
import { LevelSevenBot } from '../../src/debug/bot/LevelSevenBot';
import { runL1, Walker } from './l1Bots';
import { runTen, type CureRegionTiming } from './l10';
import { propVariant } from './propVariants';
import { markerAnchor } from '../../src/sim/missions/markerAnchor';
import { l9Of } from '../../src/levels/L9/access';
import { l8Of } from '../../src/levels/L8/access';
import { l7DepartureOf, l7EncountersOf } from '../../src/levels/L7/services';
import { dHypot, dCos, dSin, dAtan2, dAtan } from '../../src/core/deterministicMath';
import { steerRoute } from '../../src/sim/steering/steer';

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
/** Optional observation/configuration for sim audits; the native input policies stay shared. */
export interface LevelRunHooks {
  quality?: 'high' | 'low';
  l9Route?: string;
  l9Detour?: boolean;
  /** Preserve the native route/objectives while disabling player attacks and incoming damage. */
  passive?: boolean;
  /** QA observation window after native L10 charge activation; not a gameplay timer. */
  passiveHoldSeconds?: number;
  beforeBegin?: (world: SimWorld) => void;
  /** Stop a disposable QA route after an observer has captured its required sample. */
  stopWhen?: (world: SimWorld) => boolean;
  /** Native observer called after each simulation tick. */
  onTick?: (world: SimWorld) => void;
  beforeDispose?: (world: SimWorld) => void;
  /** Native L6 adversarial QA policy; gameplay runs keep the ordinary policy. */
  l6Profile?: L6Profile;
  /** Native L4 stationary QA policy; gameplay runs keep the ordinary policy. */
  l4Profile?: L4Profile;
  /** Follow the same per-turn L4 marker position shown by the HUD in focused native probes. */
  l4VisibleMarker?: boolean;
  /** Keep the skilled L10 policy while applying the player's walk modifier. */
  l10Walk?: boolean;
}
/** Internal signal used to end an intentionally partial observer route. */
export class LevelRunStopped extends Error {
  constructor() {
    super('Level run stopped by observer');
    this.name = 'LevelRunStopped';
  }
}
export async function loadLevel(
  level: RunnerLevel,
  seed: number,
  campaign?: CampaignSave,
  props: -4 | 0 | 4 = 0,
  hooks?: LevelRunHooks,
): Promise<SimWorld> {
  const world = new SimWorld();
  try {
    await world.init();
    const composition = compositions[level],
      pkg = levelPackage(level)!,
      carry = pkg.campaign.carryIn?.(campaign) ?? { aftermath: null };
    world.loadComposition(
      composition,
      propVariant(
        composition.districts.map(d => JSON.parse(readFileSync(`public/assets/layouts/${d.id}.layout.json`, 'utf8'))),
        props,
      ),
      seed,
      carry.aftermath,
      carry.carriedSurvivors,
      carry.carriedCompanion,
      reservedCampaignIds(level, campaign),
    );
    if (hooks?.quality) {
      world.infected!.director.setTier(hooks.quality);
      world.npcs!.setQuality(hooks.quality);
      world.chunks?.setQuality(hooks.quality);
    }
    if (hooks?.passive) {
      const applyInput = world.applyInput.bind(world);
      world.applyInput = (frame, scheme) => {
        const m = world.missions?.state;
        // Hold at the native defence position. The skilled policy otherwise
        // dodges during L4 and flees L3 before its later waves can be observed.
        const hold = (level === 'L3' && !!m?.l3?.attackAt) || (level === 'L4' && m?.l4?.phase === 'war');
        // L10 has combat-locked roadblocks before its stationary hold. Use
        // ordinary combat inputs on approach, then suppress attacks for the
        // measured hold as in the other passive windows.
        if (level === 'L10' && !m?.states['cure-installed']) {
          applyInput(frame, scheme);
          return;
        }
        applyInput(
          {
            ...frame,
            ...(hold ? { move: { x: 0, z: 0 } } : {}),
            mouseAttack: false,
            activeAttack: false,
            attackInPlace: false,
            attackTarget: undefined,
            left: { down: false, held: false, up: false },
            right: { down: false, held: false, up: false },
          },
          scheme,
        );
      };
      world.player!.damage = () => 0;
    }
    if (campaign) applyCampaign(world, campaign);
    if (!campaign && level === 'L10') applyCampaign(world, preset('L10-default'));
    if (!campaign && level === 'L9') applyCampaign(world, preset('L9-default'));
    if (!campaign && level === 'L8') applyCampaign(world, preset('L8-default'));
    if (!campaign && level === 'L7') applyCampaign(world, preset('L7-default'));
    if (!campaign && level === 'L6') applyCampaign(world, preset('L6-default'));
    if (!campaign && level === 'L5') applyCampaign(world, preset('L5-default'));
    if (!campaign && level === 'L4') applyCampaign(world, preset('L4-default'));
    if (!campaign && level === 'L3') applyCampaign(world, preset('L3-default'));
    if (!campaign && level === 'L2') applyCampaign(world, preset('L2-default'));
    pkg.campaign.onLoaded?.(world);
    world.loadMission(resolveCampaignMission(level, world.districts!));
    hooks?.beforeBegin?.(world);
    world.missions!.begin();
    return world;
  } catch (error) {
    world.dispose();
    throw error;
  }
}
const distance = (a: { x: number; z: number }, b: { x: number; z: number }) => dHypot(a.x - b.x, a.z - b.z);
function findDrive(t: Trigger): Extract<Trigger, { kind: 'drive' }> | undefined {
  if (t.kind === 'drive') return t;
  if (t.kind === 'all' || t.kind === 'any') return t.triggers.map(findDrive).find(Boolean);
}
/** Inputs and ordinary Begin/Retry/Skip menu actions only; no teleport, loadout injection or cheats. */
export async function runLevel(
  level: RunnerLevel,
  policy: CompletionPolicy,
  seed: number,
  maxSeconds = level === 'L10' ? 1800 : level === 'L9' ? 600 : 1200,
  street: L3StreetChoice = 'auto',
  campaign?: CampaignSave,
  onComplete?: (world: SimWorld, result: MissionResult) => void,
  props: -4 | 0 | 4 = 0,
  hooks?: LevelRunHooks,
): Promise<LevelReport> {
  if (policy === 'typical' && !['L6', 'L7', 'L9'].includes(level))
    throw new RangeError(`Typical policy is calibrated only for L6, L7 and L9 (received ${level})`);
  const report: LevelReport = {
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
    if (level === 'L7') return runSeven(world, report, maxSeconds, onComplete);
    const mission = world.missions!,
      walker = new Walker(),
      rng = new Rng(seed, `campaign-${policy}`);
    const generalPolicy = policy === 'typical' ? 'complete' : policy;
    if (level === 'L10' && hooks?.l10Walk) {
      const apply = world.applyInput.bind(world);
      world.applyInput = (frame, scheme) => apply({ ...frame, walk: true }, scheme);
    }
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
    if (level === 'L10') {
      report.cureReleases = 0;
      stops.push(
        world.events.on('mission.signal', e => {
          if (e.type === 'mission.signal' && e.name === 'cure-released') report.cureReleases!++;
        }),
      );
    }
    if (level === 'L1') {
      const l1 = runL1(world, mission, generalPolicy, { seed, maxSeconds });
      report.outcome = l1.outcome === 'complete' ? 'complete' : 'tick-budget';
    } else if (level === 'L10') {
      const result = runTen(world, policy, maxSeconds, hooks?.passive ? (hooks.passiveHoldSeconds ?? 60) : undefined);
      report.regions = result.regions;
      report.maxConcurrentInfected = result.maxConcurrentInfected;
    } else if (level === 'L2') {
      // E20: the shared L2 policy (ordinary inputs only), same as the browser bot.
      runL2(world, mission, generalPolicy, { seed, maxSeconds });
    } else if (level === 'L9') {
      const bot = new LevelNineBot(world, hooks?.l9Route ?? 'road', hooks?.l9Detour ?? true, policy === 'typical' ? 0.7 : 1, policy);
      let frame: InputFrame = emptyInput();
      for (let i = 0; i < maxSeconds * 60 && mission.state.phase !== 'result' && mission.state.phase !== 'progression'; i++) {
        if (policy !== 'typical' || i % 6 === 0) frame = bot.sample();
        world.applyInput(frame, 'keyboard');
        world.update();
      }
      const evacuation = l9Of(world.missions!)!.driving.state;
      report.survivorsTotal = evacuation.roster.length;
      report.survivorsSaved = evacuation.evacuated.length;
    } else if (level === 'L8') {
      const bot = new LevelEightBot(world, hooks?.passive ? 'threat-passive' : policy);
      for (let i = 0; i < maxSeconds * 60 && !bot.finished; i++) {
        followFrustum(world);
        world.applyInput(bot.sample(), 'keyboard');
        world.update();
      }
    } else if (level === 'L6') {
      const bot = new LevelSixBot(world, hooks?.l6Profile ?? policy);
      let frame: InputFrame = emptyInput();
      for (let i = 0; i < maxSeconds * 60 && !bot.finished; i++) {
        followFrustum(world);
        if (policy !== 'typical' || i % 6 === 0) frame = bot.sample();
        world.applyInput(frame, 'keyboard');
        world.update();
      }
    } else if (level === 'L5') {
      // E23: the shared L5 policy (ordinary inputs only), same as the browser bot.
      const bot = new LevelFiveBot(world, hooks?.passive ? 'evade-only' : generalPolicy);
      for (let tick = 0; tick < maxSeconds * 60 && !bot.finished; tick++) {
        world.applyInput(bot.sample(), 'keyboard');
        world.update();
      }
    } else if (level === 'L4') {
      // E22: the shared L4 policy (ordinary inputs only), same as the browser bot.
      const bot = new LevelFourBot(world, hooks?.l4Profile ?? generalPolicy);
      let observation = { x: 0, z: 0, tick: 0 },
        recoveryUntil = 0,
        recoveryAttempt = 0;
      for (let tick = 0; tick < maxSeconds * 60 && !bot.finished; tick++) {
        followFrustum(world);
        const escape = hooks?.l4VisibleMarker && world.missions!.state.l4?.phase === 'collapse';
        const frame = escape ? emptyInput() : bot.sample();
        if (escape) {
          const marker = markerAnchor(world.missions!),
            player = world.entities.get(1)!;
          if (marker) {
            const d = distance(player.transform, marker);
            if (world.tick - observation.tick >= 120) {
              if (dHypot(player.transform.x - observation.x, player.transform.z - observation.z) < 0.7) {
                recoveryUntil = world.tick + 75;
                recoveryAttempt++;
              } else if (world.tick >= recoveryUntil) recoveryAttempt = 0;
              observation = { x: player.transform.x, z: player.transform.z, tick: world.tick };
            }
            const dx = marker.x - player.transform.x,
              dz = marker.z - player.transform.z,
              length = dHypot(dx, dz) || 1;
            const turn = world.tick < recoveryUntil ? (recoveryAttempt % 2 ? Math.PI / 2 : -Math.PI / 2) : 0;
            frame.move = {
              x: (dx * dCos(turn) - dz * dSin(turn)) / length,
              z: (dx * dSin(turn) + dz * dCos(turn)) / length,
            };
            frame.interact = d <= (marker.radius ?? 1.4);
            const target = visibleThreats(world, player.transform, 5).find(e => world.infected!.director.inPlayerView(e.transform, 5));
            if (target)
              strikeAt(frame, target, distance(player.transform, target.transform) < 2.4 ? 'LEFT' : 'RIGHT', player.transform, false);
          }
        }
        world.applyInput(frame, 'keyboard');
        world.update();
      }
    } else if (level === 'L3') {
      // E21: the shared L3 policy (ordinary inputs only), same as the browser bot.
      const bot = new LevelThreeBot(world, generalPolicy, street);
      for (let tick = 0; tick < maxSeconds * 60 && !bot.finished; tick++) {
        followFrustum(world);
        world.applyInput(bot.sample(), 'keyboard');
        world.update();
      }
    } else {
      let lastProgress = 0,
        bestDistance = Infinity,
        progress = '',
        frame: InputFrame = emptyInput();
      const route = { path: [] as number[], goal: -1, pathIndex: 0 },
        waypoint = { x: 0, z: 0 };
      for (let tick = 0; tick < maxSeconds * 60; tick++) {
        if (mission.state.phase === 'result' || mission.state.phase === 'progression') {
          report.outcome = 'complete';
          break;
        }
        if (mission.state.phase === 'retry') {
          if (Object.values(report.failures).reduce((a, b) => a + b, 0) >= 3) {
            report.outcome = 'mission-failed';
            break;
          }
          mission.restore();
          walker.reset();
          route.path.length = 0;
          route.goal = -1;
          lastProgress = tick;
        }
        if (mission.state.phase === 'cinematic') {
          world.applyInput({ ...emptyInput(), interact: true }, 'keyboard');
          world.update();
          continue;
        }
        const player = world.entities.get(1)!,
          step = mission.def.steps.find(s => mission.state.steps[s.id].status === 'active');
        if (player.health.current <= 0 || !step) {
          world.applyInput(emptyInput(), 'keyboard');
          world.update();
          continue;
        }
        report.furthestObjective = step.id;
        const state = mission.state.steps[step.id],
          at = mission.def.anchors[step.anchor],
          trigger = step.complete,
          drive = findDrive(trigger);
        const signature = `${mission.state.completedObjectives.length}:${step.id}:${JSON.stringify(state.holds ?? {})}:${trigger.kind === 'interact' && trigger.actor ? world.entities.get(mission.state.actors[trigger.actor])?.interactable?.progress : ''}`;
        if (signature !== progress) {
          progress = signature;
          bestDistance = distance(player.transform, at);
          lastProgress = tick;
        }
        if (distance(player.transform, at) < bestDistance - 1.5) {
          bestDistance = distance(player.transform, at);
          lastProgress = tick;
        }
        if (tick - lastProgress > 45 * 60) {
          report.outcome = 'stalled';
          break;
        }
        if (tick % (policy === 'newbie' ? 15 : 1) === 0) {
          frame = emptyInput();
          if (world.vehicles!.active !== null) {
            const car = world.vehicles!.cars.get(world.vehicles!.active)!,
              p = car.entity.transform;
            if (!drive || (drive.exit && state.driveArrived)) {
              frame.brake = true;
              frame.interact = car.physics.speed < 0.5;
            } else {
              const nav = world.infected!.nav,
                radius = car.physics.def.width / 2 + 0.25;
              const found = steerRoute(nav, p, at, route, radius, waypoint, Infinity, true);
              if (!found) {
                frame.drive = { throttle: -0.6, steer: 0.6 };
                frame.brake = car.physics.speed > 3;
              } else {
                // Look ahead along the visible route instead of steering around a half-metre cell.
                for (let i = route.pathIndex; i < route.path.length; i++) {
                  const candidate = { x: nav.x(route.path[i]), z: nav.z(route.path[i]) };
                  if (distance(p, candidate) > 8 || !nav.visible(p, candidate, radius)) break;
                  if (distance(p, candidate) >= 3) Object.assign(waypoint, candidate);
                }
                const dx = waypoint.x - p.x,
                  dz = waypoint.z - p.z;
                const delta = dAtan2(dSin(dAtan2(-dz, dx) - p.yaw), dCos(dAtan2(-dz, dx) - p.yaw));
                const reversing = Math.abs(delta) > Math.PI / 2;
                const angle = reversing ? dAtan2(dSin(delta + Math.PI), dCos(delta + Math.PI)) : delta;
                frame.drive = {
                  throttle: reversing ? -0.6 : 0.65,
                  steer: Math.max(
                    -1,
                    Math.min(
                      1,
                      (dAtan((2 * car.physics.def.wheelbase * dSin(angle)) / Math.max(3, dHypot(dx, dz))) / car.physics.def.steering) *
                        (reversing ? -1 : 1),
                    ),
                  ),
                };
                frame.brake = car.physics.speed > (Math.abs(angle) > 0.6 ? 3 : 7);
              }
            }
          } else if (drive) {
            const car = world.vehicles!.cars.get(mission.state.actors[drive.actor]);
            if (car && !(drive.exit && state.driveArrived)) {
              const p = car.entity.transform,
                z = car.physics.def.width / 2 + 0.55;
              const door = { x: p.x + dCos(p.yaw) * 0.2 + dSin(p.yaw) * z, z: p.z - dSin(p.yaw) * 0.2 + dCos(p.yaw) * z };
              frame.move = walker.step(world, door, 0.4, `enter-${car.entity.id}`) ?? frame.move;
              frame.interact = distance(player.transform, door) <= 0.6;
            }
          } else {
            let goal = at,
              stop = Math.min(1, at.radius * 0.5);
            if (trigger.kind === 'items') stop = 0.5;
            if (trigger.kind === 'escort') {
              const follower = world.entities.get(mission.state.actors[trigger.actor]);
              // Walk through the destination so the follower's 2.5 m stop distance fits inside the ring.
              if (follower && distance(follower.transform, at) > at.radius && distance(player.transform, at) < 4) {
                const dx = at.x - follower.transform.x,
                  dz = at.z - follower.transform.z,
                  d = dHypot(dx, dz) || 1;
                goal = { ...at, x: at.x + (dx / d) * 3, z: at.z + (dz / d) * 3 };
              }
            }
            frame.move = walker.step(world, goal, stop, step.id) ?? frame.move;
            const enemy = world
              .infected!.active.filter(e => e.health.current > 0 && !e.hidden && distance(e.transform, player.transform) < 2.6)
              .sort((a, b) => distance(a.transform, player.transform) - distance(b.transform, player.transform))[0];
            const target = enemy ?? (trigger.kind === 'destroy' ? world.entities.get(mission.state.actors[trigger.actor]) : undefined);
            if (target && (policy === 'complete' || rng.next() > 0.15)) {
              strikeAt(frame, target, 'LEFT', player.transform);
            }
          }
        }
        world.applyInput(frame, 'keyboard');
        world.update();
        frame.interact = false;
      }
    }
    stops.forEach(stop => stop());
    world.clearInput();
    report.completed = mission.state.phase === 'result' || mission.state.phase === 'progression';
    if (report.completed) report.outcome = 'complete';
    report.time = mission.state.stats.time;
    report.deaths = mission.state.stats.deaths;
    report.kills = mission.state.stats.kills;
    report.damageTaken = mission.state.stats.damage;
    report.activeObjectives = mission.def.steps.filter(s => mission.state.steps[s.id].status === 'active').map(s => s.id);
    if (level === 'L8' && report.completed && mission.state.result) {
      report.survivorsSaved = mission.state.result.rescued;
      report.survivorsTotal = l8Of(mission)!.state.roster.length;
    }
    report.furthestObjective = report.activeObjectives[0] ?? report.objectiveTimeline.at(-1)?.id ?? report.furthestObjective;
    if (!report.completed) {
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
    if (report.completed && onComplete) onComplete(world, mission.state.result!);
    if (campaign && report.completed && !onComplete) {
      campaign.results ??= {};
      campaign.results[level] = structuredClone(mission.state.result!);
      const weapons = world.entities.get(1)!.weapons!;
      campaign.racks = { LEFT: weapons.LEFT.rack.map(s => s.id), RIGHT: weapons.RIGHT.rack.map(s => s.id) };
      campaign.selectedAction = heldAction(weapons);
      campaign.ownedActions = [...new Set([...campaign.ownedActions, ...campaign.racks.LEFT, ...campaign.racks.RIGHT])];
      if (level === 'L5') campaign.survivors = [...(mission.state.result?.survivors ?? [])];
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

/** Drive the real pickup, encounter group and bus while the mission records checkpoints. */
function runSeven(
  world: SimWorld,
  report: LevelReport,
  maxSeconds: number,
  onComplete?: (world: SimWorld, result: MissionResult) => void,
): LevelReport {
  const bot = new LevelSevenBot(world, report.policy);
  let lastFrame: InputFrame = emptyInput();
  const stop = world.events.on('level.completed', e => {
    if (e.type !== 'level.completed' || e.id !== 'L7') return;
    report.completed = true;
    report.outcome = 'complete';
    report.time = world.tick / 60;
    report.damageTaken = e.result.damage;
    report.survivorsSaved = e.result.rescued;
    report.survivorsTotal = l7EncountersOf(world)!.state.roster.length;
    onComplete?.(world, e.result);
  });
  const deathStop = world.events.on('player.died', () => {
    report.deaths++;
  });
  try {
    for (let tick = 0; tick < maxSeconds * 60 && !report.completed; tick++) {
      followFrustum(world);
      const p = world.entities.get(1)!;
      if (p.health.current <= 0) {
        world.applyInput(emptyInput(), 'keyboard');
        world.update();
        continue;
      }
      report.furthestObjective = l7EncountersOf(world)!.state.started ? 'bus-departure' : 'rocket-pickup';
      const f = report.policy === 'typical' && tick % 6 !== 0 ? lastFrame : bot.sample();
      if (report.policy === 'typical' && tick % 6 === 0) lastFrame = f;
      world.applyInput(f, 'keyboard');
      world.update();
    }
    if (!report.completed) {
      report.time = world.tick / 60;
      report.failures[report.outcome] = 1;
      report.blocker = {
        objective: report.furthestObjective,
        detail: JSON.stringify({
          phase: l7DepartureOf(world)!.state.phase,
          hp: world.entities.get(1)!.health.current,
          roster: l7EncountersOf(world)!.state.roster.map(r => ({ ...r, at: world.entities.get(r.id)?.transform })),
        }),
        player: { ...world.entities.get(1)!.transform },
      };
    }
    return report;
  } finally {
    stop();
    deathStop();
  }
}
