import { dropPath } from '../steering/route';
import { ticksCeil } from '../../core/maths';
import type { RigidBody } from '@dimforge/rapier3d-compat';
import type { SimWorld } from '../root/SimWorld';
import { infectedSpecialMoves, infectedTraits } from '../../data/infected';
import { storyProtected } from '../targeting/storyProtection';
import type { InfectedSpecialAttack } from './types';
import type { EntitySnapshot } from '../world/types';
import { dHypot, dSin, dHypot3 } from '../../core/deterministicMath';
/** Borrowed E26 medium-prop body. E26 owns its lifetime and visual synchronization. */
interface ThrowableProp {
  id: number;
  body: RigidBody;
  mass: number;
  class: 'light' | 'medium' | 'heavy';
  radius: number;
}
interface Flight {
  prop: ThrowableProp;
  sourceId: number;
  attackId: number;
  expires: number;
}
/** E07 only selects/launches borrowed props; physics and momentum damage use the existing world. */
export class PropThrows {
  readonly props: ThrowableProp[] = [];
  readonly flights: Flight[] = [];
  private readonly object = { id: 0, corpse: false, living: false };
  private objectDistanceSquared = 0;
  constructor(private readonly world: SimWorld) {}
  nearestMedium(source: EntitySnapshot): ThrowableProp | undefined {
    let nearest: ThrowableProp | undefined,
      distance = 6;
    for (const prop of this.props) {
      if (prop.class !== 'medium' || this.flights.some(flight => flight.prop === prop)) continue;
      const position = prop.body.translation(),
        d = dHypot(position.x - source.transform.x, position.z - source.transform.z);
      if (d < distance) {
        distance = d;
        nearest = prop;
      }
    }
    return nearest;
  }
  nearestLight(source: EntitySnapshot, radius = 6): ThrowableProp | undefined {
    let nearest: ThrowableProp | undefined,
      distance = radius;
    const consider = (candidate: ThrowableProp) => {
      if (candidate.class !== 'light' || this.reserved(candidate.id) || this.flights.some(flight => flight.prop.id === candidate.id))
        return;
      const p = candidate.body.translation(),
        d = dHypot(p.x - source.transform.x, p.z - source.transform.z);
      if (d - candidate.radius < distance) {
        distance = Math.max(0, d - candidate.radius);
        nearest = candidate;
      }
    };
    for (const prop of this.props) consider(prop);
    for (const item of this.world.systems.props?.items ?? [])
      if (!item.fixed && !item.braced && item.metadata.class !== 'fixed' && item.body.isEnabled())
        consider({ id: item.entityId, body: item.body, mass: item.mass, class: item.metadata.class, radius: item.radius });
    return nearest;
  }
  launch(source: EntitySnapshot, attackId: number): boolean {
    const prop = this.nearestMedium(source);
    if (!prop) return false;
    const target = this.world.entities.get(1)!.transform,
      p = source.transform;
    const dx = target.x - p.x,
      dz = target.z - p.z,
      distance = dHypot(dx, dz),
      time = Math.max(0.25, distance / 12),
      y = 2;
    prop.body.setTranslation({ x: p.x, y, z: p.z }, true);
    prop.body.setLinvel({ x: dx / time, y: (target.y - y + 0.5 * 9.81 * time * time) / time, z: dz / time }, true);
    this.flights.push({ prop, sourceId: source.id, attackId, expires: this.world.tick + ticksCeil(time + 1) });
    this.world.events.emit({ type: 'infected.prop-thrown', tick: this.world.tick, sourceId: source.id, propId: prop.id, attackId });
    return true;
  }
  /** Nearest available retained corpse or movable E26 medium prop, with stable id ties. */
  nearestObject(source: EntitySnapshot, radius: number, lightOnly = false): { id: number; corpse: boolean; living: boolean } | undefined {
    if (this.world.hooks.infected?.projectileSelection?.(this.world, source)) return this.nearestArenaObject(source, radius, lightOnly);
    this.object.id = 0;
    this.objectDistanceSquared = (radius + 1e-9) ** 2;
    for (const e of this.world.entities.iterate())
      if (!e.ashDeath && e.corpse && e.health.current <= 0 && e.id !== source.id) this.considerObject(source, e.id, true, e.transform);
    for (const p of this.world.systems.props?.items ?? [])
      if (p.mass < 1500 && !p.fixed && !p.braced && p.body.isEnabled())
        this.considerObject(source, p.entityId, false, p.body.translation(), p.radius);
    for (const p of this.props)
      if (p.mass < 1500 && p.body.isEnabled()) this.considerObject(source, p.id, false, p.body.translation(), p.radius);
    return this.object.id ? this.object : undefined;
  }
  private nearestArenaObject(
    source: EntitySnapshot,
    radius: number,
    lightOnly = false,
  ): { id: number; corpse: boolean; living: boolean } | undefined {
    const heavyObjects = this.world.hooks.infected?.projectileSelection?.(this.world, source)?.heavyObjects ?? false;
    this.object.id = 0;
    this.objectDistanceSquared = (radius + 1e-9) ** 2;
    for (const e of this.world.entities.iterate())
      if (!lightOnly && !e.ashDeath && e.corpse && e.infected && e.health.current <= 0)
        this.considerObject(source, e.id, true, e.transform);
    for (const p of this.world.systems.props?.items ?? [])
      if (
        (lightOnly ? p.metadata.class === 'light' : heavyObjects ? p.metadata.mass <= 1500 : p.metadata.class === 'medium') &&
        !p.fixed &&
        !p.braced &&
        p.body.isEnabled()
      )
        this.considerObject(source, p.entityId, false, p.body.translation());
    for (const p of this.props)
      if ((lightOnly ? p.class === 'light' : heavyObjects ? p.mass <= 1500 : p.class === 'medium') && p.body.isEnabled())
        this.considerObject(source, p.id, false, p.body.translation());
    if (heavyObjects && !lightOnly)
      for (const e of this.world.systems.infected!.active)
        if (
          e.id !== source.id &&
          e.health.current > 0 &&
          !this.world.hooks.infected?.projectileSelection?.(this.world, e) &&
          !this.world.systems.infected!.holdsTargeting(e.id, 'throwable') &&
          !e.infected!.thrownBy &&
          !e.emerging &&
          !e.hidden &&
          !e.infected!.hidden &&
          e.attachedTo === undefined &&
          !e.infectionRise
        )
          this.considerObject(source, e.id, false, e.transform, 0, true);
    return this.object.id ? this.object : undefined;
  }
  objectPosition(id: number): { x: number; z: number } | undefined {
    const e = this.world.entities.get(id);
    if (e?.corpse) return { x: e.transform.x, z: e.transform.z };
    const prop = this.world.systems.props?.items.find(item => item.entityId === id);
    if (prop) {
      const p = prop.body.translation();
      return { x: p.x, z: p.z };
    }
    const borrowed = this.props.find(item => item.id === id);
    if (borrowed) {
      const p = borrowed.body.translation();
      return { x: p.x, z: p.z };
    }
    return undefined;
  }
  /** Select a living regular infected for the Thrower living-missile move. */
  nearestLiving(source: EntitySnapshot, radius: number): EntitySnapshot | undefined {
    let found: EntitySnapshot | undefined,
      best = radius * radius;
    for (const e of this.world.systems.infected!.active) {
      if (
        e.id === source.id ||
        !!infectedTraits(e.archetype)?.alpha ||
        this.world.hooks.infected?.reservesActor?.(this.world, e) ||
        e.attachedTo !== undefined ||
        !e.infected ||
        e.health.current <= 0 ||
        e.corpse ||
        e.infected.hidden ||
        e.infected.specialAttack ||
        e.infectionRise
      )
        continue;
      const dx = e.transform.x - source.transform.x,
        dz = e.transform.z - source.transform.z,
        d = dx * dx + dz * dz;
      // The reservation scan (over every active infected) and the targeting claim are pure reads: ask them only for a
      // candidate that is close enough to win (perf; same pick).
      if (
        d > best ||
        this.reserved(e.id) ||
        this.world.systems.infected!.holdsTargeting(e.id, 'throwable') ||
        !this.world.systems.infected!.hearing.lineOfSight(source.transform, e.transform)
      )
        continue;
      if (d < best || (d === best && e.id < (found?.id ?? Infinity))) {
        found = e;
        best = d;
      }
    }
    return found;
  }
  private reserved(id: number): boolean {
    return this.world.systems.infected!.active.some(
      e =>
        e.infected!.specialAttack?.pickup?.objectId === id ||
        e.infected!.specialAttack?.barrageProjectiles?.some(f => f.objectId === id) ||
        (e.infected!.specialAttack?.projectile?.objectId === id && e.infected!.specialAttack.stage === 'active'),
    );
  }
  private body(id: number): RigidBody | undefined {
    if (id < 0) return this.world.systems.hazards?.debris.pieces[-id - 1]?.body;
    return this.world.systems.props?.items.find(p => p.entityId === id)?.body ?? this.props.find(p => p.id === id)?.body;
  }
  /** Reserve a real world object at the beginning of its visible overhead lift. */
  pickupSpecial(source: EntitySnapshot, a: InfectedSpecialAttack, radius = infectedSpecialMoves[a.move].throwProp?.radiusM ?? 2): boolean {
    if (a.pickup) return true;
    const prop = infectedSpecialMoves[a.move].throwProp,
      kind = prop?.kind ?? 'object';
    const living = kind === 'living' ? this.nearestLiving(source, radius) : undefined;
    const light = kind === 'light' ? this.nearestLight(source, radius) : undefined;
    let object = living
      ? { id: living.id, corpse: false, living: true }
      : light
        ? { id: light.id, corpse: false }
        : kind !== 'object'
          ? undefined
          : this.nearestObject(source, radius);
    if (!object) object = this.world.systems.infected!.prepareProjectilePickup(source.id, a.move);
    if (!object) return false;
    a.pickup = { objectId: object.id, corpse: object.corpse, ...('living' in object && object.living ? { living: true } : {}) };
    const entity = this.world.entities.get(object.id);
    if (entity) {
      entity.attachedTo = source.id;
      if (object.corpse) {
        entity.corpseThrown = true;
        delete entity.corpseBlast;
      }
    }
    this.holdSpecial(source, a);
    return true;
  }
  holdSpecial(source: EntitySnapshot, a: InfectedSpecialAttack): void {
    const held = a.pickup;
    if (!held) return;
    const p = { x: source.transform.x, y: source.transform.y + 1.8, z: source.transform.z };
    const body = this.body(held.objectId);
    if (body) {
      body.setTranslation(p, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    }
    const entity = this.world.entities.get(held.objectId);
    // Only a live record goes into the spatial index: every spatial query resolves its ids through the entity store.
    if (entity) {
      Object.assign(entity.transform, p);
      this.world.spatial.set(held.objectId, p.x, p.z);
    }
  }
  private considerObject(
    source: EntitySnapshot,
    id: number,
    corpse: boolean,
    p: { x: number; y?: number; z: number },
    radius = 0,
    living = false,
  ): void {
    const dx = p.x - source.transform.x,
      dz = p.z - source.transform.z,
      squared = Math.max(0, dHypot(dx, dz) - radius) ** 2;
    if (squared > this.objectDistanceSquared || (squared === this.objectDistanceSquared && id >= (this.object.id || Infinity))) return;
    for (const e of this.world.systems.infected!.active)
      if (e.infected!.specialAttack?.projectile?.objectId === id && e.infected!.specialAttack.stage !== 'recovery') return;
    for (const flight of this.flights) if (flight.prop.id === id) return;
    if (
      this.reserved(id) ||
      (this.world.hooks.infected?.projectileSelection?.(this.world, source)?.elevatedSight
        ? !this.world.systems.combat!.query.visible(source.transform, { x: p.x, y: (p.y ?? 0) + 0.5, z: p.z })
        : !this.world.systems.infected!.hearing.lineOfSight(source.transform, p))
    )
      return;
    this.object.id = id;
    this.object.corpse = corpse;
    this.object.living = living;
    this.objectDistanceSquared = squared;
  }
  launchSpecial(source: EntitySnapshot, a: InfectedSpecialAttack, radius: number, arenaRange = 15, speed = 12, lift = false): boolean {
    if (this.world.hooks.infected?.projectileSelection?.(this.world, source))
      return this.launchArenaSpecial(source, a, radius, arenaRange, speed, lift);
    if (!a.pickup && !this.pickupSpecial(source, a, radius)) return false;
    const object = a.pickup!;
    const entity = this.world.entities.get(object.objectId);
    if (object.living && (!entity || entity.health.current <= 0)) {
      this.settleSpecial(a);
      return false;
    }
    const dx = a.target.x - source.transform.x,
      dz = a.target.z - source.transform.z,
      distance = dHypot(dx, dz);
    if (distance < 0.01) return false;
    const rangeCap = 25;
    const initialRange = object.living ? Math.max(0.1, Math.min(rangeCap, distance - 1.8)) : Math.min(rangeCap, distance);
    const body = !object.corpse && !object.living ? this.body(object.objectId) : undefined;
    a.projectile = {
      ...object,
      sourceId: source.id,
      physics: !!body,
      radius:
        this.world.systems.props?.items.find(p => p.entityId === object.objectId)?.radius ??
        this.props.find(p => p.id === object.objectId)?.radius ??
        1,
      y: source.transform.y + 1.8,
      ...(body ? { damping: body.linearDamping() } : {}),
      started: this.world.tick,
      x: source.transform.x,
      z: source.transform.z,
      dx: dx / distance,
      dz: dz / distance,
      distance: 0,
      range: initialRange,
    };
    this.world.systems.infected!.notifyProjectile({
      type: 'projectile.launching',
      tick: this.world.tick,
      actorId: source.id,
      attack: a,
      distance,
    });
    const range = a.projectile.range;
    if (body) {
      body.setLinearDamping(0);
      const time = Math.max(0.25, range / 12),
        y = source.transform.y + 1.8;
      this.world.systems.props?.burst(this.world.tick + ticksCeil(time + 1));
      const floor = this.world.systems.districts?.groundHeight(a.target.x, a.target.z) ?? 0;
      body.setTranslation({ x: source.transform.x, y, z: source.transform.z }, true);
      body.setLinvel(
        {
          x: ((dx / distance) * range) / time,
          y: (floor + 0.5 - y + 0.5 * 9.81 * time * time) / time,
          z: ((dz / distance) * range) / time,
        },
        true,
      );
    }
    if (entity && !object.living) delete entity.attachedTo;
    delete a.pickup;
    this.world.events.emit({
      type: 'infected.prop-thrown',
      tick: this.world.tick,
      sourceId: source.id,
      propId: object.objectId,
      attackId: a.attackId,
    });
    this.positionProjectile(a, false);
    return true;
  }
  /** A 12 m/s swept flight, bounded to 25 m. Its scalar progress survives restore without a WASM handle. */
  updateSpecial(source: EntitySnapshot, a: InfectedSpecialAttack): boolean {
    // A thrown object removed in flight (a living missile released when it died, a body unloaded with its chunk) ends
    // the flight; positioning never re-adds it to the spatial index.
    if (this.removedInFlight(a.projectile!.objectId)) return true;
    if (a.projectile?.fromY !== undefined) return this.updateArenaSpecial(source, a);
    const f = a.projectile!;
    if (this.world.tick === f.started) return false;
    const old = { x: f.lastX ?? f.x + f.dx * f.distance, z: f.lastZ ?? f.z + f.dz * f.distance };
    const next = Math.min(f.range, ((this.world.tick - f.started) * 12) / 60),
      body = f.physics ? this.body(f.objectId) : undefined;
    if (body && f.restoreVelocity) {
      const time = Math.max(0.25, f.range / 12),
        elapsed = f.distance / 12;
      const floor = this.world.systems.districts?.groundHeight(a.target.x, a.target.z) ?? 0;
      body.setLinearDamping(0);
      body.setLinvel(
        {
          x: (f.dx * f.range) / time,
          y: (floor + 0.5 - (f.y ?? 2.5) + 0.5 * 9.81 * time * time) / time - 9.81 * elapsed,
          z: (f.dz * f.range) / time,
        },
        true,
      );
      delete f.restoreVelocity;
    }
    const p = body ? body.translation() : { x: f.x + f.dx * next, z: f.z + f.dz * next };
    f.lastX = p.x;
    f.lastZ = p.z;
    // Full solid cover wins over a human behind it, including thin dynamic LOS blockers.
    if (!this.world.systems.infected!.hearing.lineOfSight(old, p)) {
      this.impact(source, p);
      this.positionProjectile(a, true);
      return true;
    }
    f.distance = next;
    this.positionProjectile(a, false);
    let victim: EntitySnapshot | undefined,
      along = Infinity;
    const hitRadius = Math.max(1, f.radius ?? 1);
    for (const e of this.struckBodies(p, hitRadius + 0.2, source, f)) {
      if (!e || e.health.current <= 0 || e.companion || e.escort?.child || storyProtected(this.world, e)) continue;
      const floor = this.world.systems.districts?.groundHeight(p.x, p.z) ?? 0;
      const height = body ? body.translation().y : floor + 0.7 + 1.3 * (1 - next / f.range) + dSin((Math.PI * next) / f.range) * 0.6;
      if (!this.world.systems.infected!.prepareProjectileContact(source.id, e.id, height)) continue;
      const vx = e.transform.x - old.x,
        vz = e.transform.z - old.z,
        t = Math.max(0, Math.min(dHypot(p.x - old.x, p.z - old.z), vx * f.dx + vz * f.dz));
      if (
        dHypot(old.x + f.dx * t - e.transform.x, old.z + f.dz * t - e.transform.z) > hitRadius ||
        !this.world.systems.infected!.hearing.lineOfSight(old, e.transform)
      )
        continue;
      if (t < along || (t === along && e.id < (victim?.id ?? Infinity))) {
        victim = e;
        along = t;
      }
    }
    if (victim && this.world.systems.infected!.specialHit(source.id, victim.id)) {
      const hit: import('../combat/Damage').DamageEvent = {
        sourceId: source.id,
        targetId: victim.id,
        attackId: a.attackId,
        actionId: `infected.${a.move}`,
        origin: old,
        direction: { x: f.dx, z: f.dz },
        base: 30,
        multiplier: 1,
        type: 'projectile',
        thrown: true,
        knockback: 0,
        stagger: 0.8,
        knockdownTicks: 48,
      };
      this.world.systems.infected!.notifyProjectile({
        type: 'projectile.hitting',
        tick: this.world.tick,
        actorId: source.id,
        attack: a,
        hit,
      });
      const amount = this.world.systems.combat!.damage.apply(hit);
      this.world.events.emit({
        type: 'infected.attack',
        tick: this.world.tick,
        sourceId: source.id,
        targetId: victim.id,
        attackId: a.attackId,
        special: a.move,
        amount,
      });
      this.impact(source, p);
      this.positionProjectile(a, true);
      return true;
    }
    if (next >= f.range || (f.living && (this.world.entities.get(f.objectId)?.health.current ?? 0) <= 0)) {
      this.impact(source, p);
      this.positionProjectile(a, true);
      return true;
    }
    return false;
  }
  /**
   * Everyone a thrown object can strike near `p`: living humans and, PO 2026-12-17 ("When the Mega throws a stone and hits a
   * zombie or a regular civilian, they should also get hurt by it, not only the player"), other infected too (never the
   * thrower or the living body it threw).
   */
  private *struckBodies(p: { x: number; z: number }, r: number, source: { id: number }, f: { objectId: number }): Iterable<EntitySnapshot> {
    const seen = new Set<number>();
    for (const human of this.world.systems.infected!.hearing.humans.within(p, r)) {
      const e = this.world.entities.get(human.id);
      if (e && !seen.has(e.id)) {
        seen.add(e.id);
        yield e;
      }
    }
    for (const id of this.world.spatial.query({ x: p.x, z: p.z, r })) {
      const e = this.world.entities.get(id);
      if (!e?.infected || seen.has(id) || id === source.id || id === f.objectId || e.hidden || e.health.current <= 0) continue;
      if (dHypot(e.transform.x - p.x, e.transform.z - p.z) > r) continue;
      seen.add(id);
      yield e;
    }
  }
  private impact(source: EntitySnapshot, p: { x: number; z: number }): void {
    this.world.systems.infected!.notifyProjectile({
      type: 'projectile.impacted',
      tick: this.world.tick,
      actorId: source.id,
      position: { x: p.x, z: p.z },
    });
  }
  positionProjectile(a: InfectedSpecialAttack, settled: boolean): void {
    if (a.projectile?.fromY !== undefined) {
      this.positionArenaSpecial(a, settled);
      return;
    }
    const f = a.projectile!;
    if (f.physics) {
      if (settled) this.body(f.objectId)?.setLinearDamping(f.damping ?? 1.2);
      return;
    } // Rapier owns the arc, collision and final resting pose.
    const x = f.x + f.dx * f.distance,
      z = f.z + f.dz * f.distance;
    const floor = this.world.systems.districts?.groundHeight(x, z) ?? 0;
    const height = settled ? 0 : 1.3 * (1 - f.distance / f.range) + dSin((Math.PI * f.distance) / f.range) * 0.6;
    const e = this.world.entities.get(f.objectId);
    if (f.corpse) {
      if (e) Object.assign(e.transform, { x, y: floor + 0.7 + height, z });
    } else {
      const prop = this.world.systems.props?.items.find(p => p.entityId === f.objectId),
        body = prop?.body ?? this.props.find(p => p.id === f.objectId)?.body;
      if (body) {
        body.setTranslation({ x, y: floor + height, z }, true);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      }
      if (prop) {
        prop.pose.p = [x, floor + height, z];
        prop.awake = true;
      }
      if (e) Object.assign(e.transform, { x, y: floor + 0.7 + height, z });
      if (f.living && settled && e?.infected) {
        this.world.systems.infected!.notifyProjectile({
          type: 'projectile.settling',
          tick: this.world.tick,
          actorId: f.sourceId ?? -1,
          targetId: e.id,
          attack: a,
        });
        delete e.attachedTo;
        e.transform.y = floor + 0.7;
        if (e.health.current > 0) {
          e.infected.state = 'chase';
          e.infected.heardTargetId = a.target.id;
          e.infected.targetId = 0;
          dropPath(e.infected, 'path');
          delete e.infected.scripted;
          delete e.noiseTarget;
          delete e.infected.roar;
          if (e.infected.human) {
            const brain = e.infected.human;
            brain.mode = 'chase';
            brain.targetId = a.target.id;
            brain.pauseUntil = 0;
            brain.hasGoal = false;
            brain.distractionId = 0;
            brain.ignoreId = 0;
            brain.ignoreUntil = 0;
            brain.seenX = a.target.x;
            brain.seenZ = a.target.z;
            brain.seenTick = this.world.tick;
          }
          e.combat!.staggerUntil = this.world.tick + 36;
          e.combat!.reaction = {
            index: 0,
            started: this.world.tick,
            until: this.world.tick + 36,
            direction: { x: f.dx, z: f.dz },
            from: { x, z },
            to: { x, z },
            heavy: true,
          };
        }
      }
    }
    this.placeThrown(f.objectId, x, z);
  }
  /** True when thrown object `id` (an entity) no longer exists; its spatial entry is dropped. */
  private removedInFlight(id: number): boolean {
    if (id < 0 || this.world.entities.get(id) || this.props.some(p => p.id === id)) return false;
    this.world.spatial.delete(id);
    return true;
  }
  /** Indexes a thrown object at its flight position while its entity exists (HitQuery reads every indexed entity). */
  private placeThrown(id: number, x: number, z: number): void {
    if (id < 0) return;
    if (this.world.entities.get(id)) this.world.spatial.set(id, x, z);
    else this.world.spatial.delete(id);
  }
  private launchArenaSpecial(
    source: EntitySnapshot,
    a: InfectedSpecialAttack,
    radius: number,
    range = 15,
    speed = 12,
    lift = false,
  ): boolean {
    const object = this.nearestObject(
      source,
      radius,
      this.world.hooks.infected?.projectileSelection?.(this.world, source)?.lightOnly ?? false,
    );
    if (!object) return false;
    const dx = a.target.x - source.transform.x,
      dz = a.target.z - source.transform.z,
      distance = dHypot(dx, dz);
    if (distance < 0.01) return false;
    a.projectile = {
      objectId: object.id,
      corpse: object.corpse,
      living: object.living,
      started: lift ? a.activeTick : this.world.tick,
      x: source.transform.x,
      z: source.transform.z,
      dx: dx / distance,
      dz: dz / distance,
      distance: 0,
      range: Math.max(0.1, Math.min(range, distance - (object.living ? 2 : 0))),
      speed,
      fromY: source.transform.y + 0.6,
      toY: this.world.systems.districts?.groundHeight(a.target.x, a.target.z) ?? 0,
      ...(infectedSpecialMoves[a.move].lob && a.target.id !== 1 ? { lob: true } : {}),
    };
    const body = this.world.entities.get(object.id);
    if (object.corpse && body) {
      body.corpseThrown = true;
      delete body.corpseBlast;
    }
    if (object.living && body?.infected) {
      body.infected.thrownBy = source.id;
      body.infected.perched = true;
      this.world.systems.infected!.cancelSpecial(body.id);
    }
    if (!lift)
      this.world.events.emit({
        type: 'infected.prop-thrown',
        tick: this.world.tick,
        sourceId: source.id,
        propId: object.id,
        attackId: a.attackId,
      });
    this.positionProjectile(a, false);
    return true;
  }
  /** A 12 m/s swept flight, bounded to 15 m. Its scalar progress survives restore without a WASM handle. */
  private updateArenaSpecial(source: EntitySnapshot, a: InfectedSpecialAttack): boolean {
    const f = a.projectile!;
    if (this.world.tick === f.started) return false;
    const old = { x: f.x + f.dx * f.distance, y: this.flightY(a, f.distance), z: f.z + f.dz * f.distance };
    const next = Math.min(f.range, ((this.world.tick - f.started) * (f.speed ?? 12)) / 60),
      p = { x: f.x + f.dx * next, y: this.flightY(a, next), z: f.z + f.dz * next };
    // Full solid cover wins over a human behind it, including thin dynamic LOS blockers.
    if (
      !f.lob &&
      (f.fromY !== undefined
        ? !this.world.systems.combat!.query.visible(old, p)
        : !this.world.systems.infected!.hearing.lineOfSight(old, p))
    ) {
      this.positionProjectile(a, true);
      return true;
    }
    f.distance = next;
    this.positionProjectile(a, false);
    let victim: EntitySnapshot | undefined,
      along = Infinity;
    for (const e of this.struckBodies(p, 1.2, source, f)) {
      if (!e || e.health.current <= 0 || e.companion || e.escort?.child || storyProtected(this.world, e)) continue;
      const vx = e.transform.x - old.x,
        vz = e.transform.z - old.z,
        t = Math.max(0, Math.min(dHypot(p.x - old.x, p.z - old.z), vx * f.dx + vz * f.dz));
      if (f.fromY !== undefined && Math.abs(old.y + ((p.y - old.y) * t) / (dHypot(p.x - old.x, p.z - old.z) || 1) - e.transform.y) > 1)
        continue;
      if (
        dHypot(old.x + f.dx * t - e.transform.x, old.z + f.dz * t - e.transform.z) > 1 ||
        (!f.lob &&
          (f.fromY !== undefined
            ? !this.world.systems.combat!.query.visible(old, e.transform)
            : !this.world.systems.infected!.hearing.lineOfSight(old, e.transform)))
      )
        continue;
      if (t < along || (t === along && e.id < (victim?.id ?? Infinity))) {
        victim = e;
        along = t;
      }
    }
    // A lob comes down on its landing ring: the nearest human within 2 m of where it lands (the group shuffles while it flies).
    if (!victim && f.lob && next >= f.range) {
      let best = 2;
      for (const e of this.struckBodies(p, 2, source, f)) {
        const d = dHypot(e.transform.x - p.x, e.transform.z - p.z);
        if (!e || e.health.current <= 0 || e.companion || e.escort?.child || storyProtected(this.world, e) || d > best) continue;
        best = d;
        victim = e;
      }
    }
    if (victim && this.world.systems.infected!.specialHit(source.id, victim.id)) {
      const amount = this.world.systems.combat!.damage.apply({
        sourceId: source.id,
        targetId: victim.id,
        attackId: a.attackId,
        actionId: `infected.${a.move}`,
        origin: old,
        direction: { x: f.dx, z: f.dz },
        base: this.world.hooks.infected?.projectileBase?.(this.world, source) ?? (f.lob && victim.id !== 1 ? 8 : 30),
        multiplier: 1,
        type: 'projectile',
        thrown: true,
        knockback: 0,
        stagger: 0.8,
        knockdownTicks: 48,
      });
      this.world.events.emit({
        type: 'infected.attack',
        tick: this.world.tick,
        sourceId: source.id,
        targetId: victim.id,
        attackId: a.attackId,
        special: a.move,
        amount,
      });
      this.positionProjectile(a, true);
      return true;
    }
    if (next >= f.range) {
      this.positionProjectile(a, true);
      return true;
    }
    return false;
  }
  private flightY(a: InfectedSpecialAttack, distance: number): number {
    const f = a.projectile!,
      t = distance / f.range,
      floor = this.world.systems.districts?.groundHeight(f.x + f.dx * distance, f.z + f.dz * distance) ?? 0;
    // PO 2026-11-30: a lob at the group outside the pen peaks ~5 m up, clear of the 3 m gate barrier and the pen fence.
    return f.fromY === undefined
      ? floor + 1.3 * (1 - t) + dSin(Math.PI * t) * 0.6
      : f.fromY * (1 - t) + (f.toY ?? floor) * t + dSin(Math.PI * t) * (f.lob ? 4.5 : 1.2);
  }
  private positionArenaSpecial(a: InfectedSpecialAttack, settled: boolean): void {
    const f = a.projectile!,
      x = f.x + f.dx * f.distance,
      z = f.z + f.dz * f.distance;
    const floor = this.world.systems.districts?.groundHeight(x, z) ?? 0;
    const height = settled ? 0 : this.flightY(a, f.distance) - floor;
    const e = this.world.entities.get(f.objectId);
    if (f.corpse || f.living) {
      if (e) {
        this.world.solids.wrote(e, 'infected.thrown-body');
        Object.assign(e.transform, { x, y: floor + 0.7 + height, z });
        if (settled && f.living && e.infected) {
          delete e.infected.thrownBy;
          e.infected.perched = false;
          if (e.health.current > 0) {
            this.world.systems.infected!.pursueTarget(e.id, 1);
            e.combat!.staggerUntil = this.world.tick + 36;
            e.infected.state = 'stagger';
            e.infected.until = this.world.tick + 36;
            e.combat!.reaction = {
              index: 0,
              started: this.world.tick,
              until: this.world.tick + 36,
              direction: { x: f.dx, z: f.dz },
              from: { x, z },
              to: { x, z },
              heavy: true,
            };
          }
          this.world.solids.admit(e, 'infected.thrown-landing', 3);
        }
      }
    } else {
      const prop = this.world.systems.props?.items.find(p => p.entityId === f.objectId),
        body = prop?.body ?? this.props.find(p => p.id === f.objectId)?.body;
      if (body) {
        body.setTranslation({ x, y: floor + height, z }, true);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      }
      if (prop) {
        prop.pose.p = [x, floor + height, z];
        prop.awake = true;
      }
      if (e) Object.assign(e.transform, { x, y: floor + height, z });
    }
    this.placeThrown(f.objectId, x, z);
  }
  settleSpecial(a: InfectedSpecialAttack): void {
    if (a.pickup) {
      const held = a.pickup,
        entity = this.world.entities.get(held.objectId),
        source = entity?.attachedTo !== undefined ? this.world.entities.get(entity.attachedTo) : undefined;
      const p = source?.transform ?? entity?.transform;
      if (p) {
        const y = (this.world.systems.districts?.groundHeight(p.x, p.z) ?? 0) + 0.7;
        if (entity) {
          delete entity.attachedTo;
          Object.assign(entity.transform, { x: p.x, y, z: p.z });
        }
        this.body(held.objectId)?.setTranslation({ x: p.x, y, z: p.z }, true);
      }
      delete a.pickup;
    }
    if (a.projectile) this.positionProjectile(a, true);
    for (const projectile of a.barrageProjectiles ?? []) {
      a.projectile = projectile;
      this.positionProjectile(a, true);
    }
    delete a.projectile;
    delete a.barrageProjectiles;
  }
  update(): void {
    const player = this.world.entities.get(1)!;
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const flight = this.flights[i],
        p = flight.prop.body.translation(),
        v = flight.prop.body.linvel();
      const controller = this.world.physics.characterController;
      let contact = false;
      if (controller)
        for (let c = 0; c < controller.numComputedCollisions(); c++)
          if (controller.computedCollision(c)?.collider?.parent()?.handle === flight.prop.body.handle) contact = true;
      let struck: EntitySnapshot | undefined =
        contact || dHypot3(p.x - player.transform.x, p.y - player.transform.y, p.z - player.transform.z) < flight.prop.radius + 0.6
          ? player
          : undefined;
      // PO 2026-12-17: a thrown car or crate hurts anyone it strikes (civilians, soldiers, other infected), not only her.
      if (!struck)
        for (const e of this.struckBodies(p, flight.prop.radius + 0.6, { id: flight.sourceId }, { objectId: -1 })) {
          if (e.id === 1 || e.companion || e.escort?.child || storyProtected(this.world, e)) continue;
          if (dHypot3(p.x - e.transform.x, p.y - e.transform.y, p.z - e.transform.z) >= flight.prop.radius + 0.6) continue;
          struck = e;
          break;
        }
      if (struck) {
        const speed = dHypot3(v.x, v.y, v.z),
          damage = Math.min(80, flight.prop.mass * speed * speed * 0.005);
        const amount = this.world.systems.combat!.damage.apply({
          sourceId: flight.sourceId,
          targetId: struck.id,
          thrown: true,
          attackId: flight.attackId,
          actionId: 'infected.alpha.throw',
          origin: p,
          direction: { x: v.x / Math.max(0.01, speed), z: v.z / Math.max(0.01, speed) },
          base: damage,
          multiplier: 1,
          type: 'melee',
          knockback: 0,
          stagger: 0.8,
          knockdownTicks: 48,
        });
        this.world.events.emit({
          type: 'infected.attack',
          tick: this.world.tick,
          sourceId: flight.sourceId,
          targetId: struck.id,
          attackId: flight.attackId,
          special: 'prop-throw',
          amount,
        });
        this.flights.splice(i, 1);
      } else if (this.world.tick >= flight.expires) this.flights.splice(i, 1);
    }
  }
}
