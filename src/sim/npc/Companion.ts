import { deterministicAtan2 } from '../../core/deterministicMath';
import { inCorn } from '../../levels/L10/farm';
import { actorRadius } from '../world/SolidRegistry';
import { combatHeightReachable } from '../combat/height';
import { infectedDef } from '../../data/infected';
import { campaignTuning } from '../../data/campaignTuning';
import { npcs } from '../../data/npcs';
import { cureHangar, insideCureHangar } from '../../levels/L10/data/story';
import { inRect, l8EncounterGates, l8Route } from '../../levels/L8/data/bosses';
import { angleDelta, motionLimits } from '../locomotion/MotionResponse';
import { companionYieldTicks } from '../locomotion/AgentMotion';
import type { SimWorld } from '../world/SimWorld';
import type { EntitySnapshot } from '../world/types';
const doorSides = [0, 0.5, -0.5, 0.25, -0.25, ...Array.from({ length: 56 }, (_, i) => Math.ceil((i + 1) / 2) * 0.15 * (i % 2 ? -1 : 1))];
const approaching = new Set(['chase', 'attack', 'alerted', 'migration']);
/** Immune hero: courage replaces HP, path seeking is shared with E07, with no player collider. */
export class Companion {
  private readonly target = { x: 0, z: 0 };
  private readonly courierProgress = { x: NaN, z: NaN, tick: 0 };
  private yieldUntil = 0;
  private readonly idleNearby: number[] = [];
  private arenaWaitCache: { id: string; x: number; z: number; at: { x: number; z: number }; tick: number } | null = null;
  private readonly rejoinProgress = new WeakMap<EntitySnapshot, { distance: number; tick: number; attempt: number; farAt?: number }>();
  constructor(readonly world: SimWorld) {
    world.events.on('cinematic.completed', () => {
      if (!world.entities.get(1)?.hidden) this.respawnNear(true);
    });
    world.events.on('combat.effect', event => {
      if (event.type !== 'combat.effect' || event.actionId !== 'ability.corgi-lure') return;
      for (const e of world.entities.iterate())
        if (e.companion && e.companion.state !== 'hide') {
          world.combat?.effects.noise(e.transform, event.radius, event.actionId, e.id);
          for (const enemy of world.infected!.active)
            if (
              enemy.health.current > 0 &&
              Math.hypot(enemy.transform.x - e.transform.x, enemy.transform.z - e.transform.z) <= event.radius
            )
              enemy.noiseTarget = { id: e.id, until: event.expires };
        }
    });
  }
  /** Match the survivor group's authored outside-cage slot while L8 seals each animal arena. */
  private l8ArenaWait(player: EntitySnapshot, dog: EntitySnapshot): { x: number; z: number } | null {
    const zoo = this.world.missions?.l8;
    if (this.world.scenario !== 'L8' || !zoo || this.world.vehicles?.bicycle.riding) return null;
    const state = zoo.state,
      active = state.arenas.find(arena => arena.phase === 1 || arena.phase === 2);
    const next = active ?? state.arenas.find(arena => arena.phase !== 3);
    const index = next ? state.arenas.indexOf(next) : -1;
    const routeOpen = index === 0 ? !!state.sealedAt : index > 0 && state.arenas[index - 1].phase === 3;
    const stage = next && l8Route.find(route => route.id === next.id);
    const gate = stage?.entry ?? (next?.id === 'elephant' ? l8EncounterGates.elephantEntry : undefined);
    if (
      !stage ||
      !gate ||
      !routeOpen ||
      !(active || inRect(player.transform, stage.zone) || Math.hypot(player.transform.x - gate.x, player.transform.z - gate.z) <= 12)
    )
      return null;
    if (!active) {
      const outwardX = gate.x - (stage.zone.x0 + stage.zone.x1) / 2;
      const outwardZ = gate.z - (stage.zone.z0 + stage.zone.z1) / 2;
      const length = Math.hypot(outwardX, outwardZ) || 1,
        nx = outwardX / length,
        nz = outwardZ / length;
      return { x: gate.x + nx * 2.8, z: gate.z + nz * 2.8 };
    }
    const cached = this.arenaWaitCache;
    if (
      cached?.id === stage.id &&
      this.world.tick - cached.tick < 30 &&
      Math.hypot(player.transform.x - cached.x, player.transform.z - cached.z) < 1.5
    )
      return cached.at;
    // Wait beside the entry. Sample the outside rim so scenery and closed
    // gates can be rejected by the normal collision and navigation checks.
    const bounds = stage.zone,
      margin = 1.15,
      candidates: { x: number; z: number; cell: number }[] = [];
    const add = (x: number, z: number) => {
      const at = { x, z },
        nav = this.world.infected!.nav,
        radius = actorRadius(dog),
        cell = nav.nearestCell(x, z, radius);
      if (cell < 0 || !nav.clear(x, z, radius) || !this.world.solids.clear({ ...at, y: dog.transform.y }, radius, dog.id, false, 0)) return;
      candidates.push({ ...at, cell });
    };
    for (let x = bounds.x0; x <= bounds.x1; x += 2) {
      add(x, bounds.z0 - margin);
      add(x, bounds.z1 + margin);
    }
    for (let z = bounds.z0; z <= bounds.z1; z += 2) {
      add(bounds.x0 - margin, z);
      add(bounds.x1 + margin, z);
    }
    const nav = this.world.infected!.nav,
      from = nav.nearestCell(dog.transform.x, dog.transform.z, actorRadius(dog)),
      path: number[] = [];
    candidates.sort((a, b) => Math.hypot(a.x - gate.x, a.z - gate.z) - Math.hypot(b.x - gate.x, b.z - gate.z));
    const reachable = candidates.slice(0, 12).find(candidate => from >= 0 && nav.path(from, candidate.cell, path, 16000));
    const dx = gate.x - (bounds.x0 + bounds.x1) / 2,
      dz = gate.z - (bounds.z0 + bounds.z1) / 2;
    const length = Math.hypot(dx, dz) || 1;
    const at = reachable ?? { x: gate.x + (dx / length) * 2.8, z: gate.z + (dz / length) * 2.8 };
    this.arenaWaitCache = { id: stage.id, x: player.transform.x, z: player.transform.z, at, tick: this.world.tick };
    return at;
  }
  spawn(): number {
    for (const e of this.world.entities.iterate()) if (e.companion) return e.id;
    const p = this.world.entities.get(1)!.transform,
      nav = this.world.infected!.nav;
    this.target.x = p.x;
    this.target.z = p.z + 2;
    if (!nav.clear(this.target.x, this.target.z, 0.35)) {
      this.target.x = p.x;
      this.target.z = p.z;
    }
    const e = this.world.entities.create({
      kind: 'companion',
      archetype: 'char.corgi',
      faction: 'survivor',
      transform: { ...this.target, y: 0.3 + (this.world.districts?.groundBelow(this.target.x, this.target.z, p.y - 0.7) ?? 0), yaw: 0 },
      health: { current: 100, max: 100 },
      companion: { state: 'follow', courage: 100, until: 0, barkAt: 0, hurtAt: 0, pickup: null, path: [], goal: -1, pathIndex: 0 },
    });
    this.world.spatial.set(e.id, e.transform.x, e.transform.z);
    this.world.solids.admit(e, 'companion.spawn');
    return e.id;
  }
  /** L1 v2 (D-GROVE): the corgi cannot be hurt, has no courage bar, and warns instead of fighting (spec 5.8). */
  /** Tests and scenarios without a D-GROVE district can force the L1 v2 behaviour. */
  forceSafe: boolean | null = null;
  get safe(): boolean {
    return this.forceSafe ?? this.world.districts?.districts.some(d => d.id === 'D-GROVE' || d.id === 'D-CORRIDOR') === true;
  }
  hit(e: EntitySnapshot, amount: number): void {
    if (this.safe) return;
    const c = e.companion!;
    c.courage = Math.max(0, c.courage - amount);
    if (!c.courage && c.state !== 'hide') {
      c.state = 'hide';
      c.until = this.world.tick + npcs.corgiRecoveryTicks;
      c.pickup = null;
    }
  }
  /**
   * After a checkpoint restore / respawn: stale response state, path and facing must not survive (the corgi used to run
   * toward the courier facing away). Snap it next to her, facing her, with a clean motion state.
   */
  respawnNear(preserveArenaWait = false): void {
    this.courierProgress.x = NaN;
    this.yieldUntil = 0;
    const player = this.world.entities.get(1)!.transform;
    for (const e of this.world.entities.iterate()) {
      const c = e.companion;
      if (e.passengerOf !== undefined) continue;
      if (!c) continue;
      if (preserveArenaWait && c.arenaWait) continue;
      delete c.rejoining;
      delete c.transitionUntil;
      e.hidden = false;
      this.rejoinProgress.delete(e);
      if (e.pendingAdmission) e.pendingAdmission.hidden = false;
      c.state = 'follow';
      c.courage = 100;
      // Navigation clearance alone does not account for actors or solid hulls. Find
      // a physically clear point near the courier, then commit that exact point.
      const at = { x: player.x, z: player.z, y: player.y - 0.4 };
      const nav = this.world.infected?.nav,
        radius = actorRadius(e);
      const connectedSpot = (origin: typeof at, range: number) => {
        for (let distance = 0; distance <= range; distance += 0.25) {
          const steps = distance === 0 ? 1 : Math.ceil((2 * Math.PI * distance) / 0.4);
          for (let i = 0; i < steps; i++) {
            const angle = (i * Math.PI * 2) / steps;
            const candidate = { x: origin.x + Math.cos(angle) * distance, z: origin.z + Math.sin(angle) * distance, y: origin.y };
            const clear = this.world.solids.find(candidate, radius, e.id, 0, true, 0.8);
            if (clear && (!nav || nav.visible(player, clear, radius))) return clear;
          }
        }
        return null;
      };
      const spot = connectedSpot({ ...at, z: at.z + 2 }, 1.5) ?? connectedSpot(at, 4);
      if (!spot || !this.world.solids.relocate(e, spot, 'companion.respawn', 0)) {
        // If a crowd fills every nearby point, wait for admission here instead
        // of preserving a remote pose from the discarded checkpoint timeline.
        Object.assign(e.transform, at);
        this.world.solids.admit(e, 'companion.respawn', 4);
      }
      const yaw = e.transform.yaw;
      e.transform.yaw = -deterministicAtan2(player.z - e.transform.z, player.x - e.transform.x);
      if (!this.world.solids.clear(e.transform, actorRadius(e), e.id)) e.transform.yaw = yaw;
      delete c.contactYield;
      delete c.contactFrom;
      delete c.contactRejected;
      delete c.letPass;
      delete e.locomotion;
      c.velocity = { x: 0, z: 0 };
      c.path.length = 0;
      c.goal = -1;
      c.pathIndex = 0;
      c.following = false;
      c.pickup = null;
      if (e.motion) {
        e.motion.velocity.x = e.motion.velocity.z = 0;
        e.motion.speed = 0;
        e.motion.moving = false;
      }
      if (!e.pendingAdmission) this.world.spatial.set(e.id, e.transform.x, e.transform.z);
    }
  }
  /** Close behind the whole party. A bounded relocation briefly hides the dog at a sealed threshold. */
  insideBeforeClosing(
    door: { x: number; z: number },
    inside: { x: number; z: number } = this.world.entities.get(1)!.transform,
    halfThickness = 0.2,
  ): boolean {
    const dx = inside.x - door.x,
      dz = inside.z - door.z,
      length = Math.hypot(dx, dz);
    const nx = dx / (length || 1),
      nz = dz / (length || 1);
    for (const e of this.world.entities.iterate()) {
      const c = e.companion;
      if (!c || e.passengerOf !== undefined || e.health.current <= 0) continue;
      if (length < 0.05) return false;
      const spine = 0.4 * Math.abs(Math.cos(e.transform.yaw) * nx - Math.sin(e.transform.yaw) * nz);
      if ((e.transform.x - door.x) * nx + (e.transform.z - door.z) * nz + 0.001 >= actorRadius(e) + spine + halfThickness) continue;
      const yaw = e.transform.yaw;
      e.transform.yaw = -deterministicAtan2(nz, nx);
      let placed = false;
      for (let depth = 0; depth <= 4.8; depth += 0.15)
        for (const side of doorSides) {
          if (placed) break;
          const distance = actorRadius(e) + 0.4 + halfThickness + 0.01 + depth;
          const at = { x: door.x + nx * distance - nz * side, z: door.z + nz * distance + nx * side, y: e.transform.y };
          if (Math.hypot(at.x - inside.x, at.z - inside.z) < 0.8) continue;
          at.y = 0.3 + (this.world.districts?.groundBelow(at.x, at.z, e.transform.y - 0.3) ?? 0);
          if (!this.world.solids.relocate(e, at, 'companion.door', 0, false)) continue;
          c.path.length = 0;
          c.goal = -1;
          c.pathIndex = 0;
          c.pickup = null;
          c.following = false;
          c.velocity = { x: 0, z: 0 };
          delete c.contactYield;
          delete c.contactFrom;
          delete c.contactRejected;
          delete c.letPass;
          delete e.locomotion;
          delete e.motion;
          c.transitionUntil = this.world.tick + 12;
          this.yieldUntil = 0;
          e.hidden = true;
          placed = true;
          break;
        }
      if (!placed) {
        e.transform.yaw = yaw;
        return false;
      }
    }
    return true;
  }
  /** Warning-only companions leave loot in place; health pickups are useful only while hurt.
   * Recheck pending fetches too: healing or restoring a checkpoint can invalidate the target. */
  private canFetch(entity: EntitySnapshot | undefined, player: EntitySnapshot): boolean {
    const pickup = entity?.pickup;
    if (this.safe || !pickup || Math.hypot(entity!.transform.x - player.transform.x, entity!.transform.z - player.transform.z) > 6)
      return false;
    // Interaction pickups stay at their authored station. This also keeps the
    // approach-collected headlamp in place until the courier reaches it.
    if ('kind' in pickup)
      return (
        !entity!.interactable &&
        !pickup.collected &&
        !((pickup.kind === 'medkit' || pickup.kind === 'soda') && player.health.current >= player.health.max)
      );
    // Q-300 (PO 10-31 "Like unlimited weapons"): the L5 street firearms belong to the survivors and stay where they lie;
    // fetching them dropped each one under the courier's feet, where she can't take it and the next follower grabbed it.
    return pickup.armed && !pickup.interactTicks && !pickup.retain && !pickup.survivorOnly;
  }
  /** Loot has no collision body. Choose a clear resting spot instead of holding a warning pose inside a medkit or the courier. */
  private clearRestingSpot(e: EntitySnapshot, player: EntitySnapshot): boolean {
    const w = this.world;
    // The arrival formations in L7/L8 need this clearance; other levels retain their established idle following.
    if (w.scenario !== 'L7' && w.scenario !== 'L8') return false;
    const p = player.transform,
      radius = actorRadius(e);
    const kits = w.spatial
      .query({ x: e.transform.x, z: e.transform.z, r: 1.2 }, this.idleNearby)
      .map(id => w.entities.get(id))
      .filter(
        (item): item is EntitySnapshot =>
          !!item && !item.hidden && !!item.pickup && 'kind' in item.pickup && item.pickup.kind === 'medkit' && !item.pickup.collected,
      );
    if (!kits.length && Math.hypot(e.transform.x - p.x, e.transform.z - p.z) >= 1.2) return false;
    let best: { x: number; z: number } | null = null,
      nearest = Infinity;
    for (let i = 0; i < 16; i++) {
      const angle = (i * Math.PI) / 8,
        at = { x: p.x + Math.cos(angle) * 2, y: e.transform.y, z: p.z + Math.sin(angle) * 2 };
      const distance = Math.hypot(at.x - e.transform.x, at.z - e.transform.z);
      if (
        distance >= nearest ||
        kits.some(kit => Math.hypot(at.x - kit.transform.x, at.z - kit.transform.z) < 1.2) ||
        !w.solids.clear(at, radius, e.id, false, 0) ||
        !w.infected!.nav.visible(e.transform, at, radius)
      )
        continue;
      best = at;
      nearest = distance;
    }
    if (!best) return false;
    w.npcs!.move(e, best, 3, e.companion!, 0.1);
    return true;
  }
  /** Where the courier actually walked (0.5 m spacing, last ~400 m). Only read when grid routing fails. */
  private readonly trail: { x: number; z: number }[] = [];
  private recordTrail(p: { x: number; z: number }): void {
    const last = this.trail[this.trail.length - 1];
    if (last && Math.hypot(p.x - last.x, p.z - last.z) > 6)
      this.trail.length = 0; // respawn, restore or a ride: a new trail
    else if (last && Math.hypot(p.x - last.x, p.z - last.z) < 0.5) return;
    this.trail.push({ x: p.x, z: p.z });
    if (this.trail.length > 800) this.trail.shift();
  }
  /** The courier's own trail ~2 m past the point nearest the dog (she fit through there), or null when the dog is off it. */
  trailPoint(e: EntitySnapshot): { x: number; z: number } | null {
    let best = -1,
      distance = 3;
    for (let i = 0; i < this.trail.length; i++) {
      const d = Math.hypot(this.trail[i].x - e.transform.x, this.trail[i].z - e.transform.z);
      if (d < distance) {
        best = i;
        distance = d;
      }
    }
    return best < 0 ? null : this.trail[Math.min(this.trail.length - 1, best + 4)];
  }
  update(): void {
    const player = this.world.entities.get(1)!,
      ai = this.world.infected!,
      progress = this.courierProgress;
    if (player.health.current > 0 && !player.hidden) this.recordTrail(player.transform);
    const speed = Math.hypot(player.survivor?.velocity.x ?? 0, player.survivor?.velocity.z ?? 0);
    if (this.world.tick < progress.tick) this.yieldUntil = 0;
    if (
      speed <= 0.5 ||
      this.world.tick < progress.tick ||
      !Number.isFinite(progress.x) ||
      Math.hypot(player.transform.x - progress.x, player.transform.z - progress.z) > 0.05
    ) {
      progress.x = player.transform.x;
      progress.z = player.transform.z;
      progress.tick = this.world.tick;
    }
    for (const e of this.world.entities.iterate()) {
      const c = e.companion;
      if (!c) continue;
      const mission = this.world.missions;
      if (mission?.l2?.boardCompanion(e)) continue;
      if (e.passengerOf !== undefined) continue;
      if (c.transitionUntil !== undefined) {
        if (this.world.tick < c.transitionUntil) continue;
        delete c.transitionUntil;
        e.hidden = false;
        this.world.solids.admit(e, 'companion.door-arrival', 1, false);
      }
      if (mission?.l8?.companion(e)) continue;
      const arenaWait = this.l8ArenaWait(player, e);
      if (arenaWait) {
        this.rejoinProgress.delete(e);
        delete c.rejoining;
        c.state = 'follow';
        c.arenaWait = true;
        c.pickup = null;
        c.following = false;
        const away = Math.hypot(e.transform.x - arenaWait.x, e.transform.z - arenaWait.z);
        if (away > 0.5) {
          // PO 2026-11-30 (threat G-13 passive, corgi #354): a dog more than 10 m from its lookout spot stood still for the rest of
          // the level when its own route search failed (seed 1 low: parked at (15, -1.3), 22 m from the courier at the pond gate).
          // Cause: the 0.65 m infected bake closes the pond-side doors the 0.35 m dog walks through (no route at all from there).
          // Far from the spot it routes on the survivors' 0.4 m follower grid, like separated followers.
          this.world.npcs!.move(e, arenaWait, 6, c, 0.3, 16000, away > 10 ? this.world.missions?.l8?.followerNav() : undefined);
        } else {
          if (c.velocity) c.velocity.x = c.velocity.z = 0;
          // A quiet lookout: hold at the fence and keep its attention on the
          // courier and the fight instead of presenting a frozen travel pose.
          const look = -deterministicAtan2(player.transform.z - e.transform.z, player.transform.x - e.transform.x);
          const delta = angleDelta(e.transform.yaw, look);
          e.transform.yaw += Math.sign(delta) * Math.min(Math.abs(delta), motionLimits.turnSpeed / 60);
          if (e.locomotion) {
            e.locomotion.vx = 0;
            e.locomotion.vz = 0;
            e.locomotion.omega = 0;
          }
        }
        continue;
      }
      delete c.arenaWait;
      this.rejoin(e, player);
      if (!this.safe && c.state !== 'hide' && this.world.tick >= c.hurtAt)
        for (const enemy of ai.active)
          if (
            enemy.health.current > 0 &&
            combatHeightReachable(enemy, e) &&
            Math.hypot(enemy.transform.x - e.transform.x, enemy.transform.z - e.transform.z) < 1.2
          ) {
            c.hurtAt = this.world.tick + 60;
            this.hit(e, infectedDef(enemy.archetype).damage);
            this.world.events.emit({
              type: 'corgi.sound',
              tick: this.world.tick,
              sourceId: e.id,
              position: { ...e.transform },
              kind: 'hurt',
            });
            break;
          }
      if (c.state === 'hide') {
        // Hiding follows at the player's heels without collision; recovery uses sim time.
        this.world.npcs!.move(e, player.transform, 9, c, 1.5);
        if (this.world.tick >= c.until) {
          // Hidden travel has no collision history. Recovery starts a new
          // contact transaction at the current pose, never at the pre-hide one.
          this.world.solids.forget(e);
          c.courage = 100;
          c.state = 'follow';
        }
        continue;
      }
      // A stopped companion must yield too when a follower's (or the courier's)
      // rejected route crosses its body; ordinary follow hysteresis may supply no move at all.
      if (this.world.scenario === 'L5' && ((c.contactRejected ?? 0) >= companionYieldTicks(this.world) || c.contactYield)) {
        this.world.npcs!.move(e, player.transform, 4.5, c, 2);
        if (c.contactYield) {
          c.following = true;
          continue;
        }
      }
      let pickup = c.pickup === null ? undefined : this.world.entities.get(c.pickup);
      if (Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) > 6 || !this.canFetch(pickup, player)) {
        pickup = undefined;
        c.pickup = null;
      }
      if (!this.safe && !pickup && Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) < 4) {
        for (const candidate of this.world.entities.iterate())
          if (
            this.canFetch(candidate, player) &&
            Math.hypot(candidate.transform.x - player.transform.x, candidate.transform.z - player.transform.z) > 1 &&
            Math.hypot(candidate.transform.x - player.transform.x, candidate.transform.z - player.transform.z) <= 6 &&
            ai.nav.visible(e.transform, candidate.transform, 0.35)
          ) {
            pickup = candidate;
            break;
          }
        c.pickup = pickup?.id ?? null;
      }
      c.state = pickup ? 'fetch' : 'follow';
      if (pickup) {
        this.world.npcs!.move(e, pickup.transform, 9, c, 0.15);
        if (Math.hypot(e.transform.x - pickup.transform.x, e.transform.z - pickup.transform.z) < 0.4) {
          Object.assign(pickup.transform, { x: player.transform.x, z: player.transform.z });
          this.world.spatial.set(pickup.id, pickup.transform.x, pickup.transform.z);
          this.world.events.emit({ type: 'corgi.fetched', tick: this.world.tick, id: e.id, pickupId: pickup.id });
          c.pickup = null;
          c.state = 'follow';
        }
      } else {
        // Follow the survivor's position with a distance band. Never flip a
        // trailing offset to a world-axis offset when velocity falls to zero.
        const distance = Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z);
        // The normal follow band can stop the corgi across the hangar
        // threshold when the courier pauses just inside. Continue until the
        // dog's full elongated footprint clears the boundary.
        const enteringHangar =
          this.world.scenario === 'L10' && insideCureHangar(player.transform) && !insideCureHangar(e.transform, actorRadius(e) + 0.4);
        const velocity = player.survivor?.velocity,
          playerSpeed = Math.hypot(velocity?.x ?? 0, velocity?.z ?? 0);
        // Park beside an L5 escort, including at stops. Following the courier's
        // centre leaves the dog in the survivors' lane at the next start.
        const escort =
          this.world.scenario === 'L5' &&
          this.world.entities
            .values()
            .some(follower => follower.civilian?.survivor?.mode === 'follow' && !follower.hidden && follower.health.current > 0);
        const hx = playerSpeed > 0.5 ? velocity!.x / playerSpeed : Math.cos(-player.transform.yaw);
        const hz = playerSpeed > 0.5 ? velocity!.z / playerSpeed : Math.sin(-player.transform.yaw);
        const beside = escort
          ? [-1.6, 1.6]
              .map(side => ({
                x: player.transform.x - hz * side + (velocity?.x ?? 0) * 0.25,
                z: player.transform.z + hx * side + (velocity?.z ?? 0) * 0.25,
              }))
              .filter(at => ai.nav.clear(at.x, at.z, 0.35) && ai.nav.visible(player.transform, at, 0.35))
              .sort(
                (a, b) => Math.hypot(a.x - e.transform.x, a.z - e.transform.z) - Math.hypot(b.x - e.transform.x, b.z - e.transform.z),
              )[0]
          : undefined;
        if (enteringHangar || playerSpeed > 0.5 || distance > 3.2 || !ai.nav.visible(e.transform, player.transform, 0.35))
          c.following = true;
        if (!enteringHangar && playerSpeed <= 0.5 && distance < 2.05 && ai.nav.visible(e.transform, player.transform, 0.35))
          c.following = false;
        if (beside && Math.hypot(beside.x - e.transform.x, beside.z - e.transform.z) > 0.6) c.following = true;
        const riding = this.world.vehicles?.bicycle.riding === true,
          warning = this.safe && this.warn(e, c, player.transform);
        // A warning may hold a standing companion; a departing courier takes priority over the warning.
        const frozen = warning && !c.rejoining && playerSpeed < 0.5 && distance < 6;
        if (!riding && playerSpeed < 0.5 && this.clearRestingSpot(e, player)) {
          // Ordinary swept movement keeps the full dog capsule clear of fences.
        } else if (frozen) {
          if (c.velocity) c.velocity.x = c.velocity.z = 0;
          // Only a standing corgi looks at the threat; a moving one always faces its travel direction. Freezing does not stop it
          // dead: it brakes (motion response) for ~0.7 s and up to 2.5 m, so it keeps facing that slide and turns to the threat
          // (bounded, like a step-around) once it stands. Snapping toward the threat here made it trot backwards to the courier.
          const threat = this.world.entities.get(c.warn!.threat),
            l = e.locomotion;
          if (l && Math.hypot(l.vx, l.vz) > 0.5) this.faceTravel(e, l.vx, l.vz);
          else if (threat) {
            const look = -deterministicAtan2(threat.transform.z - e.transform.z, threat.transform.x - e.transform.x),
              delta = angleDelta(e.transform.yaw, look);
            e.transform.yaw += Math.sign(delta) * Math.min(Math.abs(delta), motionLimits.turnSpeed / 60);
            if (l) l.omega = 0;
          }
        }
        // While the player rides, the corgi's speed cap rises to 7.5 m/s (a short 15 % catch-up when it falls > 4 m behind) and it runs alongside (spec 5.10).
        else if (c.following) {
          // Lead by the response time: waiting for the courier to be far away before accelerating loses her at a run.
          // Brief l3-polish (the corgi ran inside the horde pack on the L3 ramp): with infected at its heels it runs at the courier's
          // side, a little ahead, instead of trailing into the pursuers behind her.
          // A pet in front must walk on, rather than stop within its usual follow band
          // and seal the departing courier's physical route.
          const ahead =
            !riding &&
            playerSpeed > 0.5 &&
            distance < 2.5 &&
            (e.transform.x - player.transform.x) * velocity!.x + (e.transform.z - player.transform.z) * velocity!.z >
              distance * playerSpeed * 0.5;
          // Change the normal following route only after actual courier progress stalls.
          if (ahead && this.world.tick - progress.tick >= 6) this.yieldUntil = this.world.tick + 30;
          const yielding = ahead && this.world.tick < this.yieldUntil;
          const lead = yielding
            ? (distance + 1.5) / playerSpeed
            : this.world.scenario === 'L3' &&
                playerSpeed > 2 &&
                ai.active.some(
                  en =>
                    en.health.current > 0 && !en.hidden && Math.hypot(en.transform.x - e.transform.x, en.transform.z - e.transform.z) < 4,
                )
              ? 0.6
              : this.world.scenario === 'L6' && this.world.missions?.state.l6?.phase === 'exit'
                ? 0.65
                : this.world.scenario === 'L8' && playerSpeed > 0.5
                  ? 0.8
                  : 0.25;
          if (beside) {
            this.target.x = beside.x;
            this.target.z = beside.z;
          } else if (enteringHangar) {
            this.target.x = cureHangar.entrance.x;
            this.target.z = Math.max(player.transform.z, cureHangar.entrance.z + 6);
          } else {
            this.target.x = player.transform.x + (velocity?.x ?? 0) * lead;
            this.target.z = player.transform.z + (velocity?.z ?? 0) * lead;
          }
          const followPace =
            this.world.scenario === 'L6' && mission?.state.l6?.phase === 'exit' && distance < 10
              ? 2.2
              : Math.max(this.world.scenario === 'L8' ? 4.8 : 4.5, playerSpeed + Math.max(0, distance - 2) * 3);
          // A separated L8 dog can need a long detour around the zoo's fixed
          // fences; the ordinary short search otherwise leaves it stationary.
          const budget = this.world.scenario === 'L8' && distance > 6 ? 16000 : 1600;
          // On the breached zoo escort the dog trots the courier's trail at her shoulder in short bursts: it
          // stops to sniff for 2/3 s every 3 1/3 s while nothing infected is near, then catches up at the survivors' 1.2x
          // catch-up pace. Gliding at exactly her pace it read as the one slow member of the group.
          const escort =
            this.world.scenario === 'L8' && !riding && !yielding && !beside && playerSpeed > 0.8 && distance <= 10
              ? mission?.l8?.escortShoulder()
              : null;
          if (escort && ai.nav.clear(escort.x, escort.z, actorRadius(e))) {
            const calm = !ai.active.some(
              en => en.health.current > 0 && !en.hidden && Math.hypot(en.transform.x - e.transform.x, en.transform.z - e.transform.z) < 12,
            );
            if (calm && distance < 4 && (this.world.tick + e.id * 37) % 200 < 40) {
              if (c.velocity) c.velocity.x = c.velocity.z = 0;
            } else this.world.npcs!.move(e, escort, playerSpeed * 1.2, c, 0, budget);
          } else
            this.world.npcs!.move(
              e,
              riding ? this.riderSide(player.transform) : this.target,
              riding
                ? Math.min(
                    campaignTuning.corgi.riderSpeedCapMs * (distance > 4 ? 1.15 : 1),
                    campaignTuning.corgi.riderSpeedCapMs * 0.9 + Math.max(0, distance - 3) * 2,
                  )
                : Math.min(8, followPace),
              c,
              riding ? 1.5 : enteringHangar ? 0.1 : beside || yielding ? 0.5 : 2,
              budget,
            );
        } else if (c.velocity) c.velocity.x = c.velocity.z = 0;
      }
      if (!this.safe && this.world.tick >= c.barkAt)
        for (const enemy of ai.active) {
          const dx = enemy.transform.x - player.transform.x,
            dz = enemy.transform.z - player.transform.z,
            distance = Math.hypot(dx, dz);
          if (enemy.health.current <= 0 || distance > 18 || ai.director.visible(enemy.transform) || !approaching.has(enemy.infected!.state))
            continue;
          c.barkAt = this.world.tick + 180;
          this.world.events.emit({
            type: 'corgi.bark',
            tick: this.world.tick,
            id: e.id,
            threatId: enemy.id,
            direction: { x: dx / (distance || 1), z: dz / (distance || 1) },
          });
          break;
        }
      // The presented heading always follows the actual travel direction: never run backwards while the bounded turn catches up.
      // The bounded turn (faceMotion) does the smoothing; this only caps its lag at 0.3 rad (17 degrees) so it never crab-walks.
      const v = c.velocity;
      if (v && Math.hypot(v.x, v.z) > 0.5) this.faceTravel(e, v.x, v.z);
      // Shoved without moving itself (the courier walks into the standing corgi): it turns round quickly (12 rad/s) and
      // trots ahead instead of sliding backwards while still facing her.
      else if (e.motion && e.motion.speed > 0.5) {
        const heading = -deterministicAtan2(e.motion.velocity.z, e.motion.velocity.x),
          delta = angleDelta(e.transform.yaw, heading);
        e.transform.yaw += Math.sign(delta) * Math.min(Math.abs(delta), 12 / 60);
        if (e.locomotion) e.locomotion.omega = 0;
      }
      this.world.spatial.set(e.id, e.transform.x, e.transform.z);
    }
  }
  /** Reposition only unseen silhouettes, then let ordinary visible movement bring the companion back. */
  private rejoin(e: EntitySnapshot, player: EntitySnapshot): void {
    const w = this.world,
      c = e.companion!,
      ai = w.infected!;
    if (player.hidden || player.health.current <= 0 || (w.missions && w.missions.state.phase !== 'playing')) {
      this.rejoinProgress.delete(e);
      return;
    }
    const gap = Math.hypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z);
    if (gap <= 3.2) {
      this.rejoinProgress.delete(e);
      delete c.rejoining;
      return;
    }
    const unseen = ai.director.offscreen(e.transform, e.transform.y - 0.3);
    if (gap <= 35 && !unseen) {
      this.rejoinProgress.delete(e);
      return;
    }
    let progress = this.rejoinProgress.get(e);
    if (!progress || w.tick < progress.tick) {
      progress = { distance: gap, tick: w.tick, attempt: 0 };
      this.rejoinProgress.set(e, progress);
    } else if (gap < progress.distance - 0.5) {
      progress.distance = gap;
      progress.tick = w.tick;
    }
    if (gap > 35) progress.farAt ??= w.tick;
    else delete progress.farAt;
    const stalled = w.tick - progress.tick >= 360,
      separated = progress.farAt !== undefined && w.tick - progress.farAt >= 360;
    if ((!stalled && !separated) || w.tick < progress.attempt || !unseen) return;
    progress.attempt = w.tick + 60;
    const v = player.survivor?.velocity,
      speed = Math.hypot(v?.x ?? 0, v?.z ?? 0);
    const heading = speed > 0.5 ? deterministicAtan2(v!.z, v!.x) : -player.transform.yaw;
    const radius = actorRadius(e),
      goal = ai.nav.nearestCell(player.transform.x, player.transform.z, radius);
    // Search just beyond the camera edge behind her. Verify a full route so a
    // rescue cannot put the dog in a different fence/building pocket.
    for (let distance = 6; distance <= 80; distance += 2)
      for (const turn of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4]) {
        const angle = heading + Math.PI + turn;
        const at = { x: player.transform.x + Math.cos(angle) * distance, z: player.transform.z + Math.sin(angle) * distance, y: 0.3 };
        at.y += w.districts?.groundBelow(at.x, at.z, player.transform.y - 0.7) ?? 0;
        if (!ai.nav.clear(at.x, at.z, radius) || !ai.director.offscreen(at, at.y - 0.3)) continue;
        const path: number[] = [],
          from = ai.nav.nearestCell(at.x, at.z, radius);
        // In L10 the visible railings are also hard scene boundaries. Catch-up may walk a route around one,
        // but an unseen relocation must not place the corgi on the other side of the barrier.
        if (
          w.scenario === 'L10'
            ? !ai.nav.visible(at, player.transform, radius)
            : !ai.nav.visible(at, player.transform, radius) && !ai.nav.path(from, goal, path, 16000)
        )
          continue;
        const yaw = e.transform.yaw;
        e.transform.yaw = -deterministicAtan2(player.transform.z - at.z, player.transform.x - at.x);
        if (!w.solids.clear(at, radius, e.id) || !w.solids.relocate(e, at, 'companion.rejoin', 0)) {
          e.transform.yaw = yaw;
          continue;
        }
        e.hidden = false;
        c.pickup = null;
        c.state = 'follow';
        c.courage = 100;
        c.following = true;
        c.path.length = 0;
        c.goal = -1;
        c.pathIndex = 0;
        delete c.contactYield;
        delete c.contactFrom;
        delete c.contactRejected;
        delete c.letPass;
        delete e.locomotion;
        delete e.motion;
        c.velocity = { x: 0, z: 0 };
        c.rejoining = true;
        this.rejoinProgress.set(e, { distance, tick: w.tick, attempt: w.tick + 360 });
        return;
      }
  }
  private faceTravel(e: EntitySnapshot, vx: number, vz: number): void {
    const heading = -deterministicAtan2(vz, vx),
      error = angleDelta(e.transform.yaw, heading);
    if (Math.abs(error) > 0.3) {
      e.transform.yaw = heading - Math.sign(error) * 0.3;
      if (e.locomotion) e.locomotion.omega = 0;
    }
  }
  /** While riding, the corgi runs alongside at a fixed lateral offset (right of the heading, slightly behind), never in the cargo box. */
  private readonly side = { x: 0, z: 0 };
  private riderSide(p: { x: number; z: number }): { x: number; z: number } {
    const h = this.world.vehicles!.bicycle.entity!.bicycle!.heading;
    this.side.x = p.x + Math.sin(h) * -1.5 - Math.cos(h) * 0.6;
    this.side.z = p.z + Math.cos(h) * 1.5 - Math.sin(h) * 0.6;
    return this.side;
  }
  /**
   * Warning ladder against the nearest live infected that is off screen (or behind cover): stop + stiffen + look within 20 m,
   * growl within 14 m, bark within 9 m (1 per 2 s), then 6 s of nervous idle. Returns true while the corgi must hold still.
   */
  private warn(e: EntitySnapshot, c: NonNullable<EntitySnapshot['companion']>, player: { x: number; z: number }): boolean {
    const tuning = campaignTuning.corgi,
      ai = this.world.infected!,
      w = (c.warn ??= { stage: 'none', threat: -1, nervousUntil: 0 });
    let threat: EntitySnapshot | null = null,
      best: number = tuning.stiffenM;
    for (const enemy of ai.active) {
      if (enemy.health.current <= 0 || enemy.infected?.hidden) continue;
      const d = Math.hypot(enemy.transform.x - player.x, enemy.transform.z - player.z);
      const concealed = this.world.scenario === 'L10' && d > 3 && inCorn(this.world, [enemy.transform.x, enemy.transform.z]);
      if (ai.director.visible(enemy.transform) && !concealed) continue;
      if (d <= best) {
        best = d;
        threat = enemy;
      }
    }
    if (!threat) {
      if (w.stage !== 'none' && w.stage !== 'nervous') {
        w.stage = 'nervous';
        w.nervousUntil = this.world.tick + tuning.nervousS * 60;
        this.emitWarn(e, w.threat, 'nervous', best, { x: 0, z: 0 });
      } else if (w.stage === 'nervous' && this.world.tick >= w.nervousUntil) w.stage = 'none';
      return false;
    }
    const dx = threat.transform.x - e.transform.x,
      dz = threat.transform.z - e.transform.z,
      length = Math.hypot(dx, dz) || 1;
    const stage = best <= tuning.barkM ? 'bark' : best <= tuning.growlM ? 'growl' : 'stiffen',
      order = ['none', 'nervous', 'stiffen', 'growl', 'bark'];
    // A warning belongs to its selected threat. Carrying a previous target's
    // growl/bark stage suppresses the first cue when another unseen body wins.
    if (w.threat !== threat.id) w.stage = 'none';
    w.threat = threat.id;
    if (order.indexOf(stage) > order.indexOf(w.stage) || w.stage === 'nervous') {
      w.stage = stage;
      if (stage !== 'bark') this.emitWarn(e, threat.id, stage, best, { x: dx / length, z: dz / length });
    }
    if (stage === 'bark' && this.world.tick >= c.barkAt) {
      c.barkAt = this.world.tick + tuning.barkIntervalS * 60;
      this.emitWarn(e, threat.id, 'bark', best, { x: dx / length, z: dz / length });
      // No `corgi.sound`/`corgi.bark` here: the HUD turns those into a 'Woof!' text bubble, and the warnings carry no UI text.
    }
    return true;
  }
  private emitWarn(
    e: EntitySnapshot,
    threatId: number,
    stage: 'stiffen' | 'growl' | 'bark' | 'nervous',
    distance: number,
    direction: { x: number; z: number },
  ): void {
    this.world.events.emit({
      type: 'corgi.warn',
      tick: this.world.tick,
      id: e.id,
      stage,
      threatId,
      direction: { x: direction.x, z: direction.z },
      distance,
    });
  }
}
