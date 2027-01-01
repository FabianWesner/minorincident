// Light-field pass adapted from Bruno Simon folio-2025 Tracks.js (MIT): a moving top-down orthographic
// render target around the focus that world materials sample by world XZ.
import {
  AdditiveBlending,
  DataTexture,
  FloatType,
  RGBAFormat,
  NearestFilter,
  Color,
  HalfFloatType,
  InstancedMesh,
  InstancedBufferAttribute,
  LinearFilter,
  Matrix4,
  MeshBasicNodeMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Quaternion,
  RenderTarget,
  RendererUtils,
  Scene,
  Vector3,
  type WebGPURenderer,
  type Node,
} from 'three/webgpu';
import { Fn, If, float, attribute, atan, dot, min, mix, positionWorld, texture, uniform, renderGroup, uv, vec2, vec3 } from 'three/tsl';
import { lightPalette, type LightAnchor, type LightToken } from '../data/lights';

/** World-space light footprint. `aim` is the horizontal pool offset; `stretch` elongates it along the aim (spots). */
export interface FieldLight {
  x: number;
  z: number;
  id?: string;
  visibility?: [number, number][];
  /** Linear RGB already multiplied by the footprint strength. */
  r: number;
  g: number;
  b: number;
  radius: number;
  aimX: number;
  aimZ: number;
  stretch: number;
  flicker: 0 | 1 | 2;
  /** Rotating/strobing light bars: on half of a 0.5 s period, phase-shifted by `seed`. */
  strobe: boolean;
  seed: number;
  /** Gameplay power/broken state; the renderer only reads it. */
  on: boolean;
  /** Source height and `shadow: hero` eligibility (the night hero-shadow selection). */
  y?: number;
  hero?: boolean;
  /** Active driven headlamps cover the road ahead even when the follow focus leaves their pool. */
  drivenHeadlight?: boolean;
  /** Ground beneath a transient pool, in world space. */
  groundY?: number;
  /** Transient radiance multiplier, including its remaining lifetime. */
  shadowGain?: number;
  /** Window spill stays on the outward side of its source facade. */
  facadeX?: number;
  facadeZ?: number;
}
export interface TransientLight {
  remove(): void;
  move(x: number, z: number): void;
}
/** Light field strength per normalized §6 intensity unit (intensity 10 → 3 HDR at the pool centre). */
export const fieldGain = 0.3;
const tierSettings = { high: { resolution: 1024, size: 80, capacity: 512 }, low: { resolution: 512, size: 60, capacity: 256 } } as const;
const color = new Color();
const linear = (token: LightToken | string): Color => color.set(token in lightPalette ? lightPalette[token as LightToken] : token);

/** The survivor's small night aura (specs/06 §2 readability rule), scaled by the preset's `aura`. */
export const auraLight = (x: number, z: number, aura: number): FieldLight =>
  footprint({
    type: 'point',
    color: 'light_led_white',
    intensity: aura,
    range: 2.6,
    flicker: 'none',
    position: [x, 1, z],
    direction: [0, -1, 0],
  });
/** Night glint under a pickup (readability: loot stays findable away from practical lights). */
export const pickupLight = (x: number, z: number): FieldLight =>
  footprint({
    type: 'point',
    color: 'light_fluorescent',
    intensity: 3,
    range: 1.1,
    flicker: 'none',
    position: [x, 0.5, z],
    direction: [0, -1, 0],
  });
/** Convert an authored anchor (already in world space) to its ground footprint. */
export function footprint(
  anchor: Pick<LightAnchor, 'type' | 'color' | 'intensity' | 'range' | 'angle' | 'flicker' | 'strobe'> &
    Partial<Pick<LightAnchor, 'shadow'>> & { position: [number, number, number]; direction: [number, number, number] },
  ground = 0,
  seed = 0,
): FieldLight {
  const [x, y, z] = anchor.position,
    [dx, dy, dz] = anchor.direction,
    height = Math.max(0.3, y - ground);
  const horizontal = Math.hypot(dx, dz);
  let aimX = 0,
    aimZ = 0,
    radius = Math.min(anchor.range, 2 + height * 1.6),
    stretch = 1;
  if (anchor.type === 'spot') {
    const half = ((anchor.angle ?? 45) * Math.PI) / 360,
      down = Math.max(0.05, -dy / (Math.hypot(dx, dy, dz) || 1));
    // Distance along the axis to the ground, capped by the range; nearly horizontal spots (headlights) throw ahead.
    const t = Math.min(anchor.range, height / down) * (down < 0.2 ? 0.55 : 1),
      reach = horizontal > 1e-3 ? (t * horizontal) / Math.hypot(dx, dy, dz) : 0;
    radius = Math.max(0.8, Math.min(anchor.range * 0.6, t * Math.tan(half) * 1.2));
    stretch = Math.min(3, 1 / Math.max(0.35, down));
    if (horizontal > 1e-3) {
      aimX = (dx / horizontal) * reach;
      aimZ = (dz / horizontal) * reach;
    }
  } else if (horizontal > 0.3) {
    // Wall-mounted neon/windows face outward: their spill sits in front of the facade.
    aimX = (dx / horizontal) * radius * 0.45;
    aimZ = (dz / horizontal) * radius * 0.45;
  }
  const c = linear(anchor.color),
    strength = anchor.intensity * fieldGain * (anchor.type === 'window' ? 0.7 : 1);
  return {
    x,
    z,
    r: c.r * strength,
    g: c.g * strength,
    b: c.b * strength,
    radius,
    aimX,
    aimZ,
    stretch,
    flicker:
      anchor.flicker === 'fire' || anchor.type === 'fire' ? 1 : anchor.flicker === 'damaged' || anchor.flicker === 'fluorescent' ? 2 : 0,
    strobe: !!anchor.strobe || anchor.type === 'beacon',
    seed,
    on: true,
    facadeX: anchor.type === 'window' && horizontal > 0.3 ? dx / horizontal : 0,
    facadeZ: anchor.type === 'window' && horizontal > 0.3 ? dz / horizontal : 0,
    y,
    hero: anchor.shadow === 'hero',
  };
}

/** Layer 2 of the lighting concept (specs/06 §3): one additive instanced draw into a small HDR target.
 * Hundreds of pools cost one pass; `PaletteMaterial` samples `sample()` for ground, walls and figures. */
export class LightField {
  readonly target: RenderTarget;
  readonly center = uniform(vec2(0, 0)).setGroup(renderGroup);
  readonly extent = uniform(80).setGroup(renderGroup);
  /** Local road elevation for raised districts; attenuation is above ground. */
  readonly groundHeight = uniform(0).setGroup(renderGroup);
  /** Time-of-day practical-light weight; fire/blast transients also work in daylight. */
  /** Dim placed street lights independently of carried lights and vehicles. */
  staticBrightness = 1;
  readonly strength = uniform(0).setGroup(renderGroup);
  /** Promoted night pools feather their coarse visibility rays inward, without light leaking past blockers. */
  readonly visibilitySoftness = uniform(0).setGroup(renderGroup);
  /** Branch within the shared daylight/fire shader, avoiding a second scene graph. */
  readonly enabled = uniform(0).setGroup(renderGroup);
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-40, 40, 40, -40, 0.1, 200);
  private readonly mesh: InstancedMesh;
  private readonly facadeClip = new InstancedBufferAttribute(new Float32Array(tierSettings.high.capacity * 3), 3);
  private statics: FieldLight[] = [];
  private readonly visibilityRows = new Map<FieldLight, number>();
  private readonly visibilityData = new DataTexture(new Float32Array(65 * 4).fill(10000), 65, 1, RGBAFormat, FloatType);
  private readonly visibilitySize = uniform(1);
  private readonly visibilitySource = new InstancedBufferAttribute(new Float32Array(tierSettings.high.capacity * 3), 3);
  private readonly transients: { light: FieldLight; born: number; ttl: number; intensity: number }[] = [];
  private readonly dynamics: FieldLight[] = [];
  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly scale = new Vector3();
  private readonly up = new Vector3(0, 1, 0);
  private readonly order: number[] = [];
  private readonly pool: FieldLight[] = [];
  private readonly weights: number[] = [];
  private time = 0;
  private transientId = 0;
  private tier: 'high' | 'low' = 'high';
  private drawn = 0;
  private candidates = 0;
  private cleared = false;
  private readonly rendererState = {} as Parameters<typeof RendererUtils.resetRendererState>[1];
  /** CPU ms of the last pass (instance fill + submission), for perf(). */
  ms = 0;
  constructor() {
    const settings = tierSettings.high;
    this.target = new RenderTarget(settings.resolution, settings.resolution, {
      type: HalfFloatType,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthBuffer: false,
    });
    this.target.texture.name = 'light-field';
    const geometry = new PlaneGeometry(1, 1);
    geometry.rotateX(-Math.PI / 2);
    const material = new MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending });
    material.name = 'keep_lightField';
    // Soft quadratic pool; the instance colour carries hue x intensity (three multiplies it into the diffuse colour).
    this.visibilityData.minFilter = this.visibilityData.magFilter = NearestFilter;
    this.visibilityData.needsUpdate = true;
    geometry.setAttribute('visibilitySource', this.visibilitySource);
    const source = attribute('visibilitySource', 'vec3'),
      relative = positionWorld.xz.sub(source.xy);
    const angle = atan(relative.y, relative.x)
        .div(Math.PI * 2)
        .add(1)
        .mod(1)
        .mul(64),
      ray = angle.round();
    const reach = texture(this.visibilityData, vec2(ray.add(0.5).div(65), source.z.add(0.5).div(this.visibilitySize))).r;
    const visible = Fn(() => {
      const mask = float(1).toVar();
      If(source.z.greaterThan(0), () => {
        mask.assign(relative.length().lessThanEqual(reach.add(0.025)).select(1, 0));
        If(this.visibilitySoftness.greaterThan(0), () => {
          const visibility = (offset: number) => {
            const column = angle
              .floor()
              .add(offset + 64)
              .mod(64)
              .add(0.5)
              .div(65);
            const distance = texture(this.visibilityData, vec2(column, source.z.add(0.5).div(this.visibilitySize))).r;
            return distance.add(0.025).sub(relative.length()).smoothstep(0, 0.6);
          };
          const middle = min(visibility(0), visibility(1));
          // Both adjacent blocker rays constrain each endpoint. Interpolation can
          // therefore soften an edge only on its lit side, never behind a fence.
          const feather = mix(min(middle, visibility(-1)), min(middle, visibility(2)), angle.fract().smoothstep(0, 1));
          mask.assign(mix(mask, feather, this.visibilitySoftness));
        });
      });
      return mask;
    })();
    const d = uv().sub(0.5).mul(2).length();
    geometry.setAttribute('facadeClip', this.facadeClip);
    const clip = attribute('facadeClip', 'vec3');
    const outward = dot(uv().sub(0.5).mul(2), clip.xy).add(clip.z).smoothstep(-0.02, 0.02);
    material.colorNode = vec3(d.mul(d).oneMinus().clamp(0, 1).pow(2).mul(outward).mul(visible));
    this.mesh = new InstancedMesh(geometry, material, settings.capacity);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.setColorAt(0, color.setRGB(0, 0, 0));
    this.scene.add(this.mesh);
    this.camera.position.set(0, 100, 0);
    this.camera.lookAt(0, 0, 0);
  }
  /** World-space HDR radiance at the shaded fragment: pools fade at the field edge and with height above the ground. */
  sample(): Node<'vec3'> {
    // Three normalizes render-target sampling to the GL convention on both backends (TextureNode flipY):
    // with the top-down camera's image up = world -Z, texture v grows with world +Z.
    const local = positionWorld.xz.sub(this.center).div(this.extent);
    const fieldUv = local.add(0.5);
    const edge = local.abs().max(local.yx.abs()).x.smoothstep(0.5, 0.42);
    const height = positionWorld.y.sub(this.groundHeight).div(5).oneMinus().clamp(0.15, 1);
    return texture(this.target.texture, fieldUv).rgb.mul(edge).mul(height).mul(this.enabled);
  }
  setQuality(tier: 'high' | 'low'): void {
    if (tier === this.tier) return;
    this.tier = tier;
    const s = tierSettings[tier];
    this.target.setSize(s.resolution, s.resolution);
    this.extent.value = s.size;
    this.cleared = false;
  }
  /** Layout lights; the array is retained and its `on` flags may change between frames. */
  setStatic(lights: FieldLight[]): void {
    this.statics = lights;
    this.visibilityRows.clear();
    const data = new Float32Array(65 * (lights.length + 1) * 4).fill(10000);
    lights.forEach((light, index) => {
      if (!light.visibility) return;
      this.visibilityRows.set(light, index + 1);
      light.visibility.slice(1).forEach(([x, z], ray) => {
        data[((index + 1) * 65 + ray) * 4] = Math.hypot(x - light.x, z - light.z);
      });
    });
    // WebGPU keeps the GPU texture from the first upload, so a level with more lights would write past it
    // ("Texture copy range 65×N touches outside 65×M"): drop the GPU copy whenever the row count changes.
    if (this.visibilityData.image.height !== lights.length + 1) this.visibilityData.dispose();
    this.visibilityData.image = { data, width: 65, height: lights.length + 1 };
    this.visibilitySize.value = lights.length + 1;
    this.visibilityData.needsUpdate = true;
  }
  /** Retire per-level lights while retaining the field's shared GPU resources. */
  reset(): void {
    this.transients.length = 0;
    this.dynamics.length = 0;
    this.pool.length = 0;
    this.order.length = 0;
    this.weights.length = 0;
    this.time = 0;
    this.drawn = this.candidates = this.ms = 0;
    this.mesh.count = 0;
    this.cleared = false;
    this.setStatic([]);
  }
  syncPower(isOn: (id: string) => boolean): void {
    for (const light of this.statics) if (light.id) light.on = isOn(light.id);
  }
  /** Per-frame lights (vehicles, the player aura); cleared by `update`. */
  push(light: FieldLight): void {
    this.dynamics.push(light);
  }
  /** E27 hook (explosions, Molotovs, muzzle flashes): a pool that fades out linearly over `ttl` seconds.
   * `ttl = Infinity` keeps it until `remove()`. `intensity` uses the §6 0..10 scale. */
  addTransient(
    position: { x: number; z: number; groundY?: number },
    hex: string,
    intensity: number,
    radius: number,
    ttl: number,
    flicker = false,
  ): TransientLight {
    const c = linear(hex),
      entry = {
        light: {
          id: `transient-${this.transientId++}`,
          x: position.x,
          groundY: position.groundY ?? 0,
          y: (position.groundY ?? 0) + 1.2,
          z: position.z,
          r: c.r,
          g: c.g,
          b: c.b,
          radius,
          aimX: 0,
          aimZ: 0,
          stretch: 1,
          flicker: flicker ? 1 : 0,
          strobe: false,
          seed: this.transients.length * 7.13,
          on: true,
          hero: flicker && ttl >= 0.3,
          shadowGain: intensity * fieldGain,
        } as FieldLight,
        born: this.time,
        ttl,
        intensity,
      };
    this.transients.push(entry);
    return {
      move: (x, z) => {
        entry.light.x = x;
        entry.light.z = z;
      },
      remove: () => {
        entry.light.on = false;
        const i = this.transients.indexOf(entry);
        if (i >= 0) this.transients.splice(i, 1);
      },
    };
  }
  get active(): boolean {
    return this.strength.value > 0 || this.transients.length > 0;
  }
  /** Mean pool radiance at the focus, matching the field's elliptical falloff and visibility rays.
   * Ignore flicker here so a fire or strobe cannot churn the shadow source every frame. */
  heroStrength(l: FieldLight, x: number, z: number): number {
    if (!l.on || !l.hero) return 0;
    if (l.visibility) {
      const dx = x - l.x,
        dz = z - l.z,
        distance = Math.hypot(dx, dz);
      const ray = ((Math.atan2(dz, dx) / (Math.PI * 2) + 1) % 1) * 64;
      const reach = (index: number) => {
        const p = l.visibility![1 + ((index + 64) % 64)];
        return Math.hypot(p[0] - l.x, p[1] - l.z);
      };
      const column = Math.floor(ray);
      if (distance > Math.min(reach(column - 1), reach(column), reach(column + 1), reach(column + 2))) return 0;
    }
    const dx = x - l.x - l.aimX,
      dz = z - l.z - l.aimZ,
      aim = Math.hypot(l.aimX, l.aimZ);
    const along = aim > 0.001 ? (dx * l.aimX + dz * l.aimZ) / aim : dz;
    const across = aim > 0.001 ? (dx * l.aimZ - dz * l.aimX) / aim : dx;
    const d = Math.hypot(across, along / l.stretch) / l.radius;
    return Math.max(0, 1 - d * d) ** 2 * (0.2126 * l.r + 0.7152 * l.g + 0.0722 * l.b) * Number(d < 1) * (l.shadowGain ?? 1);
  }
  /** This frame's state of a light that moves, such as a car's. */
  latest(light: FieldLight): FieldLight {
    return this.dynamics.find(l => !!l.id && l.id === light.id) ?? light;
  }
  /** The strongest visible eligible pool at the focus, for the single night shadow map. */
  heroAt(x: number, z: number): FieldLight | null {
    if (this.strength.value <= 0) return null;
    let best: FieldLight | null = null,
      score = 0.02;
    const consider = (l: FieldLight, brightness = 1) => {
      const strength = this.heroStrength(l, x, z) * brightness;
      // A driven headlamp moves with the camera, so the camera can leave the
      // brightest part of its pool while the beam still illuminates the view.
      // Keep its shadow map eligible for that active vehicle instead of
      // dropping to the moon between adjacent road tiles.
      const s = l.on && l.hero && l.drivenHeadlight ? Math.max(strength, 0.025) : strength;
      if (s > score) {
        score = s;
        best = l;
      }
    };
    for (const l of this.statics) consider(l, this.staticBrightness);
    for (const l of this.dynamics) consider(l);
    for (const t of this.transients) {
      t.light.shadowGain = t.intensity * fieldGain * (Number.isFinite(t.ttl) ? Math.max(0, 1 - (this.time - t.born) / t.ttl) : 1);
      consider(t.light);
    }
    return best;
  }
  /** Fill the instances for the window around the focus (nearest first when over the tier budget).
   * `time` is sim seconds, so flicker, strobes and transient fades are deterministic and freeze while paused. */
  update(focusX: number, focusZ: number, time: number): void {
    const start = performance.now();
    this.time = time;
    for (let i = this.transients.length - 1; i >= 0; i--)
      if (this.time - this.transients[i].born >= this.transients[i].ttl) {
        this.transients[i].light.on = false;
        this.transients.splice(i, 1);
      }
    this.enabled.value = Number(this.active);
    const extent = this.extent.value,
      texel = extent / this.target.width;
    // Snap the window to whole texels so static pools do not shimmer as the camera follows.
    const cx = Math.round(focusX / texel) * texel,
      cz = Math.round(focusZ / texel) * texel;
    this.center.value.set(cx, cz);
    this.camera.left = this.camera.bottom = -extent / 2;
    this.camera.right = this.camera.top = extent / 2;
    this.camera.position.set(cx, 100, cz);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    if (!this.active) {
      this.dynamics.length = 0;
      this.mesh.count = this.drawn = this.candidates = 0;
      this.ms = 0;
      return;
    }
    const capacity = tierSettings[this.tier].capacity,
      limit = extent / 2;
    const inside = (l: FieldLight) =>
      l.on && Math.abs(l.x + l.aimX - cx) < limit + l.radius * l.stretch && Math.abs(l.z + l.aimZ - cz) < limit + l.radius * l.stretch;
    const pool = this.pool,
      weights = this.weights;
    pool.length = 0;
    weights.length = 0;
    // Weight practical pools before drawing, leaving fire/blast radiance independent
    // of time of day. Daylight transients must not switch on every street lamp.
    const practical = this.strength.value;
    if (practical > 0) {
      for (const l of this.statics)
        if (this.staticBrightness > 0 && inside(l)) {
          pool.push(l);
          weights.push(practical * this.staticBrightness);
        }
      for (const l of this.dynamics)
        if (inside(l)) {
          pool.push(l);
          weights.push(practical);
        }
    }
    for (const t of this.transients) {
      const fade = Number.isFinite(t.ttl) ? 1 - (this.time - t.born) / t.ttl : 1,
        k = t.intensity * fieldGain * Math.max(0, fade);
      if (inside(t.light)) {
        pool.push(t.light);
        weights.push(k);
      }
    }
    this.candidates = pool.length;
    if (pool.length > capacity) {
      this.order.length = 0;
      for (let i = 0; i < pool.length; i++) this.order.push(i);
      this.order.sort((a, b) => Math.hypot(pool[a].x - cx, pool[a].z - cz) - Math.hypot(pool[b].x - cx, pool[b].z - cz));
    }
    let count = 0;
    for (let slot = 0; slot < Math.min(capacity, pool.length); slot++) {
      const index = pool.length > capacity ? this.order[slot] : slot,
        l = pool[index];
      let k = weights[index];
      if (l.flicker === 1) k *= 0.78 + 0.14 * Math.sin(this.time * 9.1 + l.seed) + 0.08 * Math.sin(this.time * 23.7 + l.seed * 3.1);
      else if (l.flicker === 2) k *= Math.sin(this.time * 2.3 + l.seed) > 0.93 ? 0.25 : 1;
      if (l.strobe) k *= Math.floor(this.time * 2 + l.seed) % 2 === 0 ? 1 : 0.12;
      const angle = l.stretch > 1 ? Math.atan2(l.aimX, l.aimZ) : 0;
      this.position.set(l.x + l.aimX, 0, l.z + l.aimZ);
      this.rotation.setFromAxisAngle(this.up, angle);
      this.scale.set(l.radius * 2, 1, l.radius * 2 * l.stretch);
      const nx = l.facadeX ?? 0,
        nz = l.facadeZ ?? 0;
      this.visibilitySource.setXYZ(count, l.x, l.z, this.visibilityRows.get(l) ?? 0);
      this.facadeClip.setXYZ(count, nx, -nz, nx || nz ? (l.aimX * nx + l.aimZ * nz) / l.radius : 1);
      this.mesh.setMatrixAt(count, this.matrix.compose(this.position, this.rotation, this.scale));
      this.mesh.setColorAt(count, color.setRGB(l.r * k, l.g * k, l.b * k));
      count++;
    }
    this.mesh.count = count;
    this.drawn = count;
    // Stream the complete drawn prefix, retaining the pool's full capacity.
    for (const attribute of [this.visibilitySource, this.facadeClip, this.mesh.instanceMatrix, this.mesh.instanceColor])
      if (attribute && count) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, count * attribute.itemSize);
        attribute.needsUpdate = true;
      }
    this.dynamics.length = 0;
    this.ms = performance.now() - start;
  }
  /** One additive draw into the HDR target; empty frames skip after one clear. */
  render(renderer: WebGPURenderer): void {
    // Clear once after the final daylight transient, then skip empty frames.
    if (!this.active && this.cleared) return;
    const start = performance.now();
    const state = RendererUtils.resetRendererState(renderer, this.rendererState);
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(null);
    RendererUtils.restoreRendererState(renderer, state);
    this.cleared = !this.active;
    this.ms += performance.now() - start;
  }
  snapshot() {
    return {
      strength: this.strength.value,
      resolution: this.target.width,
      size: this.extent.value,
      statics: this.statics.length,
      litStatics: this.statics.filter(l => l.on).length,
      candidates: this.candidates,
      drawn: this.drawn,
      transients: this.transients.length,
      capacity: tierSettings[this.tier].capacity,
      ms: this.ms,
      center: this.center.value.toArray(),
    };
  }
  dispose(): void {
    this.visibilityData.dispose();
    this.target.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicNodeMaterial).dispose();
    this.mesh.dispose();
  }
}
