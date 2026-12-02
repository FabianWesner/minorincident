/** Owns the level's QA input policy, built from the shared walker and combat helpers. */
import type { BotFactory } from '../botContract';
import { Walker } from '../../../../../src/debug/bot/Walker';
import { Rng } from '../../../../../src/core/Rng';
import type { Mission } from '../../../../../src/sim/missions/Mission';
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import type { EntitySnapshot, InputFrame } from '../../../../../src/sim/world/types';
import { emptyInput } from '../../../../../src/core/InputFrame';
import { dHypot } from '../../../../../src/core/deterministicMath';
export type L1Profile = 'complete' | 'newbie' | 'idle' | 'evade-only';
export interface L1Report {
  profile: L1Profile;
  seed: number;
  outcome: 'complete' | 'timeout';
  simSeconds: number;
  deaths: number;
  kills: number;
  knockdowns: number;
  damage: number;
  timeline: { id: string; t: number }[];
  /** Living infected, sampled at +0/+60/+120/+240 s after the accident exit. */
  infectedAfterExit: Record<number, number>;
  maxInfected: number;
  exitHeadingsDeg: number[];
  exitIds: number[];
  technicianId: number;
  bites: number;
}
const goals: Record<string, string> = {
  pickup: 'parcel-counter',
  deliver: 'lab-door',
  escape: 'garage-door',
  weapon: 'garage-bat',
  firestation: 'fire-bay-trigger',
};

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => dHypot(a.x - b.x, a.z - b.z);
type Point = { x: number; z: number };
type MissionStep = Mission['def']['steps'][number];
/** Fixed per-run inputs of the L1 policy. */
interface L1Context {
  world: SimWorld;
  mission: Mission;
  profile: L1Profile;
  rng: Rng;
  walker: Walker;
  bike: NonNullable<SimWorld['systems']['vehicles']>['bicycle'] | undefined;
  useBike: boolean;
  newbie: boolean;
  fights: boolean;
  anchor: (name: string) => Point;
  alive: () => EntitySnapshot[];
}
/** The policy's state carried between decisions. */
interface L1State {
  stuck: { at: Point | null; n: number };
  sampleAt: number;
  rode: boolean;
  press: boolean;
  detour: (Point & { until: number }) | null;
  decideAt: number;
  move: Point;
  fight: EntitySnapshot | null;
}
/** Runs one profile to the result screen (or the time limit) and reports. */
export function* l1Frames(
  world: SimWorld,
  mission: Mission,
  profile: L1Profile,
  opts: {
    seed?: number;
    maxSeconds?: number;
    stopWhen?: (mission: Mission) => boolean;
    onExit?: (world: SimWorld, mission: Mission) => void;
    onTick?: (world: SimWorld, mission: Mission) => void;
  } = {},
): Generator<InputFrame, L1Report> {
  const seed = opts.seed ?? world.seed,
    maxTicks = (opts.maxSeconds ?? 900) * 60,
    rng = new Rng(seed, `bot-${profile}`);
  const walker = new Walker(),
    seen = new Set<string>(),
    timeline: L1Report['timeline'] = [];
  const infectedAfterExit: Record<number, number> = {};
  const bike = world.systems.vehicles?.bicycle,
    useBike = profile === 'complete' && !!bike?.entity;
  const state: L1State = {
    stuck: { at: null, n: 0 },
    sampleAt: 0,
    rode: false,
    press: false,
    detour: null,
    decideAt: 0,
    move: { x: 0, z: 0 },
    fight: null,
  };
  let maxInfected = 0,
    bites = 0,
    exitTick = 0;
  const stopBites = world.events.on('outbreak.bite', () => {
    bites++;
  });
  const stopCivTurn = world.events.on('civilian.turned', () => {
    bites++;
  });
  const anchor = (name: string) => mission.def.anchors[name];
  const alive = () => world.systems.infected?.active.filter(e => e.health.current > 0) ?? [];
  const newbie = profile === 'newbie',
    fights = profile === 'complete' || profile === 'newbie';
  const c: L1Context = { world, mission, profile, rng, walker, bike, useBike, newbie, fights, anchor, alive };
  try {
    for (let tick = 0; tick < maxTicks && mission.state.phase !== 'result' && mission.state.phase !== 'progression'; tick++) {
      if (opts.stopWhen?.(mission)) break;
      opts.onTick?.(world, mission);
      const player = world.entities.get(1)!,
        p = player.transform,
        l1 = mission.state.l1!,
        t = world.tick / 60;
      for (const id of mission.state.completedObjectives)
        if (!seen.has(id)) {
          seen.add(id);
          timeline.push({ id, t });
        }
      if (l1.exitIds.length && !exitTick) {
        exitTick = world.tick;
        opts.onExit?.(world, mission);
      }
      if (exitTick)
        for (const s of [0, 60, 120, 240])
          if (!(s in infectedAfterExit) && world.tick - exitTick >= s * 60) infectedAfterExit[s] = alive().length;
      maxInfected = Math.max(maxInfected, alive().length);
      if (mission.state.phase === 'cinematic') {
        yield structuredClone(world.deviceInput);
        continue;
      }
      if (player.health.current <= 0) {
        world.setInput({ move: { x: 0, z: 0 }, interact: false });
        yield structuredClone(world.deviceInput);
        continue;
      }
      const idle = profile === 'idle' && l1.delivered;
      if (idle) {
        world.setInput({ move: { x: 0, z: 0 }, interact: false, left: { down: false, held: false, up: false } });
        yield structuredClone(world.deviceInput);
        continue;
      }
      const reaction = newbie ? 15 : 1;
      if (world.tick >= state.decideAt) {
        state.decideAt = world.tick + reaction;
        l1Decide(c, state, player, l1);
      }
      l1Input(world, state, p);
      yield structuredClone(world.deviceInput);
    }
  } finally {
    stopBites();
    stopCivTurn();
  }
  world.clearInput();
  return l1Report(mission, profile, seed, { timeline, infectedAfterExit, maxInfected, bites });
}

/** The run's report from the mission stats plus the counters the policy kept. */
function l1Report(
  mission: Mission,
  profile: L1Profile,
  seed: number,
  kept: Pick<L1Report, 'timeline' | 'infectedAfterExit' | 'maxInfected' | 'bites'>,
): L1Report {
  const { timeline, infectedAfterExit, maxInfected, bites } = kept;
  return {
    profile,
    seed,
    outcome: mission.state.phase === 'result' || mission.state.phase === 'progression' ? 'complete' : 'timeout',
    simSeconds: mission.state.stats.time,
    deaths: mission.state.stats.deaths,
    kills: mission.state.stats.kills,
    knockdowns: mission.state.stats.knockdowns,
    damage: mission.state.stats.damage,
    timeline,
    infectedAfterExit,
    maxInfected,
    exitHeadingsDeg: [...mission.state.l1!.exitHeadingsDeg],
    exitIds: [...mission.state.l1!.exitIds],
    technicianId: mission.state.l1!.techId,
    bites,
  };
}

/** One policy decision: pick the fight target, unjam the bicycle, choose the goal and walk toward it. */
function l1Decide(c: L1Context, s: L1State, player: EntitySnapshot, l1: NonNullable<Mission['state']['l1']>): void {
  const { world, mission, rng, walker, bike, newbie, fights, anchor, alive } = c,
    p = player.transform,
    stuck = s.stuck;
  const step = mission.def.steps.find(s => mission.state.steps[s.id].status === 'active');
  const threats = alive()
    .filter(e => !e.hidden && !e.infected?.hidden && dist(e.transform, p) <= 9 && world.systems.infected!.nav.visible(p, e.transform, 0))
    .sort((a, b) => dist(a.transform, p) - dist(b.transform, p));
  const nearest = threats[0];
  s.fight = fights && nearest && dist(nearest.transform, p) <= 2.6 && (!newbie || rng.next() > 0.15) ? nearest : null;
  s.press = false;
  if (bike?.riding) s.rode = true;
  // A jammed bicycle (wide turns against corners): after 3 s without progress the courier steps off and walks.
  // Decision ticks can shift after a cinematic or respawn; do not require an exact modulo tick.
  if (world.tick >= s.sampleAt) {
    s.sampleAt = world.tick + 60;
    if (stuck.at && dist(stuck.at, p) < 0.6 && s.move.x * s.move.x + s.move.z * s.move.z > 0) stuck.n++;
    else stuck.n = 0;
    stuck.at = { x: p.x, z: p.z };
  }
  if (bike?.riding && stuck.n >= 3) {
    s.press = true;
    stuck.n = 0;
  } else if (stuck.n >= 3 && step) {
    const at = walker.detour(world, anchor(goals[step.id]), nearest?.transform);
    s.detour = at ? { ...at, until: world.tick + 240 } : null;
    stuck.n = 0;
  }
  const { goal, stop, key } = l1Goal(c, s, step, nearest, threats, player, l1);
  const dir = goal ? walker.step(world, goal, stop, key) : null;
  // Hold a normal keyboard direction between novice decisions; fractional waypoint braking
  // made the courier creep toward the bat while faster infected caught up from behind.
  if (newbie && dir) {
    const length = dHypot(dir.x, dir.z);
    if (length) {
      dir.x /= length;
      dir.z /= length;
    }
  }
  // Both profiles follow the objective while fending off pursuers (E19-AC14).
  // The newbie adds its reaction/miss/detour handicaps to this same base policy.
  s.move = dir ?? { x: 0, z: 0 };
}

/** The walk goal for this decision: the active objective, the bicycle, or a detour away from a winning crowd. */
function l1Goal(
  c: L1Context,
  s: L1State,
  step: MissionStep | undefined,
  nearest: EntitySnapshot | undefined,
  threats: EntitySnapshot[],
  player: EntitySnapshot,
  l1: NonNullable<Mission['state']['l1']>,
): { goal: Point | null; stop: number; key: string } {
  const { world, mission, profile, rng, walker, bike, useBike, newbie, anchor } = c,
    p = player.transform;
  let goal: Point | null = null,
    stop = 1.2,
    key = step?.id ?? 'wait';
  if (step) goal = anchor(goals[step.id]);
  else if (l1.delivered && !l1.exitIds.length) {
    goal = anchor('lab-door');
    stop = 3;
    key = 'calm';
  }
  if (step?.id === 'deliver' || step?.id === 'pickup') stop = 0.9;
  if (step?.id === 'firestation') stop = 0.25;
  // The courier rides from bike-start through the depot to the facility; it auto-dismounts at the no-bike zone edge.
  if (useBike && !s.rode && !bike!.riding && !l1.delivered && step && (step.id === 'pickup' || step.id === 'deliver')) {
    const at = bike!.entity!.transform;
    if (dist(at, p) <= 1.4) s.press = true;
    else {
      goal = { x: at.x, z: at.z };
      stop = 1;
      key = 'to-bike';
    }
  }
  if (s.detour && (world.tick > s.detour.until || dist(p, s.detour) < 1)) {
    s.detour = null;
    walker.reset();
  }
  const enteringBay = profile === 'evade-only' && step?.id === 'firestation' && dist(p, anchor('fire-bay-trigger')) <= 14;
  if (enteringBay && s.detour) {
    s.detour = null;
    walker.reset();
  }
  // Retreat along a connected route if a crowd is winning; fight isolated blockers.
  if (
    !enteringBay &&
    !s.detour &&
    goal &&
    nearest &&
    player.health.current < 35 &&
    threats.filter(e => dist(e.transform, p) < 4).length >= 3
  ) {
    const at = walker.detour(world, goal, nearest.transform);
    if (at) s.detour = { ...at, until: world.tick + 180 };
  }
  if (newbie) {
    if (!nearest && !s.detour && rng.next() < 0.0006) {
      const names = Object.keys(mission.def.anchors);
      const a = anchor(names[Math.floor(rng.next() * names.length)]);
      s.detour = { x: a.x, z: a.z, until: world.tick + 360 };
    }
  }
  // Raw away-vectors can drive into the garage wall forever. Choose an actual connected escape route.
  // Once near the bay, keep running toward shelter with normal input instead of relying on an ending auto-walk.
  if (profile === 'evade-only' && !enteringBay && !s.detour && nearest && dist(nearest.transform, p) < 8 && goal) {
    const at = walker.detour(world, goal, nearest.transform);
    if (at) s.detour = { ...at, until: world.tick + 240 };
  }
  if (s.detour) {
    goal = s.detour;
    stop = 0.8;
    key = `detour-${s.detour.until}`;
    s.fight = null;
  }
  return { goal, stop, key };
}

/** Applies the held move and, while a fight target lives, bats it without approaching. */
function l1Input(world: SimWorld, s: L1State, p: Point): void {
  const target = s.fight && s.fight.health.current > 0 ? s.fight : null;
  if (target) {
    // Keep heading for the objective while batting a pursuer; do not auto-approach it and stop in the crowd.
    const dx = target.transform.x - p.x,
      dz = target.transform.z - p.z,
      length = dHypot(dx, dz) || 1;
    world.setInput({
      move: s.move,
      interact: s.press,
      aimSource: 'keyboard',
      aim: { x: dx / length, z: dz / length },
      aimPoint: { x: target.transform.x, z: target.transform.z },
      left: { down: false, held: true, up: false },
    });
  } else {
    world.setInput({ move: s.move, interact: s.press, left: { down: false, held: false, up: false } });
  }
}

/** The same policy generator used by the headless L1 runner. */
export class LevelOneBot {
  private readonly frames: ReturnType<typeof l1Frames>;
  finished = false;
  constructor(
    world: SimWorld,
    readonly profile: L1Profile = 'complete',
  ) {
    this.frames = l1Frames(world, world.systems.missions!, profile);
  }
  sample(): InputFrame {
    const next = this.frames.next();
    this.finished = !!next.done;
    return next.done ? emptyInput() : next.value;
  }
  dispose(): void {
    this.frames.return(undefined as never);
  }
}

/** Browser/debug factory for this level's supported policies. */
export const qaBot = {
  id: 'L1',
  create: ((world, policy) =>
    !policy || ['complete', 'newbie', 'idle'].includes(policy)
      ? new LevelOneBot(world, policy as L1Profile | undefined)
      : undefined) as BotFactory,
};
