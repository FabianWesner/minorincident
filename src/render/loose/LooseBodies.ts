import { Quaternion, Vector3 } from 'three';
import { FIXED_DT } from '../../core/Clock';
import { boxContact, type SolidBox } from '../../sim/world/SolidGeometry';
import type { Wall } from '../../sim/nav/NavGrid';

// Horizontal contact radius, support height, kg, restitution and rolling/sliding deceleration.
// Cylinders roll around local Z. Flat pieces slide and spin about Y.
export interface Shape {
  radius: number;
  height: number;
  mass: number;
  bounce: number;
  drag: number;
  roll?: 'sphere' | 'cylinder';
  sheet?: boolean;
  cue?: string;
}
export interface Surface {
  ground(x: number, z: number): number;
  walls(body: LooseBody, visit: (wall: Wall) => void): void;
}
export const looseLimit = { low: 32, high: 96 };
const dt = FIXED_DT / 2;
const up = new Vector3(0, 1, 0);
const cell = (x: number, z: number) => x * 65536 + z;
const turn = new Quaternion(),
  axis = new Vector3();

export class LooseBody {
  readonly rotation = new Quaternion();
  readonly position = new Vector3();
  vx = 0;
  vz = 0;
  vy = 0;
  spin = 0;
  ground = 0;
  active = false;
  touched = false;
  cooldown = 0;
  next?: LooseBody;
  bucket = NaN;
  constructor(
    readonly shape: Shape,
    readonly x0: number,
    readonly z0: number,
    readonly yaw: number,
    readonly paint: (body: LooseBody) => void,
    readonly scale = 1,
  ) {}
  get radius() {
    return this.shape.radius * this.scale;
  }
  get height() {
    return this.shape.height * this.scale;
  }
  rest() {
    this.vx = this.vy = this.vz = this.spin = 0;
    this.active = false;
    this.position.y = this.ground + this.height;
    this.paint(this);
  }
  rotate() {
    const roll = this.shape.roll;
    if (roll === 'sphere') axis.set(this.vz, 0, -this.vx);
    else if (roll === 'cylinder') {
      axis.set(0, 0, 1).applyQuaternion(this.rotation);
      axis.multiplyScalar(axis.x * this.vz - axis.z * this.vx);
    } else axis.set(0, 0, 0);
    axis.multiplyScalar(1 / this.height);
    axis.y += this.spin;
    const omega = axis.length();
    if (omega > 0) this.rotation.premultiply(turn.setFromAxisAngle(axis.divideScalar(omega), omega * dt)).normalize();
  }
}

/** A small, one-way contact solver. No native handles, actor writes or shared random stream.
 * Linked 2 m buckets keep distant sleepers out of both contact and integration loops. */
export class LooseBodies {
  readonly bodies: LooseBody[] = [];
  readonly awake: LooseBody[] = [];
  private readonly cells = new Map<number, LooseBody | undefined>();
  private readonly contact = { depth: 0, nx: 0, nz: 0, inside: false };
  private readonly box: SolidBox = { x: 0, y: 0, z: 0, halfX: 0, halfY: 0, halfZ: 0 };
  private current!: LooseBody;
  private reach = 0;
  limit = looseLimit.high;
  hit?: (piece: LooseBody, speed: number) => void;

  constructor(private readonly surface: Surface) {}

  add(b: LooseBody) {
    this.bodies.push(b);
    this.reach = Math.max(this.reach, b.radius);
    this.restore(b);
  }
  private restore(b: LooseBody) {
    b.rotation.setFromAxisAngle(up, b.yaw);
    b.ground = this.surface.ground(b.x0, b.z0);
    b.position.set(b.x0, b.ground + b.height, b.z0);
    b.touched = false;
    b.cooldown = 0;
    this.index(b);
    b.rest();
  }
  reset() {
    this.awake.length = 0;
    for (const b of this.bodies) this.restore(b);
  }
  private index(b: LooseBody) {
    const key = cell(Math.floor(b.position.x / 2), Math.floor(b.position.z / 2));
    if (b.bucket === key) return;
    let prev = this.cells.get(b.bucket);
    if (prev === b) this.cells.set(b.bucket, b.next);
    else if (prev) {
      while (prev.next && prev.next !== b) prev = prev.next;
      prev.next = b.next;
    }
    b.bucket = key;
    b.next = this.cells.get(key);
    this.cells.set(key, b);
  }
  private wake(b: LooseBody) {
    if (b.active) return true;
    if (this.awake.length >= this.limit) return false;
    b.touched = b.active = true;
    this.awake.push(b);
    return true;
  }
  /** Sweep the path between successive presented feet, or the full reach of a strike.
   * A blast has a zero-length segment and pushes radially with distance falloff. */
  sweep(x: number, y: number, z: number, dx: number, dz: number, radius: number, speed: number, blast = false) {
    const length = Math.hypot(dx, dz);
    if (speed < 0.06 || (!blast && !length)) return;
    const alongX = length ? dx / length : 0,
      alongZ = length ? dz / length : 0;
    const margin = radius + this.reach;
    const x1 = Math.floor((x + Math.max(0, dx) + margin) / 2),
      z1 = Math.floor((z + Math.max(0, dz) + margin) / 2);
    for (let i = Math.floor((x + Math.min(0, dx) - margin) / 2); i <= x1; i++)
      for (let j = Math.floor((z + Math.min(0, dz) - margin) / 2); j <= z1; j++)
        for (let b = this.cells.get(cell(i, j)); b; b = b.next) {
          const p = b.position;
          if (Math.abs(p.y - y) > (blast ? radius : 1.35) || (!blast && b.cooldown > 0)) continue;
          const t = Math.max(0, Math.min(length, (p.x - x) * alongX + (p.z - z) * alongZ));
          const u = p.x - x - t * alongX,
            v = p.z - z - t * alongZ,
            d = Math.hypot(u, v);
          if (d >= radius + b.radius || !this.wake(b)) continue;
          const factor = 1 / Math.sqrt(1 + b.shape.mass * 0.8);
          const kick = Math.min(6, speed * factor * (blast ? 1 - d / (radius + b.radius) : 0.92));
          const side = Math.sin(17 * b.x0 + 29 * b.z0);
          const offset = (blast ? 1 : 0.73) / Math.max(d, 0.001);
          b.vx = kick * (alongX * 0.68 + u * offset + alongZ * side * 0.23);
          b.vz = kick * (alongZ * 0.68 + v * offset - alongX * side * 0.23);
          b.vy = Math.min(2.8, kick * (blast ? 0.57 : b.shape.sheet ? 0.42 : 0.14 + 0.075 * side));
          b.spin = side * kick * 2.4;
          b.cooldown = 0.13;
          this.hit?.(b, kick);
        }
  }
  private readonly wall = (w: Wall) => {
    const a = this.current,
      p = a.position;
    if (w.navOnly || w.routeOnly || w.y + w.halfY <= p.y - a.height + 0.008 || w.y - w.halfY >= p.y + a.height) return;
    const f = w.navFootprint ?? w;
    if (Math.abs(w.x - p.x) > w.halfX + a.radius || Math.abs(w.z - p.z) > w.halfZ + a.radius) return;
    const box = this.box;
    box.x = f.x;
    box.z = f.z;
    box.halfX = f.halfX;
    box.halfZ = f.halfZ;
    box.yaw = w.navFootprint?.yaw;
    const c = boxContact(box, p.x, p.z, a.radius, this.contact);
    if (c.depth <= 0) return;
    // Do not eject a decoration authored inside a broad proxy across the room.
    if (c.inside && c.depth > a.radius + 0.06) return;
    p.x += c.nx * c.depth;
    p.z += c.nz * c.depth;
    const vn = a.vx * c.nx + a.vz * c.nz;
    if (vn < 0) {
      a.vx -= (1 + a.shape.bounce) * vn * c.nx;
      a.vz -= (1 + a.shape.bounce) * vn * c.nz;
      this.hit?.(a, -vn);
    }
  };
  private pairs(a: LooseBody) {
    if (a.shape.sheet) return;
    const p = a.position,
      r = a.radius + this.reach;
    for (let i = Math.floor((p.x - r) / 2); i <= Math.floor((p.x + r) / 2); i++)
      for (let j = Math.floor((p.z - r) / 2); j <= Math.floor((p.z + r) / 2); j++)
        for (let b = this.cells.get(cell(i, j)); b; b = b.next) {
          if (a === b || b.shape.sheet || Math.abs(p.y - b.position.y) >= a.height + b.height) continue;
          const dx = p.x - b.position.x,
            dz = p.z - b.position.z,
            distance = Math.hypot(dx, dz);
          const depth = a.radius + b.radius - distance;
          if (depth <= 0) continue;
          const nx = distance ? dx / distance : 1,
            nz = distance ? dz / distance : 0;
          const vn = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
          const share = b.active || (vn < -0.07 && this.wake(b)) ? b.shape.mass / (a.shape.mass + b.shape.mass) : 1;
          p.x += nx * depth * share;
          p.z += nz * depth * share;
          if (vn >= 0) continue;
          const impulse = -vn * (1 + Math.min(a.shape.bounce, b.shape.bounce));
          a.vx += nx * impulse * share;
          a.vz += nz * impulse * share;
          b.vx -= nx * impulse * (1 - share);
          b.vz -= nz * impulse * (1 - share);
        }
  }
  private advance(a: LooseBody) {
    const p = a.position,
      oldX = p.x,
      oldZ = p.z,
      h = a.height;
    a.cooldown -= dt;
    // Estimate a tangent only on continuous slopes. On steps the leading edge
    // test below handles the riser and gravity handles the drop.
    if (a.shape.roll && p.y <= a.ground + h + 0.001) {
      const dx = this.surface.ground(p.x + 0.05, p.z) - this.surface.ground(p.x - 0.05, p.z);
      const dz = this.surface.ground(p.x, p.z + 0.05) - this.surface.ground(p.x, p.z - 0.05);
      if (Math.abs(dx) < 0.043) a.vx -= 70 * dx * dt;
      if (Math.abs(dz) < 0.043) a.vz -= 70 * dz * dt;
    }
    const speed = Math.hypot(a.vx, a.vz);
    const drag = p.y <= a.ground + h + 0.001 ? a.shape.drag : 0.18;
    const k = speed ? Math.max(0, Math.min(speed - drag * dt, 6)) / speed : 0;
    a.vx *= k;
    a.vz *= k;
    a.spin *= 0.966;
    p.x += a.vx * dt;
    p.z += a.vz * dt;
    const grounded = a.vy === 0 && p.y <= a.ground + h + 0.001;
    a.vy -= 9.81 * dt;
    p.y += a.vy * dt;
    this.pairs(a);
    this.current = a;
    this.surface.walls(a, this.wall);
    // Probe the leading edge before climbing a riser. Descending edges release to gravity.
    const bottom = Math.max(a.ground, p.y - h);
    const probe = Math.min(a.radius, 0.09);
    if (this.surface.ground(p.x + Math.sign(p.x - oldX) * probe, oldZ) > bottom + 0.043) {
      p.x = oldX;
      a.vx *= -a.shape.bounce;
    }
    if (this.surface.ground(p.x, p.z + Math.sign(p.z - oldZ) * probe) > bottom + 0.043) {
      p.z = oldZ;
      a.vz *= -a.shape.bounce;
    }
    const ground = this.surface.ground(p.x, p.z);
    if (ground > bottom + 0.043 || !Number.isFinite(ground)) {
      p.x = oldX;
      p.z = oldZ;
      a.vx = a.vz = 0;
    } else {
      const follow = grounded && Math.abs(ground - a.ground) < 0.03;
      a.ground = ground;
      if (follow) p.y = ground + h;
    }
    if (p.y <= a.ground + h) {
      p.y = a.ground + h;
      if (a.vy < -1) this.hit?.(a, -a.vy);
      a.vy = a.vy < -0.55 ? -a.vy * a.shape.bounce : 0;
    }
    a.rotate();
    this.index(a);
  }
  step(x: number, z: number, range: number) {
    while (this.awake.length > this.limit) this.awake.pop()!.rest();
    for (let n = 0; n < 2; n++) for (let i = 0; i < this.awake.length; i++) this.advance(this.awake[i]);
    for (let i = this.awake.length - 1; i >= 0; i--) {
      const a = this.awake[i],
        p = a.position;
      if (
        (p.x - x) ** 2 + (p.z - z) ** 2 > range * range ||
        (a.cooldown <= 0 && a.vy === 0 && a.vx * a.vx + a.vz * a.vz < 0.001 && Math.abs(a.spin) < 0.25)
      ) {
        a.rest();
        this.awake[i] = this.awake[this.awake.length - 1];
        this.awake.pop();
      } else a.paint(a);
    }
  }
}
