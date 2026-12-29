/**
 * l9-train (PO 2026-12-17: "A burning, wrecked train that just keeps going in a circle"): the loop's track, the wrecked burning train
 * (scorched locomotive, a gutted coach, a boxcar and an open wagon), its fires, smoke and wheel sparks, and the crossing signals that
 * flash while it comes. Pose = `trainCars(tick)`; render only, the sim owns every contact (driving/train.ts).
 */
import {
  AdditiveBlending,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  Sprite,
  SpriteMaterial,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  SphereGeometry,
  type BufferGeometry,
} from 'three/webgpu';
import { Rng } from '../../../core/Rng';
import { crossing } from '../../../content/districts/crossing';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import { Sculpt } from '../../../render/props/Sculpt';
import { particleShape } from '../../../render/vfx/FxPool';
import { loopPoint, railCrossings, trainCars, trainLoopLength, trainNear, trainTuning, type TrainCar } from '../driving/trainLoop';
import { attribute, positionGeometry, varying } from 'three/tsl';
import { noise } from '../../../render/SurfaceDetail';
import { locomotive, wagon, railTop, gauge, axleOffset } from './rollingStock';
import { signals } from './switchback';

// Leave room for half a locomotive inside the 72 m painted horizon.
const horizonDepth = 63,
  sightRange = 390;
const iron = '#433d48',
  chrome = '#8f8a84',
  ballast = '#544850',
  wood = ['#5c4232', '#6b4a38', '#4a3a30'];
/** The loop's railbed in ~150 m pieces; the level-crossing kits carry the rails over the routes. */
function railbeds(low: boolean): Sculpt[] {
  const gaps = railCrossings.filter(c => c.line).map(c => ({ s: c.s, half: crossing.routes.find(r => r.id === c.route)!.width / 2 + 3.4 }));
  const open = (s: number) => !gaps.some(g => Math.abs(s - g.s) < g.half);
  const out: Sculpt[] = [];
  const step = 3,
    pitch = low ? 1.1 : 0.714,
    rng = new Rng(9, 'l9-train-bed');
  let s = new Sculpt(6);
  for (let at = 0, n = 0; at < trainLoopLength; at += step, n++) {
    if (n % 50 === 0 && n) {
      out.push(s);
      s = new Sculpt(6);
    }
    const mid = at + step / 2;
    if (!open(mid)) continue;
    const a = loopPoint(at),
      b = loopPoint(Math.min(at + step, trainLoopLength)),
      cx = (a.x + b.x) / 2,
      cz = (a.z + b.z) / 2,
      yaw = -Math.atan2(b.z - a.z, b.x - a.x);
    const len = Math.hypot(b.x - a.x, b.z - a.z) + 0.04;
    // Local box frame: x along the track (yaw), z across it.
    const across = (u: number) => [cx - ((b.z - a.z) / len) * u, cz + ((b.x - a.x) / len) * u] as const;
    s.box(ballast, [cx, 0.04, cz], [len, 0.09, 3.2], 0, yaw);
    for (const k of [-1, 1]) {
      const [rx, rz] = across(k * gauge);
      s.box(iron, [rx, 0.17, rz], [len, 0.14, 0.12], 0, yaw);
      s.box(chrome, [rx, railTop - 0.02, rz], [len, 0.04, 0.14], 0, yaw);
    }
    for (let t = 0; t < step; t += pitch) {
      const p = loopPoint(at + t + pitch / 2);
      const sy = -Math.atan2(p.dz, p.dx);
      s.box(wood[Math.floor(rng.next() * 3)], [p.x, 0.1, p.z], [0.28, 0.12, 2.5], 0, sy + (rng.next() - 0.5) * 0.05);
    }
  }
  out.push(s);
  return out;
}

/** Fire positions per car (car-local x, roof height) and their radius. */
const fireSpots: readonly (readonly [number, number, number])[][] = [
  [
    [-3.5, 3.9, 1.2],
    [5.2, 4.6, 0.9],
  ],
  [
    [0, 3.9, 1.3],
    [-4, 3.9, 0.8],
  ],
  [[0, 4.2, 1.1]],
  [
    [-2.5, 3.0, 1.3],
    [3, 3.0, 1.1],
  ],
];

/** Mipmapped hot cores keep the roofline legible when a flame is only a few pixels tall. */
function distantFlame(): DataTexture {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  for (let row = 0; row < size; row++) {
    const y = (row + 0.5) / size;
    const rise = Math.max(0, y - 0.32);
    for (let col = 0; col < size; col++) {
      const x = (col + 0.5) / size - 0.5;
      const drift = rise * (0.25 + 0.08 * Math.sin(y * 19));
      const core = Math.max(0, 1 - Math.hypot((x + drift) / 0.18, (y - 0.32) / 0.54));
      const tip = Math.max(0, 1 - Math.hypot((x - 0.15 + drift) / 0.1, (y - 0.32) / 0.34));
      const heat = y < 0.24 ? 0 : Math.min(1, 2 * Math.max(core, tip));
      const halo = Math.max(0, 1 - Math.hypot(x, y - 0.44) * 2) ** 2;
      const offset = (row * size + col) * 4;
      pixels[offset] = 255;
      pixels[offset + 1] = 30 + 178 * heat;
      pixels[offset + 2] = 6 + 75 * heat;
      pixels[offset + 3] = 255 * Math.max(heat, halo * 0.78);
    }
  }
  const map = new DataTexture(pixels, size, size);
  map.generateMipmaps = true;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

export class TrainView implements LevelView {
  readonly object = new Group();
  private readonly cars: Group[] = [];
  private readonly geometries: BufferGeometry[] = [];
  private readonly lamps: { mesh: Mesh; seed: number; s: number }[] = [];
  private readonly lampOn: MeshBasicNodeMaterial;
  private readonly lampOff: MeshBasicNodeMaterial;
  private readonly glow: MeshBasicNodeMaterial;
  private readonly paint;
  private readonly roofFires: Sprite[][] = [];
  // The smoke and flame pool is culled at the cab far plane. Keep a soft,
  // depth-tested orange core on the projected roof through the transition.
  private readonly embers = new SpriteMaterial({
    map: distantFlame(),
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  private readonly low: boolean;
  private fireKeys: number[] = [];
  private sparkAt = 0;
  private readonly rng = new Rng(17, 'l9-train-sparks');
  constructor(private readonly host: LevelViewHost) {
    this.low = host.quality() === 'low';
    const finish = host.materials!.fromVertexColors('crossing:train');
    this.glow = new MeshBasicNodeMaterial({ vertexColors: true });
    this.lampOn = new MeshBasicNodeMaterial({ color: '#ff2a12' });
    this.lampOff = new MeshBasicNodeMaterial({ color: '#2a0806' });
    for (const bed of railbeds(this.low)) this.add(bed.geometry(), finish, this.object).receiveShadow = true;
    // Paint flakes and smoke stains must move with the metal.
    const p = varying(positionGeometry);
    const uv = p.xy.add(p.z.mul(0.73));
    const ash = noise(uv.mul(1.25))
      .mul(0.72)
      .add(noise(uv.mul(24)).mul(0.28));
    const enamel = attribute('color', 'vec3').mul(ash.smoothstep(0.26, 0.64).mul(0.85).add(0.23));
    this.paint = host.materials!.shaded(enamel, enamel.mul(0.19));
    for (let i = 0; i < trainTuning.cars.length; i++) {
      const group = new Group(),
        { body, glow } = i === 0 ? locomotive(this.low) : wagon(i, this.low);
      const mesh = this.add(body.geometry(), this.paint, group);
      mesh.castShadow = mesh.receiveShadow = true;
      this.add(glow.geometry(), this.glow, group);
      const fires: Sprite[] = [];
      this.roofFires.push(fires);
      for (const [x, y] of fireSpots[i]) {
        if (this.low && fires.length) break;
        const ember = new Sprite(this.embers);
        ember.position.set(x, y + 1, 0);
        fires.push(ember);
        group.add(ember);
      }
      this.cars.push(group);
      this.object.add(group);
    }
    const bulb = new SphereGeometry(0.15, 10, 8);
    this.geometries.push(bulb);
    for (const c of railCrossings) {
      if (!c.line) continue;
      for (const lens of signals(crossing.routes.find(r => r.id === c.route)!, c.x)) {
        const mesh = new Mesh(bulb, this.lampOff);
        mesh.position.set(lens.x, lens.y, lens.z);
        this.object.add(mesh);
        this.lamps.push({ mesh, seed: lens.seed, s: c.s });
      }
    }
  }
  private add(
    geometry: BufferGeometry,
    material: MeshBasicNodeMaterial | ReturnType<NonNullable<LevelViewHost['materials']>['fromVertexColors']>,
    parent: Group,
  ): Mesh {
    this.geometries.push(geometry);
    const mesh = new Mesh(geometry, material);
    parent.add(mesh);
    return mesh;
  }
  update(alpha = 1): void {
    const world = this.host.world,
      tick = world.tick - 1 + alpha,
      cars = trainCars(tick);
    for (const [i, c] of cars.entries()) {
      const g = this.cars[i];
      // Project distant cars inside the cab clipping plane, preserving their
      // angular size. Only the rolling stock moves, never the contacts or track.
      const eye = this.host.camera.position;
      const distance = Math.hypot(c.x - eye.x, c.z - eye.z);
      const scale = Math.min(1, horizonDepth / Math.max(distance, 1));
      g.visible = distance < sightRange;
      g.position.set(c.x, 0, c.z).lerp(eye, 1 - scale);
      g.scale.setScalar(scale);
      g.children[0].castShadow = scale === 1;
      g.rotation.y = c.yaw;
      const fade = Math.min(1, Math.max(0, (distance - horizonDepth) / 30), (sightRange - distance) / 45);
      for (let j = 0; j < this.roofFires[i].length; j++) {
        const ember = this.roofFires[i][j];
        const radius = fireSpots[i][j][2] * fade;
        ember.visible = radius > 0;
        ember.scale.set(7 * radius, (7 + 1.2 * Math.sin(tick * 0.21 + j + i * 5)) * radius, 1);
      }
    }
    // Crossing signals: alternate pairs at ~1.4 Hz while the train comes or is over the crossing.
    const blink = Math.floor((tick / 60) * 2.8) % 2;
    for (const lamp of this.lamps) {
      const on = trainNear(Math.floor(tick), lamp.s, trainTuning.warnSeconds, 4) && blink === lamp.seed;
      lamp.mesh.material = on ? this.lampOn : this.lampOff;
    }
    this.fires(cars);
    this.sparks(cars);
  }
  private fires(cars: readonly TrainCar[]): void {
    const blasts = this.host.vfx()?.blasts;
    if (!blasts) return;
    const keys: number[] = [];
    for (const [i, c] of cars.entries())
      for (const [j, [x, y, radius]] of fireSpots[i].entries()) {
        if (this.low && j > 0) continue;
        const key = -6_000_000 - i * 10 - j;
        keys.push(key);
        blasts.movingFire(key, { x: c.x + c.dx * x, y, z: c.z + c.dz * x, radius });
      }
    for (const key of this.fireKeys) if (!keys.includes(key)) blasts.movingFire(key, null);
    this.fireKeys = keys;
  }
  /** Brake-shoe sparks off the wheels (the wreck drags its seized axles). */
  private sparks(cars: readonly TrainCar[]): void {
    const vfx = this.host.vfx();
    if (!vfx) return;
    const now = vfx.time;
    if (now - this.sparkAt < (this.low ? 0.12 : 0.04)) return;
    this.sparkAt = now;
    const focus = this.host.camera.position;
    for (const c of cars) {
      if (Math.hypot(c.x - focus.x, c.z - focus.z) > 140) continue;
      const along =
          (this.rng.next() < 0.5 ? -1 : 1) * 2 * c.halfLength * trainTuning.bogie + (this.rng.next() < 0.5 ? -axleOffset : axleOffset),
        side = this.rng.next() < 0.5 ? -1 : 1;
      const x = c.x + c.dx * along - c.dz * side * gauge,
        z = c.z + c.dz * along + c.dx * side * gauge;
      for (let k = this.low ? 2 : 5; k > 0; k--)
        vfx.particles.spawn(
          now,
          0.35 + this.rng.next() * 0.3,
          x,
          railTop + 0.05,
          z,
          -c.dx * (3 + this.rng.next() * 4) - c.dz * side * (2 + this.rng.next() * 3),
          1 + this.rng.next() * 2.5,
          -c.dz * (3 + this.rng.next() * 4) + c.dx * side * (2 + this.rng.next() * 3),
          0.105 + this.rng.next() * 0.075,
          particleShape.spark,
          this.rng.next() < 0.4 ? 0xffe08a : 0xffa040,
          9.81,
          3,
        );
    }
  }
  dispose(): void {
    const blasts = this.host.vfx()?.blasts;
    for (const key of this.fireKeys) blasts?.movingFire(key, null);
    this.fireKeys = [];
    for (const g of this.geometries) g.dispose();
    this.embers.map?.dispose();
    this.embers.dispose();
    this.paint.dispose();
    this.glow.dispose();
    this.lampOn.dispose();
    this.lampOff.dispose();
    this.object.removeFromParent();
  }
}
