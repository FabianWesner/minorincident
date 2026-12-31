import { DynamicDrawUsage, Group, InstancedMesh, Matrix4, PlaneGeometry, Vector3, type BufferGeometry } from 'three/webgpu';
import { assetView } from '../../assets/viewTraits';
import { FIXED_DT } from '../../core/Clock';
import { actionTraits } from '../../data/actions/catalog';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { Wall } from '../../sim/nav/NavGrid';
import type { EntitySnapshot } from '../../sim/world/types';
import type { DistrictView } from '../DistrictView';
import type { ImpactSound } from '../district/SceneryView';
import type { Materials } from '../Materials';
import { contactShadowMaterial } from '../ContactShadows';
import { LooseBodies, LooseBody, looseLimit, type Shape } from './LooseBodies';
import { looseShapes, luggageSpill, model, shelfSpill, type Drop, type Kind } from './scatter';

const scale = new Vector3(),
  matrix = new Matrix4();
const leaves: Shape = { radius: 0.28, height: 0.005, mass: 0.009, bounce: 0.05, drag: 3.3, sheet: true };
const paper: Shape = { radius: 0.134, height: 0.006, mass: 0.019, bounce: 0.02, drag: 3.9, sheet: true };
const range = 16;

export class LooseView extends Group {
  readonly physics = new LooseBodies(this);
  private sim?: SimWorld;
  private epoch = -1;
  private tick = -1;
  private readonly query = { x: 0, z: 0, r: range };
  private readonly nearby: number[] = [];
  // Reuse a bounded pose history. Actors entering the area start with no sweep.
  private readonly tracks = Array.from({ length: 256 }, () => ({ id: -1, x: 0, z: 0, tick: -1 }));
  private readonly shadowMaterial = contactShadowMaterial();
  private sound?: ImpactSound;
  private lastSound = -Infinity;
  private readonly point = new Vector3();
  private readonly meshes: InstancedMesh[] = [];
  private readonly moving: Wall[] = Array.from({ length: 60 }, () => ({
    x: 0,
    y: 0,
    z: 0,
    halfX: 0,
    halfY: 0,
    halfZ: 0,
    navFootprint: { x: 0, z: 0, halfX: 0, halfZ: 0, yaw: 0 },
  }));
  private movingCount = 0;

  constructor(
    private readonly district: DistrictView,
    private readonly materials: Materials,
  ) {
    super();
    this.name = 'Loose scenery';
    this.physics.hit = (piece, speed) => {
      if (!piece.shape.cue || speed < 1.12 || this.tick - this.lastSound < 9 || piece.position.distanceToSquared(this.point) > 81) return;
      this.lastSound = this.tick;
      this.sound?.(piece.shape.cue, piece.position);
    };
  }
  ground(x: number, z: number) {
    return Math.max(this.district.groundAt(x, z) ?? 0, this.district.world.groundHeight(x, z));
  }
  walls(body: LooseBody, visit: (wall: Wall) => void) {
    const p = body.position;
    this.sim?.systems.infected?.nav.visitSolids(p.x, p.z, body.radius, visit);
    for (let i = 0; i < this.movingCount; i++) visit(this.moving[i]);
  }
  private movers(world: SimWorld) {
    this.movingCount = 0;
    const items = world.systems.props?.items;
    if (!items) return;
    for (const item of items) {
      if (!item.awake) continue;
      const { p, q } = item.pose;
      if (Math.abs(p[0] - this.point.x) > range + 4 || Math.abs(p[2] - this.point.z) > range + 4) continue;
      if (this.movingCount === this.moving.length) break;
      const wall = this.moving[this.movingCount++];
      const c = 1 - 2 * q[1] * q[1],
        s = 2 * q[1] * q[3];
      wall.x = p[0] + c * item.center[0] + s * item.center[2];
      wall.y = p[1] + item.center[1];
      wall.z = p[2] + c * item.center[2] - s * item.center[0];
      wall.halfX = Math.abs(c) * item.half[0] + Math.abs(s) * item.half[2];
      const f = wall.navFootprint!;
      f.x = wall.x;
      f.z = wall.z;
      f.halfX = item.half[0];
      f.halfZ = item.half[2];
      f.yaw = Math.atan2(s, c);
      wall.halfY = item.half[1];
      wall.halfZ = Math.abs(s) * item.half[0] + Math.abs(c) * item.half[2];
    }
  }
  private batch(geometry: BufferGeometry, count: number, shadow = false) {
    const mesh = new InstancedMesh(geometry, shadow ? this.shadowMaterial : this.materials.fromVertexColors('loose'), count);
    mesh.castShadow = mesh.receiveShadow = !shadow;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    this.add(mesh);
    this.meshes.push(mesh);
    return mesh;
  }
  addModels(drops: Drop[], low: boolean) {
    if (!drops.length) return;
    const shadows = this.batch(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), drops.length, true);
    const groups = new Map<Kind, Drop[]>();
    for (const d of drops) {
      let group = groups.get(d.kind);
      if (!group) groups.set(d.kind, (group = []));
      group.push(d);
    }
    let slot = 0;
    for (const [kind, list] of groups) {
      const mesh = this.batch(model(kind, low), list.length);
      list.forEach((d, i) => {
        const shadow = slot++;
        this.physics.add(
          new LooseBody(
            looseShapes[kind],
            d.x,
            d.z,
            d.yaw,
            b => {
              mesh.setMatrixAt(i, matrix.compose(b.position, b.rotation, scale.setScalar(b.scale)));
              const width = b.radius * 4;
              shadows.setMatrixAt(shadow, matrix.makeScale(width, 1, width).setPosition(b.position.x, b.ground + 0.004, b.position.z));
              mesh.instanceMatrix.needsUpdate = shadows.instanceMatrix.needsUpdate = true;
            },
            d.scale,
          ),
        );
      });
    }
  }
  /** The district prototypes omit the ground scatter at every LOD. Restore it here once per placement. */
  populate(low: boolean) {
    const drops: Drop[] = [];
    let balls = 0,
      litter = 0;
    for (const d of this.district.world.districts)
      for (const p of d.decay.placements) {
        const trait = assetView(p.assetId)?.spill;
        if (!trait || (p.highOnly && low)) continue;
        const x = p.position[0] + d.origin[0],
          z = p.position[2] + d.origin[1];
        const c = Math.cos(p.yaw),
          s = Math.sin(p.yaw);
        if (trait === 'case' || trait === 'rack') {
          for (const a of trait === 'case' ? luggageSpill : shelfSpill) {
            drops.push({
              kind: a.kind,
              x: x + c * a.x * p.scale[0] + s * a.z * p.scale[2],
              z: z + c * a.z * p.scale[2] - s * a.x * p.scale[0],
              scale: a.scale * p.scale[0],
              yaw: p.yaw + a.yaw,
            });
          }
        } else if (this.district.world.level && !p.fixed && !p.destruction) {
          if (trait === 'garden' && balls++ % 7 === 0 && balls <= 36)
            drops.push({ kind: 'ball', x: x + c * 1.1, z: z - s * 1.1, scale: 1, yaw: x });
          if (trait === 'waste' && litter++ < 16) {
            drops.push({ kind: 'can', x: x + c * 0.87, z: z - s * 0.87, scale: 1, yaw: z });
            drops.push({ kind: 'carton', x: x + c * 0.86 + s * 0.42, z: z - s * 0.86 + c * 0.42, scale: 1, yaw: x });
          }
        }
      }
    this.addModels(drops, low);
  }
  sheet(x: number, z: number, yaw: number, leaf: boolean, paint: (body: LooseBody) => void) {
    this.physics.add(new LooseBody(leaf ? leaves : paper, x, z, yaw, paint));
  }
  private actor(e: EntitySnapshot, previousTick: number) {
    if (
      e.hidden ||
      e.pendingAdmission ||
      e.corpse ||
      e.infected?.hidden ||
      !(e.survivor || e.infected || e.civilian || e.companion || e.escort || e.vehicle || e.traffic || e.bicycle)
    )
      return;
    const { x, y, z, yaw } = e.transform;
    let index = Math.abs(e.id) % this.tracks.length;
    let old = this.tracks[index];
    for (let n = 0; old.id !== e.id && old.tick >= 0 && old.tick >= previousTick && n < this.tracks.length; n++) {
      index = (index + 1) % this.tracks.length;
      old = this.tracks[index];
    }
    if (old.id !== e.id) {
      old.id = e.id;
      old.tick = -1;
    }
    const dx = x - old.x,
      dz = z - old.z,
      delta = this.tick - old.tick;
    const speed = Math.hypot(dx, dz) / (delta * FIXED_DT);
    if (old.tick >= 0 && old.tick === previousTick && speed > 0.06 && speed < (e.vehicle || e.traffic ? 60 : 17)) {
      if (e.vehicle || e.traffic) {
        const def = this.sim?.systems.vehicles?.cars.get(e.id)?.physics.def;
        const r = (def?.width ?? 1.8) * 0.5,
          end = (def?.length ?? 4.2) * 0.5 - r;
        const sign = dx * Math.cos(yaw) - dz * Math.sin(yaw) > 0 ? 1 : -1;
        this.physics.sweep(old.x + sign * end * Math.cos(yaw), y, old.z - sign * end * Math.sin(yaw), dx, dz, r, speed + 1);
      } else {
        const r = e.companion?.state === 'hide' ? 0 : e.companion ? 0.32 : e.survivor ? 0.44 : (e.combat?.radius ?? 0.34);
        if (r) this.physics.sweep(old.x, y, old.z, dx, dz, r, speed);
      }
    }
    old.x = x;
    old.z = z;
    old.tick = this.tick;
  }
  private strikes(world: SimWorld) {
    const rays = world.systems.combat?.scenery.pending;
    if (!rays) return;
    for (const ray of rays) {
      const { origin: p, direction: d, range: r, blast } = ray;
      if (Math.abs(p.x - this.point.x) > range + blast || Math.abs(p.z - this.point.z) > range + blast) continue;
      if (blast && !r) this.physics.sweep(p.x, p.y, p.z, 0, 0, blast, 10, true);
      else if (actionTraits(ray.action)?.category === 'melee') this.physics.sweep(p.x, p.y, p.z, d.x * r, d.z * r, 0.3, 5);
    }
  }
  update(world: SimWorld, low: boolean, sound?: ImpactSound) {
    const player = world.entities.get(1);
    if (!player || !this.physics.bodies.length) return;
    if (this.epoch !== world.entities.restoreEpoch || this.tick > world.tick || this.sim !== world) {
      if (this.sim) this.physics.reset();
      this.sim = world;
      for (const row of this.tracks) row.tick = -1;
      this.tick = world.tick - 1;
      this.lastSound = -Infinity;
      this.epoch = world.entities.restoreEpoch;
    }
    if (this.tick === world.tick) return;
    this.sound = sound;
    const previous = this.tick;
    this.tick = world.tick;
    this.physics.limit = low ? looseLimit.low : looseLimit.high;
    const { x, y, z } = player.transform;
    this.point.set(x, y, z);
    this.query.x = x;
    this.query.z = z;
    this.actor(player, previous);
    world.spatial.query(this.query, this.nearby, false);
    for (const id of this.nearby) {
      const e = world.entities.get(id);
      if (e && id !== 1) this.actor(e, previous);
    }
    this.strikes(world);
    if (!this.physics.awake.length) return;
    this.movers(world);
    for (let i = 0; i < Math.min(6, this.tick - previous); i++) this.physics.step(x, z, range + 2);
  }
  dispose() {
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.shadowMaterial.dispose();
    this.clear();
  }
}
