/**
 * The sim observer: one read-only instrument on a native run that produces both the acceptance observation
 * (`finishAcceptance`) and the threat observation (`finishThreat`). It owns every hook into the world (one update
 * wrapper, one spawn wrapper, the event tap, attack starts) and the measurements that apply to all levels: event
 * ledger, pickups, markers, corgi, story phases and peaks, births, runner speed, run-out, calm windows (acceptance);
 * threat windows with attacks, spawns, reachability and bounded paths, follower wait/pace, stuck chasers (threat).
 * Everything only one level measures or excludes comes from that level's probe (tools/qa/acceptance/levels).
 * No global prototype, entity, input or RNG writes.
 */
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../src/sim/world/types';
import type { RunnerLevel } from '../../sim-runner/levels';
import { actorRadius } from '../../../src/sim/world/SolidRegistry';
import { Status } from '../../../src/sim/status/Status';
import { observeAttackStarts } from '../threat/attackStarts';
import { phases, threatSteps, type Phase } from '../threat/phases';
import { WaveObserver } from '../threat/waves';
import { levelProbes, threatFields, type LevelProbes } from '../acceptance/levels/registry';
import type { LevelProbe, ProbeContext } from '../acceptance/levels/probe';
import { AcceptanceLedger, type AcceptanceObservation } from './acceptance-ledger';
import { followerPaces, measureFollowerWait } from './followerPace';
export type { AcceptanceObservation };
export interface ObserverOptions {
  /** Acceptance observation (default on). */
  acceptance?: boolean;
  /** Threat observation (default on). */
  threat?: boolean;
  /** Threat path census (default on). */
  paths?: boolean;
  /** Threat: only the 2 Hz follower samples (extra follower-pace seeds). */
  followersOnly?: boolean;
  /** Receipt label: the quality setting the run was loaded with (the simulation itself has no tier). */
  quality?: 'high' | 'low';
  /** Optional diagnostic level probe, sharing the observer’s update wrapper. */
  diagnosticProbe?: LevelProbe;
}

import {
  escortProgress,
  followerSampleMinimum,
  isWalkingSample,
  isQueuedBehindAttackers,
  isWithinChaserDetectionRange,
  median,
  queueAttackerSeconds,
  observeBlocked,
  PathProbe,
  phaseFlags,
  SpawnIdentities,
  type FollowerWaitReceipt,
  type PhaseReceipt,
  type PhaseRow,
  type Position,
} from './census';

type PaceWindow = {
  gaps: number[];
  waitingTicks: number;
  backtrackTicks: number;
  stuck: Map<number, { since: number; maxTicks: number }>;
  stuckMax: Map<number, number>;
  contacts: Map<number, { geometryContactTicks: number; bodyContactTicks: number }>;
};
type WaitWindow = NonNullable<FollowerWaitReceipt['windows']>[number];

/** An attack on the courier counts as reach for this long (10 s at 60 Hz). */
const ATTACKER_REACH_TICKS = 600;

/** Threat accounting shared by every level: windows, attacks, spawns, reachability, followers, stuck chasers. */
class ThreatLedger {
  readonly followerWait = {
    escortTicks: 0,
    stationaryFarTicks: 0,
    arenaWaitTicks: 0,
    followers: new Map<number, { escortTicks: number; stationaryFarTicks: number }>(),
  };
  readonly waitWindows = new Map<string, WaitWindow>();
  readonly paceWindows = new Map<string, PaceWindow>();
  readonly routeProgress = new Map<string, { progress: number; distance: number; segment: number; x: number; z: number }>();
  readonly prompts = { wait: 0, attack: 0, lost: 0 };
  readonly rows = new Map<string, PhaseRow>();
  active: PhaseRow[] = [];
  totalSpawned = 0;
  peakConcurrentInfected = 0;
  readonly births = new SpawnIdentities(() => {
    this.totalSpawned++;
    for (const row of this.active) row.spawned++;
  });
  readonly paths = new PathProbe();
  readonly chaseWatch = new Map<number, { x: number; z: number; at: number; flagged: boolean }>();
  /** Last tick each infected started an attack on the courier: an attacker has reached the player (PO 2026-12-09, L4-07). */
  readonly playerAttacks = new Map<number, number>();
  readonly context: ProbeContext;
  private entityRevision = -1;
  private entityRows: EntitySnapshot[] = [];
  lastTick = 0;
  nextPathAt = 0;

  constructor(
    private readonly world: SimWorld,
    private readonly level: RunnerLevel,
    private readonly probe: LevelProbe,
  ) {
    this.context = {
      world,
      paths: this.paths,
      prompts: this.prompts,
      identity: e => this.identity(e),
      entities: () => this.entities(),
    };
  }
  /** Keep live records in insertion order; component/state mutations remain visible. */
  entities(): readonly EntitySnapshot[] {
    const store = this.world.entities;
    if (this.entityRevision !== store.revision) {
      this.entityRows = [...store.iterate()];
      this.entityRevision = store.revision;
    }
    return this.entityRows;
  }
  identity(e: EntitySnapshot): string {
    return this.births.identity(e);
  }
  row(phase: Phase): PhaseRow {
    let row = this.rows.get(phase.key);
    if (!row) {
      row = {
        ...phase,
        start: this.world.tick,
        ticks: 0,
        lastActive: this.world.tick,
        spawned: 0,
        initial: 0,
        seen: new Set(),
        reachable: new Set(),
        near: new Set(),
        attacks: 0,
        groupAttacks: 0,
        firstAttack: null,
        firstGroupAttack: null,
        followers: new Map(),
        streakStart: null,
        maxBlockedSeconds: 0,
        blockedEvidence: null,
        last: null,
      };
      this.rows.set(phase.key, row);
    }
    row.threat ||= phase.threat;
    return row;
  }
  /** Rows of the windows active now (after the tick). */
  currentRows(): PhaseRow[] {
    return phases(this.world, this.level).map(phase => this.row(phase));
  }

  attackStart(sourceId: number, targetId: number, tick: number): void {
    const world = this.world;
    // An attack aimed at the courier is engagement, not a stationary safe pocket.
    // Some special moves retain the chase state throughout their animation.
    if (targetId === 1) {
      this.chaseWatch.delete(sourceId);
      this.playerAttacks.set(sourceId, tick);
    }
    const target = world.entities.get(targetId);
    const groupTarget =
      !!target &&
      (target.civilian?.survivor?.mode === 'follow' ||
        target.escort?.state === 'follow' ||
        target.civilian?.ally?.follow?.targetId === 1 ||
        target.companion?.state === 'follow');
    if (targetId !== 1 && !groupTarget) return;
    const source = world.entities.get(sourceId),
      player = world.entities.get(1)!;
    for (const row of this.active) {
      if (targetId === 1) {
        row.attacks++;
        const clockStart = this.probe.attackClock ? this.probe.attackClock(world, row.key, row.start) : row.start;
        if (clockStart !== undefined && tick >= clockStart) row.firstAttack ??= (tick - clockStart) / 60;
      } else {
        row.groupAttacks++;
        row.firstGroupAttack ??= (tick - row.start) / 60;
      }
      if (source) {
        const token = this.identity(source);
        row.seen.add(token);
        if (Math.hypot(source.transform.x - player.transform.x, source.transform.z - player.transform.z) <= 2.5) row.near.add(token);
      }
    }
  }

  /** Per-tick census of the living infected for the active windows (full observation only). */
  observeInfected(): void {
    const w = this.world,
      player = w.entities.get(1)!;
    this.probe.observeThreat?.(w);
    // Visit every admission for identity accounting, then census the living
    // cohort in the same order without a second scan/allocation.
    for (const e of w.systems.infected!.active) {
      const token = this.identity(e);
      if (!(e.health.current > 0) || e.corpse) continue;
      for (const row of this.active) {
        if (!row.ticks || row.ticks === 1) row.initial++;
        row.seen.add(token);
        // Near is a lifetime union; an admitted identity already in it
        // cannot change this row's result by repeating the distance query.
        if (
          !row.near.has(token) &&
          !e.hidden &&
          !e.infected!.hidden &&
          !e.pendingAdmission &&
          Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) <= 2.5
        )
          row.near.add(token);
      }
    }
  }

  /** Follower wait, pace, backtracking and walking samples. Extra seed receipts keep only the 2 Hz samples. */
  observeFollowers(leaderSpeed: number, followersOnly: boolean): void {
    const w = this.world,
      player = w.entities.get(1)!;
    let escorting = false,
      stationaryFar = false,
      unnecessaryWait = false,
      returningToFollower = false;
    const windowKey = this.probe.followerWindow ? this.probe.followerWindow(w) : this.active.map(r => r.key).join('|');
    const window: WaitWindow = this.waitWindows.get(windowKey) ?? {
      key: windowKey,
      escortTicks: 0,
      stationaryFarTicks: 0,
      arenaWaitTicks: 0,
    };
    const pace: PaceWindow = this.paceWindows.get(windowKey) ?? {
      gaps: [],
      waitingTicks: 0,
      backtrackTicks: 0,
      stuck: new Map(),
      stuckMax: new Map(),
      contacts: new Map(),
    };
    const priorRoute = this.routeProgress.get(windowKey),
      route = escortProgress(this.probe.escortPath, player.transform, priorRoute?.segment);
    const reversing = !!(
      priorRoute &&
      route &&
      priorRoute.distance <= 8 &&
      route.distance <= 8 &&
      route.progress < priorRoute.progress - 0.01
    );
    if (route && route.distance <= 8) this.routeProgress.set(windowKey, { ...route, x: player.transform.x, z: player.transform.z });
    else this.routeProgress.delete(windowKey);
    // Use resolved displacement: requested velocity can remain nonzero while
    // the courier is blocked or a cinematic owns movement.
    for (const e of this.entities()) {
      if (e.id === 1 || e.health.current <= 0 || e.infected || e.hidden || e.corpse || e.passengerOf !== undefined) continue;
      const group = e.civilian?.survivor;
      const follower =
        group?.mode === 'follow' ||
        e.escort?.state === 'follow' ||
        e.civilian?.ally?.follow?.targetId === 1 ||
        e.companion?.state === 'follow';
      if (!follower || !e.motion || w.storyLock) continue;
      if (this.probe.arenaWait?.(w, e)) {
        this.followerWait.arenaWaitTicks++;
        window.arenaWaitTicks++;
        continue;
      }
      if (
        e.civilian &&
        (['grabbed', 'bitten', 'down', 'rising', 'flee'].includes(e.civilian.state) ||
          e.civilian.survivor?.cover ||
          e.civilian.story?.clip === 'npc-cower')
      )
        continue;
      if (this.probe.followerExcluded?.(w, e)) continue;
      if (!followersOnly && w.systems.missions!.state.phase === 'playing') {
        escorting = true;
        if (this.countEscort(e, leaderSpeed, window)) stationaryFar = true;
      }
      const gap = Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z);
      if (w.tick % 30 === 0) pace.gaps.push(gap);
      const threatened = w.systems.infected!.active.some(
        enemy =>
          enemy.health.current > 0 &&
          !enemy.hidden &&
          Math.hypot(enemy.transform.x - player.transform.x, enemy.transform.z - player.transform.z) <= 20,
      );
      if (leaderSpeed <= 0.2 && gap > 10 && !threatened) unnecessaryWait = true;
      if (
        reversing &&
        priorRoute &&
        gap > 10 &&
        !threatened &&
        (player.transform.x - priorRoute.x) * (e.transform.x - player.transform.x) +
          (player.transform.z - priorRoute.z) * (e.transform.z - player.transform.z) >
          0
      )
        returningToFollower = true;
      if (leaderSpeed > 0.2 && gap > 10 && (e.motion.speed ?? 0) < 0.1) this.observeStuck(pace, e, gap);
      else pace.stuck.delete(e.id);
      if (w.tick % 30) continue;
      this.sampleWalking(e, leaderSpeed);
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

  /** One escort tick of a follower; true when it stands over 10 m from a resting courier. */
  private countEscort(e: EntitySnapshot, leaderSpeed: number, window: WaitWindow): boolean {
    const w = this.world,
      player = w.entities.get(1)!;
    const wait = this.followerWait.followers.get(e.id) ?? { escortTicks: 0, stationaryFarTicks: 0 };
    let stationaryFar = false;
    wait.escortTicks++;
    if (leaderSpeed <= 0.2 && Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) > 10) {
      wait.stationaryFarTicks++;
      stationaryFar = true;
      window.first ??= {
        tick: w.tick,
        playerX: player.transform.x,
        playerZ: player.transform.z,
        followerId: e.id,
        followerX: e.transform.x,
        followerZ: e.transform.z,
      };
    }
    this.followerWait.followers.set(e.id, wait);
    return stationaryFar;
  }

  /** Read-only 10 cm probes toward the courier distinguish direct static contact from actor contact; they do not prove a
   * route is enclosed. */
  private observeStuck(pace: PaceWindow, e: EntitySnapshot, gap: number): void {
    const w = this.world,
      player = w.entities.get(1)!;
    const direction = { x: (player.transform.x - e.transform.x) / gap, z: (player.transform.z - e.transform.z) / gap };
    const staticStep = w.solids.sweep(e, direction, 0.1, actorRadius(e), false, false);
    const fullStep = w.solids.sweep(e, direction, 0.1, actorRadius(e), false, true);
    const contact = pace.contacts.get(e.id) ?? { geometryContactTicks: 0, bodyContactTicks: 0 };
    if (staticStep < 0.01) contact.geometryContactTicks++;
    else if (fullStep < 0.01) contact.bodyContactTicks++;
    pace.contacts.set(e.id, contact);
    const stuck = pace.stuck.get(e.id) ?? { since: w.tick, maxTicks: 0 };
    stuck.maxTicks = Math.max(stuck.maxTicks, w.tick - stuck.since);
    pace.stuck.set(e.id, stuck);
    pace.stuckMax.set(e.id, Math.max(pace.stuckMax.get(e.id) ?? 0, stuck.maxTicks));
  }

  /** 2 Hz walking-speed sample of one follower for every active window. */
  private sampleWalking(e: EntitySnapshot, leaderSpeed: number): void {
    const w = this.world,
      player = w.entities.get(1)!;
    const speed = e.motion!.speed;
    if (leaderSpeed <= 0.2) return; // Compare escort travel, not corrections around a resting leader.
    const lagging = leaderSpeed > 0.2 && Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) > 6;
    if (!Number.isFinite(speed) || speed < 0) throw new Error(`Invalid follower speed for ${this.level}/${e.id}`);
    // Formation shuffling around a parked courier is not group walking.
    // Incapacitated followers cannot walk; their bites/losses remain recorded separately.
    // A follower with a living infected at grab contact is being fought over, not walking.
    const engaged = w.systems.infected!.active.some(
      o => o.health.current > 0 && !o.corpse && Math.hypot(o.transform.x - e.transform.x, o.transform.z - e.transform.z) <= 1.5,
    );
    const incapacitated =
      e.civilian?.state === 'grabbed' ||
      e.civilian?.state === 'bitten' ||
      (e.civilian?.knockedUntil ?? 0) > w.tick ||
      Status.stunned(e, w.tick) ||
      engaged;
    if (!isWalkingSample(speed, leaderSpeed, lagging, incapacitated)) return;
    for (const row of this.active) {
      const values = row.followers.get(e.id) ?? [];
      values.push({ tick: w.tick, speed });
      row.followers.set(e.id, values);
    }
  }

  /** A chasing infected within 6 m of the courier that has not moved 0.5 m for 30 s is a safe pocket. */
  private observeChasers(alive: EntitySnapshot[]): void {
    const w = this.world,
      player = w.entities.get(1)!.transform,
      seen = new Set<number>();
    let attackers: { x: number; z: number; radius: number }[] | undefined;
    for (const e of alive) {
      if (e.infected?.state !== 'chase' || e.infected.scripted || e.hidden) continue;
      if (this.probe.vehicleHullAttacker?.(w, e)) continue;
      const distance = Math.hypot(e.transform.x - player.x, e.transform.z - player.z);
      if (!isWithinChaserDetectionRange(distance)) continue;
      attackers ??= alive
        .filter(o => w.tick - (this.playerAttacks.get(o.id) ?? -Infinity) <= queueAttackerSeconds * 60)
        .map(o => ({ x: o.transform.x, z: o.transform.z, radius: actorRadius(o) }));
      if (isQueuedBehindAttackers({ x: e.transform.x, z: e.transform.z, radius: actorRadius(e) }, player, attackers)) {
        this.chaseWatch.delete(e.id);
        continue;
      }
      seen.add(e.id);
      const watch = this.chaseWatch.get(e.id);
      if (!watch || Math.hypot(e.transform.x - watch.x, e.transform.z - watch.z) > 0.5) {
        this.chaseWatch.set(e.id, { x: e.transform.x, z: e.transform.z, at: w.tick, flagged: false });
        continue;
      }
      if (w.tick - watch.at >= 1800 && !watch.flagged) {
        watch.flagged = true;
        for (const row of this.currentRows()) (row.stuckChasers ??= new Set()).add(e.id);
      }
    }
    for (const id of this.chaseWatch.keys()) if (!seen.has(id)) this.chaseWatch.delete(id);
  }

  /** Independent path census of the living infected (every 2 s and on window changes). */
  observePaths(): void {
    const w = this.world,
      player = w.entities.get(1)!,
      alive = w.systems.infected!.active.filter(e => e.health.current > 0 && !e.corpse),
      positions: Position[] = [];
    this.observeChasers(alive);
    const excluded =
      this.probe.censusExclusions?.(
        this.context,
        alive,
        this.active.map(row => row.key),
      ) ?? new Set<string>();
    if (this.probe.censusPaused?.(w)) return;
    const reachable = new Set<string>();
    const bounded = { nearby: 0, reachable: 0, blockedIds: [] as number[], blockedPositions: [] as Position[] };
    for (const e of alive) {
      const token = this.identity(e),
        native = w.systems.infected!.navigation;
      const { authored, entrance } = this.probe.authoredRoute?.(w, e) ?? { authored: [] };
      const routed = entrance ? { ...e, transform: { ...e.transform, x: entrance.ox, z: entrance.oz } } : e;
      const destinationRadiusM = w.systems.infected!.authoredOrder(e.id)?.navigationRadiusM;
      const at = authored.at(-1) ?? routed.transform;
      const pursuit = this.probe.pursuitRoute?.(w, e, player.transform);
      const goal = pursuit?.goal ?? native.target(at, player.transform, { x: 0, z: 0 });
      const source = pursuit?.source ?? native.grid(at);
      const disconnected = goal.x === at.x && goal.z === at.z && Math.hypot(at.x - player.transform.x, at.z - player.transform.z) > 2.5;
      const routable = (!e.pendingAdmission || !!entrance || authored.length > 0) && !disconnected;
      const legalBarrierPath = (stretch: number) =>
        !!this.probe.barrierDistance &&
        !e.pendingAdmission &&
        Number.isFinite(
          this.probe.barrierDistance(
            this.context,
            source,
            e,
            player.transform,
            stretch * Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z),
          ),
        );
      const nearby =
        Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) <= 30 &&
        !this.probe.skipBoundedSample?.(e) &&
        !excluded.has(token);
      const boundedPath =
        nearby && !!((routable && this.paths.query(source, routed, player.transform, 2.5, authored, destinationRadiusM)) || legalBarrierPath(2.5));
      // A strict level needs a continuous path at the actual body radius too, rather than only A* connectivity on the
      // narrower AI bake. A body-clear route within 2.5x direct distance already proves the unbounded route to that
      // same destination: reuse the witness instead of a second independent A* / destructible-barrier search.
      const strict = !!this.probe.strictLegalPaths;
      const legal =
        (boundedPath &&
          (strict || (e.combat?.radius ?? 0.35) <= source.clearance) &&
          goal.x === player.transform.x &&
          goal.z === player.transform.z) ||
        (routable && this.paths.query(source, routed, goal, strict ? 1e9 : Infinity, authored, destinationRadiusM)) ||
        legalBarrierPath(Infinity);
      if (nearby) {
        bounded.nearby++;
        // A strict level proves a body-clear legal route for every infected, so reach counts that route at any length
        // (PO 2026-12-09, L4-07): a long way around parked vehicles is a detour, not a trap.
        // An infected that attacked the courier within the last 10 s has reached them, whatever the path probe says.
        const attacker = strict && w.tick - (this.playerAttacks.get(e.id) ?? -Infinity) <= ATTACKER_REACH_TICKS;
        if (boundedPath || (strict && legal) || attacker) bounded.reachable++;
        else {
          bounded.blockedIds.push(e.id);
          bounded.blockedPositions.push({
            identity: token,
            id: e.id,
            x: e.transform.x,
            z: e.transform.z,
            playerX: player.transform.x,
            playerZ: player.transform.z,
          });
        }
      }
      if (legal) reachable.add(token);
      else
        positions.push({
          identity: token,
          id: e.id,
          x: e.transform.x,
          z: e.transform.z,
          playerX: player.transform.x,
          playerZ: player.transform.z,
          ...(this.probe.blockedDiagnostic ? { diagnostic: this.probe.blockedDiagnostic(this.context, e, token, goal, source) } : {}),
        });
    }
    this.recordPaths(alive, excluded, reachable, positions, bounded);
  }

  /** Geometry is sampled after the sim tick. Charge it to the windows now active, not a combat window that ended when
   * that tick closed a safe gate. */
  private recordPaths(
    alive: EntitySnapshot[],
    excluded: Set<string>,
    reachable: Set<string>,
    positions: Position[],
    bounded: { nearby: number; reachable: number; blockedIds: number[]; blockedPositions: Position[] },
  ): void {
    const w = this.world,
      player = w.entities.get(1)!;
    for (const row of this.currentRows()) {
      const censusExcludes = !!this.probe.exclusionRows?.includes(row.key);
      const rowAlive = censusExcludes ? alive.length - excluded.size : alive.length;
      const rowReachable = censusExcludes ? new Set([...reachable].filter(token => !excluded.has(token))) : reachable;
      const rowPositions = censusExcludes ? positions.filter(position => !excluded.has(position.identity)) : positions;
      if (this.probe.strictLegalPaths && alive.length) {
        const legal = (row.legalPaths ??= {
          firstTick: w.tick,
          lastTick: w.tick,
          samples: 0,
          minimumPercent: 100,
          worstTick: w.tick,
          blockedIds: [],
        });
        legal.samples++;
        legal.lastTick = w.tick;
        const percent = (reachable.size / alive.length) * 100;
        if (percent <= legal.minimumPercent)
          Object.assign(legal, { minimumPercent: percent, worstTick: w.tick, blockedIds: positions.map(p => p.id) });
      }
      if (bounded.nearby) {
        const record = (row.boundedPaths ??= {
          samples: 0,
          minimumPercent: 100,
          worstTick: w.tick,
          nearby: bounded.nearby,
          reachable: bounded.reachable,
          blockedIds: [],
        });
        record.samples++;
        const percent = (bounded.reachable / bounded.nearby) * 100;
        if (percent <= record.minimumPercent)
          Object.assign(record, {
            minimumPercent: percent,
            worstTick: w.tick,
            nearby: bounded.nearby,
            reachable: bounded.reachable,
            blockedIds: bounded.blockedIds,
            blockedPositions: bounded.blockedPositions,
          });
      }
      for (const token of rowReachable) row.reachable.add(token);
      const snapshot = {
        tick: w.tick,
        alive: rowAlive,
        reachable: rowReachable.size,
        playerX: player.transform.x,
        playerZ: player.transform.z,
        positions: rowPositions,
      };
      row.last = snapshot;
      observeBlocked(row, snapshot);
    }
  }

  finishFollowerWait(): FollowerWaitReceipt {
    const wait = measureFollowerWait(this.followerWait.escortTicks, this.followerWait.stationaryFarTicks);
    return {
      windows: [...this.waitWindows.values()],
      escortTicks: this.followerWait.escortTicks,
      stationaryFarTicks: this.followerWait.stationaryFarTicks,
      arenaWaitTicks: this.followerWait.arenaWaitTicks,
      upperBoundPercent: wait.percent,
      followers: [...this.followerWait.followers].map(([id, value]) => ({ id, ...value })),
      paceWindows: [...this.paceWindows].map(([key, value]) => {
        const sorted = [...value.gaps].sort((a, b) => a - b),
          percentile = (p: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)] : null);
        return {
          key,
          samples: sorted.length,
          p50GapM: percentile(0.5),
          p90GapM: percentile(0.9),
          maxGapM: sorted.length ? sorted.at(-1)! : null,
          waitingTicks: value.waitingTicks,
          backtrackTicks: value.backtrackTicks,
          stuckFollowers: [...value.stuckMax].map(([id, ticks]) => ({
            id,
            maxSeconds: ticks / 60,
            ...(value.contacts.get(id) ?? { geometryContactTicks: 0, bodyContactTicks: 0 }),
          })),
        };
      }),
      prompts: { ...this.prompts },
    };
  }

  finishPhases(): PhaseReceipt[] {
    return [...this.rows.values()].map(row => {
      const followerSpeeds = followerPaces(row.followers, id => !!this.world.entities.get(id)?.companion);
      const speeds = followerSpeeds.filter(f => f.samples >= followerSampleMinimum).map(f => f.median),
        followerMedian = median(speeds);
      const receipt: PhaseReceipt = {
        key: row.key,
        label: row.label,
        threat: row.threat,
        startSeconds: row.start / 60,
        seconds: row.ticks / 60,
        spawned: row.spawned,
        initial: row.initial,
        observed: row.seen.size,
        reachableEver: row.reachable.size,
        within2_5m: row.near.size,
        attacks: row.attacks,
        attacksPerMinute: row.ticks ? (row.attacks * 3600) / row.ticks : 0,
        firstAttackSeconds: row.firstAttack,
        groupAttacks: row.groupAttacks,
        groupAttacksPerMinute: row.ticks ? (row.groupAttacks * 3600) / row.ticks : 0,
        firstGroupAttackSeconds: row.firstGroupAttack,
        followerSpeeds,
        followerMin: speeds.length ? Math.min(...speeds) : null,
        followerMedian,
        boundedPaths: row.boundedPaths,
        legalPaths: row.legalPaths,
        maxBlockedSeconds: row.maxBlockedSeconds,
        blockedEvidence: row.blockedEvidence,
        last: row.last,
        flags: [],
        ...(row.stuckChasers?.size ? { stuckChasers: [...row.stuckChasers] } : {}),
      };
      receipt.flags = phaseFlags(receipt, [...this.world.entities.iterate()].filter(e => e.companion).map(e => e.id));
      return receipt;
    });
  }
}

/** One observer per native run; see the module comment. */
export class SimObserver {
  readonly definitions: { id: string; text: string; type: string }[];
  readonly quality: string;
  readonly waves: WaveObserver;
  /** Wall time spent in observation (excluded from receipts): everything in the wrapped update except the simulation tick itself. */
  overheadMilliseconds = 0;
  simMilliseconds = 0;
  private readonly probes: LevelProbes;
  private readonly probe: LevelProbe;
  private readonly acceptance?: AcceptanceLedger;
  private readonly threat?: ThreatLedger;

  constructor(
    readonly world: SimWorld,
    readonly level: RunnerLevel,
    private readonly options: ObserverOptions = {},
  ) {
    this.probes = levelProbes();
    this.probe = this.probes[level];
    this.definitions = world.systems.missions!.def.steps.map(s => ({ id: s.id, text: s.text, type: s.type }));
    this.quality = options.quality ?? 'high';
    if (options.threat !== false) this.threat = new ThreatLedger(world, level, this.probe);
    const fullThreat = !!this.threat && !options.followersOnly;
    this.waves = new WaveObserver(world, level, e => this.identity(e), fullThreat);
    if (fullThreat) this.installThreat();
    if (this.threat) this.installObjectiveRows(this.threat);
    if (options.acceptance !== false) this.acceptance = new AcceptanceLedger(world, this.probe, this.probes);
    if (this.acceptance) this.installAcceptance(this.acceptance);
    this.wrapUpdate();
  }

  identity(e: EntitySnapshot): string {
    return this.threat!.identity(e);
  }

  private installThreat(): void {
    const world = this.world,
      threat = this.threat!;
    this.probe.installThreat?.(threat.context);
    const ai = world.systems.infected!,
      spawn = ai.spawn.bind(ai);
    // Per-instance observation; no game data, health, inputs, movement or AI budgets are changed.
    ai.spawn = (...args) => {
      const id = spawn(...args);
      if (!args[3]) {
        const e = ai.active.find(e => e.id === id);
        if (e) {
          const token = threat.births.spawn(e);
          this.probe.onBirth?.(world, token, args[1], e);
        }
      }
      return id;
    };
    observeAttackStarts(world, (sourceId, targetId, tick) => threat.attackStart(sourceId, targetId, tick));
    for (const e of ai.active) threat.identity(e); // Composition-owned actors already exist before mission Begin.
  }

  private installObjectiveRows(threat: ThreatLedger): void {
    const world = this.world;
    world.events.on('objective.started', event => {
      if (event.type !== 'objective.started') return;
      const def = world.systems.missions!.def.steps.find(step => step.id === event.id);
      if (def) threat.row({ key: `step/${def.id}`, label: `${def.id}: ${def.text}`, threat: !!threatSteps(this.level)[def.id] });
    });
  }

  private installAcceptance(acceptance: AcceptanceLedger): void {
    const world = this.world;
    this.probe.installAcceptance?.(world);
    const emit = world.events.emit.bind(world.events);
    world.events.emit = event => {
      acceptance.event(event);
      emit(event);
    };
    const spawn = world.systems.infected!.spawn.bind(world.systems.infected);
    world.systems.infected!.spawn = (...args) => {
      const id = spawn(...args);
      if (!args[3]) acceptance.birth(id);
      return id;
    };
  }

  /** One update wrapper: acceptance before, threat before, the tick, threat after, acceptance after. */
  private wrapUpdate(): void {
    const world = this.world,
      update = world.update.bind(world);
    world.update = () => {
      const entered = performance.now();
      const acceptance = this.acceptance,
        threat = this.threat;
      if (acceptance && !acceptance.initial) {
        acceptance.initial = acceptance.capture();
        acceptance.rememberPickups();
      }
      this.options.diagnosticProbe?.beforeTick?.(world);
      const before = world.tick;
      const player = world.entities.get(1)!,
        playerX = player.transform.x,
        playerZ = player.transform.z;
      if (acceptance) this.probe.beforeTick?.(world);
      const descriptors = threat && world.systems.missions!.state.phase === 'playing' ? phases(world, this.level) : [];
      if (threat) {
        threat.active = descriptors.map(phase => threat.row(phase));
        for (const row of threat.active) {
          if (row.lastActive < before - 1) row.streakStart = null;
          row.lastActive = before;
        }
        this.waves.beforeTick();
      }
      const innerStart = performance.now();
      update();
      const innerEnd = performance.now();
      this.options.diagnosticProbe?.afterTick?.(world, { x: playerX, z: playerZ });
      this.simMilliseconds += innerEnd - innerStart;
      if (world.tick === before) {
        this.overheadMilliseconds += innerStart - entered;
        return;
      }
      if (threat) this.afterThreatTick(threat, before, playerX, playerZ, descriptors);
      if (acceptance) {
        this.probe.afterTick?.(world, { x: playerX, z: playerZ });
        acceptance.observe();
      }
      this.overheadMilliseconds += innerStart - entered + performance.now() - innerEnd;
    };
  }

  private afterThreatTick(threat: ThreatLedger, before: number, leaderX: number, leaderZ: number, descriptors: Phase[]): void {
    const world = this.world,
      followersOnly = !!this.options.followersOnly;
    threat.peakConcurrentInfected = Math.max(threat.peakConcurrentInfected, world.systems.infected?.population.living ?? 0);
    for (const row of threat.active) row.ticks += world.tick - before;
    const leaderAfter = world.entities.get(1)!.transform;
    const leaderSpeed = (Math.hypot(leaderAfter.x - leaderX, leaderAfter.z - leaderZ) * 60) / (world.tick - before);
    if (!followersOnly) threat.observeInfected();
    // Extra seed receipts retain only 2 Hz follower samples. The per-tick
    // infected and waiting censuses are used by the main audit, not those votes.
    if (!followersOnly || world.tick % 30 === 0) threat.observeFollowers(leaderSpeed, followersOnly);
    this.waves.afterTick();
    const changed =
      phases(world, this.level)
        .map(p => p.key)
        .join('|') !== descriptors.map(p => p.key).join('|');
    // Extra follower-only seed routes retain every tick and pace sample;
    // their unused independent path diagnostics can be omitted.
    if (world.tick >= threat.nextPathAt || changed) {
      if (this.options.paths === false || followersOnly) threat.currentRows();
      else threat.observePaths();
      threat.nextPathAt = world.tick + 120;
    }
    threat.lastTick = world.tick;
  }

  finishAcceptance(): AcceptanceObservation {
    return this.acceptance!.finish();
  }

  finishThreat(): ThreatObservation {
    const threat = this.threat!;
    return {
      ticks: threat.lastTick,
      totalSpawned: threat.totalSpawned,
      peakConcurrentInfected: threat.peakConcurrentInfected,
      companionIds: [...this.world.entities.iterate()].filter(e => e.companion).map(e => e.id),
      ...threatFields(this.probes, this.level, this.world),
      followerWait: threat.finishFollowerWait(),
      phases: threat.finishPhases(),
      waves: this.waves.finish(),
    };
  }
}
export type ThreatObservation = {
  phases: PhaseReceipt[];
  waves: ReturnType<WaveObserver['finish']>;
  ticks: number;
  totalSpawned: number;
  peakConcurrentInfected: number;
  companionIds: number[];
  followerWait: FollowerWaitReceipt;
} & ReturnType<typeof threatFields>;
