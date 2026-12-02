import { groundDepth, groundLayers } from '../GroundLayers';
import { loadedArts } from '../districtArt';
import { type SmokePlume, presentationOf, viewConfigOf } from '../../presentation/levelPresentation';
// Fireball: TSL noise-dissolved spheres with a fire gradient, adapted from Bruno Simon folio-2025 World/Fireballs.js (MIT, 41046b5).
// Roll kick by distance and bullet time ramp: adapted from folio-2025 Explosions.js and Time.js bulletTime (MIT, 41046b5).
import {
  AdditiveBlending,
  BoxGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Frustum,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicNodeMaterial,
  MeshLambertNodeMaterial,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
  type Camera,
  type Node,
} from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  attribute,
  cameraPosition,
  cameraWorldMatrix,
  cos,
  dot,
  exp,
  float,
  Fn,
  fract,
  mix,
  mx_noise_float,
  normalView,
  normalWorld,
  positionGeometry,
  positionWorld,
  screenCoordinate,
  sin,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { Rng } from '../../core/Rng';
import { blastFxPresets, type BlastFxPreset } from '../../data/explosions';
import type { EntitySnapshot, GameEvent } from '../../sim/world/types';
import type { SimWorld } from '../../sim/world/SimWorld';
import { seeThrough, seeThroughHole } from '../SeeThrough';
import { FxPool, groundShape, particleShape } from './FxPool';
import type { LightField } from '../LightField';
import { nightAccents, type AccentFire } from '../NightAccents';
import { EntityCache } from '../EntityCache';
import { worldFlag } from '../../sim/missions/worldFlags';

type Blast = Extract<GameEvent, { type: 'explosion' }>;
interface Column {
  visible?: boolean;
  /** Moving source (floor APC): extra puffs per metre driven, short-lived low trail puffs. */ trail?: number;
  /** Blast plume: buoyant, front-loaded, dense dark column. */ plume?: boolean;
  street?: boolean;
  lawn?: boolean;
  crop?: boolean;
  ground?: number;
  born: number;
  x: number;
  z: number;
  until: number;
  rate: number;
  size: number;
  heat: number;
  acc: number;
  shade: number;
  cloud: number;
  light?: { remove(): void } | null;
  /** Render-only accent fire (night accents): no entity behind it. */ ambient?: AccentFire;
}
interface Glow {
  ground?: number;
  x: number;
  z: number;
  radius: number;
  color: number;
  intensity: number;
  born: number;
  life: number;
}
/** E25 light-field pool (LightField.addTransient): intensity on the §6 0..10 scale; ttl seconds (Infinity until removed). */
export type BlastLight = (
  x: number,
  z: number,
  hex: string,
  intensity: number,
  radius: number,
  ttl: number,
  flicker: boolean,
) => { remove(): void; move?(x: number, z: number): void } | null;
export interface BlastHost {
  camera?(): Camera;
  particles: FxPool;
  shake(strength: number): void;
  roll?(strength: number): void;
  focus?(): { x: number; z: number };
  light?: BlastLight;
  field?: LightField;
  ambient?: Node<'float'>;
  sunDirection?(): { x: number; y: number; z: number };
}

/** Spec 07 §8 budgets: smoke puffs 400 high / 120 low; fireball spheres; flame cards; ground light pools. */
// F-290: 2.4 rockets/s overlaps ~3 hot cores, ~8 soot clusters and up to
// 15 debris bursts. Retain their lifetimes at both tiers without recycling live slots.
const PUFFS = 400,
  PUFFS_LOW = 120,
  FIREBALLS = 192,
  FIREBALLS_LOW = 96,
  DEBRIS = 256,
  FLAMES = 128,
  JET_FLAMES = 32,
  JET_FLAMES_LOW = 24,
  GLOWS = 40,
  PARTS = 12;
const wind = { x: 0.55, z: 0.25 };
/** Smoke grenade clouds and small debris fires (size < 1, a lick of flame) cast no long moon/sun shadow strip. */
export const castsColumnShadow = (c: { cloud?: number; size: number }): boolean => !c.cloud && c.size >= 1;
const identity = new Matrix4();
const up = new Vector3(0, 1, 0);

function instanced(
  geometry: BufferGeometry,
  material: MeshBasicNodeMaterial | MeshLambertNodeMaterial,
  cap: number,
  attributes: Record<string, number>,
): { mesh: InstancedMesh; attrs: Record<string, InstancedBufferAttribute> } {
  const attrs: Record<string, InstancedBufferAttribute> = {};
  for (const [name, size] of Object.entries(attributes)) {
    attrs[name] = new InstancedBufferAttribute(new Float32Array(cap * size), size).setUsage(DynamicDrawUsage);
    geometry.setAttribute(name, attrs[name]);
  }
  const mesh = new InstancedMesh(geometry, material, cap);
  mesh.frustumCulled = false;
  mesh.visible = false;
  for (let i = 0; i < cap; i++) mesh.setMatrixAt(i, identity);
  return { mesh, attrs };
}

/** E27 view: the seven-beat blast (flash, fireball, shockwave/dust, sparks, smoke column, scorch), persistent
 * fires (flame cards + ground light pools), smoke columns/clouds, detached car parts, camera roll and bullet time.
 * Everything is pooled and fixed-size; only spawn/assignment writes attributes, motion runs in TSL. */
/** The courier cut through blast lobes and smoke. Clear over her (inside 0.9 of the
 * solid radius, which already encloses her projected box at 0.85), then a wide soft falloff to 1.9 radii. The old 0.98-1.15 band
 * was a hard rim: a fireball around her read as an opaque orange torus with a hole punched out. */
const blastHole = () => seeThroughHole(1.9, seeThrough.solidRadius, 0.47);
/** Detached sheet metal has rolled edges and raised reinforcement, readable
 * while tumbling. The normalized volume still follows each sim body's bounds. */
function panelMesh(): InstancedMesh {
  const panel = new RoundedBoxGeometry(0.96, 0.96, 0.86, 1, 0.065);
  const ribs = [-0.3, 0.3].map(y => new BoxGeometry(0.78, 0.055, 0.1).translate(0, y, 0.45).toNonIndexed());
  const panelGeometry = mergeGeometries([panel, ...ribs], true)!;
  panel.dispose();
  for (const rib of ribs) rib.dispose();
  const parts = new InstancedMesh(
    panelGeometry,
    [
      new MeshLambertNodeMaterial({ color: 0x9a8074 }),
      new MeshLambertNodeMaterial({ color: 0xb6bcc2 }),
      new MeshLambertNodeMaterial({ color: 0xb6bcc2 }),
    ],
    PARTS,
  );
  // Opaque scenery must not hide the first fragment draw from Metal's lazy
  // pipeline specialization. Exercise every panel/rib material during loading.
  parts.userData.preRenderSolo = true;
  parts.count = 0;
  parts.frustumCulled = false;
  parts.castShadow = true;
  return parts;
}
export class Blasts extends Group {
  /** Restore epoch for the per-id caches below (EntityCache). */
  private readonly epoch = (): number => this.world.entities.restoreEpoch;
  readonly clock = uniform(0);
  /** Fireball/glow emissive scale; flash reduction lowers it. */
  private readonly heat = uniform(1);
  private readonly windNode = uniform(new Vector3(wind.x, 0, wind.z));
  private readonly playerNode = uniform(new Vector3(-1000, 1, -1000));
  private readonly softCureMist = uniform(0);
  private readonly sunNode = uniform(new Vector3(0.45, 0.78, 0.43).normalize());
  private readonly fireballs;
  private readonly fb;
  private readonly puffs;
  private readonly pf;
  private readonly flames;
  private readonly fl;
  private readonly glows;
  private readonly gl;
  private readonly debris;
  private readonly db;
  private readonly parts: InstancedMesh;
  private readonly columnShadows: InstancedMesh;
  readonly scorch = new FxPool(64, 'ground');
  private readonly rng: Rng;
  /** Cure mist draws from its own stream: the shared one is consumed by every visible fire column, so adding ambient fires changed the mist (title scene peak 12 -> 7 puffs). */
  private readonly mistRng: Rng;
  private fbCursor = 0;
  private puffCursor = 0;
  private debrisCursor = 0;
  private readonly poolOverwrites = { fireballs: 0, chunks: 0 };
  private readonly debrisExpiry = new Float64Array(DEBRIS);
  private farmFogNext = 0;
  private puffExpiry = new Float64Array(PUFFS);
  private fbExpiry = new Float64Array(FIREBALLS);
  private readonly frustum = new Frustum();
  private readonly projection = new Matrix4();
  private readonly sourcePoint = new Vector3();
  private readonly columns: Column[] = [];
  private readonly fireColumns = new EntityCache<Column>(this.epoch);
  private readonly vehicleColumns = new EntityCache<Column>(this.epoch);
  private readonly cloudColumns = new EntityCache<Column>(this.epoch);
  private readonly glowList: Glow[] = [];
  private readonly partMatrix = new Matrix4();
  private readonly quat = new Quaternion();
  private readonly pos = new Vector3();
  private readonly scl = new Vector3();
  private readonly hoodTurn = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
  private time = 0;
  private flashPeak = 0;
  private flashAt = -1;
  /** Closeness of the blast being spawned to the courier (0 beyond 5.5 m, 1 within 1.5 m); dims its lobes (fbStyle.w). */
  private closeness = 0;
  /** A rocket bursting at the courier's feet must not white her out (console charge, point-blank). */
  static pointBlank(focus: { x: number; z: number } | undefined | null, x: number, z: number): number {
    return focus ? Math.max(0, Math.min(1, 1 - (Math.hypot(focus.x - x, focus.z - z) - 1.5) / 4)) : 0;
  }
  private bullet = { scale: 1, remaining: 0, progress: 0 };
  private flames4Hz = -1;
  /** The district's accent fires were burning before the courier arrived (DistrictArt.burningOnArrival). */
  private readonly burningOnArrival: boolean;
  private readonly smokeCamera = new Vector3(Infinity, Infinity, Infinity);
  private glowCount = 0;
  /** Latest flamethrower discharge; a short hold bridges discrete sim attacks into one visible jet. */
  private flameJet: { x: number; y: number; z: number; dx: number; dz: number; range: number; until: number; seed: number } | null = null;
  private readonly jetBirth = new Float64Array(JET_FLAMES).fill(-Infinity);
  private readonly jetX = new Float32Array(JET_FLAMES);
  private readonly jetY = new Float32Array(JET_FLAMES);
  private readonly jetZ = new Float32Array(JET_FLAMES);
  private readonly jetDX = new Float32Array(JET_FLAMES);
  private readonly jetDZ = new Float32Array(JET_FLAMES);
  private readonly jetRange = new Float32Array(JET_FLAMES);
  private jetCursor = 0;
  private jetNext = 0;
  private jetStopped = false;
  private jetLight: { remove(): void; move?(x: number, z: number): void } | null = null;
  private nozzleLight: { remove(): void; move?(x: number, z: number): void } | null = null;
  private nozzleLightX = Infinity;
  private nozzleLightZ = Infinity;
  private jetLightX = Infinity;
  private jetLightZ = Infinity;
  quality: 'high' | 'low' = 'high';
  flashReduction = false;
  slowMotion = true;
  blasts = 0;
  constructor(
    private readonly world: SimWorld,
    private readonly host: BlastHost,
  ) {
    super();
    this.burningOnArrival = loadedArts(world.districts).some(art => art.burningOnArrival);
    this.name = 'e27-blasts';
    this.rng = new Rng(world.seed, 'blasts');
    this.mistRng = new Rng(world.seed, 'blasts-cure-mist');
    // Fireballs: origin(x,y,z,birth), params(size, life, delay, rise), style(drift x, drift z, kind, unused).
    // Kind 0 fire: hot noise-eroded lobes that spread outward, cool to red and break apart.
    // Kind 1 soot: dark, sun/ember-lit billows that overtake the fire and erode late (the contrast that sells the blast).
    // Kind 2 flash: the white-hot core of the first frames, shattering as it fades.
    const fbMaterial = new MeshBasicNodeMaterial();
    ({ mesh: this.fireballs, attrs: this.fb } = instanced(new SphereGeometry(1, 20, 14), fbMaterial, FIREBALLS, {
      fbOrigin: 4,
      fbParams: 4,
      fbStyle: 4,
    }));
    this.shadeFireballs(fbMaterial);
    // Smoke puffs: origin(x,y,z,birth), motion(vx,vy,vz,life), style(size0,size1,heat,shade).
    // Heat 2 marks street columns; 3 marks engine smoke outside the vehicle reveal mask.
    const puffMaterial = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    ({ mesh: this.puffs, attrs: this.pf } = instanced(new IcosahedronGeometry(1, 2), puffMaterial, PUFFS, {
      pOrigin: 4,
      pMotion: 4,
      pStyle: 4,
    }));
    this.shadePuffs(puffMaterial);
    // Flame cards: Y-billboards. origin(x,y,z,seed), style(width,height,intensity,unused).
    const flameMaterial = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
    const flameGeometry = new PlaneGeometry(1, 1);
    flameGeometry.translate(0, 0.5, 0);
    ({ mesh: this.flames, attrs: this.fl } = instanced(flameGeometry, flameMaterial, FLAMES, { fOrigin: 4, fStyle: 4, fJet: 4 }));
    this.shadeFlames(flameMaterial);
    // Ground light pools (fake fire/flash light on the stylised, custom-lit town): origin(x,y,z,radius), color(r,g,b,intensity).
    const glowMaterial = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
    groundDepth(glowMaterial, groundLayers.lightPool);
    const glowGeometry = new PlaneGeometry(2, 2);
    glowGeometry.rotateX(-Math.PI / 2);
    ({ mesh: this.glows, attrs: this.gl } = instanced(glowGeometry, glowMaterial, GLOWS, { gOrigin: 4, gColor: 4 }));
    this.shadeGlows(glowMaterial);
    // Debris chunks: flat-shaded rocks/scrap on analytic ballistic arcs (no physics bodies), tumbling until they land,
    // glowing hot for the first second. origin(x,y,z,birth), velocity(vx,vy,vz,life), spin(axis xyz, rad/s), params(size, landing s, unused, heat), color.
    const debrisMaterial = new MeshLambertNodeMaterial({ flatShading: true });
    ({ mesh: this.debris, attrs: this.db } = instanced(new IcosahedronGeometry(1, 0), debrisMaterial, DEBRIS, {
      dOrigin: 4,
      dVelocity: 4,
      dSpin: 4,
      dParams: 4,
      dColor: 3,
    }));
    this.shadeDebris(debrisMaterial);
    this.parts = panelMesh();
    this.columnShadows = this.columnShadowMesh();
    this.add(this.scorch.mesh, this.glows, this.fireballs, this.debris, this.puffs, this.flames, this.parts, this.columnShadows);
  }
  private fireballNodes() {
    const clock = this.clock;
    const o = attribute('fbOrigin', 'vec4'),
      prm = attribute('fbParams', 'vec4'),
      st = attribute('fbStyle', 'vec4');
    const kind = st.z.add(0.5).floor(),
      soot = kind.equal(1).select(1, 0),
      flashKind = kind.equal(2).select(1, 0);
    const age = clock.sub(o.w).sub(prm.z),
      progress = age.div(prm.y.max(0.001)).clamp(0, 1);
    const alive = age.greaterThanEqual(0).and(age.lessThan(prm.y)).select(1, 0);
    const seed = vec3(o.x.mul(1.7), o.z.mul(1.3), o.w.mul(5.1).fract().mul(10));
    return { o, prm, st, soot, flashKind, progress, alive, seed };
  }
  private shadeFireballs(fbMaterial: MeshBasicNodeMaterial): void {
    const clock = this.clock,
      f = this.fireballNodes(),
      { o, prm, st, soot, progress, alive, seed, flashKind } = f;
    fbMaterial.positionNode = Fn(() => {
      const out = float(1).sub(float(1).sub(progress).pow(2.2));
      const fireGrow = float(1).sub(float(1).sub(progress).pow(3)).mul(0.85).add(0.15);
      const sootGrow = float(1)
        .sub(float(1).sub(progress).pow(2))
        .mul(0.7)
        .add(0.3)
        .mul(float(1).sub(smoothstep(0.65, 1, progress).mul(0.45)));
      const flashGrow = float(1).sub(float(1).sub(progress).pow(5)).mul(0.6).add(0.4);
      const grow = mix(mix(fireGrow, sootGrow, soot), flashGrow, flashKind);
      const bump = mx_noise_float(
        positionGeometry
          .mul(1.8)
          .add(seed)
          .add(vec3(0, clock.mul(-1.2), 0)),
      )
        .mul(mix(0.3, 0.45, soot))
        .add(1);
      const rise = mix(progress, progress.pow(0.6), soot);
      return o.xyz
        .add(vec3(st.x, 0, st.y).mul(out))
        .add(vec3(0, prm.w.mul(rise), 0))
        .add(positionGeometry.mul(prm.x.mul(grow).mul(bump).mul(alive)));
    })();
    fbMaterial.outputNode = Fn(() => this.fireballColor(f))();
  }
  private fireballColor({ st, soot, flashKind, progress, alive, seed }: ReturnType<Blasts['fireballNodes']>) {
    const clock = this.clock,
      heat = this.heat,
      host = this.host;
    const n = mx_noise_float(
      positionGeometry
        .mul(2.3)
        .add(seed)
        .add(vec3(0, clock.mul(-2), 0)),
    )
      .mul(0.5)
      .add(0.5);
    const erode = mix(
      mix(progress.mul(0.95).sub(0.05), progress.pow(1.6).mul(0.85).add(float(1).sub(normalView.z.abs()).mul(0.4).mul(progress)), soot),
      progress.mul(1.2).sub(0.15),
      flashKind,
    );
    n.lessThan(erode).or(alive.lessThan(0.5)).discard();
    // Readability: soot billows dither away in the player's see-through hole like every other occluder.
    const dither = fract(fract(dot(screenCoordinate.xy.floor(), vec2(0.06711056, 0.00583715))).mul(52.9829189));
    // Blast lobes and smoke sit outside the ordinary geometry reveal
    // materials. Apply the same clean courier silhouette cut to every
    // blast layer, including opaque fire and the flash core.
    dither.greaterThan(blastHole()).discard();
    // Round 3: hot lobes read orange/yellow with white only in small pockets, so a close camera sees fire, not a white wipe.
    const h = n.mul(float(1).sub(progress).pow(1.25)).mul(1.3);
    const sootTone = vec3(0.07, 0.055, 0.05),
      red = vec3(0.85, 0.16, 0.04),
      orange = vec3(1, 0.45, 0.08),
      yellow = vec3(1, 0.82, 0.32),
      white = vec3(1, 0.97, 0.85);
    let c = mix(sootTone, red, smoothstep(0.05, 0.2, h));
    c = mix(c, orange, smoothstep(0.2, 0.42, h));
    c = mix(c, yellow, smoothstep(0.45, 0.78, h));
    c = mix(c, white, smoothstep(0.86, 1.15, h));
    // Self-occlusion: darker at the silhouette, glowing core facing the camera.
    const facing = normalView.z.abs().smoothstep(0, 0.8).mul(0.5).add(0.5);
    // Lobes of a point-blank blast (style w = closeness to the courier) stay below the bloom threshold, so the
    // halo does not wash over her; the fire still reads orange.
    const near = float(1).sub(st.w.mul(0.5));
    const fire = c
      .mul(facing)
      .mul(mix(1, 2.2, smoothstep(0.3, 0.9, h).mul(near)))
      .mul(heat)
      .mul(near);
    // Soot: sun-shaded dark volume, lit orange from below while the fire is young, with hot pockets in the first moments.
    const sun = normalWorld.dot(this.sunNode).mul(0.5).add(0.5);
    const ambient = host.ambient ? host.ambient.clamp(0.18, 1) : float(1);
    const under = float(1).sub(progress).pow(2).mul(normalWorld.y.negate().mul(0.5).add(0.5));
    const pocket = smoothstep(0.74, 0.96, n).mul(float(1).sub(progress.mul(3.2)).clamp(0, 1));
    // Dark albedo reflects sun and practical light alike: field radiance multiplies it instead of adding a bright veil.
    const albedo = vec3(0.046, 0.04, 0.037),
      lit = host.field ? host.field.sample().mul(0.8) : vec3(0);
    const sootColor = mix(
      albedo.mul(mix(0.42, 1.55, sun).mul(ambient).add(lit)).add(vec3(0.95, 0.34, 0.08).mul(under.mul(0.4).mul(heat))),
      orange.mul(2.2).mul(heat),
      pocket,
    );
    const flashColor = mix(vec3(1, 0.78, 0.4), white, n)
      .mul(float(1).sub(progress).mul(1.6).add(1.2))
      .mul(heat)
      .mul(near);
    return vec4(mix(mix(fire, sootColor, soot), flashColor, flashKind), 1);
  }
  private puffNodes() {
    const clock = this.clock;
    const o = attribute('pOrigin', 'vec4'),
      m = attribute('pMotion', 'vec4'),
      st = attribute('pStyle', 'vec4');
    const age = clock.sub(o.w).max(0),
      progress = age.div(m.w.max(0.001)).clamp(0, 1),
      alive = age.lessThan(m.w).select(1, 0);
    const seed = vec3(o.x.mul(0.37), o.w.mul(3.7).fract().mul(9), o.z.mul(0.41));
    return { o, m, st, age, progress, alive, seed };
  }
  private shadePuffs(puffMaterial: MeshBasicNodeMaterial): void {
    const f = this.puffNodes(),
      { o, m, st, age, progress, alive, seed } = f;
    puffMaterial.positionNode = Fn(() => {
      const size = mix(st.x, st.y, progress.pow(0.6)).mul(alive);
      const bump = mx_noise_float(positionGeometry.mul(1.4).add(seed)).mul(0.3).add(1);
      // Rise decelerates; wind bends the column more the higher (older) a puff is.
      const drift = m.xyz
        .mul(age.mul(float(1).sub(progress.mul(0.35))))
        .add(this.windNode.mul(age.mul(progress.mul(1.5).add(0.2))).mul(st.z.greaterThan(1.5).select(0.1, 1)));
      // Cure is a low ground mist: upright survivors remain above the bank.
      // Street columns billow round instead of stretching into vertical curtain panels.
      const shape = positionGeometry.mul(st.z.greaterThan(1.5).select(vec3(0.8, 1, 0.8), vec3(1, st.z.lessThan(-1.5).select(0.14, 1), 1)));
      return o.xyz.add(drift).add(shape.mul(size).mul(bump));
    })();
    puffMaterial.outputNode = Fn(() => this.puffOutput(f))();
    this.puffs.renderOrder = 3;
  }
  /** Puff color: soot/mist tones, fire glow from below and the practical light field (damped on the player ray). */
  private puffColor({ st, progress }: ReturnType<Blasts['puffNodes']>) {
    const host = this.host;
    const ray = cameraPosition.sub(this.playerNode),
      length = ray.length().max(0.001),
      direction = ray.div(length);
    const along = dot(positionWorld.sub(this.playerNode), direction).clamp(0, length);
    const streetSmoke = st.z.greaterThan(1.5);
    const vehicleSmoke = st.z.greaterThan(2.5);
    const nearRay = positionWorld
      .sub(this.playerNode.add(direction.mul(along)))
      .length()
      .lessThanEqual(streetSmoke.select(1, 6));
    const sun = normalWorld
      .dot(vec3(0.45, 0.78, 0.43))
      .mul(0.5)
      .add(0.5);
    const ambient = host.ambient ? host.ambient.clamp(0.12, 1) : float(1);
    // Street smoke greys as it rises and thins, so a column reads as dispersing smoke, not a dark curtain.
    const base = vec3(st.w)
      .add(st.z.greaterThan(1.5).select(progress.mul(0.18), 0))
      .mul(mix(0.62, 1.12, sun))
      .mul(ambient);
    // Lit from below by the fire: low, young puffs glow orange on their undersides (spec 07 §6).
    // Round 3: the glow hugs the flames (below 3 m) so the column above them stays dark instead of peach.
    const ember = st.z
      .mul(float(1).sub(progress).pow(2.5))
      .mul(smoothstep(3, 0.5, positionWorld.y))
      .mul(normalWorld.y.negate().mul(0.35).add(0.75))
      .mul(streetSmoke.select(0, 1));
    const smokeColor = st.z.lessThan(-2.5).select(
      vec3(0.3, 0.32, 0.34).mul(ambient.max(0.4)),
      st.z.lessThan(-1.5).select(
        vec3(0.25, 1, 0.14)
          .mul(mix(0.75, 1.12, sun))
          .mul(ambient.max(0.6)),
        st.z.lessThan(0).select(
          vec3(0.2, 0.48, 0.09)
            .mul(mix(0.62, 1.12, sun))
            .mul(ambient),
          base,
        ),
      ),
    );
    // Practical radiance lights the cloud; damp the player-ray contribution so
    // the readability aura does not turn the foreground smoke into a bright veil.
    // Practical light scales with the smoke's albedo: dark soot reflects little of the fire's light.
    const color = mix(smokeColor, vec3(1, 0.42, 0.12).mul(1.2), ember.clamp(0, 0.45)).add(
      host.field
        ? host.field.sample().mul(positionWorld.y.smoothstep(3.5, 1.5)).mul(nearRay.select(0.25, 3)).mul(st.w.mul(1.4).min(1))
        : vec3(0),
    );
    return { color, nearRay, streetSmoke, vehicleSmoke };
  }
  private puffOutput(f: ReturnType<Blasts['puffNodes']>) {
    const { st, age, progress, alive, seed } = f,
      { color, nearRay, streetSmoke, vehicleSmoke } = this.puffColor(f);
    // Street columns get a softer rim so stacked puffs blend instead of drawing ring arcs.
    const rim = normalView.z.abs().smoothstep(0.05, 0.7),
      edge = st.z.greaterThan(1.5).select(rim.mul(rim), rim);
    const grain = mx_noise_float(positionWorld.mul(0.9).add(seed)).mul(0.25).add(0.85);
    // Dark (soot) puffs stay dense for most of their life and fade late, so a blast column reads as a solid dark plume.
    const dark = smoothstep(0.16, 0.07, st.w).mul(st.z.greaterThanEqual(0).select(1, 0));
    // Not hanging teardrops (densest, rounded bottoms fading upward). Rise from the base:
    // a thin wispy stem that thickens over its first quarter, then widens and fades from mid-height to the top.
    const streetFade = smoothstep(0, 0.28, progress)
      .mul(0.75)
      .add(0.25)
      .mul(float(1).sub(smoothstep(0.3, 1, progress)));
    const fade = age
      .div(vehicleSmoke.select(0.08, 0.45))
      .min(1)
      .mul(
        vehicleSmoke.select(
          float(1).sub(smoothstep(0.5, 1, progress)),
          streetSmoke.select(streetFade, mix(float(1).sub(progress).pow(1.3), float(1).sub(smoothstep(0.35, 1, progress)), dark)),
        ),
      );
    // Retain 20% in the 6 m player-ray tube, leaving headroom for antialiasing
    // and bloom while keeping the final measured coverage below the 40% cap.
    const dither = fract(fract(dot(screenCoordinate.xy.floor(), vec2(0.06711056, 0.00583715))).mul(52.9829189));
    nearRay.and(vehicleSmoke.not()).and(dither.greaterThanEqual(0.2)).discard();
    // The playable epilogue mist is a ground-plane cloud. A radial feather
    // hides the low-poly puff silhouette without changing title/credits mist.
    const playableMist = st.z.lessThan(-1.5).and(this.softCureMist.greaterThan(0.5));
    const groundRadius = positionGeometry.x.mul(positionGeometry.x).add(positionGeometry.z.mul(positionGeometry.z)).sqrt();
    const groundFeather = float(1).sub(smoothstep(0.52, 1, groundRadius));
    const mistOpacity = st.z.lessThan(-2.5).select(0.12, playableMist.select(0.13, 0.2));
    // A nonzero alpha floor accumulated across overlapping puffs until the
    // courier disappeared. Every foreground layer clears the subject disc.
    // Street columns hid the attackers around her (health bars over grey smoke). Follow the
    // view ray through each street-smoke fragment down to her body-centre plane; where it lands within ~10 m of her the
    // smoke keeps 65%; the separate one-metre subject-ray dither protects the courier. The former30% veil erased
    // both complete columns at close zoom, where the whole viewport lands inside this neighborhood.
    const plane = this.playerNode.y,
      lens = cameraPosition,
      above = positionWorld.y.greaterThan(plane);
    const reach = lens.y.sub(plane).div(lens.y.sub(positionWorld.y).max(0.01));
    const landing = above.select(lens.add(positionWorld.sub(lens).mul(reach)), positionWorld);
    const veil = mix(0.8, 1, smoothstep(9, 14, vec2(landing.x.sub(this.playerNode.x), landing.z.sub(this.playerNode.z)).length()));
    return vec4(
      color,
      edge
        .mul(grain)
        .mul(fade)
        .mul(st.z.lessThan(-1.5).select(mistOpacity, streetSmoke.select(0.8, 0.97)))
        .mul(playableMist.select(groundFeather, float(1)))
        .mul(alive)
        .mul(streetSmoke.select(veil, blastHole())),
    );
  }
  private flameNodes() {
    const o = attribute('fOrigin', 'vec4'),
      st = attribute('fStyle', 'vec4'),
      jet = attribute('fJet', 'vec4');
    const directional = jet.xyz.length().greaterThan(0.1);
    // Per-card hash from the seed: every flame gets its own width exponent, lean, flicker rate and wisp phase.
    const hash = (k: number) =>
      fract(
        o.w
          .mul(12.9898)
          .add(k * 78.233)
          .sin()
          .mul(43758.5453),
      );
    const SPREAD = 1.7; // the card is wider than the flame body so the tongue can sway and lick sideways
    return { o, st, jet, directional, hash, SPREAD };
  }
  private shadeFlames(flameMaterial: MeshBasicNodeMaterial): void {
    const clock = this.clock,
      f = this.flameNodes(),
      { o, st, jet, directional, hash, SPREAD } = f;
    flameMaterial.positionNode = Fn(() => {
      const right = cameraWorldMatrix
        .mul(vec4(1, 0, 0, 0))
        .xyz.mul(vec3(1, 0, 1))
        .normalize();
      const flicker = clock
        .mul(hash(1).mul(5).add(6))
        .add(o.w.mul(6.3))
        .sin()
        .mul(0.13)
        .add(clock.mul(hash(2).mul(2).add(2.4)).add(hash(3).mul(9)).sin().mul(0.09))
        .add(1);
      const upright = o.xyz
        .add(right.mul(positionGeometry.x.mul(st.x).mul(SPREAD)))
        .add(vec3(0, positionGeometry.y.mul(st.y).mul(flicker), 0));
      // The jet's long axis follows fuel flow. Upright cards along a ray read as a row of candles.
      const flow = jet.xyz.add(vec3(0.00001, 0, 0)).normalize();
      const across = flow.cross(cameraPosition.sub(o.xyz)).normalize();
      const streamed = o.xyz
        .add(across.mul(positionGeometry.x.mul(st.x).mul(SPREAD).mul(flicker)))
        .add(flow.mul(positionGeometry.y.sub(0.5).mul(st.y)));
      return directional.select(streamed, upright);
    })();
    flameMaterial.outputNode = Fn(() => this.flameColor(f))();
    // Keep flame cards before transparent cab glass. The APC glass has no
    // depth writes, so placing this pooled mesh at render order 4 made
    // flames behind the windshield overlay it regardless of their depth.
    // Opaque hull parts still depth-test the cards and reject hidden flames.
    this.flames.renderOrder = -1;
  }
  private flameColor({ o, st, jet, directional, hash, SPREAD }: ReturnType<Blasts['flameNodes']>) {
    const clock = this.clock,
      heat = this.heat;
    const p = uv(),
      y = p.y,
      x = p.x.sub(0.5).mul(2).mul(SPREAD);
    const h1 = hash(4),
      h2 = hash(5),
      h3 = hash(6);
    // Moving silhouette: the tongue sways with height, leans per card, and its edge wobbles with two noise octaves.
    const sway = mx_noise_float(vec3(y.mul(1.7), clock.mul(h1.mul(0.8).add(0.9)).add(h2.mul(10)), h3.mul(9)))
      .mul(0.95)
      .add(h2.sub(0.5).mul(0.6))
      .mul(y);
    const lx = x.sub(sway);
    const n = mx_noise_float(vec3(lx.mul(2.1), y.mul(2.8).sub(clock.mul(h3.mul(1.6).add(2.2))), o.w.mul(7)))
      .mul(0.5)
      .add(0.5);
    const wisp = mx_noise_float(vec3(lx.mul(5), y.mul(6).sub(clock.mul(5.5)), o.w.mul(3).add(4)))
      .mul(0.5)
      .add(0.5);
    const body = float(1)
      .sub(y)
      .max(0)
      .pow(h3.mul(0.5).add(0.55))
      .mul(h1.mul(0.4).add(0.85))
      .add(n.sub(0.5).mul(y.mul(0.8).add(0.25)).mul(0.5));
    const across = float(1).sub(smoothstep(body.mul(0.3), body.add(0.14), lx.abs()));
    const along = float(1)
      .sub(smoothstep(n.mul(0.35).add(0.4), 1, y.add(wisp.sub(0.5).mul(0.3))))
      .mul(smoothstep(0, 0.2, y.sub(lx.mul(lx).mul(0.16))));
    const mask = across.mul(along);
    // Core stays small and low: hot yellow, never the old flat white.
    const core = smoothstep(0.55, 1, mask)
      .mul(smoothstep(0.55, 0, y))
      .mul(0.75);
    const uprightColor = mix(mix(vec3(0.8, 0.1, 0.02), vec3(1, 0.45, 0.08), smoothstep(0.1, 0.65, mask)), vec3(1, 0.8, 0.38), core).mul(
      mix(0.65, 1.05, core),
    );
    const fuel = jet.w.clamp(0, 1);
    const fireColor = mix(vec3(1, 0.3, 0.018), vec3(0.32, 0.012, 0.003), smoothstep(0.35, 1, fuel));
    const hot = smoothstep(0.3, 0, fuel).mul(smoothstep(0.2, 0.9, mask));
    const jetColor = mix(fireColor, vec3(1, 0.9, 0.52), hot);
    const color = directional.select(jetColor, uprightColor).mul(st.z).mul(heat);
    return vec4(color, mask.mul(st.w).mul(0.9));
  }
  private shadeGlows(glowMaterial: MeshBasicNodeMaterial): void {
    const heat = this.heat;
    const o = attribute('gOrigin', 'vec4'),
      c = attribute('gColor', 'vec4');
    glowMaterial.positionNode = o.xyz.add(positionGeometry.mul(o.w));
    glowMaterial.outputNode = Fn(() => {
      const r = uv().sub(0.5).mul(2).length(),
        falloff = float(1).sub(r).max(0).pow(2);
      return vec4(c.rgb.mul(c.w).mul(falloff).mul(heat), falloff);
    })();
    this.glows.renderOrder = 1;
  }
  private shadeDebris(debrisMaterial: MeshLambertNodeMaterial): void {
    const clock = this.clock,
      heat = this.heat;
    const o = attribute('dOrigin', 'vec4'),
      v = attribute('dVelocity', 'vec4'),
      sp = attribute('dSpin', 'vec4'),
      prm = attribute('dParams', 'vec4');
    const age = clock.sub(o.w),
      alive = age.greaterThanEqual(0).and(age.lessThan(v.w)).select(1, 0);
    const flight = age.max(0).min(prm.y),
      after = age.sub(prm.y).max(0);
    debrisMaterial.positionNode = Fn(() => {
      const h = o.w.mul(7.31).add(o.x.mul(0.37)).fract();
      const scale = vec3(h.mul(0.8).add(0.6), h.mul(0.5).add(0.38), float(1.3).sub(h.mul(0.6)))
        .mul(prm.x)
        .mul(alive)
        .mul(float(1).sub(smoothstep(v.w.sub(0.6), v.w, age)));
      const local = positionGeometry.mul(scale),
        theta = sp.w.mul(flight.add(after.min(0.25).mul(0.4))),
        c = cos(theta),
        s = sin(theta),
        axis = sp.xyz;
      const turned = local
        .mul(c)
        .add(axis.cross(local).mul(s))
        .add(axis.mul(axis.dot(local)).mul(float(1).sub(c)));
      const slide = float(1)
        .sub(exp(after.mul(-5)))
        .mul(0.05);
      return o.xyz
        .add(v.xyz.mul(flight))
        .add(vec3(0, flight.mul(flight).mul(-4.905), 0))
        .add(vec3(v.x, 0, v.z).mul(slide))
        .add(turned);
    })();
    debrisMaterial.colorNode = attribute('dColor', 'vec3');
    (debrisMaterial as unknown as { emissiveNode: Node }).emissiveNode = vec3(1, 0.38, 0.07)
      .mul(prm.w)
      .mul(float(1).sub(age.div(1.3)).clamp(0, 1).pow(2))
      .mul(2.4)
      .mul(heat);
  }
  /** Ground shadow strips under smoke columns, tinted by the scene ambient. */
  private columnShadowMesh(): InstancedMesh {
    const host = this.host;
    const shadowGeometry = new PlaneGeometry(1, 1);
    shadowGeometry.rotateX(-Math.PI / 2);
    const shadowMaterial = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    groundDepth(shadowMaterial, groundLayers.footprint);
    const q = uv().sub(0.5).mul(2);
    // A fixed lavender tint is lighter than a night ground, so the 10-30 m moon-cast strip read as a pale streak. Scale it by the scene ambient like the smoke itself.
    shadowMaterial.outputNode = vec4(
      vec3(0.16, 0.12, 0.25).mul(host.ambient ? host.ambient.clamp(0.12, 1) : float(1)),
      q.x.abs().smoothstep(1, 0.3).mul(q.y.abs().smoothstep(1, 0.5)).mul(0.24),
    );
    const columnShadows = new InstancedMesh(shadowGeometry, shadowMaterial, 64);
    columnShadows.count = 0;
    columnShadows.frustumCulled = false;
    columnShadows.renderOrder = 1;
    return columnShadows;
  }
  get flash(): number {
    return this.flashAt < 0 ? 0 : this.flashPeak * Math.max(0, 1 - (this.time - this.flashAt) / 0.16);
  }
  set(patch: { quality?: 'high' | 'low'; flashReduction?: boolean; slowMotion?: boolean }): void {
    if (patch.quality) {
      if (patch.quality !== this.quality) {
        this.jetBirth.fill(-Infinity);
        this.jetCursor = 0;
        this.jetNext = this.time;
      }
      this.quality = patch.quality;
      this.puffs.count = patch.quality === 'low' ? PUFFS_LOW : PUFFS;
      this.fireballs.count = patch.quality === 'low' ? FIREBALLS_LOW : FIREBALLS;
    }
    if (patch.flashReduction !== undefined) {
      this.flashReduction = patch.flashReduction;
      this.heat.value = patch.flashReduction ? 0.6 : 1;
    }
    if (patch.slowMotion !== undefined) {
      this.slowMotion = patch.slowMotion;
      if (!this.slowMotion) this.bullet = { scale: 1, remaining: 0, progress: 0 };
    }
  }
  /** Bullet time ramp consuming real seconds: returns the presentation/sim clock scale (1 = normal). */
  timeScale(realSeconds: number): number {
    const b = this.bullet;
    b.remaining = Math.max(0, b.remaining - realSeconds);
    b.progress = Math.max(0, Math.min(1, b.progress + (b.remaining > 0 ? 10 : -3) * realSeconds));
    return 1 + (b.scale - 1) * b.progress;
  }
  slowmo(event: Extract<GameEvent, { type: 'explosion.slowmo' }>): void {
    if (!this.slowMotion) return;
    this.bullet.scale = Math.min(this.bullet.remaining > 0 ? this.bullet.scale : 1, event.scale);
    this.bullet.remaining = Math.max(this.bullet.remaining, event.seconds);
  }
  play(event: Blast): void {
    const fx = blastFxPresets[event.fx];
    if (!fx) return;
    this.blasts++;
    const { x, z } = event.position,
      ground = event.defId === 'explosion.rocket' ? event.position.y : event.position.y < 0 ? event.position.y - 0.7 : 0,
      r = event.radius,
      now = this.time,
      low = this.quality === 'low';
    this.flashBeat(event, fx, ground, now);
    this.fireballBeat(fx, x, z, ground, low);
    this.debrisBeat(fx, x, z, ground, r, now, low);
    // Beat 6 smoke column, beat 7 scorch decal (persists to the end of the level; independent of the gore setting).
    if (fx.smoke.seconds > 0)
      this.columns.push({
        ground: ground || undefined,
        born: now,
        x,
        z,
        until: now + fx.smoke.seconds,
        rate: fx.smoke.rate * (low ? 0.5 : 1),
        size: fx.smoke.size,
        heat: fx.smoke.heat,
        acc: 2,
        shade: 0.05,
        cloud: 0,
        plume: true,
      });
    if (fx.scorch > 0)
      this.scorch.spawn(now, 900, x, ground + 0.014, z, this.rng.next() * Math.PI, 0, 0, r * fx.scorch * 2, groundShape.scorch, 0x16110f);
    // Camera: shake by size, Bruno's roll kick by distance from the focus.
    const focus = this.host.focus?.(),
      distance = focus ? Math.hypot(focus.x - x, focus.z - z) : 0;
    const near = Math.max(0, Math.min(1, 1 - (distance - 2) / (13 + r)));
    this.host.shake((this.flashReduction ? 0.3 : 1) * fx.shake * near);
    if (fx.roll) this.host.roll?.(fx.roll * near * (this.rng.next() < 0.5 ? -1 : 1));
  }
  /** Beat 2 flash: screen flash (capped by flash reduction) + a strong, short ground light pool. */
  private flashBeat(event: Blast, fx: BlastFxPreset, ground: number, now: number): void {
    const { x, z } = event.position,
      r = event.radius;
    // Repeated point-blank rockets must leave the scene readable. Their local
    // fireball/light still carries the impact; only the full-screen wash is capped.
    const focus0 = this.host.focus?.(),
      close = (this.closeness = Blasts.pointBlank(focus0, x, z)),
      flashNear = focus0 ? Math.max(0.15, Math.min(1, 1.4 - Math.hypot(focus0.x - x, focus0.z - z) / 18)) : 1;
    const screenFlash = event.defId === 'explosion.rocket' ? Math.min(0.2, fx.flash) : fx.flash;
    this.flashPeak = Math.max(this.flash, (this.flashReduction ? Math.min(0.12, screenFlash) : screenFlash) * flashNear);
    this.flashAt = now;
    this.glow(
      x,
      z,
      r * 1.4,
      fx.light.color,
      (this.flashReduction ? 0.45 : 1) * Math.min(1.3, fx.light.intensity / 100) * (1 - 0.6 * close),
      fx.light.seconds,
      ground || undefined,
    );
    const hex = `#${fx.light.color.toString(16).padStart(6, '0')}`;
    this.host.light?.(
      x,
      z,
      hex,
      Math.min(10, fx.light.intensity / 20) * (this.flashReduction ? 0.5 : 1) * (1 - 0.5 * close),
      fx.light.range,
      fx.light.seconds,
      true,
    );
    // White-hot onset: a shattering core sphere plus a short, wide light pulse on the ground and nearby walls (light field).
    // Flash reduction keeps only a weak warm pool.
    // Scaled by the preset flash: a barrel/propane gets a hot white core, a Molotov only a small one.
    const punch = Math.min(1, fx.flash * 1.6);
    if (!this.flashReduction && fx.fireball.count > 0) {
      // Round 3: a compact, very hot core (punchy flash, not a screen wipe at zoom 0.5).
      this.fireball(
        x,
        ground + 0.5 + fx.fireball.size * 0.25,
        z,
        fx.fireball.size * (0.13 + 0.17 * punch) * (1 - 0.5 * close),
        0.09,
        0,
        0,
        0,
        0,
        2,
      );
      this.host.light?.(x, z, '#fff0d2', 6 * punch * (1 - 0.6 * close), fx.light.range * 0.5, 0.1, false);
    }
    this.glow(
      x,
      z,
      Math.min(r * 0.8, 4) * (1 - 0.4 * close),
      0xffe6b8,
      (this.flashReduction ? 0.3 : 1.1) * punch * (1 - 0.7 * close),
      0.16,
      ground || undefined,
    );
    // Mega blasts tint the whole town's light field orange for 5 s (spec 07 §5).
    if (event.cls === 'mega') this.host.light?.(x, z, '#ff7a30', 4, 90, 5, false);
  }
  private fireballBeat(fx: BlastFxPreset, x: number, z: number, ground: number, low: boolean): void {
    // Beat 3 fireball: overlapping noise spheres around the centre, staggered by up to 0.12 s.
    const count = low ? Math.ceil(fx.fireball.count / 2) : fx.fireball.count;
    // Lobes start near the centre and spread outward, so the fireball breaks into separate tongues instead of one blob.
    for (let i = 0; i < count; i++) {
      const a = this.rng.next() * Math.PI * 2,
        d = this.rng.next() * fx.fireball.size * 0.3,
        size = fx.fireball.size * (0.45 + this.rng.next() * 0.5),
        out = fx.fireball.size * (0.25 + this.rng.next() * 0.65);
      this.fireball(
        x + Math.cos(a) * d,
        ground + 0.4 + this.rng.next() * fx.fireball.size * 0.5,
        z + Math.sin(a) * d,
        size,
        fx.fireball.seconds * (0.7 + this.rng.next() * 0.5),
        i ? this.rng.next() * 0.12 : 0,
        fx.fireball.rise * (0.6 + this.rng.next() * 0.6),
        Math.cos(a) * out,
        Math.sin(a) * out,
      );
    }
    // Dark soot billows roll out of the fire just behind it and keep rising: the dark/hot contrast and the column's first seconds.
    const sootCount = low ? Math.ceil(fx.fireball.count * 0.4) : Math.ceil(fx.fireball.count * 1.2),
      stretch = Math.sqrt(fx.fireball.seconds / 0.9);
    for (let i = 0; i < sootCount; i++) {
      const a = this.rng.next() * Math.PI * 2,
        d = this.rng.next() * fx.fireball.size * 0.35,
        out = fx.fireball.size * (0.4 + this.rng.next() * 0.9),
        k = i / Math.max(1, sootCount - 1);
      this.fireball(
        x + Math.cos(a) * d,
        ground + 0.6 + this.rng.next() * fx.fireball.size * 0.5,
        z + Math.sin(a) * d,
        fx.fireball.size * (0.3 + this.rng.next() * 0.32),
        (1.5 + this.rng.next() * 1.3) * stretch,
        0.05 + k * 0.22,
        fx.fireball.rise * (1.2 + k * 1.6 + this.rng.next() * 0.5),
        Math.cos(a) * out,
        Math.sin(a) * out,
        1,
      );
    }
  }
  private debrisBeat(fx: BlastFxPreset, x: number, z: number, ground: number, r: number, now: number, low: boolean): void {
    // Debris chunks: scrap/rubble on ballistic arcs, a third of them glowing hot.
    const chunks = fx.fireball.count && fx.dust ? Math.min(24, Math.round((6 + r * 1.6) * (low ? 0.34 : 1))) : 0;
    for (let i = 0; i < chunks; i++) this.chunk(x, ground, z, r, i);
    // Beat 4 shockwave: a ground dust ring pushing outward (the E15 ring wave draws the 2r ring).
    const dust = low ? Math.ceil(fx.dust / 2) : Math.round(fx.dust * 1.6);
    for (let i = 0; i < dust; i++) {
      const a = (i / dust) * Math.PI * 2 + this.rng.next() * 0.2,
        speed = r * (1.2 + this.rng.next() * 0.6);
      this.host.particles.spawn(
        now,
        0.9 + this.rng.next() * 0.5,
        x + Math.cos(a) * 0.6,
        ground + 0.25,
        z + Math.sin(a) * 0.6,
        Math.cos(a) * speed,
        0.3 + this.rng.next() * 0.5,
        Math.sin(a) * speed,
        0.5 + this.rng.next() * 0.5,
        particleShape.smoke,
        0x8d7b68,
        0.4,
      );
    }
    // Beat 5 debris: bright spark streaks plus slower burning fragments.
    const sparks = low ? Math.ceil(fx.sparks / 4) : fx.sparks;
    for (let i = 0; i < sparks; i++) {
      const a = this.rng.next() * Math.PI * 2,
        out = 3 + this.rng.next() * r * 1.3,
        burning = i % 5 === 0;
      this.host.particles.spawn(
        now,
        burning ? 1.6 + this.rng.next() : 0.5 + this.rng.next() * 0.6,
        x,
        ground + 0.8,
        z,
        Math.cos(a) * out,
        4 + this.rng.next() * (burning ? 6 : 9),
        Math.sin(a) * out,
        burning ? 0.09 : 0.045,
        particleShape.spark,
        burning ? 0xff7a26 : 0xffe9a8,
        9.81,
        burning ? 0.3 : 0.65,
      );
    }
  }
  /** Base (E15) blast core for every explosion, including those without an E27 preset (bloated infected): two to four lobes and soot. */
  core(x: number, ground: number, z: number, radius: number): void {
    this.closeness = Blasts.pointBlank(this.host.focus?.(), x, z);
    const low = this.quality === 'low',
      size = Math.min(2.2, 0.5 + radius * 0.25);
    if (this.heatBlasts.length >= 8) this.heatBlasts.shift();
    this.heatBlasts.push({ x, y: ground + 1.2, z, radius: Math.min(6, 0.8 + radius * 0.6), born: this.time });
    for (let i = 0; i < (low ? 2 : 4); i++) {
      const a = this.rng.next() * Math.PI * 2,
        out = size * (0.3 + this.rng.next() * 0.5);
      this.fireball(
        x,
        ground + 0.5 + this.rng.next() * size * 0.4,
        z,
        size * (0.45 + this.rng.next() * 0.35),
        0.5 + this.rng.next() * 0.25,
        i ? this.rng.next() * 0.08 : 0,
        size * 0.8,
        Math.cos(a) * out,
        Math.sin(a) * out,
      );
    }
    for (let i = 0; i < (low ? 1 : 3); i++) {
      const a = this.rng.next() * Math.PI * 2,
        out = size * (0.5 + this.rng.next() * 0.6);
      this.fireball(
        x,
        ground + 0.6,
        z,
        size * (0.45 + this.rng.next() * 0.3),
        1.3 + this.rng.next() * 0.7,
        0.08 + this.rng.next() * 0.1,
        size * 1.6,
        Math.cos(a) * out,
        Math.sin(a) * out,
        1,
      );
    }
  }
  private fireball(
    x: number,
    y: number,
    z: number,
    size: number,
    life: number,
    delay: number,
    rise: number,
    driftX = 0,
    driftZ = 0,
    kind = 0,
  ): void {
    const cap = this.fireballs.count;
    let slot = this.fbCursor++ % cap;
    for (let n = 0; n < cap && this.fbExpiry[slot] > this.time; n++) slot = this.fbCursor++ % cap;
    if (this.fbExpiry[slot] > this.time) this.poolOverwrites.fireballs++;
    this.fb.fbOrigin.setXYZW(slot, x, y, z, this.time);
    this.fb.fbParams.setXYZW(slot, size, life, delay, rise);
    this.fb.fbStyle.setXYZW(slot, driftX, driftZ, kind, this.closeness);
    this.fbExpiry[slot] = this.time + life + delay;
    this.fb.fbOrigin.needsUpdate = this.fb.fbParams.needsUpdate = this.fb.fbStyle.needsUpdate = true;
    this.fireballs.visible = true;
  }
  private static readonly debrisColors = [0x2a2422, 0x4b4038, 0x6e6a64, 0x7c3a22, 0x3b3a3d];
  private chunk(x: number, ground: number, z: number, r: number, i: number, rng = this.rng): void {
    let slot = this.debrisCursor++ % DEBRIS;
    for (let n = 0; n < DEBRIS && this.debrisExpiry[slot] > this.time; n++) slot = this.debrisCursor++ % DEBRIS;
    if (this.debrisExpiry[slot] > this.time) this.poolOverwrites.chunks++;
    const a = rng.next() * Math.PI * 2,
      out = 3 + rng.next() * r * 1.5,
      vy = 3.5 + rng.next() * 7.5,
      size = 0.07 + rng.next() * (i % 4 === 0 ? 0.22 : 0.12);
    const y = ground + 0.5 + rng.next() * 0.5,
      floor = ground + size * 0.35,
      land = (vy + Math.sqrt(vy * vy + 2 * 9.81 * Math.max(0, y - floor))) / 9.81;
    const ax = rng.next() - 0.5,
      ay = rng.next() - 0.5,
      az = rng.next() - 0.5,
      al = Math.hypot(ax, ay, az) || 1,
      life = land + 2.5 + rng.next() * 2;
    const color = Blasts.debrisColors[Math.floor(rng.next() * Blasts.debrisColors.length)];
    this.db.dOrigin.setXYZW(slot, x + Math.cos(a) * 0.3, y, z + Math.sin(a) * 0.3, this.time);
    this.db.dVelocity.setXYZW(slot, Math.cos(a) * out, vy, Math.sin(a) * out, life);
    this.db.dSpin.setXYZW(slot, ax / al, ay / al, az / al, 6 + rng.next() * 14);
    this.db.dParams.setXYZW(slot, size, land, 0, i % 3 === 0 ? 1 : 0);
    this.db.dColor.setXYZ(slot, ((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255);
    this.debrisExpiry[slot] = this.time + life;
    for (const attr of Object.values(this.db)) attr.needsUpdate = true;
    this.debris.visible = true;
  }
  private puff(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size0: number,
    size1: number,
    heat: number,
    shade: number,
    born = this.time,
  ): void {
    const cap = this.puffs.count,
      slot = this.puffCursor++ % cap;
    this.pf.pOrigin.setXYZW(slot, x, y, z, born);
    this.pf.pMotion.setXYZW(slot, vx, vy, vz, life);
    this.pf.pStyle.setXYZW(slot, size0, size1, heat, shade);
    this.puffExpiry[slot] = born + life;
    this.pf.pOrigin.needsUpdate = this.pf.pMotion.needsUpdate = this.pf.pStyle.needsUpdate = true;
    this.puffs.visible = true;
  }
  /** Short transient ground pool (muzzle flashes, impact glints): shares the 12-entry glow list. */
  flashPool(x: number, z: number, radius: number, color: number, intensity: number, life: number, ground?: number): void {
    this.glow(x, z, radius, color, intensity, life, ground);
  }
  /** Refresh a cover-clipped, pooled flame jet from a rendered flamethrower discharge. */
  flameJetAt(x: number, y: number, z: number, dx: number, dz: number, range: number, until: number, seed: number): void {
    if (this.flameJet) {
      const j = this.flameJet;
      j.x = x;
      j.y = y;
      j.z = z;
      j.dx = dx;
      j.dz = dz;
      j.range = Math.max(0, range);
      j.until = until + 0.24;
      j.seed = seed;
    } else {
      this.flameJet = { x, y, z, dx, dz, range: Math.max(0, range), until: until + 0.24, seed };
      this.jetBirth.fill(-Infinity);
      this.jetNext = this.time;
    }
    if (this.jetStopped) {
      this.jetNext = this.time;
      this.jetStopped = false;
    }
    const interval = this.quality === 'high' ? 0.004 : 0.128 / JET_FLAMES_LOW;
    // Bounded catch-up, with fixed slots; each puff retains its own nozzle pose.
    for (let emitted = 0; emitted < 16 && this.jetNext <= this.time; emitted++, this.jetNext += interval) {
      const slot = this.jetCursor++ % (this.quality === 'high' ? JET_FLAMES : JET_FLAMES_LOW);
      // Recycle a small fraction into the shared smoke pool as their hot cards expire.
      if (slot % 8 === 0 && this.time - this.jetBirth[slot] >= 0.128 && Number.isFinite(this.jetBirth[slot])) {
        const dx = this.jetDX[slot],
          dz = this.jetDZ[slot],
          distance = this.jetRange[slot] * 0.85;
        this.host.particles.spawn(
          this.time,
          0.65,
          this.jetX[slot] + dx * distance,
          this.jetY[slot] + 0.45,
          this.jetZ[slot] + dz * distance,
          dx * 0.25,
          0.65,
          dz * 0.25,
          0.32,
          particleShape.smoke,
          0x49312a,
          -0.3,
        );
      }
      this.jetBirth[slot] = this.jetNext;
      this.jetX[slot] = x;
      this.jetY[slot] = y;
      this.jetZ[slot] = z;
      this.jetDX[slot] = dx;
      this.jetDZ[slot] = dz;
      this.jetRange[slot] = Math.max(0, range);
    }
    if (this.jetNext < this.time - 0.1) this.jetNext = this.time;
    const lx = x + dx * range * 0.4,
      lz = z + dz * range * 0.4;
    if (this.jetLight?.move) this.jetLight.move(lx, lz);
    else if (!this.jetLight || Math.hypot(lx - this.jetLightX, lz - this.jetLightZ) > 0.25) {
      this.jetLight?.remove();
      this.jetLight = this.host.light?.(lx, lz, '#ffad42', this.flashReduction ? 1 : 3, 5, Infinity, true) ?? null;
      this.jetLightX = lx;
      this.jetLightZ = lz;
    }
    if (this.nozzleLight?.move) this.nozzleLight.move(x, z);
    else if (!this.nozzleLight || Math.hypot(x - this.nozzleLightX, z - this.nozzleLightZ) > 0.25) {
      this.nozzleLight?.remove();
      this.nozzleLight = this.host.light?.(x, z, '#ffb44e', this.flashReduction ? 0.7 : 2, 2.8, Infinity, true) ?? null;
      this.nozzleLightX = x;
      this.nozzleLightZ = z;
    }
  }
  /** Let the last cards burn out after the source stops refreshing. */
  stopFlameJet(): void {
    if (this.flameJet) {
      this.flameJet.until = this.time + 0.24;
      this.jetStopped = true;
    }
  }
  clearFlameJet(): void {
    this.flameJet = null;
    this.jetLight?.remove();
    this.jetLight = null;
    this.nozzleLight?.remove();
    this.nozzleLight = null;
  }
  /** Rewrite the shared cards after the drawn nozzle has moved in the current render. */
  refreshFlameJet(): void {
    this.writeFlamesAndGlows(this.time);
  }
  private glow(x: number, z: number, radius: number, color: number, intensity: number, life: number, ground?: number): void {
    if (this.glowList.length >= 12) this.glowList.shift();
    this.glowList.push({ ground, x, z, radius, color, intensity, born: this.time, life });
  }
  /** A zoom/camera snap must reframe persistent smoke and fire before the first presented image. */
  refreshStreetCamera(): void {
    if (!viewConfigOf(this.world).effects.smokePlumes && !this.burningOnArrival) return;
    const camera = this.host.camera?.();
    if (!camera || camera.position.distanceToSquared(this.smokeCamera) < 1) return;
    this.smokeCamera.copy(camera.position);
    camera.updateMatrixWorld();
    if (this.burningOnArrival) {
      this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      if (!this.fireColumns.size) this.syncSources(this.time);
      for (const column of this.fireColumns.values()) if (column.ambient?.car) this.emit(column, 0);
      this.writeFlamesAndGlows(this.time);
      return;
    }
    this.flames4Hz = -1;
    this.advance(this.time, 0);
  }
  /** Explicit render clock (Vfx time). Columns emit puffs; fires refresh at 4 Hz from the sim. */
  advance(now: number, seconds: number): void {
    this.softCureMist.value = presentationOf(this.world).story?.ending?.(this.world)?.phase === 'playable' ? 1 : 0;
    const camera = this.host.camera?.();
    if (camera) this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const weather = this.world.weather;
    if (weather && (weather.kind === 'wind' || weather.kind === 'haze' || weather.kind === 'thunderstorm'))
      this.windNode.value.set(weather.wind.x, 0, weather.wind.z);
    const groundFog = viewConfigOf(this.world).effects.groundFog;
    if (groundFog.length && now >= this.farmFogNext && !worldFlag(this.world, 'hostilesCalmed')) {
      this.farmFogNext = now + (this.quality === 'low' ? 2.4 : 1.2);
      const player = this.world.entities.get(1)?.transform;
      // Cool, low fog uses the existing smoke pool, with at most five live puffs and no extra particle capacity.
      for (const [x, z] of groundFog)
        if (player && Math.hypot(x - player.x, z - player.z) < 35 && this.sourceVisible(x, z, 8)) {
          this.puff(x, 0.25, z, 0.18, 0.015, 0.07, 5, 3.5, 6, -3, 0.3, now);
          break;
        }
    }
    this.time = now;
    this.clock.value = now;
    this.scorch.advance(now);
    const sunDirection = this.host.sunDirection?.();
    if (sunDirection) this.sunNode.value.set(sunDirection.x, sunDirection.y, sunDirection.z).normalize();
    const tick = Math.floor(now * 4);
    if (tick !== this.flames4Hz) {
      this.flames4Hz = tick;
      this.syncSources(now);
    }
    for (let i = this.columns.length - 1; i >= 0; i--) {
      const c = this.columns[i];
      if (now >= c.until) {
        this.columns.splice(i, 1);
        continue;
      }
      this.emit(c, seconds);
    }
    for (const c of this.fireColumns.values()) this.emit(c, seconds);
    for (const c of this.cloudColumns.values()) this.emit(c, seconds);
    for (const [id, c] of this.vehicleColumns) {
      const e = this.world.entities.get(id);
      if (!e) continue;
      // Exhaust at the rear: keep the cab and forward route clear, track movement each frame.
      // Emit outside the APC's rear side vent. A centreline source inside the
      // closed hull hid young puffs until the trail had left the close frame.
      const yaw = e.transform.yaw;
      c.x = e.transform.x - Math.cos(yaw) * 2 + Math.sin(yaw) * 1.65;
      c.z = e.transform.z + Math.sin(yaw) * 2 + Math.cos(yaw) * 1.65;
      c.ground = e.transform.y + 0.1;
      // A driving hull spaced its puffs 2 m apart (scattered round dots): emit per metre so the trail stays continuous.
      const rate = c.rate;
      c.rate += Math.abs(e.vehicle?.speed ?? 0) * (c.trail ?? 0);
      this.emit(c, seconds);
      c.rate = rate;
    }
    this.writeFlamesAndGlows(now);
    this.syncParts();
    let fb = false,
      pf = false;
    for (let i = 0; i < FIREBALLS && !fb; i++) fb = this.fbExpiry[i] > now;
    for (let i = 0; i < this.puffs.count && !pf; i++) pf = this.puffExpiry[i] > now;
    let db = false;
    for (let i = 0; i < DEBRIS && !db; i++) db = this.debrisExpiry[i] > now;
    this.fireballs.visible = fb;
    this.puffs.visible = pf;
    this.debris.visible = db;
  }
  private emit(c: Column, seconds: number): void {
    // Keep the emitter alive in the sim; distant columns must not consume the
    // shared puff pool. Include their full rise and wind drift at screen edges.
    if (!this.sourceVisible(c.x, c.z, c.size + (c.street ? 7 : 32))) {
      c.acc = 0;
      c.visible = false;
      return;
    }
    // The wreck was already burning off camera: show smoke on its first visible
    // frame instead of waiting for the next emission interval. Pool caps stay fixed.
    if (this.burningOnArrival && c.ambient?.car && !c.visible) c.acc = Math.max(2, c.acc);
    c.visible = true;
    c.acc += c.rate * seconds;
    for (; c.acc >= 1; c.acc--) {
      // Keep a cohort spread over the elapsed render interval when QA advances
      // many fixed ticks at once; newborns must not all overlap at the final tick.
      const born = Math.max(c.born, this.time - (c.acc - 1) / Math.max(c.rate, 1e-9));
      const j = () => this.rng.next() - 0.5,
        ground = c.ground ?? this.world.districts?.groundHeight(c.x, c.z) ?? 0;
      if (c.cloud) {
        // Smoke grenade cloud: low, thick, slow, filling the authored radius.
        const a = this.rng.next() * Math.PI * 2,
          d = Math.sqrt(this.rng.next()) * c.cloud * 0.8;
        this.puff(
          c.x + Math.cos(a) * d,
          ground + 0.4 + this.rng.next() * 0.8,
          c.z + Math.sin(a) * d,
          j() * 0.3,
          0.18 + this.rng.next() * 0.2,
          j() * 0.3,
          4 + this.rng.next() * 1.5,
          c.size * 0.45,
          c.size * (0.9 + this.rng.next() * 0.35),
          c.heat,
          c.shade + j() * 0.08,
          born,
        );
      } else if (c.trail) {
        // Exhaust trail: overlapping soft puffs that start large, rise slowly and thin out within ~3 s behind the hull.
        this.puff(
          c.x + j() * 0.4 * c.size,
          ground + 1 + this.rng.next() * 0.5,
          c.z + j() * 0.4 * c.size,
          j() * 0.25,
          0.7 + this.rng.next() * 0.5,
          j() * 0.25,
          2.6 + this.rng.next(),
          c.size * 0.6,
          c.size * (1.15 + this.rng.next() * 0.35),
          c.heat,
          c.shade + j() * 0.06,
          born,
        );
      } else if (c.street) {
        // Street wreck smoke must clear cars and frontage props as a column;
        // the same bounded puff lifetime and pool keep its particle budget fixed.
        // A narrow stem at the base that widens upward (taper, then billow); same count and lifetime.
        this.puff(
          c.x + j() * 0.4,
          ground + 0.2,
          c.z + j() * 0.4,
          j() * 0.22,
          1 + this.rng.next() * 0.3,
          j() * 0.22,
          6,
          c.size * 0.35,
          c.size * 1.95,
          c.heat,
          c.shade,
          born,
        );
      } else if (c.plume) {
        // Blast plume: hot buoyant soot that climbs fast, swells with height and bends downwind (wind drift grows with age in TSL).
        // Thickest in its first seconds: up to 2.5 puffs per emission, easing to one by 4 s (same birth time, so the cohort spacing holds).
        for (let k = 1 + 1.5 * Math.max(0, 1 - (born - c.born) / 4); k > 0; k--) {
          if (k < 1 && this.rng.next() > k) break;
          this.puff(
            c.x + j() * 0.5 * c.size,
            ground + 0.6 + this.rng.next() * 0.7,
            c.z + j() * 0.5 * c.size,
            j() * 0.35,
            2.6 + this.rng.next() * 1.4,
            j() * 0.35,
            8 + this.rng.next() * 3,
            c.size * 0.4,
            c.size * (1.2 + this.rng.next() * 0.5),
            c.heat,
            c.shade + j() * 0.04,
            born,
          );
        }
      } else
        this.puff(
          c.x + j() * 0.5 * c.size,
          ground + 0.5 + this.rng.next() * 0.4,
          c.z + j() * 0.5 * c.size,
          j() * 0.3,
          (c.size >= 2 ? 3 : 1.5) + this.rng.next() * 0.9,
          j() * 0.3,
          7 + this.rng.next() * 2.5,
          c.size * 0.3,
          c.size * (0.85 + this.rng.next() * 0.45),
          c.heat,
          c.shade + j() * 0.08,
          born,
        );
    }
  }
  /** Mist uses the smoke puff pool (400/120); only the local camera neighborhood is sampled. */
  private cureMist(now: number): void {
    const presentation = presentationOf(this.world),
      front = presentation.effects?.tide?.(this.world);
    if (!front) return;
    if (front.elapsed < 8 * 60) {
      const origin = front.fronts[0],
        ground = this.world.districts?.groundHeight(origin.x, origin.z) ?? 0;
      // The opening vent column feeds the low tide; both reuse the bounded smoke instance pool.
      if (this.sourceVisible(origin.x, origin.z, 10))
        for (let i = 0; i < (this.quality === 'low' ? 2 : 4); i++) {
          this.puff(
            origin.x + (this.mistRng.next() - 0.5) * 1.5,
            ground + 1 + this.mistRng.next() * 3,
            origin.z + (this.mistRng.next() - 0.5) * 1.5,
            0.15,
            0.7,
            0.1,
            3,
            0.6,
            2.8,
            -1.4,
            0.8,
            now,
          );
        }
    }
    const focus = this.host.focus?.() ?? this.world.entities.get(1)!.transform;
    const ending = presentation.story?.ending?.(this.world)?.phase;
    // The playable cure spread keeps its deliberately sparse low-tier mist, so bodies
    // remain legible. Title and credits get denser coverage after gameplay has ended.
    const count = this.quality === 'low' ? (ending === 'title' || ending === 'credits' ? 16 : 8) : 24;
    const pull = presentation.effects?.pullOut?.(this.world) ?? 0;
    for (let i = 0; i < count; i++) {
      const angle = this.mistRng.next() * Math.PI * 2,
        distance = Math.sqrt(this.mistRng.next()) * Math.max(1, Math.min(48 + 96 * pull, front.radius));
      const x = focus.x + Math.cos(angle) * distance,
        z = focus.z + Math.sin(angle) * distance;
      if (!presentation.effects?.tideReached?.(this.world, { x, z }) || !this.sourceVisible(x, z, 6)) continue;
      const ground = this.world.districts?.groundHeight(x, z) ?? 0;
      this.puff(x, ground + 0.3, z, 0.3, 0.08, 0.15, 3, 2.2 + 6 * pull, 4 + 12 * pull, -2, 0.75, now);
    }
  }
  /** Fires, burning props/cars and smoke-grenade zones drive persistent emitters. */
  private syncSources(now: number): void {
    this.cureMist(now);
    const vehicles = new Set<number>();
    const seen = new Set<number>(),
      clouds = new Set<number>(),
      low = this.quality === 'low';
    const player = this.world.entities.get(1);
    const smoke = viewConfigOf(this.world).effects.smokePlumes;
    if (smoke && player && player.transform.x >= smoke.fromX) this.syncSmokePlumes(now, player.transform, smoke.plumes, low, clouds);
    if (player) this.playerNode.value.set(player.transform.x, player.transform.y + 0.3, player.transform.z);
    this.syncEntitySources(now, low, vehicles, seen, clouds);
    this.syncFieldFires(now, player, low, seen);
    this.syncVegetationFires(now, low, seen);
    this.syncAccentFires(now, low, seen);
    for (const id of this.vehicleColumns.keys()) if (!vehicles.has(id)) this.vehicleColumns.delete(id);
    for (const [id, c] of this.fireColumns)
      if (!seen.has(id)) {
        c.light?.remove();
        this.fireColumns.delete(id);
      }
    this.syncSmokeZones(now, low, clouds);
    for (const id of this.cloudColumns.keys()) if (!clouds.has(id)) this.cloudColumns.delete(id);
    void now;
  }
  /** Authored skyline smoke: one street column per side of the frame, seeded already burning. */
  private syncSmokePlumes(
    now: number,
    focus: { x: number; z: number },
    plumes: readonly SmokePlume[],
    low: boolean,
    clouds: Set<number>,
  ): void {
    // Choose authored columns by their actual projected stems: a fixed
    // world offset clipped them at close zoom while the camera followed.
    const camera = this.host.camera?.();
    const cameraX = camera ? camera.position.x - focus.x : 1,
      cameraZ = camera ? camera.position.z - focus.z : 1;
    const cameraDistance = Math.hypot(cameraX, cameraZ) || 1;
    const nearby: { i: number; plume: SmokePlume }[] = [];
    for (const side of [-1, 1]) {
      const i = this.pickPlume(side, plumes, focus, camera, cameraX, cameraZ, cameraDistance);
      if (i >= 0) nearby.push({ i, plume: plumes[i] });
    }
    for (const { i, plume } of nearby) {
      const key = -2_000_000 - i;
      clouds.add(key);
      let c = this.cloudColumns.get(key);
      if (!c) {
        // Seed an already-burning skyline, rather than waiting ten seconds
        // for smoke to reach the roof. Reuse the existing bounded puff pool.
        c = {
          born: now - 6,
          x: plume.x,
          z: plume.z,
          ground: plume.baseY,
          until: Infinity,
          rate: low ? 3 : 4,
          size: plume.size,
          heat: 2,
          acc: low ? 18 : 24,
          shade: 0.05,
          cloud: 0,
          street: true,
        };
        this.cloudColumns.set(key, c);
      }
      c.rate = low ? 3 : 4;
    }
  }
  /** The plume whose stem frames best on `side` of the view (-1 when none qualifies). */
  private pickPlume(
    side: number,
    plumes: readonly SmokePlume[],
    focus: { x: number; z: number },
    camera: Camera | undefined,
    cameraX: number,
    cameraZ: number,
    cameraDistance: number,
  ): number {
    // Keep a selected source while its stem remains in its side of the
    // frame. Replacing it at every camera sample repeatedly seeded six
    // seconds of puffs, recycling the bounded pool before columns could rise.
    let retained = -1;
    if (camera)
      for (const [key, column] of this.cloudColumns) {
        if (!column.street) continue;
        const i = -2_000_000 - key,
          plume = plumes[i];
        if (!plume || (plume.x - focus.x) ** 2 + (plume.z - focus.z) ** 2 > 400) continue;
        const ground = this.world.districts?.groundHeight(plume.x, plume.z) ?? 0;
        this.sourcePoint.set(plume.x, ground + plume.baseY + 1, plume.z).project(camera);
        const right = this.sourcePoint.x * side;
        if (right < 0.12 || right > 0.82 || this.sourcePoint.y < -0.75 || this.sourcePoint.y > 0.15 || Math.abs(this.sourcePoint.z) > 1)
          continue;
        this.sourcePoint.set(plume.x, ground + plume.baseY + 1.5, plume.z);
        if (this.world.combat && !this.world.combat.query.visible(camera.position, this.sourcePoint)) continue;
        retained = i;
        break;
      }
    if (retained >= 0) return retained;
    let nearest = -1,
      score = Infinity;
    for (const [i, plume] of plumes.entries()) {
      const dx = plume.x - focus.x,
        dz = plume.z - focus.z;
      if (dx * dx + dz * dz > 196) continue;
      // Foreground stems cross the courier/attacker reveal area and become
      // faint haze. Background sources rise clear of that protected space.
      const foreground = (dx * cameraX + dz * cameraZ) / cameraDistance > -0.75;
      let right = ((dx - dz) / Math.SQRT2) * side,
        vertical = (dx + dz) / Math.SQRT2;
      if (camera) {
        // Frame the rising lower stem. At close zoom a base just below
        // the viewport can still provide a complete readable smoke column.
        this.sourcePoint
          .set(plume.x, (this.world.districts?.groundHeight(plume.x, plume.z) ?? 0) + plume.baseY + 1, plume.z)
          .project(camera);
        right = this.sourcePoint.x * side;
        vertical = this.sourcePoint.y;
        if (right < 0.12 || right > 0.82 || vertical < -0.75 || vertical > 0.15 || Math.abs(this.sourcePoint.z) > 1) continue;
      } else if (right < 1.2 || right > 2.4) continue;
      // A projected base can sit behind a parked car or frontage. Prefer
      // an unobstructed lower stem, where the rising shape is readable;
      // retain the projected fallback when the camera itself is enclosed.
      this.sourcePoint.set(plume.x, (this.world.districts?.groundHeight(plume.x, plume.z) ?? 0) + plume.baseY + 1.5, plume.z);
      const obscured = camera && this.world.combat && !this.world.combat.query.visible(camera.position, this.sourcePoint);
      // The stem must start in the lower half of the image: puffs rise
      // toward the top, so a high stem leaves only a cropped fragment.
      const distance =
        (right - (camera ? 0.45 : 1.8)) ** 2 + (vertical - (camera ? -0.35 : 0)) ** 2 + (obscured ? 10 : 0) + (foreground ? 2 : 0);
      if (distance < score) {
        score = distance;
        nearest = i;
      }
    }
    return nearest;
  }
  /** Floor-vehicle engine smoke, toxic/tear-gas clouds and burning hazards, props and cars. */
  private syncEntitySources(now: number, low: boolean, vehicles: Set<number>, seen: Set<number>, clouds: Set<number>): void {
    for (const e of this.world.entities.iterate()) {
      if (e.vehicle?.floor && (e.vehicle.stage ?? 0) >= 3) {
        vehicles.add(e.id);
        let c = this.vehicleColumns.get(e.id);
        // Engine smoke uses the column silhouette mask. The blast mask clears
        // the whole player vehicle and erased its nearby exhaust at both zooms.
        if (!c) {
          c = { born: now, x: e.transform.x, z: e.transform.z, until: Infinity, rate: 0, size: 0, heat: 3, acc: 1, shade: 0.3, cloud: 0 };
          this.vehicleColumns.set(e.id, c);
        }
        const heavy = e.vehicle.stage === 4;
        c.rate = (heavy ? 5 : 2) * (low ? 0.5 : 1);
        c.size = heavy ? 1.8 : 0.65;
        c.shade = heavy ? 0.22 : 0.5;
        c.trail = (heavy ? 1.4 : 0.7) * (low ? 0.5 : 1);
      }
      const burningFire = e.hazard?.kind === 'fire' && this.world.tick < e.hazard.activeUntil;
      const burningProp = !!e.destructible && !e.destructible.broken && e.destructible.burningUntil > this.world.tick;
      const car = e.vehicle && (e.vehicle.damage === 'burning' || e.vehicle.damage === 'exploded');
      if ((e.hazard?.kind === 'toxic' || e.hazard?.kind === 'tear-gas') && this.world.tick < e.hazard.activeUntil) {
        const key = -e.id;
        clouds.add(key);
        if (!this.cloudColumns.has(key))
          this.cloudColumns.set(key, {
            born: now,
            x: e.transform.x,
            z: e.transform.z,
            until: Infinity,
            rate: low ? 6 : 12,
            size: 1.5,
            heat: e.hazard.kind === 'toxic' ? -1 : 0,
            acc: low ? 8 : 18,
            shade: e.hazard.kind === 'toxic' ? 0.35 : 0.65,
            cloud: e.hazard.radius,
          });
      }
      if (!burningFire && !burningProp && !car) continue;
      seen.add(e.id);
      let c = this.fireColumns.get(e.id);
      if (!c) {
        const landmark = (e.hazard?.radius ?? 0) >= 1.6;
        c = {
          born: now,
          x: e.transform.x,
          z: e.transform.z,
          until: Infinity,
          rate: (car || landmark ? 3 : 1.6) * (low ? 0.5 : 1),
          size: landmark ? 2.4 : car ? 1.8 : 1.1,
          heat: 1,
          acc: this.rng.next(),
          shade: car ? 0.07 : 0.12,
          cloud: 0,
        };
        c.light = e.hazard?.fuelPatch
          ? null
          : (this.host.light?.(c.x, c.z, '#ff8a3a', car ? 5 : 3, (e.hazard?.radius ?? 1.4) * 4, Infinity, true) ?? null);
        this.fireColumns.set(e.id, c);
      }
      if (c.ground === undefined || c.x !== e.transform.x || c.z !== e.transform.z)
        c.ground = this.world.districts?.groundHeight(e.transform.x, e.transform.z) ?? 0;
      c.x = e.transform.x;
      c.z = e.transform.z;
      // Persistent fire needs embers even without a preceding blast. Reuse the
      // existing particle pool at 4 Hz (2 Hz on low), under its unchanged cap.
      // High: two buoyant embers per tick spread over the fire, drifting with the wind; low keeps one at 2 Hz.
      if (this.sourceVisible(c.x, c.z, c.size + 4) && (!low || Math.floor(now * 4) % 2 === 0))
        this.embers(now, c, e.hazard?.radius ?? 0.8, low);
    }
  }
  // Field fronts share the bounded flame, smoke and ember pools. Limit sources
  // to nearby visible cells so a large fire cannot allocate unbounded lights.
  private syncFieldFires(now: number, player: EntitySnapshot | undefined, low: boolean, seen: Set<number>): void {
    let fieldSources = 0,
      cropSmokeSources = 0;
    const fieldCells = (this.world.hazards?.fieldFire?.cells ?? []).flatMap((cell, index) =>
      cell.state === 'burning' && this.sourceVisible(cell.x, cell.z, 12) ? [{ cell, index }] : [],
    );
    if (player)
      fieldCells.sort(
        (a, b) =>
          Math.hypot(a.cell.x - player.transform.x, a.cell.z - player.transform.z) -
          Math.hypot(b.cell.x - player.transform.x, b.cell.z - player.transform.z),
      );
    for (const { index, cell } of fieldCells) {
      if (fieldSources >= 24) break;
      fieldSources++;
      const key = -3_000_000 - index;
      seen.add(key);
      const lawn = cell.halfX !== undefined,
        smoke = !lawn && cropSmokeSources++ < 4;
      let c = this.fireColumns.get(key);
      if (!c) {
        c = {
          born: now,
          x: cell.x,
          z: cell.z,
          ground: this.world.districts?.groundHeight(cell.x, cell.z) ?? 0,
          until: Infinity,
          rate: 0,
          size: lawn ? 0.8 : 4,
          lawn,
          crop: !lawn,
          heat: lawn ? 1 : 0.15,
          acc: this.rng.next(),
          shade: lawn ? 0.07 : 0.12,
          cloud: 0,
        };
        c.light = lawn ? null : (this.host.light?.(c.x, c.z, '#ff8a3a', 4, 12, Infinity, true) ?? null);
        this.fireColumns.set(key, c);
      }
      // Keep a few columns alive long enough to rise within the shared puff pool.
      c.rate = lawn ? (low ? 0.5 : 1) : smoke ? (low ? 2 : 4) : 0;
      if (!low || Math.floor(now * 4) % 2 === 0) this.embers(now, c, cell.halfX === undefined ? 3 : 1, low);
    }
  }
  private syncVegetationFires(now: number, low: boolean, seen: Set<number>): void {
    for (const [index, object] of (this.world.hazards?.vegetationFire?.objects ?? []).entries()) {
      if (object.state !== 'burning' || !this.sourceVisible(object.x, object.z, 12)) continue;
      const key = -4_000_000 - index;
      seen.add(key);
      let c = this.fireColumns.get(key);
      if (!c) {
        c = {
          born: now,
          x: object.x,
          z: object.z,
          ground: (this.world.districts?.groundHeight(object.x, object.z) ?? 0) + object.flameHeight,
          until: Infinity,
          rate: low ? 1.5 : 3,
          size: 3,
          heat: 1,
          acc: this.rng.next(),
          shade: 0.07,
          cloud: 0,
        };
        c.light = this.host.light?.(c.x, c.z, '#ff8a3a', 4, 12, Infinity, true) ?? null;
        this.fireColumns.set(key, c);
      }
      if (!low || Math.floor(now * 4) % 2 === 0) this.embers(now, c, 2, low);
    }
  }
  // Night accents: authored render-only fires (farm brush fires, burning wrecks, the city edge) share the flame/smoke/ember path.
  private syncAccentFires(now: number, low: boolean, seen: Set<number>): void {
    const accents = nightAccents(this.world.districts).fires;
    for (let i = 0; i < accents.length; i++) {
      const f = accents[i],
        key = -1_000_000 - i;
      seen.add(key);
      let c = this.fireColumns.get(key);
      // look-l9b: columns scale with the authored radius (brush 1.1-1.8 m, city 2.4-3.8 m), so the fires read at the game camera.
      // l9-night-look: small verge/deck debris fires (life, < 1 m) trail a thin wisp of small puffs, not one big pale ball.
      if (!c) {
        const landmark = f.radius >= 2,
          debris = !!f.life && !f.car && f.radius < 1;
        c = {
          born: this.burningOnArrival && f.car ? now - 2 : now,
          x: f.x,
          z: f.z,
          ground: this.world.districts?.groundHeight(f.x, f.z) ?? 0,
          until: Infinity,
          rate: (f.car || landmark ? 3 : debris ? 1 : 1.8) * (low ? 0.5 : 1),
          size: f.car ? 1.8 : debris ? 0.65 : Math.max(1.2, f.radius * 1.15),
          heat: 1,
          acc: this.burningOnArrival ? 1 : this.rng.next(),
          shade: f.car ? 0.07 : 0.1,
          cloud: 0,
          ambient: f,
        };
        c.light = this.host.light?.(c.x, c.z, '#ff8a3a', f.car ? 5 : 3 + f.radius, f.radius * 4, Infinity, true) ?? null;
        this.fireColumns.set(key, c);
      }
      // Debris fires (life) skip embers on low: the flame cards and pool carry them, the particle budget stays for combat.
      if (this.sourceVisible(c.x, c.z, c.size + 4) && (!low || (!f.life && Math.floor(now * 4) % 2 === 0)))
        this.embers(now, c, f.radius, low);
    }
  }
  /** Thrown smoke grenades. */
  private syncSmokeZones(now: number, low: boolean, clouds: Set<number>): void {
    for (const zone of this.world.combat?.effects.zones ?? []) {
      if (zone.kind !== 'smoke' || zone.expires <= this.world.tick) continue;
      clouds.add(zone.created);
      if (!this.cloudColumns.has(zone.created))
        this.cloudColumns.set(zone.created, {
          born: now,
          x: zone.x,
          z: zone.z,
          until: Infinity,
          rate: low ? 6 : 12,
          size: 2.2,
          heat: 0,
          acc: low ? 8 : 18,
          shade: 0.72,
          cloud: zone.radius,
        });
    }
  }
  /** High: two buoyant embers per tick spread over the fire, drifting with the wind; low keeps one at 2 Hz. */
  private embers(now: number, c: Column, radius: number, low: boolean): void {
    for (let k = low ? 1 : 2; k > 0; k--) {
      const spread = Math.max(0.6, radius * 1.2);
      this.host.particles.spawn(
        now,
        1.2 + this.rng.next() * 0.8,
        c.x + (this.rng.next() - 0.5) * spread,
        (c.ground ?? 0) + 0.5 + this.rng.next() * 0.4,
        c.z + (this.rng.next() - 0.5) * spread,
        this.windNode.value.x * 0.5 + (this.rng.next() - 0.5) * 0.6,
        1.5 + this.rng.next() * 1.2,
        this.windNode.value.z * 0.5 + (this.rng.next() - 0.5) * 0.6,
        0.035 + this.rng.next() * 0.025,
        particleShape.spark,
        this.rng.next() < 0.3 ? 0xffe08a : 0xffa040,
        k === 1 ? 0.3 : -0.15,
        0.24,
      );
    }
  }
  /** Conservative render culling; source lifetime, damage and fire light stay authoritative. */
  sourceVisible(x: number, z: number, radius: number): boolean {
    if (!this.host.camera) return true;
    this.sourcePoint.set(x, (this.world.districts?.groundHeight(x, z) ?? 0) + 9, z);
    // Plane distances avoid allocating bounds for each of the 22 persistent fires.
    for (let i = 0; i < this.frustum.planes.length; i++)
      if (this.frustum.planes[i].distanceToPoint(this.sourcePoint) < -radius) return false;
    return true;
  }
  private frameFlames = 0;
  private frameGlows = 0;
  private frameReserved = 0;
  private frameShadows = 0;
  private frameSun: { x: number; y: number; z: number } = this.sunNode.value;
  private frameHorizontal = 0;
  private readonly writeFireShadow = (c: Column): void => {
    this.frameShadows = this.writeColumnShadow(c, this.frameSun, this.frameHorizontal, this.frameShadows);
  };
  private writeFlame(x: number, y: number, z: number, seed: number, width: number, height: number, intensity: number, jet = false): void {
    const slot = this.frameFlames;
    if (slot >= (jet ? FLAMES : FLAMES - this.frameReserved)) return;
    this.fl.fOrigin.setXYZW(slot, x, y, z, seed);
    this.fl.fStyle.setXYZW(slot, width, height, intensity, 1);
    this.fl.fJet.setXYZW(slot, 0, 0, 0, 0);
    this.frameFlames++;
  }
  private writeGlow(x: number, z: number, radius: number, color: number, intensity: number, ground?: number): void {
    const slot = this.frameGlows;
    if (slot >= GLOWS) return;
    this.gl.gOrigin.setXYZW(slot, x, (ground ?? this.world.districts?.groundHeight(x, z) ?? 0) + 0.03, z, radius);
    this.gl.gColor.setXYZW(slot, ((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, intensity);
    this.frameGlows++;
  }
  private writeColumnShadow(c: Column, sun: { x: number; y: number; z: number }, horizontal: number, slot: number): number {
    if (slot >= 64 || !castsColumnShadow(c) || horizontal < 0.01 || !this.sourceVisible(c.x, c.z, 32)) return slot;
    const length = Math.min(30, ((c.size >= 2 ? 18 : 10) * horizontal) / Math.max(0.15, Math.abs(sun.y)));
    this.pos.set(c.x - ((sun.x / horizontal) * length) / 2, (c.ground ?? 0) + 0.025, c.z - ((sun.z / horizontal) * length) / 2);
    this.quat.setFromAxisAngle(up, Math.atan2(sun.x, sun.z));
    this.scl.set(c.size * 1.6, 1, length);
    this.columnShadows.setMatrixAt(slot, this.partMatrix.compose(this.pos, this.quat, this.scl));
    return slot + 1;
  }
  private readonly writeFireColumn = (c: Column, id: number): void => {
    const e = c.ambient ? undefined : this.world.entities.get(id),
      field = id <= -3_000_000 && id > -5_000_000;
    if (!e && !c.ambient && !field) return;
    if (!this.sourceVisible(c.x, c.z, (field ? 3 : (c.ambient?.radius ?? e?.hazard?.radius ?? 1.6)) * 3.2 + 3)) return;
    const big = c.ambient ? c.ambient.car : !!e?.vehicle,
      radius = c.lawn ? 1 : field ? 3 : c.ambient && !c.ambient.car ? c.ambient.radius : (e?.hazard?.radius ?? (big ? 1.6 : 0.8)),
      n = c.lawn ? 2 : field ? 6 : big ? 6 : Math.max(3, Math.round(radius * 3));
    // look-l9b: authored (render-only) ground fires grow their tongues with the radius; gameplay fires are unchanged.
    const grow = c.lawn ? 0.55 : field ? 2 : c.ambient && !c.ambient.car ? Math.max(1, c.ambient.radius * 0.85) : 1;
    const life = e?.hazard ? Math.max(0, Math.min(1, (e.hazard.activeUntil - this.world.tick) / 120)) : 1,
      sid = id < 0 ? -id - 999_990 : id;
    for (let i = 0; i < n; i++) {
      const a = sid * 1.7 + i * 2.39996,
        d = (i === 0 ? 0 : radius * (c.crop ? 1.35 : 0.55)) * Math.sqrt((i + 1) / n);
      this.writeFlame(
        c.x + Math.cos(a) * d,
        (c.ground ?? 0) + (big ? 0.55 : 0.02),
        c.z + Math.sin(a) * d,
        sid * 0.13 + i * 0.37,
        (big ? 1.1 : 0.75) * grow * (0.7 + 0.3 * ((i * 7) % 3)),
        (big ? 2.4 : 1.5) * grow * (i === 0 ? 1.25 : 0.8) * (0.4 + 0.6 * life),
        c.crop ? 0.45 : field ? 0.65 : 0.8 + 0.4 * life,
      );
    }
    this.writeGlow(
      c.x,
      c.z,
      radius * (c.lawn ? 1.5 : 3.2),
      0xff7a2a,
      (0.55 + 0.1 * Math.sin(this.time * 13 + sid)) * (0.3 + 0.7 * life) * (c.lawn ? 0.2 : field ? 0.55 : 1),
    );
  };
  /** Flame cards and light pools are rewritten every frame from the live sources (≤ 128 + 40 instances). */
  private writeFlamesAndGlows(now: number): void {
    this.frameFlames = this.frameGlows = 0;
    this.frameReserved = this.flameJet && now < this.flameJet.until ? (this.quality === 'high' ? JET_FLAMES : JET_FLAMES_LOW) + 3 : 0;
    const sun = this.host.sunDirection?.() ?? this.sunNode.value,
      horizontal = Math.hypot(sun.x, sun.z);
    this.frameShadows = 0;
    this.frameSun = sun;
    this.frameHorizontal = horizontal;
    for (let i = 0; i < this.columns.length; i++)
      this.frameShadows = this.writeColumnShadow(this.columns[i], sun, horizontal, this.frameShadows);
    this.fireColumns.forEach(this.writeFireShadow);
    this.columnShadows.count = this.frameShadows;
    this.columnShadows.instanceMatrix.needsUpdate = true;
    this.fireColumns.forEach(this.writeFireColumn);
    if (this.flameJet && now >= this.flameJet.until) this.clearFlameJet();
    if (this.flameJet) {
      const j = this.flameJet,
        count = this.quality === 'high' ? JET_FLAMES : JET_FLAMES_LOW;
      const sideX = -j.dz,
        sideZ = j.dx,
        fade = Math.min(1, (j.until - now) / 0.24);
      // Centre the 8 Hz oscillation at 90% of the clipped ray: ±11% around that
      // visible length without carrying flame through cover at the high point.
      const reachScale = 0.9 + 0.1 * Math.sin(now * Math.PI * 16);
      for (let i = 0; i < count; i++) {
        // As the source dies, retain scattered individual tongues, not a whole
        // uniformly dimming cone. The hash is stable for each pooled card.
        const order = ((i * 17) % count) / count;
        if (order >= fade) continue;
        const t = (now - this.jetBirth[i]) / 0.128;
        if (t < 0 || t >= 1) continue;
        const dx = this.jetDX[i],
          dz = this.jetDZ[i],
          reach = this.jetRange[i] * reachScale;
        const wave = Math.sin(now * 23 + i * 2.13 + j.seed) * 0.12 * t;
        const spread = Math.sin(i * 11.7 + j.seed) * (0.025 + 0.3 * t) + wave;
        const x = this.jetX[i] + dx * reach * t - dz * spread;
        const z = this.jetZ[i] + dz * reach * t + dx * spread;
        const rise = t * t * 0.5 + Math.sin(now * 19 + i) * 0.08 * t;
        const length = Math.min(0.5 + t * 0.65, reach * t * 2, reach * (1 - t) * 2);
        this.writeFlame(
          x,
          this.jetY[i] + rise,
          z,
          j.seed + i * 0.713,
          0.2 + 0.65 * t,
          length,
          fade * (this.quality === 'high' ? 0.42 : 0.72),
          true,
        );
        this.fl.fJet.setXYZW(this.frameFlames - 1, dx, t * 0.15, dz, t);
      }
      const ix = j.x + j.dx * j.range,
        iz = j.z + j.dz * j.range;
      // Short upright tongues turn the forward jet into a splash at its clipped end.
      for (let i = 0; i < 3; i++) {
        const offset = (i - 1) * 0.25;
        this.writeFlame(
          ix - j.dx * 0.12 + sideX * offset,
          j.y - 0.15,
          iz - j.dz * 0.12 + sideZ * offset,
          j.seed + 20 + i,
          0.32,
          0.55 + 0.13 * Math.sin(now * 21 + i * 2),
          fade * 0.65,
          true,
        );
      }
      this.writeGlow(ix, iz, 1.05, 0xff5a1e, 0.8 * fade, this.world.districts?.groundHeight(ix, iz));
    }
    for (let i = this.glowList.length - 1; i >= 0; i--) {
      const g = this.glowList[i],
        k = (now - g.born) / g.life;
      if (k >= 1) {
        this.glowList.splice(i, 1);
        continue;
      }
      this.writeGlow(g.x, g.z, g.radius, g.color, g.intensity * (1 - k) ** 2, g.ground);
    }
    this.glowCount = this.frameGlows;
    this.fl.fOrigin.needsUpdate =
      this.fl.fStyle.needsUpdate =
      this.fl.fJet.needsUpdate =
      this.gl.gOrigin.needsUpdate =
      this.gl.gColor.needsUpdate =
        true;
    this.flames.count = Math.max(1, this.frameFlames);
    this.flames.visible = this.frameFlames > 0;
    this.glows.count = Math.max(1, this.frameGlows);
    this.glows.visible = this.frameGlows > 0;
  }
  private syncParts(): void {
    let n = 0;
    for (const part of this.world.explosions?.parts ?? []) {
      if (!part.until || n >= PARTS || !part.body.isValid()) continue;
      const t = part.body.translation(),
        q = part.body.rotation();
      this.quat.set(q.x, q.y, q.z, q.w);
      if (part.kind === 'hood') {
        this.quat.multiply(this.hoodTurn);
        this.scl.set(part.half[0] * 2, part.half[2] * 2, part.half[1] * 2);
      } else this.scl.set(part.half[0] * 2, part.half[1] * 2, part.half[2] * 2);
      this.partMatrix.compose(this.pos.set(t.x, t.y, t.z), this.quat, this.scl);
      this.parts.setMatrixAt(n++, this.partMatrix);
    }
    this.parts.count = n;
    if (n) this.parts.instanceMatrix.needsUpdate = true;
  }
  private readonly heatBlasts: { x: number; y: number; z: number; radius: number; born: number }[] = [];
  private readonly heatOut = Array.from({ length: 8 }, () => ({ x: 0, y: 0, z: 0, radius: 0, strength: 0 }));
  /** Heat haze sources (PostFx, high tier): fresh blasts first (2.2 s fade), then visible fires. World centre above the heat, radius in metres. */
  heatSources(): readonly { x: number; y: number; z: number; radius: number; strength: number }[] {
    let n = 0;
    const add = (x: number, y: number, z: number, radius: number, strength: number) => {
      if (n < this.heatOut.length && strength > 0.01) Object.assign(this.heatOut[n++], { x, y, z, radius, strength });
    };
    for (let i = this.heatBlasts.length - 1; i >= 0; i--) {
      const b = this.heatBlasts[i],
        k = (this.time - b.born) / 2.2;
      if (k >= 1 || k < 0) {
        this.heatBlasts.splice(i, 1);
        continue;
      }
      if (this.sourceVisible(b.x, b.z, b.radius + 4)) add(b.x, b.y + 1.4 * k, b.z, b.radius * (1 + 0.3 * k), (1 - k) ** 1.5);
    }
    for (const c of this.fireColumns.values())
      if (this.sourceVisible(c.x, c.z, c.size + 4)) add(c.x, (c.ground ?? 0) + 1.3 + c.size * 0.4, c.z, c.size * 1.1 + 0.7, 0.55);
    return this.heatOut.slice(0, n);
  }
  /** Light sources for the E25 light field (fire pools and blast flashes): x, z, radius, color, intensity. */
  lights(): { x: number; z: number; radius: number; color: number; intensity: number }[] {
    const out = [];
    for (let i = 0; i < this.glowCount; i++)
      out.push({
        x: this.gl.gOrigin.getX(i),
        z: this.gl.gOrigin.getZ(i),
        radius: this.gl.gOrigin.getW(i),
        color:
          (Math.round(this.gl.gColor.getX(i) * 255) << 16) |
          (Math.round(this.gl.gColor.getY(i) * 255) << 8) |
          Math.round(this.gl.gColor.getZ(i) * 255),
        intensity: this.gl.gColor.getW(i),
      });
    return out;
  }
  /** Compile every pipeline during loading: one live instance of each, then clear. */
  prewarm(x: number, z: number): void {
    this.fireball(x, 1, z, 1, 0.5, 0, 0);
    this.puff(x, 1, z, 0, 0, 0, 1, 1, 1, 0.5, 0.3);
    // Loading must not consume the live stream also used by cure mist.
    this.chunk(x, 0, z, 1, 0, new Rng(this.world.seed, 'blasts-prewarm'));
    this.fl.fOrigin.setXYZW(0, x, 0, z, 0);
    this.fl.fStyle.setXYZW(0, 1, 1, 1, 1);
    this.fl.fJet.setXYZW(0, 0, 0, 0, 0);
    this.flames.count = 1;
    this.flames.visible = true;
    this.gl.gOrigin.setXYZW(0, x, 0.03, z, 1);
    this.gl.gColor.setXYZW(0, 1, 0.5, 0.2, 1);
    this.glows.count = 1;
    this.glows.visible = true;
    this.fl.fOrigin.needsUpdate =
      this.fl.fStyle.needsUpdate =
      this.fl.fJet.needsUpdate =
      this.gl.gOrigin.needsUpdate =
      this.gl.gColor.needsUpdate =
        true;
    this.scorch.spawn(this.time, 1, x, 0.014, z, 0, 0, 0, 1, 0, 0x16110f);
    this.partMatrix.makeTranslation(x, 1, z);
    this.parts.setMatrixAt(0, this.partMatrix);
    this.parts.count = 1;
    this.partMatrix.makeTranslation(x, 0.025, z);
    this.columnShadows.setMatrixAt(0, this.partMatrix);
    this.columnShadows.count = 1;
  }
  reset(): void {
    this.clearFlameJet();
    if (this.burningOnArrival) {
      this.smokeCamera.set(Infinity, Infinity, Infinity);
      this.flames4Hz = -1;
    }
    this.poolOverwrites.fireballs = this.poolOverwrites.chunks = 0;
    for (const c of this.fireColumns.values()) c.light?.remove();
    this.fbExpiry.fill(0);
    this.puffExpiry.fill(0);
    this.debrisExpiry.fill(0);
    this.db.dVelocity.array.fill(0);
    this.db.dVelocity.needsUpdate = true;
    this.debris.visible = false;
    this.columns.length = 0;
    this.fireColumns.clear();
    this.cloudColumns.clear();
    this.vehicleColumns.clear();
    this.glowList.length = 0;
    this.heatBlasts.length = 0;
    for (const attr of [this.fb.fbParams, this.pf.pMotion]) {
      attr.array.fill(0);
      attr.needsUpdate = true;
    }
    this.scorch.reset(this.time);
    this.fireballs.visible = this.puffs.visible = this.flames.visible = this.glows.visible = false;
    this.parts.count = 0;
    this.columnShadows.count = 0;
    this.glowCount = 0;
    this.flashAt = -1;
    this.bullet = { scale: 1, remaining: 0, progress: 0 };
    this.fl.fStyle.array.fill(0);
    this.gl.gOrigin.array.fill(0);
  }
  snapshot() {
    let puffs = 0,
      fireballs = 0;
    for (let i = 0; i < this.puffs.count; i++) if (this.puffExpiry[i] > this.time) puffs++;
    for (let i = 0; i < this.fireballs.count; i++) if (this.fbExpiry[i] > this.time) fireballs++;
    let chunks = 0;
    for (let i = 0; i < DEBRIS; i++) if (this.debrisExpiry[i] > this.time) chunks++;
    return {
      wind: { x: this.windNode.value.x, z: this.windNode.value.z },
      blasts: this.blasts,
      puffs,
      puffCap: this.puffs.count,
      fireballs,
      fireballCap: this.fireballs.count,
      chunks,
      chunkCap: DEBRIS,
      poolOverwrites: { ...this.poolOverwrites },
      flames: this.flames.visible ? this.flames.count : 0,
      glows: this.glows.visible ? this.glows.count : 0,
      flameJet: this.flameJet
        ? { ...this.flameJet, cards: this.quality === 'high' ? JET_FLAMES : JET_FLAMES_LOW, light: !!this.jetLight }
        : null,
      vehicleSmokeColumns: this.vehicleColumns.size,
      columns: this.columns.length + this.fireColumns.size + this.vehicleColumns.size,
      transientColumns: this.columns.length,
      fireColumns: this.fireColumns.size,
      columnShadows: this.columnShadows.count,
      clouds: this.cloudColumns.size,
      scorch: this.scorch.count,
      parts: this.parts.count,
      flash: this.flash,
      bulletTime: { ...this.bullet },
      slowMotion: this.slowMotion,
    };
  }
  dispose(): void {
    this.reset();
    this.scorch.dispose();
    for (const mesh of [this.fireballs, this.debris, this.puffs, this.flames, this.glows, this.parts, this.columnShadows]) {
      mesh.dispose();
      mesh.geometry.dispose();
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) material.dispose();
    }
    this.clear();
  }
}
