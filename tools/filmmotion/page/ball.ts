// What is thrown: a ball that lies in the hand until the arm is stretched, flies, and is felt where it hits.
import { Mesh, SphereGeometry, Vector3, type Material } from 'three/webgpu';
import type { Figure } from '../core/figure';
import { qrot } from '../core/math';
import type { World } from '../core/world';
import type { Doll } from './doll';

const size = 0.055, fall = 9.81;
/** The body whose skin it touches: the nearest of its points. -1: none. */
function touched(f: Figure, p: Vector3) {
  let found = -1, least = (size + 0.04) ** 2;
  const { X, Q, alive } = f.body, v = [0, 0, 0];
  for (let b = 0; b < 16; b++) {
    const x = p.x - X[b * 3], y = p.y - X[b * 3 + 1], z = p.z - X[b * 3 + 2], c = f.s.com[b], o = b * 4;
    if (!alive[b] || x * x + y * y + z * z > 0.36) continue;
    qrot(v, [-Q[o], -Q[o + 1], -Q[o + 2], Q[o + 3]], [x, y, z]);
    // The points of a large head lie far apart: its inside counts as well.
    const deep = Math.max(0, Math.hypot(x, y, z) - 0.7 * f.s.radius[b]) ** 2;
    if (deep < least) (least = deep), (found = b);
    const s = f.s.shell[b];
    for (let i = 0; i < s.length; i += 3) {
      const d = (s[i] - c[0] - v[0]) ** 2 + (s[i + 1] - c[1] - v[1]) ** 2 + (s[i + 2] - c[2] - v[2]) ** 2;
      if (d < least) (least = d), (found = b);
    }
  }
  return found;
}
/** Seconds a ball lies about, and how long it takes to go. */
const stays = 7, goes = 0.5;
/** Two balls: while the next one is in the hand the last one goes. */
export class Ball {
  private readonly pair: Shot[];
  constructor(paint: Material) {
    const shape = new SphereGeometry(size, 24, 16);
    this.pair = [new Shot(shape, paint), new Shot(shape, paint)];
  }
  get meshes() { return this.pair.map(s => s.mesh); }
  /** Once per tick, after the figures. */
  tick(dt: number, world: World, me: Doll, foe?: Doll) {
    // Two ticks before the arm is stretched the hand is fastest and level; at `hitAt` it falls already.
    const a = me.figure.actor, ready = a.name === 'throw' && a.t < a.hitAt - 0.03;
    if (ready && this.pair[0].by !== me) {
      this.pair[0].leave();
      this.pair.reverse();
      this.pair[0].take(me);
    }
    for (const s of this.pair) s.tick(dt, world, me, foe, ready && s === this.pair[0]);
  }
  show(t: number) { for (const s of this.pair) s.show(t); }
}
class Shot {
  readonly mesh: Mesh;
  by?: Doll;
  private readonly v = new Vector3();
  private readonly p = new Vector3();
  private readonly was = new Vector3();
  private flies = false;
  /** Seconds since it left the hand. */
  private age = 0;
  /** The face it was thrown at, and the seconds until it gets there. */
  private readonly face = new Vector3();
  private left = 0;
  constructor(shape: SphereGeometry, paint: Material) {
    this.mesh = new Mesh(shape, paint);
    this.mesh.castShadow = true;
    this.mesh.visible = false;
  }
  take(me: Doll) { this.by = me; this.flies = false; this.age = 0; this.mesh.visible = true; }
  leave() { this.age = Math.max(this.age, stays); }
  private grip() {
    const hand = this.by!.model.bone('weaponSocketR')!, { mesh, p, was } = this;
    hand.updateWorldMatrix(true, false);
    hand.getWorldPosition(mesh.position);
    // The page moves the whole scene under the camera.
    mesh.parent!.updateWorldMatrix(true, false);
    mesh.parent!.worldToLocal(mesh.position);
    p.copy(mesh.position); was.copy(p);
  }
  tick(dt: number, world: World, me: Doll, foe: Doll | undefined, ready: boolean) {
    const { p, v, was } = this;
    was.copy(p);
    if (ready || !this.mesh.visible) return;
    if (this.by && this.by !== me) {
      // Who held it is gone: it drops where the hand was.
      this.by = undefined; this.flies = true; this.left = 0;
      v.set(0, 0, 0);
    } else if (this.by) {
      // Let go: in an arc to the other's face, or some metres ahead. From the hand of this very tick, not of the last picture.
      me.show(1);
      this.grip();
      this.by = undefined; this.flies = true;
      const i = me.figure.intent, X = foe?.figure.body.X, to = X && !foe!.figure.dead ? new Vector3(X[9], X[10] + 0.2 * foe!.figure.s.radius[3], X[11]) : new Vector3(i.x + Math.sin(i.yaw) * 5, 0.3, i.z + Math.cos(i.yaw) * 5);
      const time = Math.max(0.08, p.distanceTo(to) / 9);
      v.copy(to).sub(p).divideScalar(time); v.y += (fall * time) / 2;
      this.face.copy(to); this.left = foe ? time : 0;
    }
    if ((this.age += dt) > stays + goes) return void (this.mesh.visible = false);
    if (!this.flies) return;
    v.y -= fall * dt;
    // The thrower saw which way the head was swaying: the ball goes along with it.
    if (foe && this.left > 0) {
      const X = foe.figure.body.X, a = Math.min(1, dt / this.left), y = X[10] + 0.2 * foe.figure.s.radius[3];
      p.x += (X[9] - this.face.x) * a; p.y += (y - this.face.y) * a; p.z += (X[11] - this.face.z) * a;
      this.face.lerp(new Vector3(X[9], y, X[11]), a);
    }
    this.left -= dt;
    const f = foe?.figure, hits = f && v.length() > 3;
    // In short bits, so that it is felt at the skin and not somewhere inside.
    for (let k = 0; k < 6; k++) {
      p.addScaledVector(v, dt / 6);
      const b = hits ? touched(f, p) : -1;
      if (b < 0) continue;
      const d = v.clone().normalize(), m = f!.s.total * 0.45, X = f!.body.X, n = new Vector3(p.x - X[b * 3], p.y - X[b * 3 + 1], p.z - X[b * 3 + 2]).normalize();
      f!.hit(b, [p.x, p.y, p.z], [d.x * m, d.y * m, d.z * m]);
      v.addScaledVector(n, -1.35 * Math.min(0, v.dot(n))).multiplyScalar(0.45);
      break;
    }
    const floor = world.top(p.x, p.z, p.y + 0.02) + size;
    if (p.y < floor) {
      // Against the side of a box it comes back, on a floor it bounces and rolls out.
      if (floor - p.y > 0.09) (v.x *= -0.4), (v.z *= -0.4), p.copy(was);
      else {
        p.y = floor;
        v.y = v.y < -0.6 ? -v.y * 0.5 : 0;
        v.x *= 0.985; v.z *= 0.985;
        if (v.length() < 0.05) this.flies = false;
      }
    }
  }
  show(t: number) {
    const { mesh, age } = this;
    if (!mesh.visible) return;
    if (this.by) this.grip();
    else mesh.position.lerpVectors(this.was, this.p, t);
    // It goes by growing small where it lies, and its shadow with it.
    const k = Math.min(1, Math.max(0, (age - stays) / goes)), left = Math.max(0.001, 1 - k * k * (3 - 2 * k));
    mesh.scale.setScalar(left);
    mesh.position.y -= size * (1 - left);
  }
}
