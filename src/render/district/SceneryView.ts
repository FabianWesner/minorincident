import { actionTraits } from '../../data/actions/catalog';
import { usesHandgunBullet } from '../../data/handgunBullet';
import { Vector3, type Object3D } from 'three/webgpu';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { SceneryRay } from '../../sim/combat/SceneryHits';
import type { VfxState } from '../vfx/effects/VfxState';
import { particleShape } from '../vfx/FxPool';
import { ImpactSurface, finishes, type Contact } from './ImpactSurface';
import { ImpactMarks } from './ImpactMarks';
import { ImpactBits } from './ImpactBits';
import { groundInks } from './groundInks';

export type ImpactSound = (cue: string, position: Vector3) => void;

const brickInks = ['#9d5337', '#b85f42', '#793c37', '#c1876a'];
const plasterInks = ['#d9c6a5', '#b7a188', '#e7d8bd', '#a78d72'];
const stoneInks = ['#a68f7e', '#726257', '#8f8174'];

/** Scars belong to the district. Chips, smoke and sparks borrow the existing particle budget. */
export class SceneryView extends ImpactMarks {
  private readonly surfaces = new ImpactSurface();
  readonly bits = new ImpactBits();
  /** Drawn ground height for settling chips, supplied by the district. */
  ground: (x: number, z: number) => number = () => 0;
  /** The worn garden, supplied by the district: no mark stays in the air where a board has broken off. */
  wear?: { readonly version: number; gone(point: Vector3): boolean };
  private wearVersion = 0;
  private lastSound = -Infinity;
  private epoch = -1;
  private readonly lastMuzzle = new Vector3(Infinity, 0, 0);
  private readonly lastAim = new Vector3();
  constructor() {
    super();
    this.add(this.bits.mesh);
  }
  reset(): void {
    super.reset();
    this.bits?.reset();
  }
  dispose(): void {
    this.bits.dispose();
    super.dispose();
  }
  /** Loose plaster, brick and earth clods settle at the foot of bullet, heavy blow and blast hits. */
  private impact(hit: Contact, ray: SceneryRay, world: SimWorld): void {
    const def = actionTraits(ray.action),
      blast = ray.blast > 0,
      ground = hit.normal.y > 0.7,
      hard = hit.finish === 'brick' || hit.finish === 'plaster' || hit.finish === 'stone';
    if (blast) {
      if (!ground && !hard) return;
      const radius = 0.9 + Math.min(1, ray.blast / 6) * 0.7,
        inks = ground
          ? groundInks(world, hit.point.x, hit.point.z)
          : hit.finish === 'brick'
            ? brickInks
            : hit.finish === 'plaster'
              ? plasterInks
              : stoneInks;
      this.bits.add(
        hit.point.x + hit.normal.x * (ground ? 0 : 0.22),
        hit.point.z + hit.normal.z * (ground ? 0 : 0.22),
        ground ? 14 : 8,
        radius * (ground ? 1.25 : 0.7),
        inks,
        this.ground,
      );
      return;
    }
    if (!hard) return;
    const blade = def?.view?.dismember === 'blade',
      heavy = blade || !!def?.kick || def?.category === 'melee',
      ranged = def?.category === 'ranged';
    if (!heavy && !ranged) return;
    if (ranged && this.sequence % 2) return;
    const inks = hit.finish === 'brick' ? brickInks : hit.finish === 'plaster' ? plasterInks : stoneInks;
    this.bits.add(hit.point.x + hit.normal.x * 0.22, hit.point.z + hit.normal.z * 0.22, ranged ? 1 : 2, 0.26, inks, this.ground);
  }
  update(scene: Object3D, world: SimWorld, viewer: Vector3, fx: VfxState | null | undefined, sound?: ImpactSound): void {
    if (this.epoch !== world.entities.restoreEpoch) {
      this.reset();
      this.epoch = world.entities.restoreEpoch;
      this.lastSound = -Infinity;
    }
    this.setStreet(!!(__QA_HOOKS__ && fx?.targets?.streetLevel?.()));
    this.followProps();
    const queue = world.systems.combat?.scenery.pending;
    if (!queue?.length) {
      this.dropLooseMarks();
      return this.updateCutaway();
    }
    this.surfaces.collect(scene, world.systems.vehicles?.active);
    for (const ray of queue) {
      const aim = fx?.targets.sight?.() ? fx.sightLine.segment(ray, world.tick) : undefined;
      for (const [hit, direction] of this.contacts(ray, aim)) {
        this.stamp(hit, ray.action, ray.blast, direction, viewer);
        this.impact(hit, ray, world);
        if (fx?.enabled) burst(fx, hit, ray);
        if (world.tick - this.lastSound >= 5) {
          const material = hit.finish;
          if (material === 'wood' || material === 'metal' || material === 'glass' || material === 'cloth' || material === 'earth') {
            sound?.('prop.' + (material === 'cloth' || material === 'earth' ? 'sandbag' : material), hit.point);
            this.lastSound = world.tick;
          }
        }
      }
    }
    this.surfaces.clear();
    queue.length = 0;
    this.wearVersion = -1;
    this.dropLooseMarks();
    this.updateCutaway();
  }
  /** After every blow, and whenever the garden has changed without one (a car). */
  private dropLooseMarks(): void {
    const wear = this.wear;
    if (!wear || wear.version === this.wearVersion) return;
    this.wearVersion = wear.version;
    this.sweep(point => wear.gone(point));
  }
  private *contacts(ray: SceneryRay, aim?: { origin: Vector3; direction: Vector3 }): Generator<[Contact, Vector3]> {
    if (aim) {
      const length = aim.direction.length();
      const direction = aim.direction.normalize();
      const hit = this.surfaces.trace(aim.origin, direction, ray.range * length);
      if (hit) yield [hit, direction];
      return;
    }
    const origin = new Vector3().copy(ray.origin);
    if (!ray.range && ray.blast) {
      // A low blast also rakes upright walls and both sides of narrow rails.
      const down = new Vector3(0, -1, 0);
      const ground = this.surfaces.trace(origin.clone().addScaledVector(down, -0.2), down, 1.8);
      if (ground) yield [ground, down];
      const seen: Vector3[] = [];
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8;
        const direction = new Vector3(Math.cos(a), 0, Math.sin(a));
        const start = origin.clone().addScaledVector(direction, -0.42);
        start.y = Math.max(0.56, origin.y) + 0.41 * (i % 4);
        const hit = this.surfaces.trace(start, direction, Math.min(ray.blast, 4) + 0.42);
        if (!hit || seen.some(p => p.distanceToSquared(hit.point) < 0.12)) continue;
        seen.push(hit.point);
        yield [hit, direction];
      }
      return;
    }
    const direction = new Vector3().copy(ray.direction);
    const range = ray.range * direction.length();
    direction.normalize();
    // Cosmetic grouping stays centred on the physical ray. A stationary MG no longer overprints one pixel.
    const delta = Math.sin((this.sequence + 1) * 2.39996);
    const def = actionTraits(ray.action);
    if (!def?.stream && (def?.pellets ?? 1) > 1) origin.y += 0.136 * delta;
    if (!def?.stream && (def?.fireRate ?? 0) >= 7 && !usesHandgunBullet(ray.action)) {
      origin.y += 0.048 * delta;
      const steady = this.lastMuzzle.distanceToSquared(ray.origin) < 0.0025 && this.lastAim.dot(direction) > 0.99995;
      this.lastMuzzle.copy(ray.origin);
      this.lastAim.copy(direction);
      const offset = steady ? ((this.sequence % 7) - 3) * 0.094 : 0;
      origin.x += direction.z * offset;
      origin.z -= direction.x * offset;
    }
    let hit = this.surfaces.trace(origin, direction, range);
    if (!hit && !origin.equals(ray.origin)) hit = this.surfaces.trace(origin.copy(ray.origin), direction, range);
    if (hit) yield [hit, direction];
  }
}

function burst(fx: VfxState, hit: Contact, ray: SceneryRay): void {
  const { point: p, normal: n, finish } = hit;
  const [light, mid] = finishes[finish];
  const close = __QA_HOOKS__ && fx.targets.streetLevel?.() && actionTraits(ray.action)?.category === 'ranged' && !ray.blast;
  const count = fx.quality === 'low' ? 5 : 10;
  for (let i = 0; i < count; i++) {
    const spark = finish === 'metal' && i % 3 !== 0;
    const dust = !spark && i < 2 && ['brick', 'plaster', 'stone', 'earth'].includes(finish);
    const a = fx.rng.next() * Math.PI * 2;
    const speed = (0.6 + fx.rng.next() * 1.7) * (spark ? 2 : 1);
    const size = dust ? 0.46 : spark ? 0.055 : 0.035 + fx.rng.next() * 0.062;
    fx.particles.spawn(
      fx.time,
      dust ? 0.58 : spark ? 0.23 : 0.38,
      p.x + 0.04 * n.x,
      p.y + 0.04 * n.y,
      p.z + 0.04 * n.z,
      (0.72 * n.x + 0.62 * Math.cos(a)) * speed,
      (dust ? 0.45 : 1.55) * speed,
      (0.72 * n.z + 0.62 * Math.sin(a)) * speed,
      close ? size * (dust ? 0.42 : 0.28) : size,
      dust ? particleShape.smoke : spark ? particleShape.spark : finish === 'water' ? particleShape.drop : 0,
      spark ? 0xffcd64 : dust || i % 2 ? light : mid,
      dust ? -0.2 : 10,
      finish === 'wood' || actionTraits(ray.action)?.view?.dismember === 'blade' ? 2.8 : 1,
    );
  }
}
