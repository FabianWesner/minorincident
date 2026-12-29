/**
 * Threat census building blocks shared by the sim observer (tools/qa/accept/observer.ts), the threat verdicts and their
 * self-test: spawn identities, phase rows and receipts, follower wait/pace receipts, blocked windows, flags, the
 * independent path probe and the physical path entry. Nothing here knows a level; per-level census rules live in the
 * level probes (tools/qa/acceptance/levels).
 */
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../src/sim/world/types';
import type { NavGrid } from '../../../src/sim/nav/NavGrid';
import { armouredContacts } from '../../../src/data/vehicles';
import { measureFollowerPaceGroup, measureFollowerWait, type FollowerSpeed, type PaceSample } from './followerPace';
export { median } from './statistics';
/** Pool reuse is a new spawn; chunk and corpse clones retain the preceding spawn's identity. */
export class SpawnIdentities {
  private readonly records = new WeakMap<EntitySnapshot, string>();
  private readonly ids = new Map<number, string>();
  private serial = 0;
  constructor(private readonly onBirth: () => void = () => {}) {}
  spawn(e: EntitySnapshot): string {
    const token = `${e.id}@${++this.serial}`;
    this.records.set(e, token);
    this.ids.set(e.id, token);
    this.onBirth();
    return token;
  }
  identity(e: EntitySnapshot): string {
    const saved = this.records.get(e);
    if (saved) return saved;
    // Chunk streaming serializes living actors and restores them as new
    // objects without calling ai.spawn. Numeric IDs remain reserved for that
    // actor; the spawn hook explicitly assigns a new token on pool reuse.
    const previous = this.ids.get(e.id);
    if (previous) {
      this.records.set(e, previous);
      return previous;
    }
    return this.spawn(e);
  }
}
export interface Position {
  identity: string;
  id: number;
  x: number;
  z: number;
  playerX: number;
  playerZ: number;
  diagnostic?: Record<string, unknown>;
}
export interface Snapshot {
  tick: number;
  alive: number;
  reachable: number;
  playerX: number;
  playerZ: number;
  positions: Position[];
}
export interface BlockedWindow {
  streakStart: number | null;
  maxBlockedSeconds: number;
  blockedEvidence: Snapshot | null;
}
export function observeBlocked(window: BlockedWindow, snapshot: Snapshot): void {
  if (snapshot.alive > 0 && (snapshot.alive - snapshot.reachable) / snapshot.alive > 0.3) {
    window.streakStart ??= snapshot.tick;
    const seconds = (snapshot.tick - window.streakStart) / 60;
    if (seconds > window.maxBlockedSeconds) {
      window.maxBlockedSeconds = seconds;
      window.blockedEvidence = snapshot;
    }
  } else window.streakStart = null;
}
/** Walking excludes a parked formation and physical incapacitation, but keeps a lagger's zero-speed samples. */
export function isWalkingSample(speed: number, leaderSpeed: number, lagging: boolean, incapacitated: boolean): boolean {
  return leaderSpeed > 0.2 && !incapacitated && (speed > 0.1 || lagging);
}
export interface PhaseRow extends BlockedWindow {
  legalPaths?: { firstTick: number; lastTick: number; samples: number; minimumPercent: number; worstTick: number; blockedIds: number[] };
  boundedPaths?: {
    samples: number;
    minimumPercent: number;
    worstTick: number;
    nearby: number;
    reachable: number;
    blockedIds: number[];
    blockedPositions?: Position[];
  };
  key: string;
  label: string;
  threat: boolean;
  start: number;
  ticks: number;
  lastActive: number;
  spawned: number;
  initial: number;
  seen: Set<string>;
  reachable: Set<string>;
  near: Set<string>;
  attacks: number;
  groupAttacks: number;
  firstAttack: number | null;
  firstGroupAttack: number | null;
  followers: Map<number, PaceSample[]>;
  last: Snapshot | null;
  /** r42-arenas: ids of chasing infected within 6 m of the courier that did not move for 30 s. */
  stuckChasers?: Set<number>;
}
export interface PhaseReceipt {
  legalPaths?: PhaseRow['legalPaths'];
  boundedPaths?: PhaseRow['boundedPaths'];
  key: string;
  label: string;
  threat: boolean;
  startSeconds: number;
  seconds: number;
  spawned: number;
  initial: number;
  observed: number;
  reachableEver: number;
  within2_5m: number;
  attacks: number;
  attacksPerMinute: number;
  firstAttackSeconds: number | null;
  groupAttacks: number;
  groupAttacksPerMinute: number;
  firstGroupAttackSeconds: number | null;
  followerSpeeds: FollowerSpeed[];
  followerMin: number | null;
  followerMedian: number | null;
  maxBlockedSeconds: number;
  blockedEvidence: Snapshot | null;
  last: Snapshot | null;
  flags: string[];
  /** r42-arenas: chasing infected within 6 m of the courier that stood still for 30 s (a safe pocket); each id also adds the STUCK_CHASER_OVER_30_SECONDS flag. */
  stuckChasers?: number[];
}
export interface FollowerWaitReceipt {
  escortTicks: number;
  stationaryFarTicks: number;
  upperBoundPercent: number | null;
  arenaWaitTicks: number;
  followers: { id: number; escortTicks: number; stationaryFarTicks: number }[];
  windows?: {
    key: string;
    escortTicks: number;
    stationaryFarTicks: number;
    arenaWaitTicks: number;
    first?: { tick: number; playerX: number; playerZ: number; followerId: number; followerX: number; followerZ: number };
  }[];
  /** Seeded route metrics: 2 Hz Euclidean player/follower gaps and resolved courier reversals toward a follower over 10 m away. */
  paceWindows?: {
    key: string;
    samples: number;
    p50GapM: number | null;
    p90GapM: number | null;
    maxGapM: number | null;
    waitingTicks: number;
    backtrackTicks: number;
    stuckFollowers: { id: number; maxSeconds: number; geometryContactTicks: number; bodyContactTicks: number }[];
  }[];
  prompts?: { wait: number; attack: number; lost: number };
}
/** Standing during combat is included, so this bounds actual babysitting from
 * above. Passing the bound proves the <=10% waiting-share requirement. */
/** Progress of `p` along an authored escort polyline (nearest segment; `preferredSegment` keeps the search to its neighbours). */
export function escortProgress(
  points: readonly { x: number; z: number }[] | undefined,
  p: { x: number; z: number },
  preferredSegment?: number,
): { progress: number; distance: number; segment: number } | null {
  if (!points || points.length < 2) return null;
  let progress = 0,
    bestDistance = Infinity,
    offset = 0,
    segment = 0;
  for (let i = 1; i < points.length; i++) {
    if (preferredSegment !== undefined && Math.abs(i - 1 - preferredSegment) > 1) {
      offset += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
      continue;
    }
    const a = points[i - 1],
      b = points[i],
      dx = b.x - a.x,
      dz = b.z - a.z,
      length2 = dx * dx + dz * dz,
      length = Math.sqrt(length2);
    const t = length2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / length2)) : 0;
    const d = Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
    if (d < bestDistance) {
      bestDistance = d;
      progress = offset + length * t;
      segment = i - 1;
    }
    offset += length;
  }
  return { progress, distance: bestDistance, segment };
}
export function followerWaitFlags(wait: Pick<FollowerWaitReceipt, 'escortTicks' | 'stationaryFarTicks'> | undefined): string[] {
  if (!wait || !wait.escortTicks) return ['FOLLOWER_WAIT_UNOBSERVED'];
  return measureFollowerWait(wait.escortTicks, wait.stationaryFarTicks).pass === false ? ['FOLLOWER_WAIT_UPPER_BOUND_OVER_10_PERCENT'] : [];
}

// Five seconds of walking at the observer's 2 Hz cadence. Retain shorter raw
// samples, but do not compare a one-step arrival correction with a whole route.
export const followerSampleMinimum = 10;
export function phaseFlags(
  p: Pick<PhaseReceipt, 'threat' | 'attacks' | 'maxBlockedSeconds' | 'followerSpeeds' | 'followerMedian'> &
    Partial<Pick<PhaseReceipt, 'groupAttacks' | 'stuckChasers'>>,
  companionIds: readonly number[] = [],
): string[] {
  const flags: string[] = [];
  if (p.stuckChasers?.length) flags.push('STUCK_CHASER_OVER_30_SECONDS');
  if (p.threat && p.attacks + (p.groupAttacks ?? 0) === 0) flags.push('ZERO_ATTACKS');
  if (p.threat && p.maxBlockedSeconds > 20) flags.push('UNREACHABLE_SHARE_OVER_30_PERCENT_FOR_OVER_20_SECONDS');
  for (const follower of measureFollowerPaceGroup(p.followerSpeeds, companionIds).rows)
    if (follower.pass === false) flags.push(`SLOW_FOLLOWER:${follower.id}`);
  return flags;
}

/** A chaser within the occupied APC's real hull-attack envelope is engaging
 * the player's vehicle, even though the hidden driver is several metres away. */
export function isVehicleHullAttacker(
  inVehicle: boolean,
  hullDistance: number,
  aware: boolean,
  visible: boolean,
  incapacitated: boolean,
): boolean {
  return inVehicle && aware && visible && !incapacitated && hullDistance <= armouredContacts.surroundReach;
}
/** Preserve the r42 on-foot safe-pocket window (including the L4 shelf case). */
export function isWithinChaserDetectionRange(distance: number): boolean {
  return distance >= 2.8 && distance <= 6;
}

/** Seconds an attack start on the courier keeps its source counted as an active attacker (the census samples at 2 Hz). */
export const queueAttackerSeconds = 3;
/**
 * A chaser queued behind active attackers is in the crowd, not in a safe pocket: some body that is attacking the
 * courier right now stands on the chaser's straight approach (between it and the courier, within both radii of the
 * line). L7's passive bus stop held two screamer Alphas 3-4 m out behind ~30 runners in her contact ring for 1,000 s.
 * The front body of a crowd walled off from the courier attacks nobody, so it and everyone behind it still count.
 */
export function isQueuedBehindAttackers(
  chaser: { x: number; z: number; radius: number },
  courier: { x: number; z: number },
  attackers: readonly { x: number; z: number; radius: number }[],
): boolean {
  const dx = courier.x - chaser.x,
    dz = courier.z - chaser.z,
    length2 = dx * dx + dz * dz;
  if (length2 <= 0) return false;
  return attackers.some(a => {
    const t = ((a.x - chaser.x) * dx + (a.z - chaser.z) * dz) / length2;
    if (t <= 0 || t >= 1) return false;
    const px = chaser.x + dx * t - a.x,
      pz = chaser.z + dz * t - a.z;
    return px * px + pz * pz < (chaser.radius + a.radius) ** 2;
  });
}

/** Read-only queries run on a separate native NavGrid, retaining the exact baked mask/walls/live blockers.
 * Calling path() on the live grid changes resumable A* work and can change the completion policy's outcome. */
export class PathProbe {
  private readonly grids = new WeakMap<NavGrid, Map<number, { revision: number; x: number; z: number; grid: NavGrid }>>();
  private readonly route: number[] = [];
  private lastLength = Infinity;
  /** The cached body-clear variant of `source` that bounded queries use for `radius`. */
  bodyGrid(source: NavGrid, radius: number): NavGrid {
    const clearance = Math.max(source.clearance, radius);
    let variants = this.grids.get(source);
    if (!variants) this.grids.set(source, (variants = new Map()));
    let saved = variants.get(clearance);
    if (!saved || saved.revision !== source.revision || saved.x !== source.center.x || saved.z !== source.center.z) {
      saved = { revision: source.revision, x: source.center.x, z: source.center.z, grid: source.withClearance(clearance) };
      variants.set(clearance, saved);
    }
    return saved.grid;
  }
  distance(source: NavGrid, entity: EntitySnapshot, goal: { x: number; z: number }, destinationRadiusM?: number): number {
    return this.query(source, entity, goal, 1e9, [], destinationRadiusM) ? this.lastLength : Infinity;
  }
  query(
    source: NavGrid,
    entity: EntitySnapshot,
    goal: { x: number; z: number },
    maxStretch = Infinity,
    authoredPath: readonly { x: number; z: number }[] = [],
    destinationRadiusM?: number,
  ): boolean {
    this.lastLength = Infinity;
    const radius = entity.combat?.radius ?? 0.35;
    const start = authoredPath.at(-1) ?? entity.transform;
    let prefix = 0,
      previous = entity.transform;
    for (const point of authoredPath) {
      prefix += Math.hypot(point.x - previous.x, point.z - previous.z);
      previous = { ...previous, ...point };
    }
    const limit = Number.isFinite(maxStretch)
      ? maxStretch * Math.hypot(goal.x - entity.transform.x, goal.z - entity.transform.z) + 1e-8
      : Infinity;
    if (prefix > limit) return false;
    // A narrow runner grid can select a gap an Alpha's body cannot traverse.
    // Bounded physical paths use at least that actor's actual clearance.
    const nav = this.bodyGrid(source, Number.isFinite(maxStretch) ? radius : 0);
    if (nav.visible(start, goal, radius)) {
      this.lastLength = prefix + Math.hypot(goal.x - start.x, goal.z - start.z);
      return this.lastLength <= limit;
    }
    // L1's pursuit uses startCell, other archetypes use nearestCell with body visibility.
    const from = entity.infected?.human ? nav.startCell(start, radius * 0.6) : nav.nearestCell(start.x, start.z, radius);
    const to = nav.nearestCell(goal.x, goal.z, destinationRadiusM);
    if (from < 0 || to < 0) return false;
    // Exhaustive on the independent grid: an exhausted per-tick AI work budget is not proof of no path.
    if (!nav.path(from, to, this.route, Infinity)) return false;
    if (!Number.isFinite(maxStretch)) return true;
    // path() omits its starting cell. An actor offset inside that cell can
    // need its centre before rounding the first corner; skipping it can
    // reject a continuous body-clear route within the unchanged bound.
    this.route.unshift(from);
    // A* uses four-neighbour grid cells. Production steer() cuts visible
    // corners; summing every cell overstates the length of a valid walk.
    // Prove a continuous body-clear polyline with the same40-cell look-ahead.
    const position = { x: start.x, z: start.z },
      point = { x: 0, z: 0 };
    let cursor = -1,
      length = prefix;
    while (cursor < this.route.length - 1) {
      let next = Math.min(this.route.length - 1, cursor + 40);
      for (; next > cursor; next--) {
        point.x = nav.x(this.route[next]);
        point.z = nav.z(this.route[next]);
        if (nav.visible(position, point, radius)) break;
      }
      if (next <= cursor) return false;
      length += Math.hypot(point.x - position.x, point.z - position.z);
      if (length > limit) return false;
      position.x = point.x;
      position.z = point.z;
      cursor = next;
    }
    // Keep the native nearest-cell goal convention: a melee attacker need
    // not occupy the courier's centre (which may have narrower clearance).
    this.lastLength = length + Math.hypot(goal.x - position.x, goal.z - position.z);
    return this.lastLength <= limit;
  }
}

/** Prove a short entry into the baked grid using the canonical full-radius static sweep.
 * Dynamic/rotated prop AABBs can cover a physically clear start; no actor is moved. */
export function physicalPathEntry(
  world: SimWorld,
  entity: EntitySnapshot,
  grid: NavGrid,
  skip?: (entity: EntitySnapshot) => boolean,
): { x: number; z: number } | undefined {
  const p = entity.transform,
    radius = entity.combat?.radius ?? 0.35;
  if (
    entity.pendingAdmission ||
    entity.infected?.perched ||
    skip?.(entity) ||
    grid.clear(p.x, p.z, radius) ||
    Math.abs(p.y - 0.7 - (world.systems.districts?.groundHeight(p.x, p.z) ?? 0)) > 0.2 ||
    !world.solids.clear(p, radius, entity.id, false, 0.02)
  )
    return undefined;
  let best: { x: number; z: number } | undefined,
    length = 4;
  for (let dz = -8; dz <= 8; dz++)
    for (let dx = -8; dx <= 8; dx++) {
      const cell = grid.cell(p.x + dx * 0.5, p.z + dz * 0.5);
      if (cell < 0 || grid.blocked[cell]) continue;
      const x = grid.x(cell),
        z = grid.z(cell),
        distance = Math.hypot(x - p.x, z - p.z);
      if (
        distance < 0.001 ||
        distance >= length ||
        Math.abs((world.systems.districts?.groundHeight(x, z) ?? 0) + 0.7 - p.y) > 0.2 ||
        !world.solids.clear({ x, z, y: p.y }, radius, entity.id, false, 0.02) ||
        world.solids.sweep(entity, { x: (x - p.x) / distance, z: (z - p.z) / distance }, distance, radius, false, false) < distance - 0.001
      )
        continue;
      best = { x, z };
      length = distance;
    }
  return best;
}
