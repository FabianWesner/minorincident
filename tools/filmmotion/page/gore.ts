// What comes off: a cut limb that flies, tumbles and comes to rest, and the blood, as drops of many sizes, drawn out along their flight, that leave flat spots on the ground.
import { BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3 } from 'three/webgpu';
import { sever, type Known } from '../../filmlab/cut';
import { dress, type Figure as Model } from '../../filmlab/figure';
import type { Shared } from '../../filmlab/surfaces';
import type { World } from '../core/world';

export type Piece = { limb: string; mesh: Group; x: Vector3; was: Vector3; q: Quaternion; wasQ: Quaternion; v: Vector3; w: Vector3; points: Vector3[]; size: Vector3; still: number; /** The way it is thinnest, as long as it is thin; none when it is round. */ side?: Vector3; /** Seconds on the ground. */ down: number; tips?: boolean };
/** Where a piece lies, or, if it does not lie yet, falls from. */
export type Place = { x: Vector3; q?: Quaternion; lies: boolean };
type Drop = { x: Vector3; was: Vector3; v: Vector3; size: number; flat: number; wide: number; yaw: number };
type Spring = { source(o: Vector3, d: Vector3): void; size: number; left: number; next: number };
const most = 220, m4 = new Matrix4(), one = new Vector3(), a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3(), t = new Vector3(), q = new Quaternion(), up = new Vector3(0, 1, 0);

export class Gore {
  readonly root = new Group();
  pieces: Piece[] = [];
  private drops: Drop[] = [];
  private springs: Spring[] = [];
  /** Taken at the first cut and given back: an instanced mesh has a shader of its own, two are enough for all figures. */
  private spots?: InstancedMesh;
  static readonly spare: InstancedMesh[] = [];
  private oldest = 0;
  private seed = 5;
  /** Everything of it that is drawn, apart from the blood. */
  meshes() { return this.pieces.flatMap(p => p.mesh.children as Mesh[]); }
  /** Blood still runs from a place that has to be asked for. */
  get runs() { return this.springs.some(s => s.left > 0); }
  /** The limbs that lie about, for a crowd that draws them itself. Call after `show`. */
  crowd(put: (m: Mesh, at: Matrix4) => void) {
    for (const { mesh } of this.pieces) { mesh.visible = false; mesh.updateMatrix(); for (const m of mesh.children) put(m as Mesh, mesh.matrix); }
  }
  /** Every piece has come to rest. */
  get rests() { return this.pieces.every(p => p.still > 0.5); }
  /** No blood of its own: the game that shows it has some already. */
  dry() { this.free(); this.drops = []; this.springs = []; }
  /** Gives the blood back; the limbs stay. */
  free() { if (this.spots) { this.spots.removeFromParent(); this.spots.count = 0; Gore.spare.push(this.spots); this.spots = undefined; } }
  /** The blood of two figures, ready to be taken. */
  static fill(shared: Shared) {
    while (Gore.spare.length < 2) Gore.spare.push(Gore.blood(shared));
    return Gore.spare;
  }
  private static blood(shared: Shared) {
    const g = new SphereGeometry(1, 12, 8), material = new MeshStandardMaterial({ roughness: 0.92, color: '#7d0a12' });
    material.name = 'rubber_blood';
    g.setAttribute('uv', new BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    const spots = new InstancedMesh(g, material, most);
    spots.frustumCulled = false;
    spots.userData.rest = (g.attributes.position.array as Float32Array).slice();
    dress({ meshes: [spots] } as unknown as Model, shared);
    spots.count = 0;
    return spots;
  }
  private chance() { return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647; }
  clear() {
    for (const p of this.pieces) p.mesh.removeFromParent();
    this.pieces = []; this.drops = []; this.springs = []; this.oldest = 0;
    this.free();
  }
  /** How tall a piece is with `way` up. */
  private static tall(points: Vector3[], way: Vector3) {
    let lo = 1e9, hi = -1e9;
    for (const p of points) { const s = p.dot(way); lo = Math.min(lo, s); hi = Math.max(hi, s); }
    return hi - lo;
  }
  /** The way a piece is thinnest, as long as it is thin. */
  static side(points: Vector3[]) {
    let side = up, thin = 1e9;
    for (let i = 0; i < 200; i++) {
      const y = 1 - (i + 0.5) / 200, r = Math.sqrt(1 - y * y), way = new Vector3(Math.cos(i * 2.39996) * r, y, Math.sin(i * 2.39996) * r), t = Gore.tall(points, way);
      if (t < thin) { thin = t; side = way; }
    }
    return side.clone().multiplyScalar(thin);
  }
  /** `trunk`: the middle of the body, limbs fly away from it and not through the face. */
  cut(model: Model, limb: string, shared: Shared, trunk: Vector3, known?: Known) {
    const { piece, size, source } = sever(model, limb, shared, known), o = new Vector3(), d = new Vector3();
    source(o, d);
    if (!this.spots) this.root.add((this.spots = Gore.spare.pop() ?? Gore.blood(shared)));
    const box = new Vector3(), points: Vector3[] = [], lo = new Vector3(), v = new Vector3();
    // Corners of the hull in many directions carry the piece on the ground.
    const all = piece.children.filter(x => !/^film_eye/.test(((x as Mesh).material as { name: string }).name)) as Mesh[];
    for (let i = 0; i < 42; i++) {
      const y = 1 - (2 * (i + 0.5)) / 42, r = Math.sqrt(1 - y * y), way = new Vector3(Math.cos(i * 2.39996) * r, y, Math.sin(i * 2.39996) * r);
      let far = -1e9;
      const best = new Vector3();
      for (const x of all) {
        // sever() bakes packed XYZ. Keep the same every-other corner
        // samples and strict tie order in all 42 directions.
        const p = x.geometry.attributes.position.array;
        for (let k = 0; k < p.length; k += 6) {
          const s = p[k] * way.x + p[k + 1] * way.y + p[k + 2] * way.z;
          if (s > far) { far = s; best.set(p[k], p[k + 1], p[k + 2]); }
        }
      }
      points.push(best); box.max(v.copy(best).max(lo.copy(best).negate()));
    }
    // The crowd batches the children. A retry can draw this group before its first crowd pass.
    if (shared.crowd) piece.visible = false;
    this.root.add(piece);
    const head = limb === 'head', flat = new Vector3(d.x, 0, d.z), out = new Vector3(o.x - trunk.x, 0, o.z - trunk.z);
    if (!head && out.lengthSq() > 1e-4) flat.multiplyScalar(0.25).add(out.normalize());
    if (flat.lengthSq() < 0.05) flat.set(piece.position.x - o.x, 0, piece.position.z - o.z);
    if (flat.lengthSq() < 1e-4) flat.set(0.3, 0, 1);
    flat.normalize();
    // A big head sits deep in the collar and has further to go.
    const speed = head ? 1.1 : 2.3, rise = head ? 3 * Math.max(1, Math.sqrt(box.y / 0.17)) : /^(arm|fore)/.test(limb) ? 1.3 : 1.9;
    const burst = head ? d : d.clone().multiplyScalar(0.6).addScaledVector(flat, 0.7).normalize();
    this.pieces.push({ limb, mesh: piece, x: piece.position.clone(), was: piece.position.clone(), q: new Quaternion(), wasQ: new Quaternion(), v: flat.clone().multiplyScalar(speed).setY(rise), w: new Vector3(-flat.z, 0.5, flat.x).multiplyScalar(-4), points, size: box, still: 0, down: 0, side: head ? undefined : Gore.side(points) });
    for (let i = 0; i < 70; i++) this.spill(o, burst, size, 4.2);
    this.springs.push({ source, size, left: 3.2, next: 0.1 });
  }
  /** Puts the piece cut last where it was found, at rest. */
  settle({ x, q: turned, lies }: Place, world: World) {
    const p = this.pieces[this.pieces.length - 1];
    p.x.copy(x); if (turned) p.q.copy(turned);
    p.v.set(0, 0, 0); p.w.set(0.6, 0, 0.8); p.still = p.down = 0;
    for (let k = 0; k < 240 && !lies && p.still <= 0.5; k++) this.roll(p, 1 / 60, world);
    p.v.set(0, 0, 0); p.w.set(0, 0, 0);
    p.was.copy(p.x); p.wasQ.copy(p.q); p.still = 1;
  }
  /** Something drives a piece on. */
  drive(p: Piece, v: Vector3) {
    p.v.copy(v); p.w.set(v.z, 0, -v.x).multiplyScalar(3);
    p.still = p.down = 0;
  }
  private spill(o: Vector3, d: Vector3, size: number, speed: number) {
    const v = new Vector3(this.chance() - 0.5, this.chance() - 0.2, this.chance() - 0.5).multiplyScalar(1.3).add(d).multiplyScalar(speed * (0.35 + 0.65 * this.chance())), x = o.clone().addScaledVector(d, size * 0.4).addScaledVector(v, 0.01);
    const drop = { x, was: x.clone(), v, size: Math.min(size, 0.09) * (0.035 + 0.13 * this.chance() ** 4), flat: 0, wide: 2.2 + 2.6 * this.chance(), yaw: this.chance() * 6 };
    if (this.drops.length < most) this.drops.push(drop); else this.drops[this.oldest++ % most] = drop;
  }
  tick(dt: number, world: World) {
    for (const s of this.springs) {
      if ((s.left -= dt) < 0 || (s.next -= dt) > 0) continue;
      s.next = 0.05 + 0.16 * (1 - s.left / 3.2);
      s.source(a, b);
      this.spill(a.clone(), b.clone(), s.size, 0.5 + s.left * 0.45);
    }
    for (const d of this.drops) {
      d.was.copy(d.x);
      if (d.flat) { d.flat = Math.min(1, d.flat + dt * 9); continue; }
      d.v.y -= 9.8 * dt;
      d.x.addScaledVector(d.v, dt);
      const y = world.top(d.x.x, d.x.z, d.was.y + 0.05);
      if (d.x.y <= y + 0.004) { d.x.y = y + 0.002; d.flat = 0.01; }
    }
    for (const p of this.pieces) this.roll(p, dt, world);
  }
  /** One free body: gravity, blows from the ground at the corners of its hull, friction. */
  private roll(p: Piece, dt: number, world: World) {
    p.was.copy(p.x); p.wasQ.copy(p.q);
    if (p.still > 0.5) return;
    const { size: s } = p, I = one.set(s.y * s.y + s.z * s.z, s.x * s.x + s.z * s.z, s.x * s.x + s.y * s.y).multiplyScalar(0.3).clone().addScalar(2e-4), turn = new Quaternion();
    let touched = 0;
    const softer = (x: Vector3) => x.applyQuaternion(turn.copy(p.q).invert()).divide(I).applyQuaternion(p.q);
    for (let step = 0; step < 4; step++) {
      const h = dt / 4;
      p.v.y -= 9.8 * h;
      p.x.addScaledVector(p.v, h);
      const l = p.w.length();
      if (l > 1e-5) p.q.premultiply(turn.setFromAxisAngle(a.copy(p.w).divideScalar(l), l * h)).normalize();
      let deep = 0, touch = 0;
      for (const at of p.points) {
        const r = b.copy(at).applyQuaternion(p.q), y = world.top(p.x.x + r.x, p.x.z + r.z, p.x.y + 0.05), low = y - (p.x.y + r.y);
        if (low < 0) continue;
        deep = Math.max(deep, low); touch++;
        c.crossVectors(p.w, r).add(p.v);
        if (c.y >= 0) continue;
        n.crossVectors(r, up); softer(n); t.crossVectors(n, r);
        const push = (-c.y * (c.y < -0.7 ? 1.32 : 1)) / (1 + t.y);
        this.kick(p, r, a.set(0, push, 0), softer);
        c.crossVectors(p.w, r).add(p.v).setY(0);
        const slide = c.length();
        if (slide > 1e-4) {
          c.divideScalar(slide); n.crossVectors(r, c); softer(n); t.crossVectors(n, r);
          this.kick(p, r, a.copy(c).multiplyScalar(-Math.min(slide / (1 + t.dot(c)), push * 0.7)), softer);
        }
      }
      touched += touch;
      if (deep > 0.001) p.x.y += (deep - 0.001) * 0.5;
      if (touch) { p.w.multiplyScalar(1 - (3.5 + (p.tips ? 0 : Math.max(0, p.down - 2.5) * 5)) * h); /* it does not rock for ever */ p.v.multiplyScalar(1 - 0.8 * h); }
    }
    if (touched) p.down += dt;
    // On its cut end, or on the calf with the toes in the air, a piece stands like a signpost: it tips over until it lies on its flat side.
    const going = p.tips; p.tips = false;
    if (p.side && touched && p.down < 6 && Math.abs(b.copy(p.side).applyQuaternion(p.q).normalize().y) < (going ? 0.8 : 0.6) && Gore.tall(p.points, a.copy(up).applyQuaternion(turn.copy(p.q).invert())) > p.side.length() * 1.35) {
      if (b.y < 0) b.negate();
      p.w.addScaledVector(c.crossVectors(b, up).normalize(), 40 * (1 + p.down * 0.5) * dt);
      p.tips = true; p.still = 0;
      return;
    }
    p.still = p.v.lengthSq() < 0.01 && p.w.lengthSq() < 0.25 ? p.still + dt : 0;
  }
  private kick(p: Piece, r: Vector3, push: Vector3, softer: (x: Vector3) => Vector3) {
    p.v.add(push);
    p.w.add(softer(new Vector3().crossVectors(r, push)));
  }
  show(k: number) {
    for (const p of this.pieces) { p.mesh.position.lerpVectors(p.was, p.x, k); p.mesh.quaternion.slerpQuaternions(p.wasQ, p.q, k); }
    if (!this.spots) return;
    const { spots } = this;
    spots.count = this.drops.length;
    spots.visible = this.drops.length > 0;
    this.drops.forEach((d, i) => {
      a.lerpVectors(d.was, d.x, k);
      if (d.flat) { q.setFromAxisAngle(up, d.yaw); b.set(d.size * (1 + d.wide * d.flat), d.size * (0.12 + 0.6 * (1 - d.flat)), d.size * (1 + d.wide * 0.7 * d.flat)); }
      else { const s = d.v.length(), long = Math.min(3.2, s * 0.8); q.setFromUnitVectors(up, c.copy(d.v).divideScalar(s || 1)); b.set(1 - long * 0.12, 1 + long, 1 - long * 0.12).multiplyScalar(d.size); }
      spots.setMatrixAt(i, m4.compose(a, q, b));
    });
    spots.instanceMatrix.needsUpdate = true;
  }
}
