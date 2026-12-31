import { Matrix4, Vector3 } from 'three';
import { FIXED_DT } from '../../../core/Clock';
import type { SimWorld } from '../../../sim/root/SimWorld';
import { boxContact } from '../../../sim/world/SolidGeometry';
import type { EntitySnapshot, GameEvent } from '../../../sim/world/types';
import type { LoosePart } from '../../../sim/combat/BodyDamage';
import type { PartSurface } from './PartSurface';

const sides = ['LEFT', 'RIGHT'] as const;
type Blast = Extract<GameEvent, { type: 'explosion' }>;
interface Flight {
  velocity: Vector3;
  tick: number;
  lastNudge: number;
  height: number;
}
export interface MovablePart {
  source: LoosePart;
  matrix: Matrix4;
  flight?: Flight;
  lastAttack?: number;
}
const point = new Vector3(),
  direction = new Vector3(),
  axis = new Vector3(),
  rotation = new Matrix4();

/** Secondary motion belongs to the view. Read resolved attacks and scenery without joining the physics world. */
export class PartMotion {
  private readonly blasts: Blast[] = [];
  private readonly foot = new Vector3();
  private readonly stride = new Vector3();
  private footTick = -1;
  private readonly contact = { nx: 0, nz: 0, depth: 0, inside: false };
  constructor(private readonly world: SimWorld) {}
  blast(event: Blast) {
    this.blasts.push(event);
  }
  clear() {
    this.footTick = -1;
    this.blasts.length = 0;
  }
  begin(player: EntitySnapshot) {
    const { x, y, z } = player.transform;
    this.stride.set(x - this.foot.x, 0, z - this.foot.z);
    const ticks = this.world.tick - this.footTick;
    // Ignore teleports, restores and vehicles.
    if (this.footTick < 0 || ticks <= 0 || ticks > 12 || this.stride.length() > ticks * 0.25 || this.world.systems.vehicles?.active)
      this.stride.setScalar(0);
    this.foot.set(x, y - 0.7, z);
    this.footTick = this.world.tick;
  }
  end() {
    this.blasts.length = 0;
  }
  private launch(part: MovablePart, x: number, z: number, speed: number, lift: number, tick: number) {
    const strength = part.source.part === 'head' ? 1 : 0.56;
    const flight = (part.flight ??= { velocity: new Vector3(), tick, lastNudge: -Infinity, height: point.y });
    flight.velocity.set(x * speed, lift, z * speed).multiplyScalar(strength);
    flight.tick = tick;
    flight.lastNudge = tick;
    flight.height = point.y;
  }
  private impulses(part: MovablePart) {
    const combat = this.world.systems.combat;
    if (!combat) return;
    const tick = this.world.tick;
    for (const blast of this.blasts) {
      direction.subVectors(point, blast.position);
      const range = direction.length();
      if (blast.tick <= part.source.tick || range >= blast.radius) continue;
      const distance = Math.hypot(direction.x, direction.z);
      direction.y = 0;
      if (distance) direction.divideScalar(distance);
      else direction.set(1, 0, 0);
      if (combat.query.clearDistance(blast.position, direction, distance) < distance) continue;
      const power = 1 - range / blast.radius;
      this.launch(part, direction.x, direction.z, 7 * power, 5 * power, blast.tick);
    }
    direction.subVectors(point, this.foot);
    if (direction.y < -0.1 || direction.y > 1.15) return;
    direction.y = 0;
    const distance = direction.length();
    if (!distance) return;
    direction.divideScalar(distance);
    for (const side of sides) {
      const attack = combat.runner?.running[side];
      if (!attack?.resolved || tick < attack.activeAt || attack.def.category !== 'melee' || attack.id === part.lastAttack) continue;
      const { def, activeAt, aim } = attack;
      if (activeAt <= part.source.tick || tick >= attack.recoveryAt || distance > def.range + 0.12) continue;
      const sweep = attack.style === 'roundhouse';
      if (!sweep && aim.x * direction.x + aim.z * direction.z < Math.cos((def.arc * Math.PI) / 360)) continue;
      if (combat.query.clearDistance(point, axis.copy(direction).negate(), distance) < distance) continue;
      part.lastAttack = attack.id;
      const along = sweep ? direction : aim;
      this.launch(part, along.x, along.z, def.kick ? 5.2 : 4, def.kick ? 3.2 : 2.4, tick);
      return;
    }
    if (
      distance < 0.56 &&
      point.y - this.foot.y < 0.48 &&
      tick - (part.flight?.lastNudge ?? -Infinity) > 10 &&
      direction.dot(this.stride) > 0.001 &&
      (part.flight?.velocity.lengthSq() ?? 0) < 3
    ) {
      if (combat.query.clearDistance(point, axis.copy(direction).negate(), distance) < distance) return;
      this.launch(part, direction.x, direction.z, 1.65, 0.48, tick);
    }
  }
  /** Whether a foot, a blow or a blast has just driven this part on; `flight` has its new speed. */
  push(part: MovablePart) {
    point.setFromMatrixPosition(part.matrix);
    const before = part.flight?.lastNudge;
    this.impulses(part);
    return part.flight?.lastNudge !== before;
  }
  /** Keeps a flying or rolling part out of walls, cars and furniture. */
  block(at: Vector3, velocity: Vector3, radius: number, player: EntitySnapshot) {
    this.world.solids.visitSolids(at, radius, player, box => {
      if (box.y + box.halfY <= at.y - radius || box.y - box.halfY >= at.y + radius) return;
      const { depth, nx, nz } = boxContact(box, at.x, at.z, radius, this.contact);
      if (depth <= 0) return;
      at.x += depth * nx;
      at.z += depth * nz;
      const inward = Math.min(0, nx * velocity.x + nz * velocity.z);
      velocity.x -= nx * inward * 1.42;
      velocity.z -= nz * inward * 1.42;
    });
  }
  /** One short fixed step per tick. The largest displacement is less than a head radius. */
  update(part: MovablePart, surface: PartSurface, player: EntitySnapshot) {
    point.setFromMatrixPosition(part.matrix);
    this.impulses(part);
    const flight = part.flight;
    if (!flight) return false;
    point.y = flight.height;
    const velocity = flight.velocity;
    const radius = part.source.part === 'head' ? 0.19 : 0.105;
    const matrix = part.matrix;
    flight.tick = Math.max(flight.tick, this.world.tick - 180);
    while (flight.tick < this.world.tick) {
      flight.tick++;
      velocity.y -= 9.81 * FIXED_DT;
      point.addScaledVector(velocity, FIXED_DT);
      this.block(point, velocity, radius, player);
      const speed = Math.hypot(velocity.x, velocity.z);
      matrix.setPosition(0, 0, 0);
      if (speed > 0) {
        axis.set(velocity.z, 0, -velocity.x).divideScalar(speed);
        matrix.premultiply(rotation.makeRotationAxis(axis, (speed * FIXED_DT) / radius));
      }
      const floor = this.world.systems.districts?.supportBelow(point.x, point.z, point.y + 0.08) ?? 0;
      if (velocity.y <= 0 && point.y <= floor + radius) {
        point.y = floor + radius;
        velocity.y = velocity.y < -0.85 ? -velocity.y * 0.38 : 0;
        const drag = velocity.y ? 0.72 : 0.93;
        velocity.x *= drag;
        velocity.z *= drag;
      }
      matrix.setPosition(point);
      if (point.y === floor + radius && velocity.lengthSq() < 0.006) {
        part.flight = undefined;
        break;
      }
    }
    flight.height = point.y;
    this.place(matrix, surface, point.x, part.flight ? point.y : -Infinity, point.z, point.y + 0.08);
    return !!part.flight;
  }
  /** Both initial flight and subsequent rolls support the actual rotated mesh, including a limb across a curb. */
  place(matrix: Matrix4, surface: PartSurface, x: number, y: number, z: number, ceiling: number) {
    const { geometry } = surface.mesh;
    const radius = geometry.boundingBox!.max.length();
    const support = (px: number, pz: number) => this.world.systems.districts?.supportBelow(px, pz, ceiling) ?? 0;
    const ground = support(x, z);
    const a = support(x - radius, z - radius),
      b = support(x + radius, z - radius);
    const c = support(x - radius, z + radius),
      d = support(x + radius, z + radius);
    const top = Math.max(ground, a, b, c, d);
    const flat = top === Math.min(ground, a, b, c, d);
    const vertices = geometry.attributes.position;
    matrix.setPosition(0, 0, 0);
    for (let i = 0; i < vertices.count && y < top + radius; i++) {
      axis.fromBufferAttribute(vertices, i).applyMatrix4(matrix);
      if (y + axis.y < top) y = Math.max(y, (flat ? ground : support(x + axis.x, z + axis.z)) - axis.y);
    }
    matrix.setPosition(x, y, z);
  }
}
