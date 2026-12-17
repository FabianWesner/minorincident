/**
 * l9-train (PO 2026-12-17: "A burning, wrecked train that just keeps going in a circle"): the loop's track, the wrecked burning train
 * (scorched locomotive, a gutted coach, a boxcar and an open wagon), its fires, smoke and wheel sparks, and the crossing signals that
 * flash while it comes. Pose = `trainCars(tick)`; render only, the sim owns every contact (driving/train.ts).
 */
import { Group, Mesh, MeshBasicNodeMaterial, SphereGeometry, type BufferGeometry } from 'three/webgpu';
import { Rng } from '../../../core/Rng';
import { crossing } from '../../../content/districts/crossing';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import { Sculpt } from '../../../render/props/Sculpt';
import { particleShape } from '../../../render/vfx/FxPool';
import { loopPoint, railCrossings, trainCars, trainLoopLength, trainNear, trainTuning, type TrainCar } from '../driving/trainLoop';
import { signals } from './switchback';

const iron = '#433d48',
  chrome = '#8f8a84',
  ballast = '#544850',
  wood = ['#5c4232', '#6b4a38', '#4a3a30'];
const soot = '#24201f',
  char = '#33292a',
  rust = ['#6e3b26', '#7d4528', '#5a3324'],
  livery = '#8c2f22',
  ember = '#ff7a2a',
  glass = '#9fb6bf';
const gauge = 0.79,
  railTop = 0.25;

/** The loop's railbed in ~150 m pieces; the level-crossing kits carry the rails over the routes. */
function railbeds(low: boolean): Sculpt[] {
  const gaps = railCrossings
    .filter(c => c.line)
    .map(c => ({ s: c.s, half: crossing.routes.find(r => r.id === c.route)!.width / 2 + 3.4 }));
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

/** Car-local frame: +x forward (the nose), y up, z across. Wheels on the rails. */
function bogies(s: Sculpt, length: number) {
  for (const x of [-length * trainTuning.bogie, length * trainTuning.bogie]) {
    s.box(soot, [x, 0.75, 0], [2.6, 0.5, 2.3]);
    for (const ax of [-0.75, 0.75])
      for (const k of [-1, 1]) s.rod(iron, [x + ax, 0.62, k * gauge - 0.1], [x + ax, 0.62, k * gauge + 0.1], 0.45, 0.45, 10);
  }
  s.box(iron, [0, 1.15, 0], [length - 0.2, 0.32, 2.9]);
}

function locomotive(low: boolean): { body: Sculpt; glow: Sculpt } {
  const s = new Sculpt(8),
    g = new Sculpt(6),
    L = trainTuning.cars[0];
  bogies(s, L);
  // Long hood, scorched black with blistered red livery left low on the flanks.
  s.box(char, [-2.2, 2.55, 0], [10.6, 2.5, 2.5], 0.06);
  for (const k of [-1, 1]) {
    s.box(livery, [-3.6, 1.75, k * 1.26], [6.2, 0.5, 0.03]);
    s.box(rust[1], [0.8, 1.7, k * 1.26], [2.4, 0.55, 0.03]);
    for (let i = 0; i < 6; i++) s.box(i % 2 ? soot : rust[i % 3], [-6.4 + i * 1.6, 2.9, k * 1.27], [0.9, 0.7 + (i % 3) * 0.2, 0.03]);
    // Louvres burned through: the fire inside shows.
    for (let i = 0; i < 4; i++) g.box(ember, [-6 + i * 1.9, 2.55, k * 1.255], [0.8, 0.45, 0.03]);
  }
  // Roof buckled by the heat: two dented panels.
  s.box(soot, [-4.6, 3.86, 0], [4.4, 0.18, 2.3], 0, 0.04);
  s.box(rust[2], [0.2, 3.8, 0.3], [3.6, 0.16, 1.8], 0, -0.06);
  // Cab: windows blown out (dark holes with glass teeth), the inside lit by the fire.
  s.box(char, [5.2, 2.9, 0], [4, 3.2, 3.0], 0.05);
  s.box(soot, [5.2, 4.55, 0], [4.2, 0.12, 3.1]);
  for (const k of [-1, 1]) {
    s.box('#0d0b0c', [5.6, 3.35, k * 1.505], [1.7, 1.0, 0.02]);
    g.box(ember, [5.6, 3.1, k * 1.49], [1.4, 0.45, 0.02]);
    if (!low) for (let i = 0; i < 3; i++) s.box(glass, [4.9 + i * 0.6, 3.82 - (i % 2) * 0.12, k * 1.52], [0.12, 0.22 + (i % 2) * 0.1, 0.02]);
  }
  s.box('#0d0b0c', [7.21, 3.4, 0], [0.02, 0.95, 2.3]);
  g.box(ember, [7.2, 3.15, 0.4], [0.02, 0.5, 1.2]);
  // Nose and the bent pilot.
  s.box(rust[0], [7.6, 1.55, 0], [0.8, 0.9, 2.9]);
  s.box(iron, [8.05, 0.75, 0], [0.4, 0.5, 2.8], 0, 0.08);
  s.egg('#3b302a', [7.25, 3.95, 0], [0.12, 0.16, 0.16], 6);
  return { body: s, glow: g };
}

function wagon(kind: number, low: boolean): { body: Sculpt; glow: Sculpt } {
  const s = new Sculpt(8),
    g = new Sculpt(6),
    L = trainTuning.cars[1],
    half = L / 2 - 0.3;
  bogies(s, L);
  if (kind === 1) {
    // Gutted passenger coach: every window a black hole, fire behind most, the roof torn open over the middle.
    s.box(char, [0, 2.55, 0], [L - 0.6, 2.5, 2.9], 0.05);
    for (const k of [-1, 1]) {
      for (let i = 0; i < 8; i++) {
        const x = -half + 0.9 + i * 1.45;
        s.box('#0d0b0c', [x, 2.9, k * 1.455], [1.0, 0.85, 0.02]);
        if (i % 3 !== 1) g.box(ember, [x, 2.7, k * 1.445], [0.85, 0.4 + (i % 2) * 0.25, 0.02]);
        else if (!low) s.box(glass, [x - 0.3, 3.15, k * 1.465], [0.14, 0.3, 0.02]);
      }
      s.box(rust[0], [-2, 1.7, k * 1.46], [5, 0.3, 0.02]);
    }
    s.box(soot, [-4.2, 3.9, 0], [4.2, 0.16, 2.8]);
    s.box(soot, [4.4, 3.9, 0], [3.8, 0.16, 2.8], 0, 0.05);
    g.box(ember, [0.1, 3.78, 0], [4.2, 0.06, 2.4]);
  } else if (kind === 2) {
    // Boxcar: blistered paint, one door torn off, flames inside.
    s.box(rust[1], [0, 2.7, 0], [L - 0.6, 2.8, 2.9]);
    for (let i = 0; i < 9; i++) s.box(i % 2 ? soot : rust[2], [-half + 0.6 + i * 1.4, 2.7, 1.46], [0.12, 2.7, 0.04]);
    s.box('#0d0b0c', [0, 2.5, -1.455], [2.8, 2.3, 0.02]);
    g.box(ember, [0, 2.1, -1.445], [2.4, 1.3, 0.02]);
    s.box(soot, [0, 4.15, 0], [L - 0.4, 0.14, 3.0]);
  } else {
    // Open gondola heaped with burning wreckage.
    s.box(rust[2], [0, 1.95, 0], [L - 0.6, 1.3, 2.9]);
    s.box('#1a1617', [0, 2.5, 0], [L - 1, 0.2, 2.6]);
    const rng = new Rng(kind, 'l9-train-heap');
    for (let i = 0; i < (low ? 6 : 14); i++)
      s.box(i % 3 ? soot : rust[i % 3], [-half + 1 + rng.next() * (L - 3), 2.7 + rng.next() * 0.6, (rng.next() - 0.5) * 2], [0.8 + rng.next() * 1.4, 0.3 + rng.next() * 0.6, 0.4 + rng.next() * 0.9], 0, rng.next() * 3);
    g.box(ember, [0, 2.65, 0], [L - 2, 0.06, 2.2]);
  }
  return { body: s, glow: g };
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

export class TrainView implements LevelView {
  readonly object = new Group();
  private readonly cars: Group[] = [];
  private readonly geometries: BufferGeometry[] = [];
  private readonly lamps: { mesh: Mesh; seed: number; s: number }[] = [];
  private readonly lampOn: MeshBasicNodeMaterial;
  private readonly lampOff: MeshBasicNodeMaterial;
  private readonly glow: MeshBasicNodeMaterial;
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
    for (let i = 0; i < trainTuning.cars.length; i++) {
      const group = new Group(),
        { body, glow } = i === 0 ? locomotive(this.low) : wagon(i, this.low);
      const mesh = this.add(body.geometry(), finish, group);
      mesh.castShadow = mesh.receiveShadow = true;
      this.add(glow.geometry(), this.glow, group);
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
  private add(geometry: BufferGeometry, material: MeshBasicNodeMaterial | ReturnType<NonNullable<LevelViewHost['materials']>['fromVertexColors']>, parent: Group): Mesh {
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
      g.position.set(c.x, railTop - 0.25, c.z);
      g.rotation.y = c.yaw;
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
      const along = (this.rng.next() - 0.5) * 2 * c.halfLength * trainTuning.bogie * 1.6,
        side = this.rng.next() < 0.5 ? -1 : 1;
      const x = c.x + c.dx * along - c.dz * side * gauge,
        z = c.z + c.dz * along + c.dx * side * gauge;
      for (let k = this.low ? 1 : 3; k > 0; k--)
        vfx.particles.spawn(
          now,
          0.35 + this.rng.next() * 0.3,
          x,
          railTop + 0.05,
          z,
          -c.dx * (3 + this.rng.next() * 4) - c.dz * side * this.rng.next() * 2,
          1 + this.rng.next() * 2.5,
          -c.dz * (3 + this.rng.next() * 4) + c.dx * side * this.rng.next() * 2,
          0.04 + this.rng.next() * 0.03,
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
    this.glow.dispose();
    this.lampOn.dispose();
    this.lampOff.dispose();
    this.object.removeFromParent();
  }
}
