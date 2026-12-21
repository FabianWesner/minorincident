import { Vector3 } from 'three/webgpu';
import { NailBatch } from '../characters/combat/Nails';
type Point = { x: number; y: number; z: number };

const burst = 4;
const capacity = 64;
const spacing = 0.023;

/** One gameplay round has a short train of steel glints. Each starts at the
 * muzzle, ends at cover and sheds its motion streak on contact. Flesh contacts
 * use the actual lodged wound so a moving victim takes the nail along. */
export class NailStream extends NailBatch {
  private readonly tip = new Vector3();
  private until = -Infinity;
  private readonly slots = Array.from({ length: capacity }, () => ({
    start: new Vector3(),
    axis: new Vector3(),
    time: -Infinity,
    length: 0,
    speed: 0,
    stick: false,
  }));
  private next = 0;
  constructor() {
    super();
    this.mesh.name = 'nail-stream';
    this.reset();
  }

  fire(time: number, muzzle: Point, ray: Point, distance: number, speed: number, stick: boolean) {
    if (distance <= 0.01) return;
    for (let i = 0; i < burst; i++) {
      const slot = this.slots[this.next];
      this.next = (this.next + 1) % capacity;
      slot.start.copy(muzzle);
      const side = (i - 1.5) * Math.min(0.027, distance * 0.006);
      slot.axis.copy(ray).multiplyScalar(distance);
      slot.axis.x -= ray.z * side;
      slot.axis.z += ray.x * side;
      slot.axis.y += (i % 2 ? 1 : -1) * side;
      slot.length = slot.axis.length();
      slot.axis.normalize();
      slot.time = time + i * spacing;
      slot.speed = speed;
      slot.stick = stick;
      this.until = Math.max(this.until, slot.time + slot.length / speed + (stick ? 0.96 : 0));
    }
  }

  update(time: number) {
    if (time > this.until && !this.mesh.visible) return;
    this.mesh.count = 0;
    for (const s of this.slots) {
      const age = time - s.time;
      if (age < 0 || age > 1.6) continue;
      const embedded = age - s.length / s.speed;
      if (embedded >= 0 && (!s.stick || embedded >= 0.96)) continue;
      const fade = Math.min(1, (0.96 - embedded) / 0.35);
      const tip = Math.min(s.length, age * s.speed);
      const length = Math.min(tip, embedded < 0 ? 0.215 : 0.078 * fade);
      if (length <= 0) continue;
      this.draw(this.tip.copy(s.start).addScaledVector(s.axis, tip), s.axis, length, fade, embedded < 0);
    }
    this.mesh.visible = this.mesh.count > 0;
  }

  reset() {
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.until = -Infinity;
    for (const s of this.slots) s.time = -Infinity;
  }
}
