import * as RAPIER from '@dimforge/rapier3d-compat';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { PropMaterial } from '../../data/audioEvents';
import { dSin, dCos, dHypot, dAtan2, dHypot3 } from '../../core/deterministicMath';
const lightObstacles = [
  'fence',
  'crate',
  'cone',
  'barricade',
  'trash-can',
  'mailbox',
  'bench',
  'sign',
  'cart',
  'recycling-bin',
  'pallet',
] as const;
const heavyObstacles = ['jersey-barrier', 'wall', 'truck'] as const;
/** Heavy obstacles a vehicle still rams through at speed, like light ones. */
const rammableObstacles: readonly string[] = ['jersey-barrier'];
type ObstacleKind = (typeof lightObstacles)[number] | (typeof heavyObstacles)[number];
/** What a rammed prop sounds like (prop.impact cues). */
const material: Record<string, PropMaterial> = {
  fence: 'wood',
  crate: 'wood',
  barricade: 'wood',
  bench: 'wood',
  pallet: 'wood',
  cone: 'rubber',
  'trash-can': 'metal',
  mailbox: 'metal',
  sign: 'metal',
  cart: 'metal',
  'recycling-bin': 'plastic',
};
/**
 * l9-fun-drive (PO 2026-12-16: "run over all the objects standing around there, so that they go flying and crash loudly"): a light prop
 * rammed at speed is thrown forward and up with the hull's momentum and tumbles end over end; heavy ones only slide (mass 55).
 * l9-impact-feel (PO 2026-12-17: "the things should just go flying"): thrown straight ahead a prop stayed under the nose, below the cab
 * view; it is now thrown ahead faster than the hull (`carry` 1.4: a light body bounces off a 15 t hull faster than the hull) and kicks off sideways
 * (`sideMs` x speed, away from the centre line), so it visibly flies clear of the bonnet.
 */
const fling = { carry: 1.4, capMs: 26, liftMs: 3.2, liftPerMs: 0.35, maxLiftMs: 8, spin: 0.6, damping: 0.5, sideMs: 0.15 } as const;
interface Obstacle {
  entity: EntitySnapshot;
  collider: RAPIER.Collider;
  body?: RAPIER.RigidBody;
  hitIds?: Set<number>;
  halfX: number;
  halfZ: number;
  light: boolean;
  /** Rammed at speed although heavy (rammableObstacles). */
  rammable: boolean;
  broken: boolean;
  /** Thrown by a Thrower, no contact until it lands. */ airborne?: boolean;
}
/** Light obstacles have a fixed 24-body debris pool; heavy blockers remain Rapier geometry. */
export class Obstacles {
  readonly items: Obstacle[] = [];
  readonly debris: { body: RAPIER.RigidBody; expires: number }[] = [];
  private nextDebris = 0;
  constructor(private readonly world: SimWorld) {}
  private bind(entity: EntitySnapshot, kind: ObstacleKind): void {
    const light = (lightObstacles as readonly string[]).includes(kind),
      halfX = kind === 'truck' ? 3 : kind === 'jersey-barrier' ? 1.5 : kind === 'wall' ? 0.3 : 0.35,
      halfZ = kind === 'wall' ? 4 : kind === 'truck' || kind === 'fence' || kind === 'barricade' ? 1.2 : kind === 'bench' ? 0.9 : 0.35;
    const collider = this.world.physics.world!.createCollider(
      RAPIER.ColliderDesc.cuboid(halfX, 0.5, halfZ).setTranslation(entity.transform.x, 0.5, entity.transform.z),
    );
    const broken = entity.health.current <= 0;
    collider.setEnabled(!broken);
    this.items.push({ entity, collider, halfX, halfZ, light, rammable: rammableObstacles.includes(kind), broken });
  }
  spawn(kind: ObstacleKind, pos: { x: number; z: number }): number {
    if (![...lightObstacles, ...heavyObstacles].includes(kind) || ![pos.x, pos.z].every(Number.isFinite))
      throw new RangeError('Invalid vehicle obstacle');
    const entity = this.world.entities.create({
      kind: 'obstacle',
      archetype: `obstacle.${kind}`,
      transform: { ...pos, y: 0.5, yaw: 0 },
      health: { current: 1, max: 1 },
      faction: 'neutral',
    });
    this.bind(entity, kind);
    const { halfX, halfZ } = this.items[this.items.length - 1];
    this.world.events.emit({
      type: 'world.blocker.changed',
      tick: this.world.tick,
      id: entity.id,
      blocked: true,
      wall: { ...pos, y: 0.5, halfX, halfY: 0.5, halfZ },
    });
    return entity.id;
  }
  break(item: Obstacle, velocity: RAPIER.Vector, tick: number): void {
    this.world.events.emit({
      type: 'world.blocker.changed',
      tick,
      id: item.entity.id,
      blocked: false,
      wall: { ...item.entity.transform, halfX: item.halfX, halfY: 0.5, halfZ: item.halfZ },
    });
    item.broken = true;
    item.entity.health.current = 0;
    item.collider.setEnabled(false);
    for (let i = 0; i < 3; i++) {
      let debris = this.debris[this.nextDebris];
      if (!debris) {
        const body = this.world.physics.world!.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true));
        this.world.physics.world!.createCollider(RAPIER.ColliderDesc.cuboid(0.12, 0.12, 0.12).setMass(2), body);
        debris = { body, expires: 0 };
        this.debris.push(debris);
      }
      const p = item.entity.transform;
      debris.body.setEnabled(true);
      debris.body.setTranslation({ x: p.x, y: 0.6 + i * 0.15, z: p.z + (i - 1) * 0.2 }, true);
      debris.body.setLinvel({ x: velocity.x * 0.5, y: 2 + i, z: velocity.z * 0.5 + i - 1 }, true);
      debris.body.setAngvel({ x: i + 1, y: 2, z: -1 }, true);
      debris.expires = tick + 300;
      this.nextDebris = (this.nextDebris + 1) % 24;
    }
    this.world.events.emit({ type: 'vehicle.obstacle-broken', tick, targetId: item.entity.id });
  }
  /** Retain map-authored destructibles instead of destroying their entity on a vehicle impact. */
  ramDestructible(
    entity: EntitySnapshot,
    halfX: number,
    halfZ: number,
    velocity: RAPIER.Vector,
    tick: number,
    restoring = false,
    from?: { x: number; z: number },
  ): Obstacle {
    this.world.systems.interactables!.unblock(entity.id);
    entity.destructible!.rammed = { halfX, halfZ };
    const collider = this.world.physics.world!.createCollider(
      RAPIER.ColliderDesc.cuboid(halfX, 0.5, halfZ).setTranslation(entity.transform.x, 0.5, entity.transform.z),
    );
    const item: Obstacle = { entity, collider, halfX, halfZ, light: true, rammable: false, broken: false };
    this.items.push(item);
    this.ram(item, velocity, tick, from);
    if (restoring) {
      item.body!.setTranslation(entity.transform, true);
      item.body!.setLinvel({ x: 0, y: 0, z: 0 }, true);
      item.body!.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    return item;
  }
  /** Vehicle impacts throw a prop clear but keep its identity, model and collider for the rest of the level. */
  ram(item: Obstacle, velocity: RAPIER.Vector, tick: number, from?: { x: number; z: number }): void {
    if (item.broken) return;
    item.hitIds = new Set();
    const p = item.entity.transform;
    this.world.events.emit({
      type: 'world.blocker.changed',
      tick,
      id: item.entity.id,
      blocked: false,
      wall: { ...p, halfX: item.halfX, halfY: 0.5, halfZ: item.halfZ },
    });
    if (item.body) {
      item.body.setLinvel({ x: velocity.x * 0.65, y: 2.2, z: velocity.z * 0.65 }, true);
      item.airborne = true;
      return;
    }
    this.world.physics.world!.removeCollider(item.collider, false);
    const world = this.world.physics.world!,
      body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setCcdEnabled(true)
          .setTranslation(p.x, 0.5, p.z)
          .setRotation({ x: 0, y: dSin(p.yaw / 2), z: 0, w: dCos(p.yaw / 2) })
          // A flung light prop settles after its tumble instead of sliding on for seconds.
          .setLinearDamping(item.light ? fling.damping : 0)
          .setAngularDamping(item.light ? fling.damping * 2 : 0),
      );
    const mass = item.light ? 8 : 55;
    const collider = world.createCollider(RAPIER.ColliderDesc.cuboid(item.halfX, 0.5, item.halfZ).setMass(mass), body);
    if (item.light) {
      const speed = dHypot(velocity.x, velocity.z),
        clamp = (v: number) => Math.max(-fling.capMs, Math.min(fling.capMs, v * fling.carry));
      // Sideways, away from the hull's centre line (left/right of the heading); a prop dead ahead goes by its id's parity.
      let sx = 0,
        sz = 0;
      if (from && speed > 0.5) {
        const nx = -velocity.z / speed,
          nz = velocity.x / speed,
          side = (p.x - from.x) * nx + (p.z - from.z) * nz,
          sign = Math.abs(side) > 0.05 ? Math.sign(side) : item.entity.id % 2 ? 1 : -1;
        sx = nx * sign * speed * fling.sideMs;
        sz = nz * sign * speed * fling.sideMs;
      }
      body.setLinvel(
        { x: clamp(velocity.x) + sx, y: Math.min(fling.maxLiftMs, fling.liftMs + speed * fling.liftPerMs), z: clamp(velocity.z) + sz },
        true,
      );
      body.setAngvel({ x: velocity.z * fling.spin, y: speed * 0.3, z: -velocity.x * fling.spin }, true);
      this.world.events.emit({
        type: 'prop.impact',
        tick,
        sourceId: item.entity.id,
        position: { x: p.x, y: 0.5, z: p.z },
        material:
          material[item.entity.archetype.replace(/^obstacle\./, '')] ?? (item.entity.destructible?.kind === 'fence' ? 'wood' : 'metal'),
        impulse: 20 + speed * 2,
      });
    } else {
      body.setLinvel(
        { x: Math.max(-12, Math.min(12, velocity.x * 0.65)), y: 2.2, z: Math.max(-12, Math.min(12, velocity.z * 0.65)) },
        true,
      );
      body.setAngvel({ x: velocity.z * 0.08, y: velocity.x * 0.04, z: -velocity.x * 0.08 }, true);
    }
    item.body = body;
    item.collider = collider;
    item.airborne = true;
  }
  /** A thrown obstacle has no collider or contact until it lands. */
  launch(id: number, airborne: boolean): void {
    const item = this.items.find(o => o.entity.id === id);
    if (!item || item.broken) return;
    item.airborne = airborne || undefined;
    item.collider.setEnabled(!airborne);
    if (!airborne) item.collider.setTranslation({ x: item.entity.transform.x, y: 0.5, z: item.entity.transform.z });
  }
  /** A thrown obstacle that lands on a hull bursts into debris, whatever its weight. */
  smash(id: number, velocity: RAPIER.Vector, tick: number): void {
    const item = this.items.find(o => o.entity.id === id);
    if (item && !item.broken) this.break(item, velocity, tick);
  }
  update(tick: number): void {
    for (const item of this.items) {
      const body = item.body;
      if (!body?.isValid() || !body.isEnabled()) continue;
      const p = body.translation(),
        r = body.rotation();
      const velocity = body.linvel(),
        speed = dHypot(velocity.x, velocity.z);
      if (speed >= 2)
        for (const target of this.world.entities.iterate()) {
          if (
            item.hitIds?.has(target.id) ||
            target.kind !== 'infected' ||
            target.health.current <= 0 ||
            Math.abs(target.transform.x - p.x) > item.halfX + 0.5 ||
            Math.abs(target.transform.z - p.z) > item.halfZ + 0.5 ||
            Math.abs(target.transform.y - p.y) > 1.5
          )
            continue;
          item.hitIds?.add(target.id);
          this.world.systems.combat?.damage.apply({
            attackId: item.entity.id,
            actionId: item.entity.archetype,
            sourceId: item.entity.id,
            targetId: target.id,
            origin: item.entity.transform,
            direction: { x: velocity.x / speed, z: velocity.z / speed },
            base: speed * 8,
            multiplier: 1,
            type: 'vehicle',
            knockback: 3,
            stagger: 1,
          });
        }
      Object.assign(item.entity.transform, { x: p.x, y: p.y, z: p.z, yaw: 2 * dAtan2(r.y, r.w) });
      if (
        !item.airborne ||
        dHypot3(body.linvel().x, body.linvel().y, body.linvel().z) > 0.25 ||
        dHypot3(body.angvel().x, body.angvel().y, body.angvel().z) > 0.25 ||
        p.y > 0.65
      )
        continue;
      item.airborne = undefined;
      if (item.light)
        this.world.events.emit({
          type: 'prop.impact',
          tick,
          sourceId: item.entity.id,
          position: { x: p.x, y: p.y, z: p.z },
          material: material[item.entity.archetype.replace(/^obstacle\./, '')] ?? 'metal',
          impulse: 8,
        });
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      this.world.events.emit({
        type: 'world.blocker.changed',
        tick,
        id: item.entity.id,
        blocked: true,
        wall: { ...item.entity.transform, halfX: item.halfX, halfY: 0.5, halfZ: item.halfZ },
      });
    }
    for (const d of this.debris)
      if (d.expires && tick >= d.expires) {
        d.body.setEnabled(false);
        d.expires = 0;
      }
  }
  /** Rebind E12-restored records/colliders; tier changes have already freed native handles. */
  rebuild(worldReset = false): void {
    if (!worldReset) this.dispose();
    else this.items.length = this.debris.length = 0;
    this.nextDebris = 0;
    for (const entity of this.world.entities.iterate()) {
      if (entity.destructible?.rammed && entity.health.current > 0) {
        const { halfX, halfZ } = entity.destructible.rammed;
        this.ramDestructible(entity, halfX, halfZ, { x: 0, y: 0, z: 0 }, this.world.tick, true);
        continue;
      }
      if (entity.kind !== 'obstacle') continue;
      const kind = entity.archetype.replace(/^obstacle\./, '') as ObstacleKind;
      if ([...lightObstacles, ...heavyObstacles].includes(kind)) this.bind(entity, kind);
    }
  }
  dispose(): void {
    for (const d of this.debris) this.world.physics.world!.removeRigidBody(d.body);
    for (const o of this.items) {
      if (o.body) this.world.physics.world!.removeRigidBody(o.body);
      else this.world.physics.world!.removeCollider(o.collider, false);
    }
    this.items.length = this.debris.length = 0;
  }
}
