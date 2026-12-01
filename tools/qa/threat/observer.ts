import { actorRadius } from '../../../src/sim/world/SolidRegistry';
import { observeAttackStarts } from './attackStarts';
import { Status } from '../../../src/sim/combat/Status';
import type { SimWorld } from '../../../src/sim/world/SimWorld';
import type { EntitySnapshot } from '../../../src/sim/world/types';
import type { L6State } from '../../../src/levels/L6/state';
import type { RunnerLevel } from '../../sim-runner/levels';
import type { NavGrid } from '../../../src/sim/ai/NavGrid';
import { phases, threatSteps, type Phase } from './phases';
import { WaveObserver } from './waves';
import { l3 } from '../../../src/levels/L3/data';
import { l5 } from '../../../src/levels/L5/data';
import { infectedDef } from '../../../src/data/infected';
import { apcDurability } from '../../../src/data/vehicles';
import { l8GateClosed, l8Route, l8EnclosureFootprints, inRect, type L8GateContext } from '../../../src/levels/L8/data/bosses';
import { l8Of } from '../../../src/levels/L8/access';
import { l10EncountersOf } from '../../../src/levels/L10/services';

export const median = (values: readonly number[]): number | null => {
  const sorted = [...values].sort((a, b) => a - b), n = sorted.length;
  return n ? (sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2 : null;
};
/** Pool reuse is a new spawn; chunk and corpse clones retain the preceding spawn's identity. */
export class SpawnIdentities {
  private readonly records = new WeakMap<EntitySnapshot, string>();
  private readonly ids = new Map<number, string>();
  private serial = 0;
  constructor(private readonly onBirth: () => void = () => {}) {}
  spawn(e: EntitySnapshot): string {
    const token = `${e.id}@${++this.serial}`;
    this.records.set(e, token); this.ids.set(e.id, token); this.onBirth(); return token;
  }
  identity(e: EntitySnapshot): string {
    const saved = this.records.get(e); if (saved) return saved;
    // Chunk streaming serializes living actors and restores them as new
    // objects without calling ai.spawn. Numeric IDs remain reserved for that
    // actor; the spawn hook explicitly assigns a new token on pool reuse.
    const previous = this.ids.get(e.id);
    if (previous) { this.records.set(e, previous); return previous; }
    return this.spawn(e);
  }
}
export interface Position { identity: string; id: number; x: number; z: number; playerX: number; playerZ: number; diagnostic?: Record<string, unknown> }
export interface Snapshot { tick: number; alive: number; reachable: number; playerX: number; playerZ: number; positions: Position[] }
export interface BlockedWindow { streakStart: number | null; maxBlockedSeconds: number; blockedEvidence: Snapshot | null }
export function observeBlocked(window: BlockedWindow, snapshot: Snapshot): void {
  if (snapshot.alive > 0 && (snapshot.alive - snapshot.reachable) / snapshot.alive > .3) {
    window.streakStart ??= snapshot.tick;
    const seconds = (snapshot.tick - window.streakStart) / 60;
    if (seconds > window.maxBlockedSeconds) { window.maxBlockedSeconds = seconds; window.blockedEvidence = snapshot; }
  } else window.streakStart = null;
}
/** An escape-step infected inside a pen is not a route threat while both pen doors are shut. */
export function isConfinedInClosedL8Pen(position: { x: number; z: number }, context: L8GateContext): boolean {
  return l8Route.some(stage => inRect(position, stage.zone)
    && l8GateClosed(`${stage.id}.entry`, context)
    && l8GateClosed(`${stage.id}.exit`, context));
}
/** c1-l8: an authored arena animal waiting in its own enclosure (e.g. the elephant before its yard fight) is physically
 * sealed when its whole body-clear region on `grid` lies inside that enclosure's footprint and does not hold the courier. */
export function isSealedInL8Enclosure(grid: NavGrid, at: { x: number; z: number }, courier: { x: number; z: number }): boolean {
  const pen = l8EnclosureFootprints.find(r => inRect(at, r)), start = grid.nearestCell(at.x, at.z);
  if (!pen || start < 0 || grid.blocked[start]) return false;
  const goal = grid.nearestCell(courier.x, courier.z), seen = new Uint8Array(grid.width * grid.depth), queue = [start];
  seen[start] = 1;
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    if (cell === goal || !inRect({ x: grid.x(cell), z: grid.z(cell) }, pen)) return false;
    const cx = cell % grid.width, cz = (cell - cx) / grid.width;
    for (const [nx, nz] of [[cx + 1, cz], [cx - 1, cz], [cx, cz + 1], [cx, cz - 1]]) {
      if (nx < 0 || nz < 0 || nx >= grid.width || nz >= grid.depth) continue;
      const next = nz * grid.width + nx;
      if (!seen[next] && !grid.blocked[next]) { seen[next] = 1; queue.push(next); }
    }
  }
  return true;
}
/** Walking excludes a parked formation and physical incapacitation, but keeps a lagger's zero-speed samples. */
export function isWalkingSample(speed: number, leaderSpeed: number, lagging: boolean, incapacitated: boolean): boolean {
  return leaderSpeed > .2 && !incapacitated && (speed > .1 || lagging);
}
interface Row extends BlockedWindow {
  legalPaths?: { firstTick: number; lastTick: number; samples: number; minimumPercent: number; worstTick: number; blockedIds: number[] };
  boundedPaths?: { samples: number; minimumPercent: number; worstTick: number; nearby: number; reachable: number; blockedIds: number[]; blockedPositions?: Position[] };
  key: string; label: string; threat: boolean; start: number; ticks: number; lastActive: number;
  spawned: number; initial: number; seen: Set<string>; reachable: Set<string>; near: Set<string>;
  attacks: number; groupAttacks: number; firstAttack: number | null; firstGroupAttack: number | null; followers: Map<number, number[]>;
  last: Snapshot | null;
  /** r42-arenas: ids of chasing infected within 6 m of the courier that did not move for 30 s. */
  stuckChasers?: Set<number>;
}
export interface PhaseReceipt {
  legalPaths?: Row['legalPaths'];
  boundedPaths?: Row['boundedPaths'];
  key: string; label: string; threat: boolean; startSeconds: number; seconds: number; spawned: number; initial: number;
  observed: number; reachableEver: number; within2_5m: number; attacks: number; attacksPerMinute: number; firstAttackSeconds: number | null;
  groupAttacks: number; groupAttacksPerMinute: number; firstGroupAttackSeconds: number | null;
  followerSpeeds: { id: number; samples: number; median: number }[]; followerMin: number | null; followerMedian: number | null;
  maxBlockedSeconds: number; blockedEvidence: Snapshot | null; last: Snapshot | null; flags: string[];
  /** r42-arenas: chasing infected within 6 m of the courier that stood still for 30 s (a safe pocket); each id also adds the STUCK_CHASER_OVER_30_SECONDS flag. */
  stuckChasers?: number[];
}
export interface FollowerWaitReceipt {
  escortTicks: number; stationaryFarTicks: number; upperBoundPercent: number | null; arenaWaitTicks: number;
  followers: { id: number; escortTicks: number; stationaryFarTicks: number }[];
  windows?: { key: string; escortTicks: number; stationaryFarTicks: number; arenaWaitTicks: number; first?: { tick: number; playerX: number; playerZ: number; followerId: number; followerX: number; followerZ: number } }[];
  /** Seeded route metrics: 2 Hz Euclidean player/follower gaps and resolved courier reversals toward a follower over 10 m away. */
  paceWindows?: { key: string; samples: number; p50GapM: number | null; p90GapM: number | null; maxGapM: number | null; waitingTicks: number; backtrackTicks: number; stuckFollowers: { id: number; maxSeconds: number; geometryContactTicks: number; bodyContactTicks: number }[] }[];
  prompts?: { wait: number; attack: number; lost: number };
}
/** Standing during combat is included, so this bounds actual babysitting from
 * above. Passing the bound proves the <=10% waiting-share requirement. */
export function followerWaitFlags(wait: Pick<FollowerWaitReceipt, 'escortTicks' | 'stationaryFarTicks'> | undefined): string[] {
  if (!wait || !wait.escortTicks) return ['FOLLOWER_WAIT_UNOBSERVED'];
  return wait.stationaryFarTicks > .1 * wait.escortTicks ? ['FOLLOWER_WAIT_UPPER_BOUND_OVER_10_PERCENT'] : [];
}

const escortPaths: Partial<Record<RunnerLevel, readonly { x: number; z: number }[]>> = {
  L6: [{ x: 0, z: 4 }, { x: 6, z: 15 }, { x: 25, z: 15 }, { x: 246, z: 15 }, { x: 273, z: 15 }],
  L7: [{ x: 259, z: 15 }, { x: 88, z: 15 }, { x: 88, z: 46 }, { x: -30, z: 47 }, { x: -36, z: 47 }, { x: -36, z: 41.7 }, { x: -50, z: 41.7 }, { x: -50, z: 47 }, { x: -74, z: 47 }],
};
function escortProgress(level: RunnerLevel, p: { x: number; z: number }, preferredSegment?: number): { progress: number; distance: number; segment: number } | null {
  const zooPath = level === 'L8' ? l8Route.flatMap(stage => {
    const x = (stage.zone.x0 + stage.zone.x1) / 2, z = (stage.zone.z0 + stage.zone.z1) / 2;
    return [...stage.nodes, { x, z }, ...(stage.exit ? [{ x: stage.exit.x, z: stage.exit.z }] : [])];
  }) : undefined;
  const points = escortPaths[level] ?? zooPath;
  if (!points || points.length < 2) return null;
  let progress = 0, bestDistance = Infinity, offset = 0, segment = 0;
  for (let i = 1; i < points.length; i++) {
    if (preferredSegment !== undefined && Math.abs((i - 1) - preferredSegment) > 1) { offset += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z); continue; }
    const a = points[i - 1], b = points[i], dx = b.x - a.x, dz = b.z - a.z, length2 = dx * dx + dz * dz, length = Math.sqrt(length2);
    const t = length2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / length2)) : 0;
    const d = Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
    if (d < bestDistance) { bestDistance = d; progress = offset + length * t; segment = i - 1; }
    offset += length;
  }
  return { progress, distance: bestDistance, segment };
}
// Five seconds of walking at the observer's 2 Hz cadence. Retain shorter raw
// samples, but do not compare a one-step arrival correction with a whole route.
export const followerSampleMinimum = 10;
export const followerPaceChecks: Partial<Record<RunnerLevel, { phase: string; ids: readonly number[] }>> = {
  L5: { phase: 'phase/search', ids: [28, 31] },
  L7: { phase: 'phase/encounters', ids: [60, 63] },
  L8: { phase: 'phase/breached', ids: [354, 359, 362, 363, 364, 365, 366] },
};
/** The moving native route must cover every reported follower, even when the
 * passive combat route keeps the courier still or loses the escort cohort. */
export function followerCoverageFlags(level: RunnerLevel, phases: readonly Pick<PhaseReceipt, 'key' | 'followerSpeeds' | 'followerMedian'>[]): string[] {
  const check = followerPaceChecks[level]; if (!check) return [];
  const row = phases.find(p => p.key === check.phase), flags: string[] = [];
  for (const id of check.ids) {
    const follower = row?.followerSpeeds.find(f => f.id === id);
    if (!follower || follower.samples < followerSampleMinimum || !row?.followerMedian) flags.push(`${check.phase}:FOLLOWER_PACE_UNOBSERVED:${id}`);
    else if (follower.median < .95 * row.followerMedian) flags.push(`${check.phase}:SLOW_FOLLOWER:${id}`);
  }
  return flags;
}
export function phaseFlags(p: Pick<PhaseReceipt, 'threat' | 'attacks' | 'maxBlockedSeconds' | 'followerSpeeds' | 'followerMedian'> & Partial<Pick<PhaseReceipt, 'groupAttacks' | 'stuckChasers'>>): string[] {
  const flags: string[] = [];
  if (p.stuckChasers?.length) flags.push('STUCK_CHASER_OVER_30_SECONDS');
  if (p.threat && p.attacks + (p.groupAttacks ?? 0) === 0) flags.push('ZERO_ATTACKS');
  if (p.threat && p.maxBlockedSeconds > 20) flags.push('UNREACHABLE_SHARE_OVER_30_PERCENT_FOR_OVER_20_SECONDS');
  if (p.followerMedian !== null && p.followerMedian > 0) for (const follower of p.followerSpeeds) {
    if (follower.samples >= followerSampleMinimum && follower.median < .95 * p.followerMedian) flags.push(`SLOW_FOLLOWER:${follower.id}`);
  }
  return flags;
}

/** A chaser within the occupied APC's real hull-attack envelope is engaging
 * the player's vehicle, even though the hidden driver is several metres away. */
export function isVehicleHullAttacker(inVehicle: boolean, hullDistance: number, aware: boolean, visible: boolean, incapacitated: boolean): boolean {
  return inVehicle && aware && visible && !incapacitated && hullDistance <= apcDurability.surroundReach;
}
/** Preserve the r42 on-foot safe-pocket window (including the L4 shelf case). */
export function isWithinChaserDetectionRange(distance: number): boolean { return distance >= 2.8 && distance <= 6; }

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
    if (!variants) this.grids.set(source, variants = new Map());
    let saved = variants.get(clearance);
    if (!saved || saved.revision !== source.revision || saved.x !== source.center.x || saved.z !== source.center.z) {
      saved = { revision: source.revision, x: source.center.x, z: source.center.z, grid: source.withClearance(clearance) };
      variants.set(clearance, saved);
    }
    return saved.grid;
  }
  distance(source: NavGrid, entity: EntitySnapshot, goal: { x: number; z: number }): number {
    return this.query(source, entity, goal, 1e9) ? this.lastLength : Infinity;
  }
  query(source: NavGrid, entity: EntitySnapshot, goal: { x: number; z: number }, maxStretch = Infinity, authoredPath: readonly { x: number; z: number }[] = []): boolean {
    this.lastLength = Infinity;
    const radius = entity.combat?.radius ?? .35;
    const start = authoredPath.at(-1) ?? entity.transform;
    let prefix = 0, previous = entity.transform;
    for (const point of authoredPath) { prefix += Math.hypot(point.x - previous.x, point.z - previous.z); previous = { ...previous, ...point }; }
    const limit = Number.isFinite(maxStretch) ? maxStretch * Math.hypot(goal.x - entity.transform.x, goal.z - entity.transform.z) + 1e-8 : Infinity;
    if (prefix > limit) return false;
    // A narrow runner grid can select a gap an Alpha's body cannot traverse.
    // Bounded physical paths use at least that actor's actual clearance.
    const nav = this.bodyGrid(source, Number.isFinite(maxStretch) ? radius : 0);
    if (nav.visible(start, goal, radius)) {
      this.lastLength = prefix + Math.hypot(goal.x - start.x, goal.z - start.z);
      return this.lastLength <= limit;
    }
    // L1's pursuit uses startCell, other archetypes use nearestCell with body visibility.
    const from = entity.infected?.human ? nav.startCell(start, radius * .6) : nav.nearestCell(start.x, start.z, radius);
    const to = nav.nearestCell(goal.x, goal.z, entity.infected?.armyApproach ? radius : undefined);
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
    const position = { x: start.x, z: start.z }, point = { x: 0, z: 0 };
    let cursor = -1, length = prefix;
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
      position.x = point.x; position.z = point.z; cursor = next;
    }
    // Keep the native nearest-cell goal convention: a melee attacker need
    // not occupy the courier's centre (which may have narrower clearance).
    this.lastLength = length + Math.hypot(goal.x - position.x, goal.z - position.z);
    return this.lastLength <= limit;
  }
}

/** Prove a short entry into the baked grid using the canonical full-radius static sweep.
 * Dynamic/rotated prop AABBs can cover a physically clear start; no actor is moved. */
export function physicalPathEntry(world: SimWorld, entity: EntitySnapshot, grid: NavGrid): { x: number; z: number } | undefined {
  const p = entity.transform, radius = entity.combat?.radius ?? .35;
  if (entity.pendingAdmission || entity.infected?.perched || entity.infected?.arenaBoss?.traversal || grid.clear(p.x, p.z, radius) ||
      Math.abs(p.y - .7 - (world.districts?.groundHeight(p.x, p.z) ?? 0)) > .2 || !world.solids.clear(p, radius, entity.id, false, .02)) return undefined;
  let best: { x: number; z: number } | undefined, length = 4;
  for (let dz = -8; dz <= 8; dz++) for (let dx = -8; dx <= 8; dx++) {
    const cell = grid.cell(p.x + dx * .5, p.z + dz * .5);
    if (cell < 0 || grid.blocked[cell]) continue;
    const x = grid.x(cell), z = grid.z(cell), distance = Math.hypot(x - p.x, z - p.z);
    if (distance < .001 || distance >= length || Math.abs((world.districts?.groundHeight(x, z) ?? 0) + .7 - p.y) > .2 ||
        !world.solids.clear({ x, z, y: p.y }, radius, entity.id, false, .02) ||
        world.solids.sweep(entity, { x: (x - p.x) / distance, z: (z - p.z) / distance }, distance, radius, false, false) < distance - .001) continue;
    best = { x, z }; length = distance;
  }
  return best;
}

export class ThreatObserver {
  private readonly followerWait = { escortTicks: 0, stationaryFarTicks: 0, arenaWaitTicks: 0, followers: new Map<number, { escortTicks: number; stationaryFarTicks: number }>() };
  private readonly waitWindows = new Map<string, NonNullable<FollowerWaitReceipt['windows']>[number]>();
  private readonly paceWindows = new Map<string, { gaps: number[]; waitingTicks: number; backtrackTicks: number; stuck: Map<number, { since: number; maxTicks: number }>; stuckMax: Map<number, number>; contacts: Map<number, { geometryContactTicks: number; bodyContactTicks: number }> }>();
  private readonly routeProgress = new Map<string, { progress: number; distance: number; segment: number; x: number; z: number }>();
  private readonly prompts = { wait: 0, attack: 0, lost: 0 };
  private readonly rows = new Map<string, Row>();
  private active: Row[] = [];
  private totalSpawned = 0;
  private peakConcurrentInfected = 0;
  private readonly births = new SpawnIdentities(() => { this.totalSpawned++; for (const row of this.active) row.spawned++; });
  private readonly paths = new PathProbe();
  private readonly l10Births = new Map<string, { tick: number; requested: { x: number; z: number }; actual: { x: number; z: number } }>();
  private entityRevision = -1;
  private entityRows: EntitySnapshot[] = [];
  /** Keep live records in insertion order; component/state mutations remain visible. */
  private entities(): readonly EntitySnapshot[] {
    const store = this.world.entities;
    if (this.entityRevision !== store.revision) {
      this.entityRows = [...store.iterate()]; this.entityRevision = store.revision;
    }
    return this.entityRows;
  }
  private readonly barrierGrids = new WeakMap<NavGrid, {
    revision: number; x: number; z: number; grids: Map<number, NavGrid>;
    changes: Map<number, { wall: Parameters<NavGrid['setBlocker']>[1]; blocked: boolean }>;
  }>();
  private readonly watchedBarrierGrids = new WeakSet<NavGrid>();
  private watchBarrierGrid(source: NavGrid): void {
    if (this.watchedBarrierGrids.has(source)) return;
    this.watchedBarrierGrids.add(source);
    const setBlocker = source.setBlocker.bind(source);
    source.setBlocker = (id, wall, blocked) => {
      const before = source.revision;
      setBlocker(id, wall, blocked);
      const cache = this.barrierGrids.get(source);
      if (cache?.revision === before && cache.x === source.center.x && cache.z === source.center.z) {
        cache.changes.set(id, { wall, blocked }); cache.revision = source.revision;
      }
    };
  }
  /** Prove approach + destructible-rail crossing + remaining ground walk.
   * Only the crossed, damageable rail is removed from an independent grid;
   * sheds, other rails, baked masks and all body-clearance tests remain. */
  private barrierDistance(source: NavGrid, entity: EntitySnapshot, goal: { x: number; z: number }, limit: number): number {
    const radius = entity.combat?.radius ?? .35, pad = Math.max(source.clearance, radius) + .1;
    if (pad > 1.5 || infectedDef(entity.archetype).damage <= 0) return Infinity;
    this.watchBarrierGrid(source);
    let cache = this.barrierGrids.get(source);
    if (!cache || cache.revision !== source.revision || cache.x !== source.center.x || cache.z !== source.center.z) {
      cache = { revision: source.revision, x: source.center.x, z: source.center.z, grids: new Map(), changes: new Map() };
      this.barrierGrids.set(source, cache);
    }
    // Coalesce live blocker changes until the next census. Updating each
    // independent grid retains its removed rail without rebaking the district.
    for (const [id, change] of cache.changes) for (const [removed, grid] of cache.grids)
      if (id !== removed) grid.setBlocker(id, change.wall, change.blocked);
    cache.changes.clear();
    const barriers = this.entities().filter(e => e.barricade?.intact && e.health.current > 0
      && e.barricade.slot.groupId === 'l4-wall' && (entity.archetype === 'infected.alpha' || (e.barricade.slot.hordeShare ?? 1) > 0));
    barriers.sort((a, b) => Math.hypot(a.transform.x - entity.transform.x, a.transform.z - entity.transform.z)
      - Math.hypot(b.transform.x - entity.transform.x, b.transform.z - entity.transform.z));
    for (const barrier of barriers) {
      const slot = barrier.barricade!.slot, depth = slot.depth ?? .7;
      const wall = { x: barrier.transform.x, z: barrier.transform.z, y: slot.height / 2, halfY: slot.height / 2,
        halfX: Math.max(.15, Math.abs(slot.b.x - slot.a.x) / 2 + depth / 2),
        halfZ: Math.max(.15, Math.abs(slot.b.z - slot.a.z) / 2 + depth / 2) };
      const alongX = wall.halfZ > wall.halfX;
      const sign = Math.sign(alongX ? entity.transform.x - wall.x : entity.transform.z - wall.z) || 1;
      const parallel = alongX ? Math.max(Math.min(entity.transform.z, Math.max(slot.a.z, slot.b.z)), Math.min(slot.a.z, slot.b.z))
        : Math.max(Math.min(entity.transform.x, Math.max(slot.a.x, slot.b.x)), Math.min(slot.a.x, slot.b.x));
      // At a rail seam the projected crossing still touches the adjacent
      // intact segment. A real attacker can approach this segment's centre
      // before crossing it; prove that complete body-clear detour as well.
      for (const crossingAt of [parallel, alongX ? wall.z : wall.x]) {
        const near = alongX ? { x: wall.x + sign * (wall.halfX + pad), z: crossingAt } : { x: crossingAt, z: wall.z + sign * (wall.halfZ + pad) };
        const far = alongX ? { x: wall.x - sign * (wall.halfX + pad), z: crossingAt } : { x: crossingAt, z: wall.z - sign * (wall.halfZ + pad) };
        const crossing = Math.hypot(far.x - near.x, far.z - near.z);
        if (Math.hypot(near.x - entity.transform.x, near.z - entity.transform.z) + crossing + Math.hypot(far.x - goal.x, far.z - goal.z) > limit) continue;
        let grid = cache.grids.get(barrier.id);
        if (!grid) { grid = source.withClearance(source.clearance); grid.setBlocker(barrier.id, wall, false); cache.grids.set(barrier.id, grid); }
        if (!grid.visible(near, far, radius)) continue;
        const approach = this.paths.distance(source, entity, near);
        if (approach + crossing > limit) continue;
        const landed = { ...entity, transform: { ...entity.transform, ...far } };
        const distance = approach + crossing + this.paths.distance(source, landed, goal);
        if (distance <= limit) return distance;
      }
    }
    return Infinity;
  }
  private initialSquad: number | null = null;
  private armySquad: number | null = null;
  private lastTick = 0;
  private nextPathAt = 0;
  readonly waves: WaveObserver;
  /** Wall time spent in observation (excluded from receipts): everything in the wrapped update except the simulation tick itself. */
  overheadMilliseconds = 0;
  simMilliseconds = 0;
  readonly definitions: { id: string; text: string; type: string }[];
  readonly quality: string;
  constructor(readonly world: SimWorld, readonly level: RunnerLevel, options: { paths?: boolean; followersOnly?: boolean } = {}) {
    this.definitions = world.missions!.def.steps.map(s => ({ id: s.id, text: s.text, type: s.type }));
    this.quality = world.infected!.director.tier;
    this.waves = new WaveObserver(world, level, e => this.identity(e), !options.followersOnly);
    const update = world.update.bind(world);
    if (!options.followersOnly) {
      world.events.on('l7.follower-alarm', event => {
        if (event.type === 'l7.follower-alarm') this.prompts[event.kind]++;
      });
      world.events.on('l6.straggler', () => { this.prompts.wait++; });
      world.events.on('l3.fallback', e => { if (e.type === 'l3.fallback') this.initialSquad = e.squad.length; });
      const ai = world.infected!, spawn = ai.spawn.bind(ai);
      // Per-instance observation; no game data, health, inputs, movement or AI budgets are changed.
      ai.spawn = (...args) => {
        const id = spawn(...args);
        if (!args[3]) { const e = ai.active.find(e => e.id === id); if (e) {
          const token = this.born(e);
          if (level === 'L10') this.l10Births.set(token, { tick: world.tick, requested: { x: args[1].x, z: args[1].z }, actual: { x: e.transform.x, z: e.transform.z } });
        } }
        return id;
      };
      observeAttackStarts(world, (sourceId, targetId, tick) => {
        // An attack aimed at the courier is engagement, not a stationary safe pocket.
        // Some special moves retain the chase state throughout their animation.
        if (targetId === 1) this.chaseWatch.delete(sourceId);
        const target = world.entities.get(targetId);
        const groupTarget = !!target && (target.civilian?.survivor?.mode === 'follow' || target.escort?.state === 'follow' || target.civilian?.ally?.follow?.targetId === 1 || target.companion?.state === 'follow');
        if (targetId !== 1 && !groupTarget) return;
        const source = world.entities.get(sourceId), player = world.entities.get(1)!;
        for (const row of this.active) {
          if (targetId === 1) {
            row.attacks++;
            const firstRescue = l5.firstRescue.route[0];
            const firstFoundAt = this.level === 'L5' && row.key === 'step/look'
              ? world.missions?.state.l5?.survivors.find(survivor => survivor.key === firstRescue && survivor.status !== 'hidden')?.foundAt
              : undefined;
            const clockStart = this.level === 'L5' && row.key === 'step/look' ? firstFoundAt : row.start;
            if (clockStart !== undefined && tick >= clockStart) row.firstAttack ??= (tick - clockStart) / 60;
          }
          else { row.groupAttacks++; row.firstGroupAttack ??= (tick - row.start) / 60; }
          if (source) {
            const token = this.identity(source); row.seen.add(token);
            if (Math.hypot(source.transform.x - player.transform.x, source.transform.z - player.transform.z) <= 2.5) row.near.add(token);
          }
        }
      });
      for (const e of ai.active) this.identity(e); // Composition-owned actors already exist before mission Begin.
    }
    world.events.on('objective.started', event => {
      if (event.type !== 'objective.started') return;
      const def = world.missions!.def.steps.find(step => step.id === event.id);
      if (def) this.row({ key: `step/${def.id}`, label: `${def.id}: ${def.text}`, threat: !!threatSteps[level][def.id] });
    });
    world.update = () => {
      const entered = performance.now();
      const before = world.tick;
      const playing = world.missions!.state.phase === 'playing';
      const descriptors = playing ? phases(world, level) : [];
      this.active = descriptors.map(phase => this.row(phase));
      for (const row of this.active) {
        if (row.lastActive < before - 1) row.streakStart = null;
        row.lastActive = before;
      }
      this.waves.beforeTick();
      const leaderBefore = world.entities.get(1)!.transform, leaderX = leaderBefore.x, leaderZ = leaderBefore.z;
      const innerStart = performance.now();
      update();
      const innerEnd = performance.now();
      this.simMilliseconds += innerEnd - innerStart;
      if (world.tick === before) { this.overheadMilliseconds += innerStart - entered; return; }
      this.peakConcurrentInfected = Math.max(this.peakConcurrentInfected, world.infected?.population.living ?? 0);
      for (const row of this.active) row.ticks += world.tick - before;
      const leaderAfter = world.entities.get(1)!.transform;
      this.observe(Math.hypot(leaderAfter.x - leaderX, leaderAfter.z - leaderZ) * 60 / (world.tick - before), options.followersOnly);
      this.waves.afterTick();
      const changed = phases(world, level).map(p => p.key).join('|') !== descriptors.map(p => p.key).join('|');
      // Extra follower-only seed routes retain every tick and pace sample;
      // their unused independent path diagnostics can be omitted.
      if (world.tick >= this.nextPathAt || changed) {
        if (options.paths === false || options.followersOnly) for (const phase of phases(world, level)) this.row(phase);
        else this.observePaths();
        this.nextPathAt = world.tick + 120;
      }
      this.lastTick = world.tick;
      this.overheadMilliseconds += innerStart - entered + performance.now() - innerEnd;
    };
  }
  private row(phase: Phase): Row {
    let row = this.rows.get(phase.key);
    if (!row) {
      row = { ...phase, start: this.world.tick, ticks: 0, lastActive: this.world.tick, spawned: 0, initial: 0, seen: new Set(), reachable: new Set(), near: new Set(), attacks: 0, groupAttacks: 0, firstAttack: null, firstGroupAttack: null, followers: new Map(), streakStart: null, maxBlockedSeconds: 0, blockedEvidence: null, last: null };
      this.rows.set(phase.key, row);
    }
    row.threat ||= phase.threat;
    return row;
  }
  private born(e: EntitySnapshot): string {
    return this.births.spawn(e);
  }
  identity(e: EntitySnapshot): string { return this.births.identity(e); }
  private living(): EntitySnapshot[] {
    return this.world.infected!.active.filter(e => e.health.current > 0 && !e.corpse);
  }
  private observe(leaderSpeed: number, followersOnly = false): void {
    const w = this.world, player = w.entities.get(1)!;
    if (!followersOnly) {
      if (this.level === 'L3' && this.armySquad === null && player.transform.x >= l3.map.zoneX) this.armySquad = w.missions!.state.l3!.squad.length;
      // Visit every admission for identity accounting, then census the living
      // cohort in the same order without a second scan/allocation.
      for (const e of w.infected!.active) {
        const token = this.identity(e);
        if (!(e.health.current > 0) || e.corpse) continue;
        for (const row of this.active) {
          if (!row.ticks || row.ticks === 1) row.initial++;
          row.seen.add(token);
          // Near is a lifetime union; an admitted identity already in it
          // cannot change this row's result by repeating the distance query.
          if (!row.near.has(token) && !e.hidden && !e.infected!.hidden && !e.pendingAdmission && Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) <= 2.5) row.near.add(token);
        }
      }
    }
    // Extra seed receipts retain only 2 Hz follower samples. The per-tick
    // infected and waiting censuses are used by the main audit, not those votes.
    if (followersOnly && w.tick % 30) return;
    let escorting = false, stationaryFar = false, unnecessaryWait = false, returningToFollower = false;
    const windowKey = this.level === 'L8' ? l8Of(w.missions!)!.protecting() ? 'protect' : w.vehicles!.active !== null ? 'aboard' : l8Of(w.missions!)!.boarding() ? 'boarding' : `escort/${l8Of(w.missions!)!.state.arenas.find(a => a.phase !== 3)?.id ?? 'apc-approach'}` : this.active.map(r => r.key).join('|');
    const window: NonNullable<FollowerWaitReceipt['windows']>[number] = this.waitWindows.get(windowKey) ?? { key: windowKey, escortTicks: 0, stationaryFarTicks: 0, arenaWaitTicks: 0 };
    const pace = this.paceWindows.get(windowKey) ?? { gaps: [], waitingTicks: 0, backtrackTicks: 0, stuck: new Map<number, { since: number; maxTicks: number }>(), stuckMax: new Map<number, number>(), contacts: new Map<number, { geometryContactTicks: number; bodyContactTicks: number }>() };
    const priorRoute = this.routeProgress.get(windowKey), route = escortProgress(this.level, player.transform, priorRoute?.segment);
    const reversing = !!(priorRoute && route && priorRoute.distance <= 8 && route.distance <= 8 && route.progress < priorRoute.progress - .01);
    if (route && route.distance <= 8) this.routeProgress.set(windowKey, { ...route, x: player.transform.x, z: player.transform.z }); else this.routeProgress.delete(windowKey);
    // Use resolved displacement: requested velocity can remain nonzero while
    // the courier is blocked or a cinematic owns movement.
    for (const e of this.entities()) {
      if (e.id === 1 || e.health.current <= 0 || e.infected || e.hidden || e.corpse || e.passengerOf !== undefined) continue;
      const group = e.civilian?.survivor;
      const follower = group?.mode === 'follow' || e.escort?.state === 'follow' || e.civilian?.ally?.follow?.targetId === 1 || e.companion?.state === 'follow';
      if (!follower || !e.motion || w.storyLock) continue;
      // L8 solo-cage orders deliberately hold the party outside the active animal gate.
      // Count the explicit orders for audit visibility, and exclude only those ticks.
      const activeSoloArena = this.level === 'L8' && !!l8Of(w.missions!)!.state.arenas.some(arena => arena.phase === 1 || arena.phase === 2);
      const arenaWait = activeSoloArena && (e.companion?.arenaWait || e.civilian?.survivor?.arenaWait || e.civilian?.ally?.arenaWait);
      if (arenaWait) { this.followerWait.arenaWaitTicks++; window.arenaWaitTicks++; continue; }
      if (e.civilian && (['grabbed', 'bitten', 'down', 'rising', 'flee'].includes(e.civilian.state)
        || e.civilian.survivor?.cover || e.civilian.story?.clip === 'npc-cower')) continue;
      const shelterResident = w.missions!.state.l6?.survivors.find(r => r.id === e.id);
      if (shelterResident && shelterResident.status !== 'following') continue;
      // The L8 escape-escort acceptance window begins at the breach; the
      // deliberate sanctuary minute is outside its pace/wait denominator.
      if (this.level === 'L8' && !l8Of(w.missions!)?.state.breachedAt) continue;
      if (!followersOnly && w.missions!.state.phase === 'playing') {
        escorting = true;
        const wait = this.followerWait.followers.get(e.id) ?? { escortTicks: 0, stationaryFarTicks: 0 };
        wait.escortTicks++;
        if (leaderSpeed <= .2 && Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) > 10) {
          wait.stationaryFarTicks++; stationaryFar = true;
          window.first ??= { tick: w.tick, playerX: player.transform.x, playerZ: player.transform.z, followerId: e.id, followerX: e.transform.x, followerZ: e.transform.z };
        }
        this.followerWait.followers.set(e.id, wait);
      }
      const gap = Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z);
      if (w.tick % 30 === 0) pace.gaps.push(gap);
      const threatened = w.infected!.active.some(enemy => enemy.health.current > 0 && !enemy.hidden && Math.hypot(enemy.transform.x - player.transform.x, enemy.transform.z - player.transform.z) <= 20);
      if (leaderSpeed <= .2 && gap > 10 && !threatened) unnecessaryWait = true;
      if (reversing && priorRoute && gap > 10 && !threatened &&
        (player.transform.x - priorRoute.x) * (e.transform.x - player.transform.x) +
        (player.transform.z - priorRoute.z) * (e.transform.z - player.transform.z) > 0) returningToFollower = true;
      if (leaderSpeed > .2 && gap > 10 && (e.motion.speed ?? 0) < .1) {
        // Read-only 10 cm probes toward the courier distinguish direct static
        // contact from actor contact; they do not prove a route is enclosed.
        const direction = { x: (player.transform.x - e.transform.x) / gap, z: (player.transform.z - e.transform.z) / gap };
        const staticStep = w.solids.sweep(e, direction, .1, actorRadius(e), false, false);
        const fullStep = w.solids.sweep(e, direction, .1, actorRadius(e), false, true);
        const contact = pace.contacts.get(e.id) ?? { geometryContactTicks: 0, bodyContactTicks: 0 };
        if (staticStep < .01) contact.geometryContactTicks++;
        else if (fullStep < .01) contact.bodyContactTicks++;
        pace.contacts.set(e.id, contact);
        const stuck = pace.stuck.get(e.id) ?? { since: w.tick, maxTicks: 0 };
        stuck.maxTicks = Math.max(stuck.maxTicks, w.tick - stuck.since); pace.stuck.set(e.id, stuck); pace.stuckMax.set(e.id, Math.max(pace.stuckMax.get(e.id) ?? 0, stuck.maxTicks));
      } else pace.stuck.delete(e.id);
      if (w.tick % 30) continue;
      const speed = e.motion.speed;
      if (leaderSpeed <= .2) continue; // Compare escort travel, not corrections around a resting leader.
      const lagging = leaderSpeed > .2 && Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) > 6;
      if (!Number.isFinite(speed) || speed < 0) throw new Error(`Invalid follower speed for ${this.level}/${e.id}`);
      // Formation shuffling around a parked courier is not group walking.
      // Incapacitated followers cannot walk; their bites/losses remain recorded separately.
      // r5-l7: a follower with a living infected at grab contact is being fought over, not walking; since L7 bites
      // wound instead of kill, a passive courier's mauled evacuees otherwise entered the pace median while dying.
      const engaged = w.infected!.active.some(o => o.health.current > 0 && !o.corpse && Math.hypot(o.transform.x - e.transform.x, o.transform.z - e.transform.z) <= 1.5);
      const incapacitated = e.civilian?.state === 'grabbed' || e.civilian?.state === 'bitten' || (e.civilian?.knockedUntil ?? 0) > w.tick || Status.stunned(e, w.tick) || engaged;
      if (!isWalkingSample(speed, leaderSpeed, lagging, incapacitated)) continue;
      for (const row of this.active) {
        const values = row.followers.get(e.id) ?? []; values.push(speed); row.followers.set(e.id, values);
      }
    }
    if (escorting) this.followerWait.escortTicks++;
    if (stationaryFar) this.followerWait.stationaryFarTicks++;
    if (escorting) window.escortTicks++;
    if (stationaryFar) window.stationaryFarTicks++;
    if (escorting && unnecessaryWait) pace.waitingTicks++;
    if (escorting && returningToFollower) pace.backtrackTicks++;
    this.waitWindows.set(windowKey, window);
    this.paceWindows.set(windowKey, pace);
  }
  private readonly chaseWatch = new Map<number, { x: number; z: number; at: number; flagged: boolean }>();
  /** r42-arenas (r41-vqa P2-5: a brute and a riot stood in 'chase' 5 m from her behind a shop shelf for 180 s): a chasing infected within 6 m of the courier that has not moved 0.5 m for 30 s is a safe pocket. */
  private observeChasers(alive: EntitySnapshot[]): void {
    const w = this.world, player = w.entities.get(1)!.transform, seen = new Set<number>();
    for (const e of alive) {
      if (e.infected?.state !== 'chase' || e.infected.scripted || e.hidden) continue;
      const vehicleId = this.level === 'L9' ? w.vehicles?.active : null;
      const car = vehicleId == null ? undefined : w.vehicles?.cars.get(vehicleId);
      if (car) {
        const vehicle = car.entity.vehicle!, driver = vehicle.driver == null ? undefined : w.entities.get(vehicle.driver);
        const occupied = !!driver && driver.health.current > 0 && !driver.infected
          || vehicle.passengers?.some(passenger => {
            const occupant = w.entities.get(passenger.id);
            return passenger.phase === 'seated' && !!occupant && occupant.health.current > 0 && !occupant.infected;
          }) === true;
        const aware = ['alerted', 'chase', 'attack', 'attracted', 'bite'].includes(e.infected.state);
        const hullDistance = car.physics.hullDistance(e.transform.x, e.transform.z);
        const visible = w.combat?.query.visible(e.transform, car.entity.transform) ?? false;
        if (isVehicleHullAttacker(occupied, hullDistance, aware, visible, Status.stunned(e, w.tick))) continue;
      }
      const distance = Math.hypot(e.transform.x - player.x, e.transform.z - player.z);
      if (!isWithinChaserDetectionRange(distance)) continue;
      seen.add(e.id);
      const watch = this.chaseWatch.get(e.id);
      if (!watch || Math.hypot(e.transform.x - watch.x, e.transform.z - watch.z) > .5) { this.chaseWatch.set(e.id, { x: e.transform.x, z: e.transform.z, at: w.tick, flagged: false }); continue; }
      if (w.tick - watch.at >= 1800 && !watch.flagged) {
        watch.flagged = true;
        for (const row of phases(w, this.level).map(phase => this.row(phase))) (row.stuckChasers ??= new Set()).add(e.id);
      }
    }
    for (const id of this.chaseWatch.keys()) if (!seen.has(id)) this.chaseWatch.delete(id);
  }
  private observePaths(): void {
    const w = this.world, player = w.entities.get(1)!, alive = this.living(), positions: Position[] = [];
    this.observeChasers(alive);
    // Orchestrator rule 2026-11-12: infected confined inside intentionally
    // closed arena pens are not unreachable threats, in any post-breach census
    // (escape step or breach phase); only those, and only while their pen gates
    // are closed. All other living infected stay in every census.
    const l8GateContext = this.level === 'L8' && this.active.some(row => row.key === 'step/escape' || row.key === 'phase/breached')
      ? { arenas: l8Of(w.missions!)!.state.arenas, sealed: !!l8Of(w.missions!)!.state.sealedAt } : undefined;
    // c1-l8: the same census also leaves out an authored arena animal that is physically sealed in its own enclosure
    // (body-clear region inside the footprint, courier outside it), e.g. the elephant before its yard fight.
    const arenaAnimals = new Set(l8GateContext ? l8Of(w.missions!)!.state.arenas.flatMap(a => a.ids) : []);
    // Checker fix (PO 11-30 lane, receipt test-results/accept-lane3 low complete tick 9000: infected #480 at (-24.1, 23.2) with the waiting
    // group outside the armed primate gate while the courier fights inside): the mirror of the rule below. While the courier is sealed
    // in a boss pen (entry armed and exit shut, the PO's arena design), a body outside that pen is confined away from her the same way
    // a body sealed inside a pen is confined away from a courier outside it.
    const courierPen = l8GateContext && isConfinedInClosedL8Pen(player.transform, l8GateContext) ? l8Route.find(stage => inRect(player.transform, stage.zone)) : undefined;
    const excluded = new Set<string>(l8GateContext ? alive.filter(e => isConfinedInClosedL8Pen(e.transform, l8GateContext)
      || !!courierPen && !inRect(e.transform, courierPen.zone)
      || arenaAnimals.has(e.id) && isSealedInL8Enclosure(this.paths.bodyGrid(w.infected!.navigation.grid(e.transform), e.combat?.radius ?? .35), e.transform, player.transform)).map(e => this.identity(e)) : []);
    // L4-07: the intact camp perimeter is intentional. Its scheduling clock
    // is not an opening; wait for a recorded physical breach or removed gate.
    const camp = w.missions!.state.l4;
    if (this.level === 'L4' && !Object.values(camp?.breaches ?? {}).some(b => b?.openAt)
      && !camp?.gateIds.some(id => w.entities.get(id)?.hidden)) return;
    const reachable = new Set<string>();
    let nearby = 0, boundedReachable = 0;
    const boundedBlockedIds: number[] = [];
    const boundedBlockedPositions: Position[] = [];
    for (const e of alive) {
      const token = this.identity(e), native = w.infected!.navigation;
      // Annex/house actors own a real indoor/porch walk before ordinary nav
      // takes over. Include that whole remaining leg in the same 2.5x bound.
      const l1 = w.missions!.state.l1, authored: { x: number; z: number }[] = [];
      const house = [l1?.labExit, l1?.house].find(h => h?.walking?.some(q => q.id === e.id));
      const walk = house?.walking?.find(q => q.id === e.id);
      if (house && walk) {
        if (walk.leg < 0) {
          const inside = (e.transform.x - house.x) * house.nx + (e.transform.z - house.z) * house.nz;
          if (inside < 0) authored.push({ x: e.transform.x - house.nx * inside, z: e.transform.z - house.nz * inside });
          authored.push(walk.branchAt === undefined ? { x: house.sx, z: house.sz }
            : { x: house.x + house.nx * walk.branchAt, z: house.z + house.nz * walk.branchAt });
        }
        authored.push(...(walk.route ?? house.route).slice(Math.max(0, walk.leg)).map(([x, z]) => ({ x, z })));
      } else {
        const via = l1?.runs.find(q => q.id === e.id)?.via;
        if (via) authored.push(via);
      }
      const entrance = e.emerging && l8Of(w.missions!)?.state.outlets.find(outlet => outlet.walking?.some(q => q.id === e.id));
      // Keep entrance actors in the denominator. Their native path is the
      // authored tunnel walk followed by ordinary navigation from its exit.
      const routed = entrance ? { ...e, transform: { ...e.transform, x: entrance.ox, z: entrance.oz } } : e;
      // An in-flight native vault already proves its legal barrier crossing.
      // Include the remaining crossing distance, then independently check the
      // full body-clear ground route from its actual landing, without moving it.
      const vault = e.infected?.vault;
      if (this.level === 'L4' && vault) authored.push(vault.to);
      // L8 monkeys physically drop back to the public doorway when the courier leaves.
      // Count only the descent currently owned by the live controller, including its full remaining leg.
      const descent = this.level === 'L8' ? e.infected?.arenaBoss?.traversal : undefined;
      if (descent && !descent.roof) authored.push(descent.to);
      if (this.level === 'L8' && !authored.length && !entrance) {
        const entry = physicalPathEntry(w, e, native.grid(e.transform));
        if (entry) authored.push(entry);
      }
      const at = authored.at(-1) ?? routed.transform;
      const goal = e.infected?.pursuit ? player.transform : native.target(at, player.transform);
      const source = e.infected?.pursuit && w.megaPursuit ? w.megaPursuit.grid : native.grid(at);
      const disconnected = goal === at && Math.hypot(at.x - player.transform.x, at.z - player.transform.z) > 2.5;
      const legalBarrierPath = (stretch: number) => this.level === 'L4' && !e.pendingAdmission
        && Number.isFinite(this.barrierDistance(source, e, player.transform, stretch * Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z)));
      let boundedPath = false;
      if (Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) <= 30) {
        // Checker fix (PO 11-30 lane; receipt tools/qa/diag/l8-roof-climb.ts, high complete tick 7320): the primate roof harassers
        // (#413, #416) were sampled mid-way up their scripted 1.5 s climb arc (y 3-5 m, over the Primate House wall cells), i.e.
        // airborne, not ground bodies with a path to measure. A body in an upward L8 arena traversal is not a ground sample; on
        // the roof and on the way down it is counted as before (the descent rule above).
        if (this.level === 'L8' && e.infected?.arenaBoss?.traversal?.roof) {
          // airborne climb: no ground-path sample
        } else if (excluded.has(token)) {
          // Intentionally confined behind closed L8 pen gates: no threat
          // census counts it, bounded reachability included.
        } else {
          nearby++;
          boundedPath = !!((!e.pendingAdmission || entrance || authored.length) && !disconnected && this.paths.query(source, routed, player.transform, 2.5, authored) || legalBarrierPath(2.5));
          if (boundedPath) boundedReachable++;
          else { boundedBlockedIds.push(e.id); boundedBlockedPositions.push({ identity: token, id: e.id, x: e.transform.x, z: e.transform.z, playerX: player.transform.x, playerZ: player.transform.z }); }
        }
      }
      // L4's every-infected clause needs a continuous path at the actual body
      // radius too, rather than only A* connectivity on the narrower AI bake.
      const legalStretch = this.level === 'L4' ? 1e9 : Infinity;
      // A body-clear route within 2.5× direct distance already proves the
      // unbounded route to that same destination. Reuse the witness instead
      // of doing a second independent A* / destructible-barrier search.
      if (boundedPath && (this.level === 'L4' || (e.combat?.radius ?? .35) <= source.clearance) && goal.x === player.transform.x && goal.z === player.transform.z
        || (!e.pendingAdmission || entrance || authored.length) && !disconnected && this.paths.query(source, routed, goal, legalStretch, authored) || legalBarrierPath(Infinity)) reachable.add(token);
      else positions.push({ identity: token, id: e.id, x: e.transform.x, z: e.transform.z, playerX: player.transform.x, playerZ: player.transform.z,
        ...(this.level === 'L10' ? { diagnostic: { archetype: e.archetype, y: e.transform.y, pursuit: !!e.infected?.pursuit,
          pending: !!e.pendingAdmission, state: e.infected?.state, radius: e.combat?.radius, goal, spawn: this.l10Births.get(token) ?? null,
          ledger: Object.entries(l10EncountersOf(w)?.state.spawned ?? {}).filter(([, id]) => id === e.id).map(([key]) => key),
          ground: w.districts?.groundHeight(e.transform.x, e.transform.z), gridClear: source.clear(e.transform.x, e.transform.z, e.combat?.radius ?? .35),
          physicalClear: w.solids.clear(e.transform, e.combat?.radius ?? .35, e.id, false, .02),
          entry: physicalPathEntry(w, e, source) ?? null } } : {}) });
    }
    // Geometry is sampled after the sim tick. Charge it to the phases now
    // active, not a combat phase that ended when that tick closed a safe gate.
    for (const row of phases(w, this.level).map(phase => this.row(phase))) {
      const escapeCensus = this.level === 'L8' && (row.key === 'step/escape' || row.key === 'phase/breached');
      const rowAlive = escapeCensus ? alive.length - excluded.size : alive.length;
      const rowReachable = escapeCensus ? new Set([...reachable].filter(token => !excluded.has(token))) : reachable;
      const rowPositions = escapeCensus ? positions.filter(position => !excluded.has(position.identity)) : positions;
      if (this.level === 'L4' && alive.length) {
        const legal = row.legalPaths ??= { firstTick: w.tick, lastTick: w.tick, samples: 0, minimumPercent: 100, worstTick: w.tick, blockedIds: [] };
        legal.samples++; legal.lastTick = w.tick;
        const percent = reachable.size / alive.length * 100;
        if (percent <= legal.minimumPercent) Object.assign(legal, { minimumPercent: percent, worstTick: w.tick, blockedIds: positions.map(p => p.id) });
      }
      if (nearby) {
        const bounded = row.boundedPaths ??= { samples: 0, minimumPercent: 100, worstTick: w.tick, nearby, reachable: boundedReachable, blockedIds: [] };
        bounded.samples++;
        const percent = boundedReachable / nearby * 100;
        if (percent <= bounded.minimumPercent) Object.assign(bounded, { minimumPercent: percent, worstTick: w.tick, nearby, reachable: boundedReachable, blockedIds: boundedBlockedIds, blockedPositions: boundedBlockedPositions });
      }
      for (const token of rowReachable) row.reachable.add(token);
      const snapshot = { tick: w.tick, alive: rowAlive, reachable: rowReachable.size, playerX: player.transform.x, playerZ: player.transform.z, positions: rowPositions };
      row.last = snapshot;
      observeBlocked(row, snapshot);
    }
  }
  finish(): { phases: PhaseReceipt[]; waves: ReturnType<WaveObserver['finish']>; ticks: number; totalSpawned: number; peakConcurrentInfected: number; followerWait: FollowerWaitReceipt; l6Admissions?: { spawns: L6State['spawnLog']; hatches: NonNullable<L6State['entries']> }; l3Squad?: { initial: number | null; army: number | null; losses: { id: number; cause: string; tick: number }[] } } {
    return {
      ticks: this.lastTick,
      totalSpawned: this.totalSpawned,
      peakConcurrentInfected: this.peakConcurrentInfected,
      ...(this.level === 'L6' && this.world.missions!.state.l6 ? { l6Admissions: {
        spawns: structuredClone(this.world.missions!.state.l6.spawnLog),
        hatches: structuredClone(this.world.missions!.state.l6.entries ?? []),
      } } : {}),
      ...(this.level === 'L3' ? { l3Squad: { initial: this.initialSquad, army: this.armySquad, losses: this.world.missions!.state.l3!.lost.map(q => ({ ...q })) } } : {}),
      followerWait: {
        windows: [...this.waitWindows.values()],
        escortTicks: this.followerWait.escortTicks, stationaryFarTicks: this.followerWait.stationaryFarTicks,
        arenaWaitTicks: this.followerWait.arenaWaitTicks,
        upperBoundPercent: this.followerWait.escortTicks ? 100 * this.followerWait.stationaryFarTicks / this.followerWait.escortTicks : null,
        followers: [...this.followerWait.followers].map(([id, value]) => ({ id, ...value })),
        paceWindows: [...this.paceWindows].map(([key, value]) => {
          const sorted = [...value.gaps].sort((a, b) => a - b), percentile = (p: number) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)] : null;
          return { key, samples: sorted.length, p50GapM: percentile(.5), p90GapM: percentile(.9), maxGapM: sorted.length ? sorted.at(-1)! : null,
            waitingTicks: value.waitingTicks, backtrackTicks: value.backtrackTicks,
            stuckFollowers: [...value.stuckMax].map(([id, ticks]) => ({ id, maxSeconds: ticks / 60, ...(value.contacts.get(id) ?? { geometryContactTicks: 0, bodyContactTicks: 0 }) })) };
        }),
        prompts: { ...this.prompts },
      },
      phases: [...this.rows.values()].map(row => {
        const followerSpeeds = [...row.followers].map(([id, values]) => ({ id, samples: values.length, median: median(values)! }));
        const speeds = followerSpeeds.filter(f => f.samples >= followerSampleMinimum).map(f => f.median), followerMedian = median(speeds);
        const receipt: PhaseReceipt = { key: row.key, label: row.label, threat: row.threat, startSeconds: row.start / 60, seconds: row.ticks / 60,
          spawned: row.spawned, initial: row.initial, observed: row.seen.size, reachableEver: row.reachable.size, within2_5m: row.near.size,
          attacks: row.attacks, attacksPerMinute: row.ticks ? row.attacks * 3600 / row.ticks : 0, firstAttackSeconds: row.firstAttack,
          groupAttacks: row.groupAttacks, groupAttacksPerMinute: row.ticks ? row.groupAttacks * 3600 / row.ticks : 0, firstGroupAttackSeconds: row.firstGroupAttack,
          followerSpeeds, followerMin: speeds.length ? Math.min(...speeds) : null, followerMedian, boundedPaths: row.boundedPaths, legalPaths: row.legalPaths,
          maxBlockedSeconds: row.maxBlockedSeconds, blockedEvidence: row.blockedEvidence, last: row.last, flags: [], ...(row.stuckChasers?.size ? { stuckChasers: [...row.stuckChasers] } : {}) };
        receipt.flags = phaseFlags(receipt); return receipt;
      }), waves: this.waves.finish(),
    };
  }
}
