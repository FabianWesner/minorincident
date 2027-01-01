// Adapted from Bruno Simon folio-2025 Objects.js (MIT): sleeping dynamic bodies, sync only while awake, reset when fallen.
import { overlapsRoad } from '../../content/districts/validate';
import * as RAPIER from '@dimforge/rapier3d-compat';
import { pushableProps } from '../../data/pushableProps';
import type { Placement } from '../../content/districts/types';
import type { DistrictWorld } from '../world/DistrictWorld';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { excludedPlacement } from '../district/placementExclusions';
import { rulesOf } from '../level/levelRules';
import { dSin, dCos, dHypot, dHypot3, dAtan2 } from '../../core/deterministicMath';
import { actor, actorRadius } from '../world/actorContact';
import { boxContact, type Contact } from '../world/SolidGeometry';
import { tolerance } from '../world/solidTypes';
import { maxContactStepM } from '../body/motion';
import { pushLoose, rammedTicks, ramLoose, type CourierPush } from './courierPush';

/** Plain pose mirror of a body: render sync and snapshots never touch WASM. Quaternion is x, y, z, w. */
export interface PropPose {
  p: [number, number, number];
  q: [number, number, number, number];
}
export interface PushProp {
  entityId: number;
  half: number[];
  center: number[];
  metadata: import('../../data/pushableProps').PhysicsAsset;
  orientedFootprint: boolean;
  braced: boolean;
  id: string;
  assetId: string;
  mass: number;
  radius: number;
  home: PropPose;
  pose: PropPose;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  awake: boolean;
  fixed: boolean;
  /** The tick at which the courier last ran into it. */
  knockedAt?: number;
}
export type PropSnapshot = { id: string; p: [number, number, number]; q: [number, number, number, number] }[];

/** Simultaneously simulated props; the farthest settle first beyond this (Bruno keeps most asleep). */
const MAX_AWAKE_PROPS = 12;
/** Running infected shove props up to this speed (m/s) along their approach. */
const SHOVE_SPEED = 1.6;
/** A stalled follower shoves only props at most knee high (0.6 m): crates, debris, not cabinets or carts. */
const shoveMaxHalfHeightM = 0.3;
/** Slide a light prop along (nx, nz) at the walking shove speed (no impulse when it already moves that fast that way). */
function shove(item: PushProp, nx: number, nz: number): void {
  const v = item.body.linvel(),
    along = v.x * nx + v.z * nz;
  if (along >= SHOVE_SPEED) return;
  const impulse = item.mass * (SHOVE_SPEED - along);
  item.body.applyImpulse({ x: nx * impulse, y: 0, z: nz * impulse }, true);
}
/** Horizontal reach of a placement's footprint from its centre (any yaw). */
const footprintRadius = (p: Placement): number =>
  dHypot((p.visualAabb.max[0] - p.visualAabb.min[0]) / 2, (p.visualAabb.max[2] - p.visualAabb.min[2]) / 2);
const yawPose = (p: Placement): PropPose => ({ p: [...p.position], q: [0, dSin(p.yaw / 2), 0, dCos(p.yaw / 2)] });

/** E26 authored movable props: pushable instanced props as deterministic Rapier bodies in the fixed-step
 * sim. The survivor pushes with class speed penalties; infected shove light/medium bodies on contact. */
export class PropSystem {
  private readonly contact: Contact = { depth: 0, nx: 0, nz: 0, inside: false };
  private rebuildingIds = new Map<string, number>();
  /** Fixture-only stress override; production keeps the established 12-body cap. */
  awakeBudget = MAX_AWAKE_PROPS;
  private burstUntil = 0;
  /** Resting furniture participates in AI navigation from assembly onward, sampled at 2 Hz. */
  readonly navWalls = new Map<number, import('../combat/HitQuery').CoverWall>();
  /** Cached garage-exit centre used by the displaced-prop safety reset (level/district anchors never move). */
  private clearExit?: { x: number; z: number } | null;
  private readonly momentumHits = new Map<string, number>();
  /** E27: a blast lets launched props fly (up to the spec 07 §8 low-tier cap of 60) instead of freezing mid-air at 12. */
  burst(untilTick: number): void {
    this.burstUntil = Math.max(this.burstUntil, untilTick);
  }
  readonly items: PushProp[] = [];
  private readonly nearby: number[] = [];
  constructor(private readonly world: SimWorld) {
    world.events.on('combat.hit', e => {
      if (e.type !== 'combat.hit') return;
      const item = this.items.find(i => i.entityId === e.targetId);
      if (item && this.world.entities.get(item.entityId)!.health.current <= 0) {
        item.body.setEnabled(false);
        item.awake = false;
        this.updateNavigation();
        this.world.spatial.delete(item.entityId);
        this.world.events.emit({ type: 'prop.broken', tick: world.tick, id: item.entityId, pieces: 0 });
      }
    });
  }
  /** (Re)create every pushable of the district set in its placement order; `saved` poses survive a tier rebuild/checkpoint. */
  install(districts: DistrictWorld, saved?: PropSnapshot, preserveDisplaced = false): void {
    this.clearNavigation();
    const previousItems = this.items.slice();
    const ids = new Map(this.items.map(i => [i.id, i.entityId]));
    this.items.length = 0;
    this.rebuildingIds = ids;
    const poses = new Map(saved?.map(s => [s.id, s]));
    for (const d of districts.districts)
      for (const placement of d.pushables) {
        const id = `${d.id}/${placement.id}`,
          savedPose = poses.get(id);
        // Level assembly rejects displaced furniture on roads. Checkpoint restore below keeps gameplay poses.
        if (savedPose && !preserveDisplaced) {
          const dx = savedPose.p[0] - d.origin[0] - placement.position[0],
            dz = savedPose.p[2] - d.origin[1] - placement.position[2];
          const box = {
            min: [...placement.visualAabb.min] as [number, number, number],
            max: [...placement.visualAabb.max] as [number, number, number],
          };
          for (const k of ['min', 'max'] as const) {
            box[k][0] += dx;
            box[k][2] += dz;
          }
          if (overlapsRoad(d.layout, box)) poses.delete(id);
          // Keep the existing road reset; crews also clear old belongings from the level's set pieces. The exclusion margin
          // counts the prop's own footprint: a centre 3 m off a route centreline can still reach into a turning truck's sweep.
          else if (
            rulesOf(districts.level).props.displacedExclusions.some(area =>
              excludedPlacement(
                { x: savedPose.p[0], z: savedPose.p[2] },
                area,
                area.marginM + footprintRadius(placement),
              ),
            )
          )
            continue;
        }
        this.spawn(placement, d.origin, poses.get(id), id);
      }
    for (const previous of previousItems)
      if (!this.items.some(p => p.id === previous.id)) {
        this.world.spatial.delete(previous.entityId);
        this.world.entities.delete(previous.entityId);
      }
    this.settle(poses);
    this.rebuildingIds.clear();
    this.clearExit = this.findClearExit(districts);
    for (const p of this.items) p.body.setEnabled((this.world.entities.get(p.entityId)?.health.current ?? 0) > 0);
    this.updateNavigation();
  }
  private findClearExit(districts: DistrictWorld): { x: number; z: number } | null {
    const anchor = rulesOf(districts.level).world.clearExitAnchor;
    if (!anchor) return null;
    const district = districts.districts[0],
      door = district.layout.anchors[anchor]?.position;
    return door ? { x: door[0] + district.origin[0], z: door[2] + district.origin[1] - 2 } : null;
  }
  /** Spawn one authored prop, also used by deterministic prop-yard fixtures. */
  spawn(placement: Placement, origin: [number, number] = [0, 0], restored?: PropSnapshot[number], id = placement.id): PushProp {
    const metadata = pushableProps[placement.assetId];
    if (!metadata) throw new Error(`Not movable: ${placement.assetId}`);
    const shape = metadata.boxes;
    const min = [Infinity, 0, Infinity],
      max = [-Infinity, -Infinity, -Infinity];
    for (const box of shape)
      for (let axis = 0; axis < 3; axis++) {
        if (axis !== 1) min[axis] = Math.min(min[axis], box.min[axis]);
        max[axis] = Math.max(max[axis], box.max[axis]);
      }
    const s = placement.scale,
      half = [0, 1, 2].map(i => ((max[i] - min[i]) * s[i]) / 2),
      center = [0, 1, 2].map(i => ((max[i] + min[i]) * s[i]) / 2);
    const home = yawPose(placement);
    home.p[0] += origin[0];
    home.p[2] += origin[1];
    const pose: PropPose = restored ? { p: [...restored.p], q: [...restored.q] } : { p: [...home.p], q: [...home.q] };
    const mass = metadata.mass;
    const body = this.world.physics.world!.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(...pose.p)
        .setRotation({ x: pose.q[0], y: pose.q[1], z: pose.q[2], w: pose.q[3] })
        .setLinearDamping(1.2)
        .setAngularDamping(2.5)
        .setSleeping(true),
    );
    const collider = this.world.physics.world!.createCollider(
      RAPIER.ColliderDesc.cuboid(half[0], half[1], half[2])
        .setTranslation(center[0], center[1], center[2])
        .setFriction(metadata.friction ?? 0.7)
        .setRestitution(metadata.restitution ?? 0.05)
        // Bottom-weighted, stiffer than a uniform box: props slide and only tip over when shoved hard.
        .setMassProperties(
          mass,
          {
            x: metadata.centerOfMass ? metadata.centerOfMass[0] * s[0] - center[0] : 0,
            y: metadata.centerOfMass ? metadata.centerOfMass[1] * s[1] - center[1] : -center[1] * 0.55,
            z: metadata.centerOfMass ? metadata.centerOfMass[2] * s[2] - center[2] : 0,
          },
          {
            x: ((mass * (half[1] ** 2 + half[2] ** 2)) / 3) * 2.6,
            y: (mass * (half[0] ** 2 + half[2] ** 2)) / 3,
            z: ((mass * (half[0] ** 2 + half[1] ** 2)) / 3) * 2.6,
          },
          { x: 0, y: 0, z: 0, w: 1 },
        ),
      body,
    );
    const hp = metadata.breakable?.hp ?? metadata.barricadeHP ?? 80;
    const entityId =
      this.rebuildingIds.get(id) ??
      this.world.entities.createAuxiliary(
        {
          kind: 'physics-prop',
          archetype: placement.assetId,
          faction: 'environment',
          transform: { x: pose.p[0], y: pose.p[1], z: pose.p[2], yaw: placement.yaw },
          health: { current: hp, max: hp },
          combat: {
            radius: Math.max(half[0], half[2]),
            armor: 0,
            shield: false,
            staggerUntil: 0,
            attacking: false,
            damageMultiplier: 1,
            statuses: [],
          },
        },
        `prop:${id}`,
      ).id;
    this.world.spatial.set(entityId, pose.p[0], pose.p[2]);
    if (placement.fixed) body.setBodyType(RAPIER.RigidBodyType.Fixed, false);
    const item = {
      entityId,
      half,
      center,
      metadata,
      orientedFootprint: !!placement.orientedFootprint,
      braced: false,
      id,
      assetId: placement.assetId,
      mass,
      radius: dHypot(half[0], half[2]),
      home,
      pose,
      body,
      collider,
      awake: false,
      fixed: !!placement.fixed,
    };
    this.items.push(item);
    return item;
  }
  settle(poses = new Map<string, PropSnapshot[number]>()): void {
    // One probe step finds authored placements that already cut into static geometry (a reel tucked into a
    // fence): those stay fixed instead of popping out when touched. Every prop then rests asleep at its pose.
    const world = this.world.physics.world!;
    world.step();
    for (const item of this.items) {
      let embedded = false;
      world.contactPairsWith(item.collider, other => {
        const parent = other.parent(); // level statics are parentless colliders
        if (embedded || (parent && !parent.isFixed())) return;
        world.contactPair(item.collider, other, manifold => {
          for (let k = 0; k < manifold.numContacts(); k++) if (manifold.contactDist(k) < -0.03) embedded = true;
        });
      });
      // Keep the settled contact pose (moving the body back would restart its ground contact and wake it).
      if (!poses.has(item.id)) {
        this.mirror(item);
        item.home = { p: [...item.pose.p], q: [...item.pose.q] };
      } else this.place(item, item.pose);
      item.body.sleep();
      if (embedded) {
        item.body.setBodyType(RAPIER.RigidBodyType.Fixed, false);
        item.fixed = true;
      }
    }
  }
  /** Before the physics step: infected on contact shove props away from their body (they ignore props on the nav grid). */
  prePhysics(): void {
    // A driven vehicle wakes and shoves authored non-building props only when
    // its oriented hull reaches them. Impulse carries vehicle mass and impact
    // speed, while Rapier and the existing awake cap own the response/cost.
    const activeId = this.world.systems.vehicles?.active;
    const car = activeId === null || activeId === undefined ? undefined : this.world.systems.vehicles?.cars.get(activeId);
    let navChanged = false;
    const pushing = this.world.systems.vehicles?.vehiclePolicy?.pushingProps?.(car) ?? false;
    if (car && (car.physics.speed > 0.35 || pushing))
      for (const item of this.items) {
        if (item.fixed || item.braced || !item.body.isEnabled() || this.world.entities.get(item.entityId)?.health.current === 0) continue;
        const gap = car.physics.hullDistance(item.pose.p[0], item.pose.p[2]);
        if (gap > item.radius + 0.18 || Math.abs(item.pose.p[1] - 0.6) > item.half[1] + 1.5) continue;
        const contact = car.physics.collider.contactCollider(item.collider, 0.12);
        if (!contact) continue;
        // A kinematic/scripted APC can advance across a sleeping prop faster
        // than Rapier's contact solver can depenetrate it. Keep its full footprint
        // outside the oriented chassis before the physics step.
        const pose = car.physics.transform,
          prop = item.body.translation(),
          dx = prop.x - pose.x,
          dz = prop.z - pose.z;
        const c = dCos(pose.yaw),
          s = dSin(pose.yaw),
          lx = dx * c - dz * s,
          lz = dx * s + dz * c;
        const hx = Math.abs(c) * item.half[0] + Math.abs(s) * item.half[2],
          hz = Math.abs(s) * item.half[0] + Math.abs(c) * item.half[2];
        const escapeX = car.physics.def.length / 2 + hx + 0.04 - Math.abs(lx),
          escapeZ = car.physics.def.width / 2 + hz + 0.04 - Math.abs(lz);
        if (escapeX > 0 && escapeZ > 0) {
          // Clear sideways so the faster APC cannot simply overtake the prop
          // and carry it through the passenger compartment on the next ticks.
          const z = Math.sign(lz || 1) * (car.physics.def.width / 2 + hz + 0.04);
          prop.x = pose.x + lx * c + z * s;
          prop.z = pose.z - lx * s + z * c;
          item.body.setTranslation(prop, true);
          this.mirror(item);
        }
        const velocity = car.physics.body.linvel();
        const propVelocity = item.body.linvel();
        const nx = contact.normal1.x,
          nz = contact.normal1.z;
        const closing = (velocity.x - propVelocity.x) * nx + (velocity.z - propVelocity.z) * nz;
        const enginePush = pushing ? 5 * Math.max(0, dCos(car.entity.transform.yaw) * nx - dSin(car.entity.transform.yaw) * nz) : 0;
        const speed = Math.min(car.physics.def.topSpeed, Math.max(closing, enginePush));
        if (speed <= 0.35) continue;
        item.body.setBodyType(RAPIER.RigidBodyType.Dynamic, false);
        const impact = Math.min(item.mass * Math.min(12, speed * 0.7), car.physics.def.mass * speed * 0.08);
        const pushX = nx * impact,
          pushZ = nz * impact;
        item.body.applyImpulse({ x: pushX, y: 0, z: pushZ }, true);
        navChanged = true;
      }
    if (navChanged) this.updateNavigation();
    // Most zoo props are far from the outbreak. Cull them before crossing into WASM for velocity/enabled reads.
    let minX = Infinity,
      minZ = Infinity,
      maxX = -Infinity,
      maxZ = -Infinity;
    for (const e of this.world.entities.iterate())
      if (e.infected && e.health.current > 0) {
        minX = Math.min(minX, e.transform.x);
        minZ = Math.min(minZ, e.transform.z);
        maxX = Math.max(maxX, e.transform.x);
        maxZ = Math.max(maxZ, e.transform.z);
      }
    if (minX === Infinity) return;
    for (const item of this.items) {
      const [x, , z] = item.pose.p,
        reach = item.radius + 0.4;
      if (x + reach < minX || x - reach > maxX || z + reach < minZ || z - reach > maxZ) continue;
      if (item.fixed || item.braced || !item.body.isEnabled()) continue;
      if (item.metadata.class === 'heavy') continue;
      const velocity = item.body.linvel();
      if (dHypot3(velocity.x, velocity.y, velocity.z) > 4) continue;
      this.world.spatial.query({ x, z, r: item.radius + 0.4 }, this.nearby);
      for (const id of this.nearby) {
        const entity = id === 1 ? undefined : this.world.entities.get(id);
        if (!entity?.infected || entity.health.current <= 0) continue;
        const dx = x - entity.transform.x,
          dz = z - entity.transform.z,
          distance = dHypot(dx, dz);
        if (distance < 1e-4 || distance > item.radius + 0.4) continue;
        shove(item, dx / distance, dz / distance);
      }
    }
  }
  /** A loose prop (not heavy, fixed or braced) knocked or thrown more than 1 m from its placement: a body walking into it
   * slides it ahead, so route planners (the courier's walker, separated followers) may route through it. */
  looseDisplaced(item: PushProp): boolean {
    return (
      !item.fixed &&
      !item.braced &&
      item.metadata.class !== 'heavy' &&
      dHypot(item.pose.p[0] - item.home.p[0], item.pose.p[2] - item.home.p[2]) > 1
    );
  }
  /** g-l8-campaign: a stalled walker shoves the low loose props (`looseDisplaced`, at most knee high) within reach ahead of
   * it (`toward`), as a walking infected does every tick. True when it shoved one. */
  shoveAhead(e: EntitySnapshot, toward: { x: number; z: number }, reachM: number): boolean {
    const t = e.transform,
      hx = toward.x - t.x,
      hz = toward.z - t.z;
    let shoved = false;
    for (const item of this.items) {
      if (!item.body.isEnabled() || item.half[1] > shoveMaxHalfHeightM || !this.looseDisplaced(item)) continue;
      const dx = item.pose.p[0] - t.x,
        dz = item.pose.p[2] - t.z,
        distance = dHypot(dx, dz);
      if (distance < 1e-4 || distance > item.radius + reachM || dx * hx + dz * hz <= 0) continue;
      item.body.setBodyType(RAPIER.RigidBodyType.Dynamic, false);
      shove(item, dx / distance, dz / distance);
      shoved = true;
    }
    return shoved;
  }
  /** A scripted vehicle held by a loose prop slides it aside along (nx, nz) at the walking shove speed, as a body walking
   *  into it would. Heavy, fixed and braced props stay put (they keep holding the vehicle). True when it shoved. */
  shoveAside(entityId: number, nx: number, nz: number): boolean {
    const item = this.items.find(i => i.entityId === entityId);
    if (!item || item.fixed || item.braced || !item.body.isEnabled() || item.metadata.class === 'heavy') return false;
    item.body.setBodyType(RAPIER.RigidBodyType.Dynamic, false);
    shove(item, nx, nz);
    return true;
  }
  /** Resolve any post-step overlap with the tall armored hull before rendering. */
  clearArmoredHull(): void {
    this.world.systems.vehicles?.vehiclePolicy?.afterProps?.();
  }
  /** Mirror awake poses, recover props that fall through ground, and settle the farthest beyond the awake cap. */
  postPhysics(): void {
    const player = this.world.entities.get(1)?.transform;
    let awake = 0;
    for (const item of this.items) {
      this.clearGarageExit(item);
      if (item.fixed || item.braced || !item.body.isEnabled() || item.body.isSleeping() || item.body.isFixed()) {
        item.awake = false;
        continue;
      }
      item.awake = true;
      awake++;
      const t = item.body.translation();
      if (t.y < -5) {
        if (item.metadata.reset === 'remove') {
          item.body.setEnabled(false);
          item.awake = false;
          this.world.entities.get(item.entityId)!.health.current = 0;
          this.world.spatial.delete(item.entityId);
          awake--;
          continue;
        }
        if (item.metadata.reset === 'spawn') {
          this.place(item, item.home);
          awake--;
          continue;
        }
        const r = item.body.rotation(),
          ground = this.world.systems.districts?.groundHeight(t.x, t.z) ?? 0;
        // A physics escape retains the knocked prop's location, orientation and identity.
        this.place(item, { p: [t.x, ground + dHypot3(item.half[0], item.half[1], item.half[2]) * 2, t.z], q: [r.x, r.y, r.z, r.w] });
        item.body.wakeUp();
        item.awake = true;
        continue;
      }
      this.mirror(item);
      this.momentum(item);
      this.moveAside(item);
    }
    if (this.world.tick % 30 === 0) this.updateNavigation();
    const budget = this.world.tick < this.burstUntil ? Math.max(this.awakeBudget, 60) : this.awakeBudget;
    if (awake <= budget || !player) return;
    const ranked = this.items
      .filter(i => i.awake)
      .map(i => ({ i, d: (i.pose.p[0] - player.x) ** 2 + (i.pose.p[2] - player.z) ** 2 }))
      .sort((a, b) => b.d - a.d || (a.i.id < b.i.id ? -1 : 1));
    for (let n = 0; n < awake - budget; n++) {
      const item = ranked[n].i;
      item.body.setLinvel({ x: 0, y: 0, z: 0 }, false);
      item.body.setAngvel({ x: 0, y: 0, z: 0 }, false);
      item.body.sleep();
      item.awake = false;
    }
    // Forced rest is a static obstacle now, before the next crowd movement tick.
    this.updateNavigation();
  }
  /** Launch a kickable prop along the attack aim; speed is independent of mass. */
  kick(entityId: number, aim: { x: number; z: number }): boolean {
    const item = this.items.find(p => p.entityId === entityId);
    if (!item || item.fixed || item.braced || !item.metadata.kickable || !item.body.isEnabled()) return false;
    const length = dHypot(aim.x, aim.z);
    if (!length) return false;
    item.body.setBodyType(RAPIER.RigidBodyType.Dynamic, false);
    item.body.setLinvel({ x: (aim.x / length) * 6, y: 2, z: (aim.z / length) * 6 }, true);
    return true;
  }
  private momentum(item: PushProp): void {
    const v = item.body.linvel(),
      speed = dHypot3(v.x, v.y, v.z);
    if (speed <= 4 || !this.world.systems.combat) return;
    for (const target of this.world.systems.infected?.active ?? []) {
      if (target.health.current <= 0 || Math.abs(target.transform.y - item.pose.p[1] - item.half[1]) > item.half[1] + 0.7) continue;
      if (dHypot(target.transform.x - item.pose.p[0], target.transform.z - item.pose.p[2]) > item.radius + target.combat!.radius) continue;
      const key = `${item.entityId}/${target.id}`;
      if ((this.momentumHits.get(key) ?? -60) + 60 > this.world.tick) continue;
      this.momentumHits.set(key, this.world.tick);
      this.world.systems.combat.damage.apply({
        sourceId: item.entityId,
        targetId: target.id,
        attackId: this.world.tick,
        actionId: 'prop.momentum',
        origin: { x: item.pose.p[0], z: item.pose.p[2] },
        direction: { x: v.x / speed, z: v.z / speed },
        base: Math.min(80, item.mass * speed * speed * 0.005),
        multiplier: 1,
        type: 'prop',
        knockback: 1.2,
        stagger: 1.2,
        knockdown: true,
      });
    }
  }
  /** A car flung by a blast shoves whoever it reaches out of its way, step by step. It blocks only once it rests: without
   * this people stood inside it for half a second and then leapt out by up to a metre. The courier has her own contact.
   * A crate that somebody pushes along (`shoveAhead`) shoves the healthy only: the infected wade through what is light. */
  private moveAside(item: PushProp): void {
    const box = propFootprint(item),
      hull = { ...box, ...box.navFootprint },
      nav = this.world.systems.infected?.nav;
    if (!nav) return;
    this.world.spatial.query({ x: box.x, z: box.z, r: item.radius + 1 }, this.nearby);
    for (const id of this.nearby) {
      const e = id === 1 ? undefined : this.world.entities.get(id);
      if (!e || (item.metadata.class !== 'heavy' && !e.civilian) || !actor(e, this.world) || e.health.current <= 0 || box.y - box.halfY > e.transform.y + 0.65) continue;
      const { depth, nx, nz } = boxContact(hull, e.transform.x, e.transform.z, actorRadius(e), this.contact);
      if (depth <= tolerance) continue;
      // With somebody right behind him he slips past sideways, on the side he already stands to.
      const behind = this.world.solids.rejectedBy(e.id)?.transform,
        side = behind && (e.transform.z - behind.z) * nx - (e.transform.x - behind.x) * nz >= 0 ? 1 : -1;
      const step = behind ? side * maxContactStepM : Math.min(depth, maxContactStepM);
      this.world.solids.wrote(e, 'prop.move-aside');
      nav.move(e.transform, (behind ? -nz : nx) * step, (behind ? nx : nz) * step, actorRadius(e));
      this.world.spatial.set(e.id, e.transform.x, e.transform.z);
    }
  }
  private clearNavigation(): void {
    for (const [id, wall] of this.navWalls)
      this.world.events.emit({ type: 'world.blocker.changed', tick: this.world.tick, id, wall, blocked: false });
    this.navWalls.clear();
  }
  updateNavigation(): void {
    for (const p of this.items) {
      // Movable furniture has no static collider in the nav bake. Its home pose
      // must block crowds too; moving/broken props relinquish the blocker.
      // A prop an Alpha holds overhead (attachedTo) is off the ground: its footprint would block the carrier's own cell.
      const held = this.world.entities.get(p.entityId)?.attachedTo !== undefined;
      const blocked = !held && !p.braced && p.body.isEnabled() && dHypot(p.body.linvel().x, p.body.linvel().z) < 0.5;
      const previous = this.navWalls.get(p.entityId);
      const wall = propFootprint(p);
      if (
        blocked &&
        (!previous ||
          Math.abs(previous.x - wall.x) +
            Math.abs(previous.z - wall.z) +
            Math.abs(previous.halfX - wall.halfX) +
            Math.abs(previous.halfZ - wall.halfZ) >
            0.05 ||
          Math.abs((previous.navFootprint?.yaw ?? 0) - (wall.navFootprint?.yaw ?? 0)) > 0.01)
      ) {
        this.navWalls.set(p.entityId, wall);
        this.world.events.emit({ type: 'world.blocker.changed', tick: this.world.tick, id: p.entityId, wall, blocked: true });
      } else if (!blocked && previous) {
        this.navWalls.delete(p.entityId);
        this.world.events.emit({ type: 'world.blocker.changed', tick: this.world.tick, id: p.entityId, wall: previous, blocked: false });
      }
    }
  }
  /** Upgrade seam; false by default. Heavy props retain collision until unlocked. */
  shoulderPush = false;
  /** What she leans on with both hands in this tick. */
  pushed: CourierPush | undefined;
  /** Whether a bicycle has just thrown this aside: the frame goes on through what is already on its way. */
  rammed(collider: RAPIER.Collider): boolean {
    const item = this.items.find(i => i.collider.handle === collider.handle),
      since = this.world.tick - (item?.knockedAt ?? -rammedTicks);
    return since >= 0 && since < rammedTicks;
  }
  /** A ridden bicycle throws everything aside that is not heavy. What is left of its speed. */
  private ram(at: EntitySnapshot['transform'], heading: number, speed: number): number {
    const ahead = Math.sign(speed);
    let kept = 1;
    if (ahead)
      for (const item of this.items)
        if (
          !item.fixed &&
          !item.braced &&
          item.metadata.class !== 'heavy' &&
          item.body.isEnabled() &&
          dHypot(item.pose.p[0] - at.x, item.pose.p[2] - at.z) < item.radius + 1.6
        )
          kept = Math.min(
            kept,
            ramLoose(at, item, ahead * dCos(heading), ahead * dSin(heading), Math.abs(speed), this.world.tick, this.contact) ?? 1,
          );
    return kept;
  }
  /** Called before player intent so the existing locomotion controller applies the push penalty. */
  pushSpeed(input: import('../../core/InputFrame').InputFrame): number {
    const p = this.world.entities.get(1)!;
    const length = dHypot(input.move.x, input.move.z),
      before = this.pushed;
    this.pushed = undefined;
    const bike = this.world.systems.vehicles?.bicycle.entity?.bicycle;
    if (bike?.mounted) return this.ram(p.transform, bike.heading, bike.speed);
    if (!length || this.world.systems.vehicles?.active != null || p.riding !== undefined) return 1;
    const nx = input.move.x / length,
      nz = input.move.z / length;
    let scale = 1;
    for (const item of this.items) {
      if (item.fixed || item.braced || !item.body.isEnabled()) continue;
      const dx = item.pose.p[0] - p.transform.x,
        dz = item.pose.p[2] - p.transform.z;
      if (dx * nx + dz * nz <= 0 || dHypot(dx, dz) > item.radius + 0.55) continue;
      if (item.metadata.class === 'heavy') {
        if (!this.shoulderPush || !item.metadata.pushable) {
          item.body.setBodyType(RAPIER.RigidBodyType.Fixed, false);
          continue;
        }
        item.body.setBodyType(RAPIER.RigidBodyType.Dynamic, false);
        scale = Math.min(scale, 0.25);
      } else {
        const push = pushLoose(p, item, nx, nz, this.world.tick, this.contact);
        if (!push || push.scale > scale) continue;
        scale = push.scale;
        // Hands go on what she really has to push.
        if (scale < 1 && !item.metadata.kickable)
          this.pushed = { item, nx: push.nx, nz: push.nz, since: before?.item === item ? before.since : this.world.tick, tick: this.world.tick };
        continue;
      }
      const v = item.body.linvel(),
        speed = 4.5 * scale;
      const impulse = item.mass * Math.max(0, speed - v.x * nx - v.z * nz);
      item.body.applyImpulse({ x: nx * impulse, y: 0, z: nz * impulse }, true);
    }
    return scale;
  }
  /** Brace pins bodies without spending the awake budget; break releases them inward. */
  brace(item: PushProp, on: boolean, inward = { x: 0, z: 1 }): void {
    item.braced = on;
    item.body.setBodyType(on ? RAPIER.RigidBodyType.KinematicPositionBased : RAPIER.RigidBodyType.Dynamic, false);
    if (on) {
      item.body.sleep();
      item.awake = false;
    } else {
      item.body.applyImpulse({ x: inward.x * item.mass * 2, y: item.mass * 3.5, z: inward.z * item.mass * 2 }, true);
      item.awake = true;
    }
    // The slot owns collision while braced; breaking must reopen navigation in this tick.
    this.updateNavigation();
  }
  mirror(item: PushProp): void {
    const t = item.body.translation(),
      r = item.body.rotation();
    item.pose.p[0] = t.x;
    item.pose.p[1] = t.y;
    item.pose.p[2] = t.z;
    const entity = this.world.entities.get(item.entityId);
    if (entity) {
      entity.transform.x = t.x;
      entity.transform.y = t.y;
      entity.transform.z = t.z;
      this.world.spatial.set(entity.id, t.x, t.z);
    }
    item.pose.q[0] = r.x;
    item.pose.q[1] = r.y;
    item.pose.q[2] = r.z;
    item.pose.q[3] = r.w;
  }
  place(item: PushProp, pose: PropPose): void {
    item.pose = { p: [...pose.p], q: [...pose.q] };
    item.body.setTranslation({ x: pose.p[0], y: pose.p[1], z: pose.p[2] }, false);
    item.body.setRotation({ x: pose.q[0], y: pose.q[1], z: pose.q[2], w: pose.q[3] }, false);
    item.body.setLinvel({ x: 0, y: 0, z: 0 }, false);
    item.body.setAngvel({ x: 0, y: 0, z: 0 }, false);
    item.body.sleep();
    item.awake = false;
    this.clearGarageExit(item);
    this.mirror(item);
  }
  /** PO #3/#5: furniture may tumble beside the garage, but the required fence opening stays clear.
   * Check the rotated physics footprint, including saved poses, before publishing collision/navigation.
   * The authored home is outside this strip; returning a displaced prop there also repairs old checkpoints. */
  private clearGarageExit(item: PushProp): void {
    let exit = this.clearExit;
    if (exit === undefined) {
      const districts = this.world.systems.districts;
      exit = districts ? this.findClearExit(districts) : null;
      if (districts) this.clearExit = exit;
    }
    if (!exit) return;
    // Cheap cached-pose gate avoids touching WASM for sleeping props far from the exit.
    const [px, , pz] = item.pose.p;
    if (Math.abs(px - exit.x) > item.radius + 3 || Math.abs(pz - exit.z) > item.radius + 3) return;
    const x = exit.x,
      z = exit.z;
    const at = item.body.translation();
    if (Math.abs(at.x - x) > item.radius + 2 || Math.abs(at.z - z) > item.radius + 3) return;
    const box = propFootprint(item);
    if (Math.abs(box.x - x) >= box.halfX + 0.8 || Math.abs(box.z - z) >= box.halfZ + 1.7) return;
    const home = item.home;
    item.body.setTranslation({ x: home.p[0], y: home.p[1], z: home.p[2] }, false);
    item.body.setRotation({ x: home.q[0], y: home.q[1], z: home.q[2], w: home.q[3] }, false);
    item.body.setLinvel({ x: 0, y: 0, z: 0 }, false);
    item.body.setAngvel({ x: 0, y: 0, z: 0 }, false);
    item.body.sleep();
    item.awake = false;
    this.mirror(item);
    this.updateNavigation();
  }
  /** Displaced props only (home poses are implied by the layout), in placement order. */
  snapshot(): PropSnapshot {
    const moved = (a: PropPose, b: PropPose) =>
      a.p.some((v, i) => Math.abs(v - b.p[i]) > 1e-4) || a.q.some((v, i) => Math.abs(v - b.q[i]) > 1e-4);
    return this.items.filter(i => moved(i.pose, i.home)).map(i => ({ id: i.id, p: [...i.pose.p], q: [...i.pose.q] }));
  }
  /** Chunk ownership uses the same pose snapshot as checkpoints; native bodies are released while inactive. */
  chunkState(entityId: number): (PropSnapshot[number] & { fixed: boolean; braced: boolean }) | undefined {
    const item = this.items.find(p => p.entityId === entityId);
    return item ? { id: item.id, p: [...item.pose.p], q: [...item.pose.q], fixed: item.fixed, braced: item.braced } : undefined;
  }
  unloadChunk(entityId: number): void {
    const index = this.items.findIndex(p => p.entityId === entityId);
    if (index < 0) return;
    const [item] = this.items.splice(index, 1),
      wall = this.navWalls.get(entityId);
    if (wall) {
      this.navWalls.delete(entityId);
      this.world.events.emit({ type: 'world.blocker.changed', tick: this.world.tick, id: entityId, wall, blocked: false });
    }
    this.world.physics.world!.removeRigidBody(item.body);
  }
  loadChunk(entityId: number, saved: NonNullable<ReturnType<PropSystem['chunkState']>>): void {
    const entity = this.world.entities.get(entityId);
    for (const d of this.world.systems.districts!.districts) {
      const placement = d.pushables.find(p => `${d.id}/${p.id}` === saved.id && p.assetId === entity?.archetype);
      if (!placement) continue;
      this.rebuildingIds.set(saved.id, entityId);
      const item = this.spawn(placement, d.origin, saved, saved.id);
      this.rebuildingIds.delete(saved.id);
      item.fixed = saved.fixed;
      item.braced = saved.braced;
      if (item.fixed || item.braced) item.body.setBodyType(RAPIER.RigidBodyType.Fixed, false);
      item.body.setEnabled(!item.braced && (this.world.entities.get(entityId)?.health.current ?? 0) > 0);
      this.updateNavigation();
      return;
    }
    // Regenerated route dressing changed placement IDs. Preserve a
    // streamed prop from an older campaign save at its saved pose and with
    // its entity identity, rather than failing the whole checkpoint load.
    if (entity && pushableProps[entity.archetype]) {
      const p = saved.p,
        placement: Placement = {
          id: saved.id,
          assetId: entity.archetype,
          position: [...p],
          yaw: 0,
          scale: [1, 1, 1],
          minTier: 0,
          maxTier: 6,
          allowRoad: false,
          lightGroup: '',
          visualAabb: { min: [...p], max: [...p] },
        };
      this.rebuildingIds.set(saved.id, entityId);
      const item = this.spawn(placement, [0, 0], saved, saved.id);
      this.rebuildingIds.delete(saved.id);
      item.fixed = saved.fixed;
      item.braced = saved.braced;
      if (item.fixed || item.braced) item.body.setBodyType(RAPIER.RigidBodyType.Fixed, false);
      item.body.setEnabled(!item.braced && entity.health.current > 0);
      this.updateNavigation();
      return;
    }
    throw new Error(`Missing streamed prop placement: ${saved.id}`);
  }
  /** Checkpoint seam: every prop returns to its saved (or home) pose, asleep. */
  restore(saved: unknown): void {
    // Every prop wall is withdrawn and re-announced (L8: ~1,000 walls): one exact grid batch, identical to the plain calls.
    const apply = () => {
      this.clearNavigation();
      const poses = new Map((saved as PropSnapshot | undefined)?.map(s => [s.id, s]));
      for (const item of this.items) {
        item.body.setEnabled((this.world.entities.get(item.entityId)?.health.current ?? 0) > 0);
        if (!item.fixed) this.place(item, poses.get(item.id) ?? item.home);
      }
      this.updateNavigation();
    };
    const grids = this.world.systems.infected?.grids;
    if (grids) grids.batchBlockers(apply);
    else apply();
  }
}

/** World AABB of the actual E26 cuboid, including its local centre and tipped poses. */
export function propFootprint(p: PushProp): import('../combat/HitQuery').CoverWall {
  const t = p.body.translation(),
    q = p.body.rotation(),
    [hx, hy, hz] = p.half,
    [cx, cy, cz] = p.center;
  const xx = 1 - 2 * (q.y * q.y + q.z * q.z),
    xy = 2 * (q.x * q.y - q.z * q.w),
    xz = 2 * (q.x * q.z + q.y * q.w);
  const yx = 2 * (q.x * q.y + q.z * q.w),
    yy = 1 - 2 * (q.x * q.x + q.z * q.z),
    yz = 2 * (q.y * q.z - q.x * q.w);
  const zx = 2 * (q.x * q.z - q.y * q.w),
    zy = 2 * (q.y * q.z + q.x * q.w),
    zz = 1 - 2 * (q.x * q.x + q.y * q.y);
  const wall: import('../combat/HitQuery').CoverWall = {
    x: t.x + xx * cx + xy * cy + xz * cz,
    y: t.y + yx * cx + yy * cy + yz * cz,
    z: t.z + zx * cx + zy * cy + zz * cz,
    entityId: p.entityId,
    halfX: Math.abs(xx) * hx + Math.abs(xy) * hy + Math.abs(xz) * hz,
    halfY: Math.abs(yx) * hx + Math.abs(yy) * hy + Math.abs(yz) * hz,
    halfZ: Math.abs(zx) * hx + Math.abs(zy) * hy + Math.abs(zz) * hz,
  };
  // Preserve reviewed narrow passages around angled parked cars. Their old
  // static OBB must follow the body now that vehicle impacts can move it.
  if (p.orientedFootprint && Math.abs(q.x) + Math.abs(q.z) < 0.05)
    wall.navFootprint = { x: wall.x, z: wall.z, halfX: hx, halfZ: hz, yaw: dAtan2(xz, xx) };
  return wall;
}
