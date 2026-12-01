import { actionTraits } from '../../data/actions/catalog';
import { dAtan2, dHypot, dCos, dSin } from '../../core/deterministicMath';
import { actorRadius } from '../world/SolidRegistry';
import { combatHeightReachable } from '../combat/height';
import { infectedDef } from '../../data/infected';
import { campaignTuning } from '../../data/campaignTuning';
import { npcs, corgiArchetype } from '../../data/npcs';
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
  private readonly rejoinProgress = new WeakMap<EntitySnapshot, { distance: number; tick: number; attempt: number; farAt?: number }>();
  constructor(readonly world: SimWorld) {
    world.events.on('cinematic.completed', () => {
      if (!world.entities.get(1)?.hidden) this.respawnNear(true);
    });
    world.events.on('combat.effect', event => {
      if (event.type !== 'combat.effect' || !actionTraits(event.actionId)?.companion) return;
      for (const e of world.entities.iterate())
        if (e.companion && e.companion.state !== 'hide') {
          world.combat?.effects.noise(e.transform, event.radius, event.actionId, e.id);
          for (const enemy of world.infected!.active)
            if (enemy.health.current > 0 && dHypot(enemy.transform.x - e.transform.x, enemy.transform.z - e.transform.z) <= event.radius)
              enemy.noiseTarget = { id: e.id, until: event.expires };
        }
    });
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
      archetype: corgiArchetype,
      faction: 'survivor',
      transform: { ...this.target, y: 0.3 + (this.world.districts?.groundBelow(this.target.x, this.target.z, p.y - 0.7) ?? 0), yaw: 0 },
      health: { current: 100, max: 100 },
      companion: { state: 'follow', courage: 100, until: 0, barkAt: 0, hurtAt: 0, pickup: null, path: [], goal: -1, pathIndex: 0 },
    });
    this.world.spatial.set(e.id, e.transform.x, e.transform.z);
    this.world.solids.admit(e, 'companion.spawn');
    this.world.entities.agentKeys.assign(e, 'companion', this.world.seed);
    return e.id;
  }
  /** In a district with `companionSafe` the corgi cannot be hurt, has no courage bar, and warns instead of fighting
   * (spec 5.8). Tests and scenarios without such a district can force the behaviour. */
  forceSafe: boolean | null = null;
  get safe(): boolean {
    return this.forceSafe ?? this.world.districts?.districts.some(d => d.gameplay.companionSafe) === true;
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
            const candidate = { x: origin.x + dCos(angle) * distance, z: origin.z + dSin(angle) * distance, y: origin.y };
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
      e.transform.yaw = -dAtan2(player.z - e.transform.z, player.x - e.transform.x);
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
      length = dHypot(dx, dz);
    const nx = dx / (length || 1),
      nz = dz / (length || 1);
    for (const e of this.world.entities.iterate()) {
      const c = e.companion;
      if (!c || e.passengerOf !== undefined || e.health.current <= 0) continue;
      if (length < 0.05) return false;
      const spine = 0.4 * Math.abs(dCos(e.transform.yaw) * nx - dSin(e.transform.yaw) * nz);
      if ((e.transform.x - door.x) * nx + (e.transform.z - door.z) * nz + 0.001 >= actorRadius(e) + spine + halfThickness) continue;
      const yaw = e.transform.yaw;
      e.transform.yaw = -dAtan2(nz, nx);
      let placed = false;
      for (let depth = 0; depth <= 4.8; depth += 0.15)
        for (const side of doorSides) {
          if (placed) break;
          const distance = actorRadius(e) + 0.4 + halfThickness + 0.01 + depth;
          const at = { x: door.x + nx * distance - nz * side, z: door.z + nz * distance + nx * side, y: e.transform.y };
          if (dHypot(at.x - inside.x, at.z - inside.z) < 0.8) continue;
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
    if (this.safe || !pickup || dHypot(entity!.transform.x - player.transform.x, entity!.transform.z - player.transform.z) > 6)
      return false;
    // Interaction pickups stay at their authored station. This also keeps the
    // approach-collected headlamp in place until the courier reaches it.
    if ('kind' in pickup)
      return (
        !entity!.interactable &&
        !pickup.collected &&
        !((pickup.kind === 'medkit' || pickup.kind === 'soda') && player.health.current >= player.health.max)
      );
    // Q-300 (PO 10-31 "Like unlimited weapons"): the street firearms belong to the survivors and stay where they lie;
    // fetching them dropped each one under the courier's feet, where she can't take it and the next follower grabbed it.
    return pickup.armed && !pickup.interactTicks && !pickup.retain && !pickup.survivorOnly;
  }
  /** Loot has no collision body. Choose a clear resting spot instead of holding a warning pose inside a medkit or the courier. */
  private clearRestingSpot(e: EntitySnapshot, player: EntitySnapshot): boolean {
    const w = this.world;
    // The arrival formations need this clearance; other levels retain their established idle following.
    if (!w.rules.companion.clearRestingSpot) return false;
    const p = player.transform,
      radius = actorRadius(e);
    const kits = w.spatial
      .query({ x: e.transform.x, z: e.transform.z, r: 1.2 }, this.idleNearby)
      .map(id => w.entities.get(id))
      .filter(
        (item): item is EntitySnapshot =>
          !!item && !item.hidden && !!item.pickup && 'kind' in item.pickup && item.pickup.kind === 'medkit' && !item.pickup.collected,
      );
    if (!kits.length && dHypot(e.transform.x - p.x, e.transform.z - p.z) >= 1.2) return false;
    let best: { x: number; z: number } | null = null,
      nearest = Infinity;
    for (let i = 0; i < 16; i++) {
      const angle = (i * Math.PI) / 8,
        at = { x: p.x + dCos(angle) * 2, y: e.transform.y, z: p.z + dSin(angle) * 2 };
      const distance = dHypot(at.x - e.transform.x, at.z - e.transform.z);
      if (
        distance >= nearest ||
        kits.some(kit => dHypot(at.x - kit.transform.x, at.z - kit.transform.z) < 1.2) ||
        !w.solids.clear(at, radius, e.id, false, 0) ||
        !w.infected!.nav.visible(e.transform, at, radius)
      )
        continue;
      best = at;
      nearest = distance;
    }
    if (!best) return false;
    w.followers.move(e, best, 3, e.companion!, 0.1);
    return true;
  }
  /** Where the courier actually walked (0.5 m spacing, last ~400 m). Only read when grid routing fails. */
  private readonly trail: { x: number; z: number }[] = [];
  private recordTrail(p: { x: number; z: number }): void {
    const last = this.trail[this.trail.length - 1];
    if (last && dHypot(p.x - last.x, p.z - last.z) > 6)
      this.trail.length = 0; // respawn, restore or a ride: a new trail
    else if (last && dHypot(p.x - last.x, p.z - last.z) < 0.5) return;
    this.trail.push({ x: p.x, z: p.z });
    if (this.trail.length > 800) this.trail.shift();
  }
  /** The courier's own trail ~2 m past the point nearest the dog (she fit through there), or null when the dog is off it. */
  trailPoint(e: EntitySnapshot): { x: number; z: number } | null {
    let best = -1,
      distance = 3;
    for (let i = 0; i < this.trail.length; i++) {
      const d = dHypot(this.trail[i].x - e.transform.x, this.trail[i].z - e.transform.z);
      if (d < distance) {
        best = i;
        distance = d;
      }
    }
    return best < 0 ? null : this.trail[Math.min(this.trail.length - 1, best + 4)];
  }
  update(): void {
    const player = this.world.entities.get(1)!,
      progress = this.courierProgress;
    if (player.health.current > 0 && !player.hidden) this.recordTrail(player.transform);
    const speed = dHypot(player.survivor?.velocity.x ?? 0, player.survivor?.velocity.z ?? 0);
    if (this.world.tick < progress.tick) this.yieldUntil = 0;
    if (
      speed <= 0.5 ||
      this.world.tick < progress.tick ||
      !Number.isFinite(progress.x) ||
      dHypot(player.transform.x - progress.x, player.transform.z - progress.z) > 0.05
    ) {
      progress.x = player.transform.x;
      progress.z = player.transform.z;
      progress.tick = this.world.tick;
    }
    for (const e of this.world.entities.iterate()) {
      const c = e.companion;
      if (!c) continue;
      this.updateCompanion(e, c, player);
    }
  }
  /** One companion tick: boarding/transition guards, the lookout hold, contact hurt, hiding, yielding, fetch or follow, barks and facing. */
  private updateCompanion(e: EntitySnapshot, c: CompanionState, player: EntitySnapshot): void {
    const ai = this.world.infected!;
    if (this.world.hooks.drivesActor?.(this.world, e, 'companion-boarding')) return;
    if (e.passengerOf !== undefined) return;
    if (c.transitionUntil !== undefined) {
      if (this.world.tick < c.transitionUntil) return;
      delete c.transitionUntil;
      e.hidden = false;
      this.world.solids.admit(e, 'companion.door-arrival', 1, false);
    }
    if (this.world.followers.step('level-companion', e)) return;
    const arenaWait = this.world.vehicles?.bicycle.riding
      ? null
      : (this.world.hooks.companion?.goal?.(this.world, 'lookout', player, e) ?? null);
    if (arenaWait) {
      this.holdLookout(e, c, player, arenaWait);
      return;
    }
    delete c.arenaWait;
    this.rejoin(e, player);
    if (!this.safe && c.state !== 'hide' && this.world.tick >= c.hurtAt) this.contactHurt(e, c);
    if (c.state === 'hide') {
      // Hiding follows at the player's heels without collision; recovery uses sim time.
      this.world.followers.move(e, player.transform, 9, c, 1.5);
      if (this.world.tick >= c.until) {
        // Hidden travel has no collision history. Recovery starts a new
        // contact transaction at the current pose, never at the pre-hide one.
        this.world.solids.forget(e);
        c.courage = 100;
        c.state = 'follow';
      }
      return;
    }
    // A stopped companion must yield too when a follower's (or the courier's)
    // rejected route crosses its body; ordinary follow hysteresis may supply no move at all.
    const rules = this.world.rules.companion;
    if (rules.contactYield && ((c.contactRejected ?? 0) >= companionYieldTicks(this.world) || c.contactYield)) {
      this.world.followers.move(e, player.transform, 4.5, c, 2);
      if (c.contactYield) {
        c.following = true;
        return;
      }
    }
    this.fetchOrFollow(e, c, player);
    if (!this.safe && this.world.tick >= c.barkAt)
      for (const enemy of ai.active) {
        const dx = enemy.transform.x - player.transform.x,
          dz = enemy.transform.z - player.transform.z,
          distance = dHypot(dx, dz);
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
    if (v && dHypot(v.x, v.z) > 0.5) this.faceTravel(e, v.x, v.z);
    // Shoved without moving itself (the courier walks into the standing corgi): it turns round quickly (12 rad/s) and
    // trots ahead instead of sliding backwards while still facing her.
    else if (e.motion && e.motion.speed > 0.5) {
      const heading = -dAtan2(e.motion.velocity.z, e.motion.velocity.x),
        delta = angleDelta(e.transform.yaw, heading);
      e.transform.yaw += Math.sign(delta) * Math.min(Math.abs(delta), 12 / 60);
      if (e.locomotion) e.locomotion.omega = 0;
    }
    this.world.spatial.set(e.id, e.transform.x, e.transform.z);
  }
  /** Arena lookout: walk to the spot (far away on the follower grid) or hold there facing the courier. */
  private holdLookout(e: EntitySnapshot, c: CompanionState, player: EntitySnapshot, arenaWait: { x: number; z: number }): void {
    this.rejoinProgress.delete(e);
    delete c.rejoining;
    c.state = 'follow';
    c.arenaWait = true;
    c.pickup = null;
    c.following = false;
    const away = dHypot(e.transform.x - arenaWait.x, e.transform.z - arenaWait.z);
    if (away > 0.5) {
      // PO 2026-11-30 (threat G-13 passive, corgi #354): a dog more than 10 m from its lookout spot stood still for the rest of
      // the level when its own route search failed (seed 1 low: parked at (15, -1.3), 22 m from the courier at the pond gate).
      // Cause: the 0.65 m infected bake closes the pond-side doors the 0.35 m dog walks through (no route at all from there).
      // Far from the spot it routes on the survivors' 0.4 m follower grid, like separated followers.
      this.world.followers.move(
        e,
        arenaWait,
        6,
        c,
        0.3,
        16000,
        away > 10 ? this.world.hooks.companion?.lookoutNav?.(this.world) : undefined,
      );
    } else {
      if (c.velocity) c.velocity.x = c.velocity.z = 0;
      // A quiet lookout: hold at the fence and keep its attention on the
      // courier and the fight instead of presenting a frozen travel pose.
      const look = -dAtan2(player.transform.z - e.transform.z, player.transform.x - e.transform.x);
      const delta = angleDelta(e.transform.yaw, look);
      e.transform.yaw += Math.sign(delta) * Math.min(Math.abs(delta), motionLimits.turnSpeed / 60);
      if (e.locomotion) {
        e.locomotion.vx = 0;
        e.locomotion.vz = 0;
        e.locomotion.omega = 0;
      }
    }
  }
  /** An infected within 1.2 m hurts the companion (once a second). */
  private contactHurt(e: EntitySnapshot, c: CompanionState): void {
    const ai = this.world.infected!;
    for (const enemy of ai.active)
      if (
        enemy.health.current > 0 &&
        combatHeightReachable(enemy, e) &&
        dHypot(enemy.transform.x - e.transform.x, enemy.transform.z - e.transform.z) < 1.2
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
  }
  /** Fetch a nearby pickup for the courier, else follow her. */
  private fetchOrFollow(e: EntitySnapshot, c: CompanionState, player: EntitySnapshot): void {
    const ai = this.world.infected!;
    let pickup = c.pickup === null ? undefined : this.world.entities.get(c.pickup);
    if (dHypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) > 6 || !this.canFetch(pickup, player)) {
      pickup = undefined;
      c.pickup = null;
    }
    if (!this.safe && !pickup && dHypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) < 4) {
      for (const candidate of this.world.entities.iterate())
        if (
          this.canFetch(candidate, player) &&
          dHypot(candidate.transform.x - player.transform.x, candidate.transform.z - player.transform.z) > 1 &&
          dHypot(candidate.transform.x - player.transform.x, candidate.transform.z - player.transform.z) <= 6 &&
          ai.nav.visible(e.transform, candidate.transform, 0.35)
        ) {
          pickup = candidate;
          break;
        }
      c.pickup = pickup?.id ?? null;
    }
    c.state = pickup ? 'fetch' : 'follow';
    if (pickup) {
      this.world.followers.move(e, pickup.transform, 9, c, 0.15);
      if (dHypot(e.transform.x - pickup.transform.x, e.transform.z - pickup.transform.z) < 0.4) {
        Object.assign(pickup.transform, { x: player.transform.x, z: player.transform.z });
        this.world.spatial.set(pickup.id, pickup.transform.x, pickup.transform.z);
        this.world.events.emit({ type: 'corgi.fetched', tick: this.world.tick, id: e.id, pickupId: pickup.id });
        c.pickup = null;
        c.state = 'follow';
      }
    } else {
      this.follow(e, c, player);
    }
  }
  /** Follow the survivor's position with a distance band (escort side spot, threshold, resting spot, threat warning). */
  private follow(e: EntitySnapshot, c: CompanionState, player: EntitySnapshot): void {
    const ai = this.world.infected!,
      rules = this.world.rules.companion;
    // Follow the survivor's position with a distance band. Never flip a
    // trailing offset to a world-axis offset when velocity falls to zero.
    const distance = dHypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z);
    // The normal follow band can stop the corgi across the hangar
    // threshold when the courier pauses just inside. Continue until the
    // dog's full elongated footprint clears the boundary.
    const threshold = this.world.hooks.companion?.goal?.(this.world, 'threshold', player, e) ?? null;
    const velocity = player.survivor?.velocity,
      playerSpeed = dHypot(velocity?.x ?? 0, velocity?.z ?? 0);
    // Park beside an escort, including at stops. Following the courier's
    // centre leaves the dog in the survivors' lane at the next start.
    const escort =
      rules.contactYield &&
      this.world.entities
        .values()
        .some(follower => follower.civilian?.survivor?.mode === 'follow' && !follower.hidden && follower.health.current > 0);
    const hx = playerSpeed > 0.5 ? velocity!.x / playerSpeed : dCos(-player.transform.yaw);
    const hz = playerSpeed > 0.5 ? velocity!.z / playerSpeed : dSin(-player.transform.yaw);
    const beside = escort
      ? [-1.6, 1.6]
          .map(side => ({
            x: player.transform.x - hz * side + (velocity?.x ?? 0) * 0.25,
            z: player.transform.z + hx * side + (velocity?.z ?? 0) * 0.25,
          }))
          .filter(at => ai.nav.clear(at.x, at.z, 0.35) && ai.nav.visible(player.transform, at, 0.35))
          .sort((a, b) => dHypot(a.x - e.transform.x, a.z - e.transform.z) - dHypot(b.x - e.transform.x, b.z - e.transform.z))[0]
      : undefined;
    if (threshold || playerSpeed > 0.5 || distance > 3.2 || !ai.nav.visible(e.transform, player.transform, 0.35)) c.following = true;
    if (!threshold && playerSpeed <= 0.5 && distance < 2.05 && ai.nav.visible(e.transform, player.transform, 0.35)) c.following = false;
    if (beside && dHypot(beside.x - e.transform.x, beside.z - e.transform.z) > 0.6) c.following = true;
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
      if (l && dHypot(l.vx, l.vz) > 0.5) this.faceTravel(e, l.vx, l.vz);
      else if (threat) {
        const look = -dAtan2(threat.transform.z - e.transform.z, threat.transform.x - e.transform.x),
          delta = angleDelta(e.transform.yaw, look);
        e.transform.yaw += Math.sign(delta) * Math.min(Math.abs(delta), motionLimits.turnSpeed / 60);
        if (l) l.omega = 0;
      }
    }
    // While the player rides, the corgi's speed cap rises to 7.5 m/s (a short 15 % catch-up when it falls > 4 m behind) and it runs alongside (spec 5.10).
    else if (c.following) this.followMove(e, c, player, { distance, threshold, beside, riding, velocity, playerSpeed });
    else if (c.velocity) c.velocity.x = c.velocity.z = 0;
  }
  /** Following: lead the courier by the response time (escort shoulder trot, rider side, threshold, yielding ahead). */
  private followMove(
    e: EntitySnapshot,
    c: CompanionState,
    player: EntitySnapshot,
    f: {
      distance: number;
      threshold: { x: number; z: number } | null;
      beside: { x: number; z: number } | undefined;
      riding: boolean;
      velocity: { x: number; z: number } | undefined;
      playerSpeed: number;
    },
  ): void {
    const ai = this.world.infected!,
      rules = this.world.rules.companion,
      progress = this.courierProgress;
    const { distance, threshold, beside, riding, velocity, playerSpeed } = f;
    // Lead by the response time: waiting for the courier to be far away before accelerating loses her at a run.
    // With infected at its heels it runs at the courier's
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
    const phase = this.world.hooks.companion?.phase?.(this.world);
    const lead = yielding
      ? (distance + 1.5) / playerSpeed
      : rules.leadUnderThreatS !== null &&
          playerSpeed > 2 &&
          ai.active.some(
            en => en.health.current > 0 && !en.hidden && dHypot(en.transform.x - e.transform.x, en.transform.z - e.transform.z) < 4,
          )
        ? rules.leadUnderThreatS
        : phase
          ? phase.leadS
          : rules.leadMovingS !== null && playerSpeed > 0.5
            ? rules.leadMovingS
            : 0.25;
    if (beside) {
      this.target.x = beside.x;
      this.target.z = beside.z;
    } else if (threshold) {
      this.target.x = threshold.x;
      this.target.z = threshold.z;
    } else {
      this.target.x = player.transform.x + (velocity?.x ?? 0) * lead;
      this.target.z = player.transform.z + (velocity?.z ?? 0) * lead;
    }
    const followPace =
      phase && distance < phase.paceWithinM ? phase.paceMs : Math.max(rules.minPaceMs, playerSpeed + Math.max(0, distance - 2) * 3);
    // A separated dog can need a long detour around the zoo's fixed
    // fences; the ordinary short search otherwise leaves it stationary.
    const budget = rules.farRouteBudget !== null && distance > 6 ? rules.farRouteBudget : 1600;
    // On the breached zoo escort the dog trots the courier's trail at her shoulder in short bursts: it
    // stops to sniff for 2/3 s every 3 1/3 s while nothing infected is near, then catches up at the survivors' 1.2x
    // catch-up pace. Gliding at exactly her pace it read as the one slow member of the group.
    const goal = this.world.hooks.companion?.goal;
    const escort =
      goal && !riding && !yielding && !beside && playerSpeed > 0.8 && distance <= 10 ? goal(this.world, 'shoulder', player, e) : null;
    if (escort && ai.nav.clear(escort.x, escort.z, actorRadius(e))) {
      const calm = !ai.active.some(
        en => en.health.current > 0 && !en.hidden && dHypot(en.transform.x - e.transform.x, en.transform.z - e.transform.z) < 12,
      );
      if (calm && distance < 4 && (this.world.tick + e.id * 37) % 200 < 40) {
        if (c.velocity) c.velocity.x = c.velocity.z = 0;
      } else this.world.followers.move(e, escort, playerSpeed * 1.2, c, 0, budget);
    } else
      this.world.followers.move(
        e,
        riding ? this.riderSide(player.transform) : this.target,
        riding
          ? Math.min(
              campaignTuning.corgi.riderSpeedCapMs * (distance > 4 ? 1.15 : 1),
              campaignTuning.corgi.riderSpeedCapMs * 0.9 + Math.max(0, distance - 3) * 2,
            )
          : Math.min(8, followPace),
        c,
        riding ? 1.5 : threshold ? 0.1 : beside || yielding ? 0.5 : 2,
        budget,
      );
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
    const gap = dHypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z);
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
      speed = dHypot(v?.x ?? 0, v?.z ?? 0);
    const heading = speed > 0.5 ? dAtan2(v!.z, v!.x) : -player.transform.yaw;
    const radius = actorRadius(e),
      goal = ai.nav.nearestCell(player.transform.x, player.transform.z, radius);
    // Search just beyond the camera edge behind her. Verify a full route so a
    // rescue cannot put the dog in a different fence/building pocket.
    for (let distance = 6; distance <= 80; distance += 2)
      for (const turn of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4]) {
        const angle = heading + Math.PI + turn;
        const at = { x: player.transform.x + dCos(angle) * distance, z: player.transform.z + dSin(angle) * distance, y: 0.3 };
        at.y += w.districts?.groundBelow(at.x, at.z, player.transform.y - 0.7) ?? 0;
        if (!ai.nav.clear(at.x, at.z, radius) || !ai.director.offscreen(at, at.y - 0.3)) continue;
        const path: number[] = [],
          from = ai.nav.nearestCell(at.x, at.z, radius);
        // the visible railings are also hard scene boundaries. Catch-up may walk a route around one,
        // but an unseen relocation must not place the corgi on the other side of the barrier.
        if (
          w.rules.companion.rejoinNeedsSight
            ? !ai.nav.visible(at, player.transform, radius)
            : !ai.nav.visible(at, player.transform, radius) && !ai.nav.path(from, goal, path, 16000)
        )
          continue;
        const yaw = e.transform.yaw;
        e.transform.yaw = -dAtan2(player.transform.z - at.z, player.transform.x - at.x);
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
    const heading = -dAtan2(vz, vx),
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
    this.side.x = p.x + dSin(h) * -1.5 - dCos(h) * 0.6;
    this.side.z = p.z + dCos(h) * 1.5 - dSin(h) * 0.6;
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
      const d = dHypot(enemy.transform.x - player.x, enemy.transform.z - player.z);
      const concealed = d > 3 && !!this.world.hooks.sight?.concealedAt?.(this.world, enemy.transform.x, enemy.transform.z);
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
      length = dHypot(dx, dz) || 1;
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

type CompanionState = NonNullable<EntitySnapshot['companion']>;
