import { EventBus } from '../../core/EventBus';
import { ClaimPoint } from '../core/ClaimPoint';
import { concealedAt } from '../targeting/concealment';
import { actionTraits } from '../../data/actions/catalog';
import { dAtan2, dHypot, dCos, dSin } from '../../core/deterministicMath';
import { actorRadius, type SolidRegistry } from '../world/SolidRegistry';
import { findClear } from '../../core/findClear';
import { dropPath } from '../steering/route';
import { clearPickupPosition } from '../steering/PickupPlacement';
import { inMouth } from './carrying';
import { runStoredMedkit, storeMedkit, updateStoredMedkit } from './companionMedkit';
import { combatHeightReachable } from '../targeting/height';
import { infectedDef, infectedTraits } from '../../data/infected';
import { campaignTuning } from '../../data/campaignTuning';
import { npcs, corgiArchetype } from '../../data/npcs';
import { angleDelta, motionLimits } from '../../core/MotionResponse';
import type { CompanionFollow } from '../followers/types';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { companionGroundBelow } from '../world/grounding';
import { yieldToInfected } from './companionInfectedYield';
import { bittenByDog, endDogFight, fightDogs } from './companionDogFight';
const doorSides = [0, 0.5, -0.5, 0.25, -0.25, ...Array.from({ length: 56 }, (_, i) => Math.ceil((i + 1) / 2) * 0.15 * (i % 2 ? -1 : 1))];
const rejoinFarM = 45; // So far off a dog is a dot: there it may change places in the open.
const approaching = new Set(['chase', 'attack', 'alerted', 'migration']);
/** Immune hero: courage replaces HP, path seeking is shared with E07, with no player collider. */
export class Companion {
  readonly events = new EventBus<
    | { type: 'actor.preparing' | 'actor.ready' | 'companion.lookout' | 'companion.follow'; tick: number; actorId: number }
    | { type: 'companion.rejoining'; tick: number; actorId: number; visibleRoute: boolean }
  >(event => ({ ...event }));
  private readonly stepped = new ClaimPoint<number>();
  private readonly rejoinVeto = new ClaimPoint<'reject'>();
  private readonly followRequest = new ClaimPoint<number, Partial<Pick<CompanionFollow, 'threshold' | 'shoulder'>>>();
  /** During companion.rejoining, reject a proposed unseen relocation across an authored scene boundary. */
  rejectRejoinCandidate(): void {
    this.rejoinVeto.claim('reject');
  }
  private acceptsRejoin(actorId: number, visibleRoute: boolean): boolean {
    return (
      this.rejoinVeto.ask('reject', () =>
        this.events.emit({ type: 'companion.rejoining', tick: this.world.tick, actorId, visibleRoute }),
      ) === undefined
    );
  }
  /** Supply authored route points during companion.follow; the ordinary follower controller walks them. */
  directFollow(actorId: number, goals: Partial<Pick<CompanionFollow, 'threshold' | 'shoulder'>>): void {
    this.followRequest.claim(actorId, goals);
  }
  /** Hold an authored lookout during companion.lookout using the ordinary lookout controller. */
  waitAt(actorId: number, at: { x: number; z: number }): void {
    const actor = this.world.entities.get(actorId),
      player = this.world.entities.get(1);
    if (!actor?.companion || !player) return;
    this.holdLookout(actor, actor.companion, player, at);
    this.hold(actorId);
  }
  /** During actor.ready, an external controller that moved this actor suppresses its default companion tick. */
  hold(actorId: number): void {
    this.stepped.claim(actorId);
  }
  /** An owner's numeric follow lead/pace for a scripted interval; undefined uses the ordinary companion profile. */
  followPhase?: CompanionFollow['phase'];
  private readonly rejoinProgress = new WeakMap<EntitySnapshot, { distance: number; tick: number; attempt: number; farAt?: number }>();
  constructor(readonly world: SimWorld) {
    world.events.on('cinematic.completed', () => {
      if (!world.entities.get(1)?.hidden) this.respawnNear(true);
    });
    world.events.on('combat.effect', event => {
      if (event.type !== 'combat.effect' || !actionTraits(event.actionId)?.companion) return;
      for (const e of world.entities.iterate())
        if (e.companion && e.companion.state !== 'hide') {
          e.companion.barkAt = world.tick + 90;
          world.events.emit({ type: 'corgi.sound', tick: world.tick, sourceId: e.id, position: { ...e.transform }, kind: 'warning' });
          break;
        }
    });
  }
  /** An infected dog's bite on the corgi (its lure while they fight, companionDogFight.ts): a yelp and a knock back,
   * never courage (immortal). Called by the dog's brain (no event listener: listener counts are in the full digest). */
  bitten(corgi: EntitySnapshot, dog: EntitySnapshot): void {
    if (corgi.companion && corgi.passengerOf === undefined && !corgi.hidden && !this.luring(corgi))
      bittenByDog(this.world, corgi, corgi.companion, dog);
  }
  private luring(e: EntitySnapshot): boolean {
    return !!e.id && !!this.world.systems.combat?.effects.lureOn(e.id);
  }
  spawn(): number {
    for (const e of this.world.entities.iterate()) if (e.companion) return e.id;
    const p = this.world.entities.get(1)!.transform,
      nav = this.world.systems.infected!.nav;
    const at = nav.clear(p.x, p.z + 2, 0.35) ? { x: p.x, z: p.z + 2 } : { x: p.x, z: p.z };
    const e = this.world.entities.create({
      kind: 'companion',
      archetype: corgiArchetype,
      faction: 'survivor',
      transform: { ...at, y: 0.3 + (this.world.systems.districts ? companionGroundBelow(this.world, at.x, at.z, p.y - 0.7) : 0), yaw: 0 },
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
  setForceSafe(forceSafe: boolean | null): void {
    this.forceSafe = forceSafe;
  }
  get safe(): boolean {
    return this.forceSafe ?? this.world.systems.districts?.districts.some(d => d.gameplay.companionSafe) === true;
  }
  hit(e: EntitySnapshot, amount: number): void {
    if (this.safe || this.luring(e)) return;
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
    this.world.followers.resetCompanion();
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
      endDogFight(c);
      // Navigation clearance alone does not account for actors or solid hulls. Find
      // a physically clear point near the courier, then commit that exact point.
      const at = { x: player.x, z: player.z, y: player.y - 0.4 };
      const nav = this.world.systems.infected?.nav,
        radius = actorRadius(e);
      const connectedSpot = (origin: typeof at, range: number) => {
        let spot: ReturnType<SolidRegistry['find']> = null;
        findClear(origin, { from: 0, to: range, step: 0.25, arc: 0.4 }, q => {
          const clear = this.world.solids.find({ ...q, y: origin.y }, radius, e.id, 0, true, 0.8);
          if (!clear || (nav && !nav.visible(player, clear, radius))) return false;
          spot = clear;
          return true;
        });
        return spot;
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
      delete c.infectedYield;
      delete c.infectedPress;
      delete c.contactFrom;
      delete c.contactRejected;
      delete c.letPass;
      delete e.locomotion;
      c.velocity = { x: 0, z: 0 };
      dropPath(c);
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
          at.y = 0.3 + (this.world.systems.districts ? companionGroundBelow(this.world, at.x, at.z, e.transform.y - 0.3) : 0);
          if (!this.world.solids.relocate(e, at, 'companion.door', 0, false)) continue;
          dropPath(c);
          c.pickup = null;
          c.following = false;
          c.velocity = { x: 0, z: 0 };
          delete c.contactYield;
          delete c.infectedYield;
          delete c.infectedPress;
          delete c.contactFrom;
          delete c.contactRejected;
          delete c.letPass;
          delete e.locomotion;
          delete e.motion;
          endDogFight(c);
          c.transitionUntil = this.world.tick + 12;
          this.world.followers.resetCompanion(false);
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
  /** Warning-only companions leave loot in place; a medkit is fetched at full health too, up to one stored.
   * At full health a fetching dog only steps to a close medkit while the courier waits, not away from her run.
   * Recheck pending fetches too: healing or restoring a checkpoint can invalidate the target. */
  private canFetch(entity: EntitySnapshot | undefined, c: CompanionState, player: EntitySnapshot, dog?: EntitySnapshot): boolean {
    const pickup = entity?.pickup;
    if (this.safe || !pickup || dHypot(entity!.transform.x - player.transform.x, entity!.transform.z - player.transform.z) > 6)
      return false;
    // Interaction pickups stay at their authored station. This also keeps the
    // approach-collected headlamp in place until the courier reaches it.
    if (inMouth(this.world, entity!.id, pickup)) return false;
    if ('kind' in pickup && pickup.kind === 'medkit') {
      if (c.stored || c.carrying || entity!.interactable || pickup.collected || player.health.current <= 0) return false;
      if (player.health.current < player.health.max) return !!this.world.systems.pickups?.usable(pickup);
      const v = player.survivor?.velocity;
      return (
        !!dog &&
        dHypot(v?.x ?? 0, v?.z ?? 0) < 1 &&
        dHypot(entity!.transform.x - dog.transform.x, entity!.transform.z - dog.transform.z) <= 3 &&
        dHypot(entity!.transform.x - player.transform.x, entity!.transform.z - player.transform.z) > 2
      );
    }
    return this.useful(entity!);
  }
  /** A pickup the dog may take for the courier: one she would gain from now (health below max, a throwable slot to
   * refill, an item, a weapon), never an authored station, a survivor's firearm or a weapon she dropped herself. */
  private useful(entity: EntitySnapshot): boolean {
    const pickup = entity.pickup;
    if (!pickup) return false;
    if ('kind' in pickup) return !entity.interactable && !pickup.collected && !!this.world.systems.pickups?.usable(pickup);
    // Q-300 (PO 10-31 "Like unlimited weapons"): the street firearms belong to the survivors and stay where they lie;
    // fetching them dropped each one under the courier's feet, where she can't take it and the next follower grabbed it.
    // A weapon she swapped out (`dropped`) stays too: bringing it back would swap her choice again.
    return pickup.armed && !pickup.dropped && !pickup.interactTicks && !pickup.retain && !pickup.survivorOnly;
  }
  update(): void {
    const player = this.world.entities.get(1)!;
    for (const e of this.world.entities.iterate()) {
      const c = e.companion;
      if (!c) continue;
      this.updateCompanion(e, c, player);
      if (c.carrying) this.carry(e, c, player);
      if (c.stored) updateStoredMedkit(this.world, e, c);
    }
  }
  /** PO 12-17 ("When Corgi picks up a Med Pack, what advantage do I have from this?"): the dog carries a fetched pickup
   * in its mouth and hands it over on reaching the courier: applied at once (heal, ammo, item, weapon) with a HUD toast.
   * It drops the pickup at its feet when it no longer helps her, the dog leaves play, or the hand-over takes over 20 s. */
  private carry(e: EntitySnapshot, c: CompanionState, player: EntitySnapshot): void {
    const item = this.world.entities.get(c.carrying!.id),
      pickup = item?.pickup;
    if (!item || !pickup || ('kind' in pickup && pickup.collected) || pickup.carriedBy !== e.id) {
      delete c.carrying;
      return;
    }
    const near = dHypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) < 1.4;
    if (
      e.hidden ||
      player.health.current <= 0 ||
      !this.useful(item) ||
      this.world.tick - c.carrying!.since > 1200 ||
      (e.passengerOf === undefined && !near && dHypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) > 12)
    ) {
      this.drop(e, c, item);
      return;
    }
    if (near || e.passengerOf !== undefined) {
      const health = player.health.current;
      Object.assign(item.transform, { x: player.transform.x, z: player.transform.z });
      delete pickup.carriedBy;
      const delivered =
        'kind' in pickup ? !!this.world.systems.pickups?.deliver(item.id) : !!this.world.systems.combat?.pickups.deliver(item.id);
      if (!delivered) {
        this.drop(e, c, item);
        return;
      }
      delete c.carrying;
      const healed = player.health.current - health;
      this.world.events.emit({
        type: 'corgi.fetched',
        tick: this.world.tick,
        id: e.id,
        pickupId: item.id,
        kind: 'kind' in pickup ? pickup.kind : 'weapon',
        item: 'kind' in pickup ? pickup.item : pickup.actionId,
        ...(healed > 0 ? { healed } : {}),
      });
      this.world.events.emit({ type: 'corgi.sound', tick: this.world.tick, sourceId: e.id, position: { ...e.transform }, kind: 'happy' });
      return;
    }
    // In the mouth: 0.45 m ahead of the body centre at head height (the drawn pickup rests 0.3 m below transform.y).
    const ground = this.world.systems.districts?.pavingHeight(e.transform.x, e.transform.z) ?? 0;
    item.transform.x = e.transform.x + dCos(e.transform.yaw) * 0.45;
    item.transform.z = e.transform.z - dSin(e.transform.yaw) * 0.45;
    item.transform.y = ground + ('kind' in pickup ? 0.62 : 0.32);
    item.transform.yaw = e.transform.yaw;
    this.world.spatial.set(item.id, item.transform.x, item.transform.z);
  }
  /** Put a carried pickup back on the ground at the dog's feet (a clear placement), collectable as before. */
  private drop(e: EntitySnapshot, c: CompanionState, item: EntitySnapshot): void {
    const pickup = item.pickup!;
    delete c.carrying;
    delete pickup.carriedBy;
    let at = { x: e.transform.x, z: e.transform.z };
    try {
      at = clearPickupPosition(this.world, at);
    } catch {
      /* No clear spot within 16 m: leave it under the dog. */
    }
    const ground = this.world.systems.districts?.groundHeight(at.x, at.z) ?? 0;
    Object.assign(item.transform, { x: at.x, z: at.z });
    if ('kind' in pickup) item.transform.y = 0.3 + (this.world.systems.districts?.pavingHeight(at.x, at.z) ?? 0);
    else {
      pickup.surfaceY = ground;
      item.transform.y = ground + 0.15;
    }
    this.world.spatial.set(item.id, at.x, at.z);
  }
  /** One companion tick: boarding/transition guards, the lookout hold, contact hurt, hiding, yielding, fetch or follow, barks and facing. */
  private updateCompanion(e: EntitySnapshot, c: CompanionState, player: EntitySnapshot): void {
    const ai = this.world.systems.infected!;
    if (this.stepped.ask(e.id, () => this.events.emit({ type: 'actor.preparing', tick: this.world.tick, actorId: e.id })) === true) return;
    if (e.passengerOf !== undefined) return;
    if (c.transitionUntil !== undefined) {
      if (this.world.tick < c.transitionUntil) return;
      delete c.transitionUntil;
      e.hidden = false;
      this.world.solids.admit(e, 'companion.door-arrival', 1, false);
    }
    if (this.stepped.ask(e.id, () => this.events.emit({ type: 'actor.ready', tick: this.world.tick, actorId: e.id })) === true) return;
    if (!this.world.systems.vehicles?.bicycle.riding) {
      if (this.stepped.ask(e.id, () => this.events.emit({ type: 'companion.lookout', tick: this.world.tick, actorId: e.id })) === true)
        return;
    }
    delete c.arenaWait;
    if (c.state !== 'hide' && this.luring(e)) {
      this.holdForLure(e, c);
      return;
    }
    this.rejoin(e, player);
    if (!this.safe && c.state !== 'hide' && this.world.tick >= c.hurtAt) this.contactHurt(e, c);
    if (c.state === 'hide') {
      endDogFight(c);
      // Hiding follows at the player's heels without collision; recovery uses sim time.
      this.world.followers.run(e, {
        mode: 'companion',
        slot: { x: player.transform.x, z: player.transform.z, reachM: 1.5 },
        pace: { baseMs: 9 },
      });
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
    if (this.world.hooks.followers?.shouldYieldContact?.(e)) {
      this.world.followers.run(e, {
        mode: 'companion',
        slot: { x: player.transform.x, z: player.transform.z, reachM: 2 },
        pace: { baseMs: 4.5 },
      });
      if (c.contactYield) {
        c.following = true;
        return;
      }
    }
    // PO 12-17: an infected dog near her or the corgi is fought first (priority over fetching and following). Else an
    // infected held behind the standing dog for over a second: the dog walks out of its lane to the courier.
    const fighting = fightDogs(this.world, e, c, player, () => {
      const item = c.carrying && this.world.entities.get(c.carrying.id);
      if (item) this.drop(e, c, item);
      else delete c.carrying;
    });
    if (!fighting && !yieldToInfected(this.world, e, c, player)) this.fetchOrFollow(e, c, player);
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
    const v = c.velocity,
      foe = fighting && c.fight ? this.world.entities.get(c.fight.target) : undefined;
    // Squaring up to the dog it fights: face the dog while closing in or holding (bounded turn).
    if (foe && (!v || dHypot(v.x, v.z) <= 2.5)) {
      const look = -dAtan2(foe.transform.z - e.transform.z, foe.transform.x - e.transform.x),
        delta = angleDelta(e.transform.yaw, look);
      e.transform.yaw += Math.sign(delta) * Math.min(Math.abs(delta), 12 / 60);
      if (e.locomotion) e.locomotion.omega = 0;
    } else if (v && dHypot(v.x, v.z) > 0.5) this.faceTravel(e, v.x, v.z);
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
  /** The lure owns the dog: it stays put and barks while infected crowd around it, never hurt or fetching. */
  private holdForLure(e: EntitySnapshot, c: CompanionState): void {
    endDogFight(c);
    c.state = 'follow';
    c.following = false;
    c.pickup = null;
    delete c.infectedYield;
    delete c.infectedPress;
    delete c.contactYield;
    delete c.letPass;
    delete c.warn;
    c.velocity = { x: 0, z: 0 };
    dropPath(c);
    if (e.locomotion) {
      e.locomotion.vx = 0;
      e.locomotion.vz = 0;
      e.locomotion.ax = 0;
      e.locomotion.az = 0;
      e.locomotion.omega = 0;
    }
    if (e.motion) {
      e.motion.velocity.x = 0;
      e.motion.velocity.z = 0;
      e.motion.speed = 0;
      e.motion.moving = false;
    }
    if (this.world.tick >= c.barkAt) {
      c.barkAt = this.world.tick + 90;
      this.world.events.emit({
        type: 'corgi.sound',
        tick: this.world.tick,
        sourceId: e.id,
        position: { ...e.transform },
        kind: 'warning',
      });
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
    // PO 2026-11-30 (threat G-13 passive, corgi #354): far from its spot (the 0.65 m infected bake closes the pond-side
    // doors the 0.35 m dog walks through) it routes on the survivors' 0.4 m follower grid, like separated followers.
    const held =
      this.world.followers.run(e, {
        mode: 'hold',
        slot: { x: arenaWait.x, z: arenaWait.z, reachM: 0.3, startM: 0.5 },
        pace: { baseMs: 6 },
        budget: 16000,
        nav: away > 10 ? this.world.followers.bodyNav() : undefined,
      }) === 'held';
    if (held) {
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
    const ai = this.world.systems.infected!;
    for (const enemy of ai.active)
      if (
        enemy.health.current > 0 &&
        !(c.fight && infectedTraits(enemy.archetype)?.dogLook) &&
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
    const ai = this.world.systems.infected!;
    if (runStoredMedkit(this.world, e, c, player)) return;
    if (c.carrying) {
      // Bring it to her: walk to the courier herself, not to the follow band 2 m off.
      c.state = 'fetch';
      this.world.followers.run(e, {
        mode: 'companion',
        slot: { x: player.transform.x, z: player.transform.z, reachM: 0.9 },
        pace: { baseMs: 9 },
      });
      return;
    }
    let pickup = c.pickup === null ? undefined : this.world.entities.get(c.pickup);
    if (dHypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) > 6 || !this.canFetch(pickup, c, player, e)) {
      pickup = undefined;
      c.pickup = null;
    }
    if (!this.safe && !pickup && dHypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) < 4) {
      for (const candidate of this.world.entities.iterate())
        if (
          this.canFetch(candidate, c, player, e) &&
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
      this.world.followers.run(e, {
        mode: 'companion',
        slot: { x: pickup.transform.x, z: pickup.transform.z, reachM: 0.15 },
        pace: { baseMs: 9 },
      });
      if (dHypot(e.transform.x - pickup.transform.x, e.transform.z - pickup.transform.z) < 0.4) {
        c.pickup = null;
        if ('kind' in pickup.pickup! && pickup.pickup!.kind === 'medkit' && player.health.current >= player.health.max)
          storeMedkit(this.world, e, c, pickup);
        else {
          pickup.pickup!.carriedBy = e.id;
          c.carrying = { id: pickup.id, since: this.world.tick };
        }
      }
    } else {
      this.follow(e, c, player);
    }
  }
  /** Follow the courier: the follow plan (band, beside/threshold/shoulder/rider spots, lead, pace) the follower
   * controller runs, built from the level's rules and hooks; a warning hold faces the threat. */
  private follow(e: EntitySnapshot, c: CompanionState, player: EntitySnapshot): void {
    const world = this.world,
      rules = world.rules.companion,
      bicycle = world.systems.vehicles?.bicycle;
    // The normal follow band can stop the corgi across a threshold when the courier pauses just inside: it continues
    // until the dog's full elongated footprint clears the boundary.
    const goals = this.followRequest.ask(e.id, () => this.events.emit({ type: 'companion.follow', tick: world.tick, actorId: e.id }));
    const plan: CompanionFollow = {
      band: { startM: 3.2, stopM: 2.05 },
      besideM: world.hooks.followers?.escortBesideM?.(world),
      threshold: goals?.threshold ?? null,
      shoulder: goals?.shoulder ?? null,
      rider: bicycle?.riding === true ? bicycle.entity!.bicycle!.heading : null,
      riderCapMs: campaignTuning.corgi.riderSpeedCapMs,
      lead: {
        underThreatS: rules.leadUnderThreatS,
        movingS: rules.leadMovingS,
        baseS: 0.25,
      },
      phase: this.followPhase,
      minPaceMs: rules.minPaceMs,
      farBudget: rules.farRouteBudget,
      rest: rules.clearRestingSpot,
      warning: this.safe && this.warn(e, c, player.transform),
    };
    if (world.followers.run(e, { mode: 'companion', companion: plan }) !== 'frozen') return;
    // Only a standing corgi looks at the threat; a moving one always faces its travel direction. Freezing does not stop it
    // dead: it brakes (motion response) for ~0.7 s and up to 2.5 m, so it keeps facing that slide and turns to the threat
    // (bounded, like a step-around) once it stands. Snapping toward the threat here made it trot backwards to the courier.
    const threat = world.entities.get(c.warn!.threat),
      l = e.locomotion;
    if (l && dHypot(l.vx, l.vz) > 0.5) this.faceTravel(e, l.vx, l.vz);
    else if (threat) {
      const look = -dAtan2(threat.transform.z - e.transform.z, threat.transform.x - e.transform.x),
        delta = angleDelta(e.transform.yaw, look);
      e.transform.yaw += Math.sign(delta) * Math.min(Math.abs(delta), motionLimits.turnSpeed / 60);
      if (l) l.omega = 0;
    }
  }
  /** Reposition only unseen silhouettes, then let ordinary visible movement bring the companion back. */
  private rejoin(e: EntitySnapshot, player: EntitySnapshot): void {
    const w = this.world,
      c = e.companion!,
      ai = w.systems.infected!;
    if (player.hidden || player.health.current <= 0 || (w.systems.missions && w.systems.missions.state.phase !== 'playing')) {
      this.rejoinProgress.delete(e);
      return;
    }
    const gap = dHypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z);
    if (gap <= 3.2) {
      this.rejoinProgress.delete(e);
      delete c.rejoining;
      return;
    }
    // Nor may she see it go or come when she turns round: it changes places only behind something, or far away. Up to 40 rays: every 10th tick,
    // and in the tick in which it would change places.
    const hides = (at: { x: number; y: number; z: number }) => ai.director.unwatched(at, at.y - 0.3, 0.6, rejoinFarM);
    let progress = this.rejoinProgress.get(e);
    if (gap <= 35 && w.tick % 10 === 0 && !hides(e.transform)) return void this.rejoinProgress.delete(e);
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
    if ((!stalled && !separated) || w.tick < progress.attempt) return;
    const hidden = hides(e.transform);
    progress.attempt = w.tick + (hidden ? 60 : 10);
    if (!hidden) return;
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
        at.y += w.systems.districts ? companionGroundBelow(w, at.x, at.z, player.transform.y - 0.7) : 0;
        if (!ai.nav.clear(at.x, at.z, radius) || !hides(at)) continue;
        const path: number[] = [],
          from = ai.nav.nearestCell(at.x, at.z, radius);
        const visibleRoute = ai.nav.visible(at, player.transform, radius);
        if (!this.acceptsRejoin(e.id, visibleRoute) || (!visibleRoute && !ai.nav.path(from, goal, path, 16000))) continue;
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
        endDogFight(c);
        dropPath(c);
        delete c.contactYield;
        delete c.infectedYield;
        delete c.infectedPress;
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
  /**
   * Warning ladder against the nearest live infected that is off screen (or behind cover): stop + stiffen + look within 20 m,
   * growl within 14 m, bark within 9 m (1 per 2 s), then 6 s of nervous idle. Returns true while the corgi must hold still.
   */
  private warn(e: EntitySnapshot, c: NonNullable<EntitySnapshot['companion']>, player: { x: number; z: number }): boolean {
    const tuning = campaignTuning.corgi,
      ai = this.world.systems.infected!,
      w = (c.warn ??= { stage: 'none', threat: -1, nervousUntil: 0 });
    let threat: EntitySnapshot | null = null,
      best: number = tuning.stiffenM;
    for (const enemy of ai.active) {
      if (enemy.health.current <= 0 || enemy.infected?.hidden) continue;
      const d = dHypot(enemy.transform.x - player.x, enemy.transform.z - player.z);
      const concealed = d > 3 && concealedAt(this.world, enemy.transform.x, enemy.transform.z);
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
