import {
  Vector3,
  AdditiveBlending,
  BufferGeometry,
  Color,
  DataTexture,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  OctahedronGeometry,
  RedFormat,
  RingGeometry,
} from 'three/webgpu';
import { positionLocal, positionWorld, texture, vec3 } from 'three/tsl';
import type { LevelViewHost } from '../levelView';

type Height = (x: number, z: number) => number;
const actorCenter = 0.7,
  companionCenter = 0.3;
const capacity = 256,
  dryTime = 3,
  fieldSize = 256,
  fieldSpan = 160;
const foam = () => new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });

// Only keep submerged cells. Vertex alpha feathers the last half metre at the bank.
function surfaceGeometry(height: Height, bounds: readonly number[]) {
  const p: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const [left, near, right, far] = bounds,
    step = 0.5,
    stride = (right - left) / step + 1;
  const cells = new Int32Array(stride * ((far - near) / step + 1)).fill(-1);
  let i = 0;
  for (let z = near; z <= far; z += step)
    for (let x = left; x <= right; x += step, i++) {
      const y = height(x, z);
      if (!y) continue;
      const edge = !height(x - step, z) || !height(x + step, z) || !height(x, z - step) || !height(x, z + step);
      const n = p.length / 3;
      cells[i] = n;
      p.push(x, edge ? y - 0.08 : y, z);
      colors.push(1, 1, 1, edge ? 0 : 1);
      const a = cells[i - 1],
        b = cells[i - stride],
        c = cells[i - stride - 1];
      if (x > left && a >= 0 && b >= 0 && c >= 0) indices.push(c, a, b, b, a, n);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  g.setAttribute('color', new Float32BufferAttribute(colors, 4));
  g.setIndex(indices);
  return g;
}

export class ShallowWater {
  readonly object = new Group();
  private readonly rings = new InstancedMesh(new RingGeometry(0.93, 1, 24).rotateX(-Math.PI / 2), foam(), capacity);
  private readonly drops = new InstancedMesh(new OctahedronGeometry(1), foam(), capacity);
  private readonly surface = new MeshBasicNodeMaterial({ transparent: true, vertexColors: true, depthWrite: false });
  private readonly tracks = Array.from({ length: capacity }, () => ({ id: 0, x: 0, z: 0, walk: 0, side: 1, wet: -Infinity }));
  private readonly waves = Array.from({ length: capacity }, () => ({ x: 0, z: 0, y: 0, t: -Infinity, yaw: 0 }));
  private readonly matrix = new Matrix4();
  private readonly tint = new Color();
  private readonly pixels = new Uint8Array(fieldSize * fieldSize);
  private readonly field = new DataTexture(this.pixels, fieldSize, fieldSize, RedFormat);
  private cursor = 0;
  private epoch = -1;
  private last = -Infinity;
  private wasWet = false;
  constructor(
    private host: LevelViewHost,
    private height: Height,
    private low: boolean,
    bounds: readonly number[],
  ) {
    this.rings.setColorAt(0, this.tint);
    this.rings.frustumCulled = this.drops.frustumCulled = false;
    this.rings.count = this.drops.count = 0;
    this.rings.renderOrder = this.drops.renderOrder = 2;
    this.object.add(this.rings);
    if (low) return;
    const rig = host.lighting();
    if (rig) {
      const t = rig.clock;
      const swirl = positionLocal.x.mul(1.7).add(t.mul(0.65)).sin().add(positionLocal.z.mul(1.4).sub(t).sin());
      const chop = positionLocal.z.mul(5).add(swirl.mul(1.5)).add(t.mul(2)).sin().mul(positionLocal.x.mul(2.4).sub(t).sin());
      this.surface.positionNode = positionLocal.add(vec3(0, chop.mul(0.012), 0));
      this.surface.colorNode = vec3(0.035, 0.31, 0.36).add(chop.smoothstep(0.9, 1).mul(0.12));
      this.field.minFilter = this.field.magFilter = LinearFilter;
      this.field.needsUpdate = true;
      // Keep the bed visible away from feet. At contact the moving surface
      // occludes submerged limbs, even between footfalls while standing.
      const contact = texture(this.field, positionWorld.xz.div(fieldSpan).add(0.5)).r;
      this.surface.opacityNode = contact.smoothstep(0.15, 0.82).mul(0.47).add(0.48);
      rig.wetLegs = contact.mul(positionWorld.y.smoothstep(0.34, 0.49).oneMinus());
    }
    const skin = new Mesh(surfaceGeometry(height, bounds), this.surface);
    skin.renderOrder = 1;
    this.drops.material.color.setRGB(0.42, 0.75, 0.8);
    this.object.add(skin, this.drops);
  }

  update(alpha: number) {
    const world = this.host.world,
      time = (world.tick + alpha) / 60;
    if (this.epoch !== world.entities.restoreEpoch || time < this.last) {
      this.epoch = world.entities.restoreEpoch;
      for (const track of this.tracks) track.wet = -Infinity;
      for (const wave of this.waves) wave.t = -Infinity;
    }
    this.last = time;
    const rig = this.host.lighting();
    if (rig) rig.courierWading = false;
    let wet = false;
    if (this.wasWet) this.pixels.fill(0);
    for (const e of world.entities.iterate()) {
      if (
        e.hidden ||
        e.riding ||
        e.passengerOf ||
        e.health.current <= 0 ||
        !(e.survivor || e.civilian || e.escort || e.companion || e.infected) ||
        e.companion?.riding ||
        e.companion?.state === 'hide'
      )
        continue;
      const { x, z, y } = e.transform;
      const h = this.height(x, z);
      const track = this.trackFor(e.id, time);
      if (!track) continue;
      if (h && y - (e.companion && !e.escort ? companionCenter : actorCenter) < h) {
        if (rig && e.id === 1) rig.courierWading = true;
        if (track.id !== e.id || time - track.wet > 0.3) {
          track.id = e.id;
          track.x = x;
          track.z = z;
          track.walk = 0;
          track.side = 1;
        }
        const dx = x - track.x,
          dz = z - track.z,
          distance = Math.hypot(dx, dz);
        track.x = x;
        track.z = z;
        track.wet = time;
        track.walk = distance > 1.5 ? 0 : track.walk + distance;
        const stride = e.companion ? 0.28 : 0.49;
        if (track.walk >= stride && distance > 0) {
          track.walk %= stride;
          track.side *= -1;
          const wave = this.waves[this.cursor++ % capacity];
          wave.t = time;
          wave.y = this.low ? h * 0.55 : h + 0.018;
          wave.yaw = Math.atan2(dx, dz);
          wave.x = x + (0.11 * track.side * dz) / distance;
          wave.z = z - (0.11 * track.side * dx) / distance;
        }
      }
      if (!this.low && track.id === e.id && time - track.wet < dryTime) {
        this.darken(x, z, 1 - (time - track.wet) / dryTime);
        wet = true;
      }
    }
    if (wet || this.wasWet) this.field.needsUpdate = true;
    this.wasWet = wet;
    this.draw(time);
  }

  // An expired entry may precede a still-active neighbour in the probe chain.
  // Keep the neighbour's stride and drying timer even when the first slot frees up.
  private trackFor(id: number, time: number) {
    let free = -1;
    for (let i = 0; i < capacity; i++) {
      const index = (id + i) % capacity;
      const track = this.tracks[index];
      if (track.id === id) return track;
      if (free < 0 && time - track.wet >= dryTime) free = index;
      if (!track.id) break;
    }
    return this.tracks[free];
  }

  private darken(x: number, z: number, strength: number) {
    const fx = (x / fieldSpan + 0.5) * fieldSize - 0.5,
      fz = (z / fieldSpan + 0.5) * fieldSize - 0.5,
      u = Math.round(fx),
      v = Math.round(fz);
    if (u < 3 || v < 3 || u >= fieldSize - 3 || v >= fieldSize - 3) return;
    for (let j = -2; j <= 2; j++)
      for (let i = -2; i <= 2; i++) {
        const k = (v + j) * fieldSize + u + i,
          distanceSq = (u + i - fx) ** 2 + (v + j - fz) ** 2;
        this.pixels[k] = Math.max(this.pixels[k], 255 * strength * Math.min(1, 1.35 - 0.56 * distanceSq));
      }
  }

  private draw(time: number) {
    let rings = 0,
      drops = 0;
    const m = this.matrix;
    for (const w of this.waves) {
      const t = time - w.t;
      if (t >= 1) continue;
      const radius = 0.12 + 0.83 * t;
      m.makeRotationY(w.yaw);
      m.scale(this.size.set(radius, 1, radius * 0.76));
      m.setPosition(w.x, w.y, w.z);
      this.rings.setMatrixAt(rings, m);
      this.rings.setColorAt(rings++, this.tint.setRGB(0.32, 0.68, 0.78).multiplyScalar((1 - t) ** 2));
      if (this.low || t >= 0.32) continue;
      for (let i = 0; i < 5 && drops < capacity; i++) {
        const a = w.yaw + i * 2.4,
          r = 0.065 + t * (0.65 + i * 0.12),
          size = 0.026 * (1 - t / 0.32);
        m.makeScale(size, size * 1.6, size).setPosition(w.x + Math.sin(a) * r, w.y + 4.9 * t * (0.32 - t), w.z + Math.cos(a) * r);
        this.drops.setMatrixAt(drops++, m);
      }
    }
    this.rings.count = rings;
    this.drops.count = drops;
    if (rings) this.rings.instanceMatrix.needsUpdate = this.rings.instanceColor!.needsUpdate = true;
    if (drops) this.drops.instanceMatrix.needsUpdate = true;
  }
  private readonly size = new Vector3();
  dispose() {
    const rig = this.host.lighting();
    if (rig) {
      rig.courierWading = false;
      if (!this.low) rig.wetLegs = undefined;
    }
    this.field.dispose();
    this.surface.dispose();
    for (const mesh of [this.rings, this.drops]) {
      mesh.dispose();
      mesh.material.dispose();
      if (!mesh.parent) mesh.geometry.dispose();
    }
  }
}
