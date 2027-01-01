import { groundDepth, groundLayers } from '../GroundLayers';
// Adapted from Bruno Simon folio-2025 Confetti.js, Leaves.js, Trails.js and Noises.js (MIT, 41046b5).
import {
  Color,
  CustomBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  type Node,
  DepthTexture,
  DepthStencilFormat,
  UnsignedInt248Type,
  ViewportDepthTextureNode,
  type Texture,
} from 'three/webgpu';
import { wetPaint } from './wetPaint';
import {
  atan,
  texture,
  attribute,
  cameraWorldMatrix,
  cos,
  float,
  Fn,
  mix,
  mx_noise_float,
  positionGeometry,
  sin,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
  linearDepth,
} from 'three/tsl';

/** Half a 60 Hz interval: a fresh shot remains in view on its first advancing frame at closest zoom. */
export const tracerLaunchS = 1 / 120;
/** Shared quad silhouettes. Spark/drop aspect is trail length in metres; gravity remains ballistic. */
export const particleShape = { tracer: 11, spark: 12, flash: 13, smoke: 14, drop: 15, glint: 16 } as const;
export const groundShape = { pressure: 12, scorch: 13, cracks: 14 } as const;
// The canvas and HDR scene pass both carry the living-figure stencil. WebGPU depth copies must match that format.
const depthCopy = () => Object.assign(new DepthTexture(1, 1, UnsignedInt248Type), { format: DepthStencilFormat });

/** Track every canvas/render-target depth copy, including compiler-created node clones. */
class OwnedDepth extends ViewportDepthTextureNode {
  private readonly copies = new Set<Texture>();
  constructor(uvNode?: Node, levelNode?: Node | null, source: Texture = depthCopy()) {
    super(uvNode, levelNode, source as DepthTexture);
    this.copies.add(source);
  }
  override getTextureForReference(reference?: Parameters<ViewportDepthTextureNode['getTextureForReference']>[0]): Texture {
    const copy = super.getTextureForReference(reference);
    const owner = this.referenceNode instanceof OwnedDepth ? this.referenceNode : this;
    owner.copies.add(copy);
    return copy;
  }
  dispose(): void {
    for (const copy of this.copies) copy.dispose();
    this.copies.clear();
  }
}

/** Instance shape id (rounded after interpolation to avoid equality speckle). */
const shapeOf = (style: ReturnType<typeof attribute<'vec4'>>) => style.y.add(0.5).floor();
type Shape = ReturnType<typeof shapeOf>;

/** Fixed GPU slots. Only spawn writes attributes; ballistic motion, fading and noise run in TSL.
 * Ground shapes: 0 splat, 1 ring, 2 lane, 3 chevron, 4 cross. Particles use billboards.
 * Warning pools use motion.y for wind-up seconds; their clock animates fixed slots without CPU writes.
 * Light-field consumers (E25/E27) may supply a world-position sampling node at construction. */
export class FxPool {
  readonly clock = uniform(0);
  readonly pulse = uniform(1);
  readonly emission = uniform(1);
  readonly mesh: InstancedMesh;
  private readonly origin: InstancedBufferAttribute;
  private readonly motion: InstancedBufferAttribute;
  private readonly visibility: InterleavedBufferAttribute;
  private readonly style: InstancedBufferAttribute;
  private readonly colors: InterleavedBufferAttribute;
  private readonly expires: Float64Array;
  private readonly tint = new Color();
  private readonly depthNode: OwnedDepth | null;
  private readonly bloodTextures: Texture[];
  private cursor = 0;
  budget: number;
  constructor(
    readonly cap: number,
    readonly mode: 'particle' | 'ground' | 'wall',
    lightSample?: Node<'vec3'>,
    bloodDecals = false,
    warnings = false,
    private readonly darken = false,
  ) {
    this.budget = cap;
    // Share one vertex buffer: a separate visibility buffer exceeds WebGPU's eight-buffer limit.
    const colorVisibility = new InstancedInterleavedBuffer(new Float32Array(cap * 4), 4).setUsage(DynamicDrawUsage);
    this.colors = new InterleavedBufferAttribute(colorVisibility, 3, 0);
    this.visibility = new InterleavedBufferAttribute(colorVisibility, 1, 3);
    for (let i = 0; i < cap; i++) this.visibility.setX(i, 1);
    this.bloodTextures = bloodDecals && typeof document !== 'undefined' ? [wetPaint('splats'), wetPaint('pool'), wetPaint('trail')] : [];
    this.depthNode = mode === 'particle' ? new OwnedDepth() : null;
    const geometry = new PlaneGeometry(1, 1);
    this.origin = new InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(DynamicDrawUsage);
    this.motion = new InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(DynamicDrawUsage);
    this.style = new InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(DynamicDrawUsage);
    geometry.setAttribute('fxOrigin', this.origin);
    geometry.setAttribute('fxMotion', this.motion);
    geometry.setAttribute('fxVisibility', this.visibility);
    geometry.setAttribute('fxStyle', this.style);
    geometry.setAttribute('fxColor', this.colors);
    const n = this.fxNodes();
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
    // Premultiplied output: ordinary particles occlude normally; tracer RGB adds with
    // zero alpha in the SAME instanced draw (no separate material/mesh or depth copy).
    if (mode === 'particle') {
      material.blending = CustomBlending;
      material.blendSrc = OneFactor;
      material.blendDst = OneMinusSrcAlphaFactor;
    }
    if (mode === 'ground') groundDepth(material, groundLayers.footprint);
    material.positionNode = Fn(() => this.fxPosition(n))();
    material.outputNode = Fn(() => this.fxOutput(n, lightSample, warnings))();
    // Empty particle draws still copy viewport depth; omit them until an effect spawns.
    this.mesh = new InstancedMesh(geometry, material, cap);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.userData.preRenderNeedsDepth = mode === 'particle';
    this.mesh.renderOrder = mode === 'ground' ? 1 : 2;
    const identity = new Matrix4();
    for (let i = 0; i < cap; i++) this.mesh.setMatrixAt(i, identity);
    this.expires = new Float64Array(cap);
  }
  private fxNodes() {
    const origin = attribute('fxOrigin', 'vec4'),
      motion = attribute('fxMotion', 'vec4'),
      style = attribute('fxStyle', 'vec4');
    const age = this.clock.sub(origin.w),
      life = motion.w.max(0.001),
      progress = age.div(life).clamp(0, 1);
    // Slots are born at the current clock, never scheduled in the future. Testing age >= 0
    // in the fragment shader creates holes when interpolated birth time rounds above now.
    const alive = age.lessThan(life).and(motion.w.greaterThan(0)).select(1, 0);
    return { origin, motion, style, age, life, progress, alive };
  }
  private fxPosition(n: ReturnType<FxPool['fxNodes']>) {
    const { origin, motion, style, progress } = n,
      mode = this.mode;
    const size = this.fxSize(n);
    if (mode === 'particle') return this.particlePosition(n, size);
    const growth = style.z.greaterThan(0).select(progress.mul(2).min(1), 1);
    const x = positionGeometry.x.mul(size).mul(growth),
      z = positionGeometry.y.mul(size).mul(style.w).mul(growth);
    if (mode === 'wall') return origin.xyz.add(vec3(x.mul(cos(motion.x)), z, x.mul(sin(motion.x))));
    return origin.xyz.add(vec3(x.mul(cos(motion.x)).sub(z.mul(sin(motion.x))), 0, x.mul(sin(motion.x)).add(z.mul(cos(motion.x)))));
  }
  /** Billboards, ballistic sparks/drops and the camera-facing tracer ribbon. */
  private fxSize({ style, alive }: ReturnType<FxPool['fxNodes']>) {
    return style.x.mul(alive);
  }
  private particlePosition(n: ReturnType<FxPool['fxNodes']>, size: ReturnType<FxPool['fxSize']>) {
    const { origin, motion, style, age, progress, alive } = n;
    const shape = style.y.add(0.5).floor();
    const smokeSize = shape.equal(particleShape.smoke).select(progress.mul(0.55).add(0.45), 1);
    const billboard = cameraWorldMatrix.mul(vec4(positionGeometry.xy.mul(size).mul(smokeSize), 0, 0)).xyz;
    const offset = motion.xyz.mul(age.max(0));
    const ordinary = origin.xyz
      .add(offset)
      .add(vec3(0, age.max(0).pow(2).mul(style.z).mul(-0.5), 0))
      .add(billboard);
    // Camera-plane ballistic tangent: no CPU updates, and no unstable cross product when viewed end-on.
    const right = cameraWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz;
    const up = cameraWorldMatrix.mul(vec4(0, 1, 0, 0)).xyz;
    const velocity = motion.xyz.sub(vec3(0, age.max(0).mul(style.z), 0));
    const projected = vec2(velocity.dot(right), velocity.dot(up));
    const axis = projected.add(vec2(0.0001, 0)).normalize();
    const trail = style.w.min(projected.length().mul(0.045)).max(size);
    const local = axis.mul(positionGeometry.x.mul(trail)).add(vec2(axis.y.negate(), axis.x).mul(positionGeometry.y.mul(size)));
    const ballistic = ordinary.sub(billboard).add(right.mul(local.x)).add(up.mul(local.y));
    // Shape 11: one camera-facing ribbon along the 3D bullet ray. style.z is
    // the hit distance, style.w the width. Clip both ends to muzzle/hit.
    const speed = motion.xyz.length().max(0.001),
      direction = motion.xyz.div(speed);
    const head = age.sub(tracerLaunchS).max(0).mul(speed).min(style.z),
      length = style.x.min(head);
    const forward = cameraWorldMatrix.mul(vec4(0, 0, 1, 0)).xyz;
    const side = direction.cross(forward),
      across = side.div(side.length().max(0.001));
    const streak = origin.xyz
      .add(direction.mul(head.sub(length.mul(0.5)).add(positionGeometry.x.mul(length))))
      .add(across.mul(positionGeometry.y.mul(style.w)))
      .mul(alive)
      .add(origin.xyz.mul(float(1).sub(alive)));
    return shape
      .equal(particleShape.tracer)
      .select(streak, shape.equal(particleShape.spark).or(shape.equal(particleShape.drop)).select(ballistic, ordinary));
  }
  private fxUv(n: ReturnType<FxPool['fxNodes']>) {
    const mode = this.mode,
      { age } = n;
    const p = uv().sub(0.5).mul(2),
      r = p.length();
    // Bruno's sine/dot hash, animated analytically: no flipbook or per-emission textures.
    const noise = sin(
      p.x
        .mul(127.1)
        .add(p.y.mul(311.7))
        .add(mode === 'particle' ? age.mul(2) : 0),
    )
      .mul(43758.5453)
      .fract();
    return { p, r, noise };
  }
  private fxOutput(n: ReturnType<FxPool['fxNodes']>, lightSample: Node<'vec3'> | undefined, warnings: boolean) {
    const mode = this.mode,
      { style, age, life, progress, alive } = n,
      uvs = this.fxUv(n),
      { p } = uvs;
    let mask;
    let color: Node<'vec3'> = attribute('fxColor', 'vec3');
    if (mode === 'particle') mask = this.particleMask(n, uvs);
    else ({ mask, color } = this.groundMask(n, uvs, warnings, color));
    const fade = float(1).sub(progress).min(1).mul(alive).mul(attribute('fxVisibility', 'float'));
    const lit = lightSample ?? vec3(1);
    if (mode === 'particle') {
      const shape = style.y.add(0.5).floor(),
        tracer = shape.equal(particleShape.tracer);
      const ribbon = float(1).sub(p.y.abs()).max(0).pow(0.7).mul(uv().x.mul(0.7).add(0.3));
      const flight = age.sub(tracerLaunchS).max(0).div(life.sub(tracerLaunchS).max(0.001)).clamp(0, 1);
      const endFade = float(1).sub(flight).mul(5).clamp(0, 1);
      const opacity = tracer.select(ribbon.mul(endFade).mul(alive), mask.mul(fade));
      const flash = shape.equal(particleShape.flash);
      const emissive = shape.equal(particleShape.spark).or(flash).or(shape.equal(particleShape.glint));
      const hot = color.r
        .greaterThan(color.b)
        .select(mix(color, vec3(1, 0.16, 0.015), progress.mul(0.85)), color)
        .mul(this.emission)
        .mul(2.2);
      // Ivory core over an amber rim. Both follow the same emission
      // uniform as sparks, including reduced flash and LOW.
      const rim = mix(vec3(1, 0.17, 0.025), vec3(1, 0.88, 0.53), uvs.r.smoothstep(0.04, 0.44).oneMinus());
      const bloom = flash.select(rim.mul(this.emission).mul(2.4), hot);
      // Round 3: the tracer ribbon is HDR with a white-hot centre line, so bloom gives it punch at the pinned length and width.
      const bolt = mix(color, vec3(1, 0.97, 0.9), float(1).sub(p.y.abs()).pow(5))
        .mul(this.emission.max(0.5))
        .mul(2.6);
      return vec4(tracer.select(bolt, emissive.select(bloom, color.mul(lit))).mul(opacity), tracer.or(emissive).select(0, opacity));
    }
    if (this.darken) return vec4(color.mul(lit), mask.mul(fade).min(0.86));
    return vec4(color.mul(lit), mask.mul(fade));
  }
  private particleMask(n: ReturnType<FxPool['fxNodes']>, { p, r, noise }: ReturnType<FxPool['fxUv']>) {
    const { origin, style } = n;
    const edge = float(1).sub(r).max(0).pow(1.5);
    const depth = linearDepth(this.depthNode!).sub(linearDepth()).mul(150).clamp(0, 1);
    const shape = style.y.add(0.5).floor();
    // Each puff has its own outline, by the way it flies: those of one burst share place and time. Broad noise eats it from
    // the rim, more so the older and thinner it is. The round falloff reaches nothing before the quad ends.
    const way = n.motion;
    const own = vec3(
      origin.x.add(way.x.mul(7.3)).fract().mul(19),
      origin.z.add(way.z.mul(5.9)).fract().mul(23),
      way.y.mul(4.7).fract().mul(17).add(n.age.mul(0.3)),
    );
    const clod = mx_noise_float(vec3(p.mul(1.35), 0).add(own))
      .mul(0.6)
      .add(mx_noise_float(vec3(p.mul(3.1), 4).add(own)).mul(0.17));
    const round = float(1).sub(r.mul(r)).max(0);
    const eaten = r.add(clod).add(n.progress.mul(0.22)).smoothstep(0.24, 1.05);
    const billow = round.mul(round.mul(-0.5).add(1.5)).min(1).mul(eaten.oneMinus()).mul(1.25).min(1);
    const star = float(1)
      .sub(p.x.abs().mul(p.y.abs()).mul(32).add(r.mul(0.7)))
      .clamp(0, 1)
      .pow(2);
    // Offset each short burst by its birth time. The seven unequal
    // spokes close towards the centre before the last visible frame.
    const theta = atan(p.y, p.x.add(0.00001)).add(origin.w.mul(0.4));
    const petal = cos(theta.mul(7))
      .max(0)
      .pow(3)
      .mul(cos(theta.mul(3)).mul(0.18).add(0.48));
    const reach = petal.add(0.29).mul(n.progress.mul(-0.53).add(1));
    const sun = float(1).sub(r.div(reach)).max(0).add(edge.mul(0.15)).min(1);
    const streakMask = float(1).sub(p.y.abs()).max(0).pow(1.5).mul(float(1).sub(p.x.abs()).max(0));
    const drop = float(1)
      .sub(vec2(p.x, p.y.mul(p.x.mul(0.3).add(1.2))).length())
      .clamp(0, 1)
      .smoothstep(0, 0.35);
    return shape
      .equal(particleShape.smoke)
      .select(
        billow,
        shape
          .equal(particleShape.flash)
          .select(
            sun,
            shape
              .equal(particleShape.glint)
              .select(
                star,
                shape
                  .equal(particleShape.spark)
                  .select(streakMask, shape.equal(particleShape.drop).select(drop, edge.mul(mix(0.65, 1, noise)))),
              ),
          ),
      )
      .mul(depth);
  }
  /** Ground decals and telegraphs: shape masks, blast pressure/scorch/cracks, animated warnings and blood decals. */
  private groundMask(n: ReturnType<FxPool['fxNodes']>, uvs: ReturnType<FxPool['fxUv']>, warnings: boolean, color: Node<'vec3'>) {
    const { style } = n,
      { p, r, noise } = uvs;
    let mask;
    const splat = r.lessThan(float(0.84).add(noise.mul(0.16))).select(1, 0);
    const thinRing = r
      .lessThan(1)
      .and(r.greaterThan(float(1).sub(float(0.4).div(style.x))))
      .select(1, 0);
    const ring = r.lessThan(1).and(r.greaterThan(0.82)).select(1, 0);
    const lane = p.x.abs().greaterThan(0.82).or(p.y.abs().greaterThan(0.82)).select(1, 0);
    const chevron = p.y.sub(p.x.abs().mul(0.7)).abs().lessThan(0.16).select(1, 0);
    const cross = p.x.abs().lessThan(0.18).or(p.y.abs().lessThan(0.18)).select(1, 0);
    // Shape is a discrete instance value; round after interpolation to avoid equality speckle.
    const shape = shapeOf(style);
    const rearArc = thinRing.mul(p.x.greaterThanEqual(r.mul(Math.SQRT1_2)).select(1, 0));
    const arc = thinRing.mul(p.x.greaterThanEqual(r.mul(0.5)).select(1, 0));
    mask = shape
      .equal(10)
      .select(
        rearArc,
        shape
          .equal(9)
          .select(
            arc,
            shape
              .equal(8)
              .select(
                thinRing,
                shape
                  .equal(1)
                  .select(ring, shape.equal(2).select(lane, shape.equal(3).select(chevron, shape.equal(4).select(cross, splat)))),
              ),
          ),
      );
    if (!warnings) mask = this.shockwaveMask(uvs, shape, mask);
    if (warnings) mask = this.warningMask(n, uvs, shape, mask);
    if (this.bloodTextures.length) {
      const [splats, pool, trail] = this.bloodTextures.map(map => texture(map));
      const blood = shape.equal(6).select(pool, shape.equal(7).select(trail, splats));
      const isBlood = shape.greaterThanEqual(5).and(shape.lessThanEqual(7));
      mask = isBlood.select(blood.a, mask);
      color = isBlood.select(blood.rgb, color);
    }
    return { mask, color };
  }
  private shockwaveMask({ p, r }: ReturnType<FxPool['fxUv']>, shape: Shape, previous: Node<'float'>) {
    let mask = previous;
    const angle = atan(p.y, p.x);
    // The thin front always stops at the original radius. A slower band
    // of dust breaks into separate curls behind it.
    const curl = sin(angle.mul(17).add(r.mul(13))).mul(sin(angle.mul(9).sub(r.mul(23))));
    const inside = r.add(curl.mul(0.047));
    const dust = inside.smoothstep(0.64, 0.81).mul(inside.smoothstep(0.83, 0.96).oneMinus()).mul(curl.mul(0.28).add(0.39));
    const front = r.smoothstep(0.88, 0.945).mul(r.smoothstep(0.946, 1).oneMinus());
    const pressure = front.mul(0.78).add(dust).mul(r.smoothstep(0.975, 1).oneMinus());
    // Soot darkens the ground it lies on: a warm core, pores that let the surface show, outward rays and clods,
    // then a wide ragged falloff to nothing before the quad ends.
    const g1 = sin(p.x.mul(47).sub(p.y.mul(31))).mul(sin(p.y.mul(41).add(p.x.mul(17))));
    const g2 = sin(p.x.mul(23).add(p.y.mul(59)).add(1.1)).mul(sin(p.y.mul(19).sub(p.x.mul(37)).sub(0.7)));
    const grain = g1.add(g2).mul(0.25).add(0.5);
    const ragged = r
      .add(sin(angle.mul(3).add(0.7)).mul(0.1))
      .add(sin(angle.mul(7).sub(1.3)).mul(0.055))
      .add(grain.sub(0.5).mul(0.18));
    const body = float(1).sub(ragged.smoothstep(0.32, 0.86));
    const core = float(1).sub(ragged.smoothstep(0.05, 0.62));
    const pore = grain.mul(0.35).add(0.65);
    const ray = sin(angle.mul(11).add(sin(r.mul(5).add(angle.mul(2))).mul(0.5))).mul(0.5).add(0.5);
    const streak = ray.pow(4).mul(body).mul(0.22);
    const clod = grain.greaterThan(0.84).select(body.mul(0.24), 0);
    const scorch = body.mul(pore.mul(0.55).add(0.45)).mul(0.86).add(core.mul(0.26)).add(streak).add(clod).min(1);
    const cracks = sin(angle.mul(7).add(r.mul(8)))
      .abs()
      .lessThan(0.12)
      .and(r.greaterThan(0.22))
      .and(r.lessThan(0.96))
      .select(0.72, 0);
    mask = shape
      .equal(groundShape.pressure)
      .select(pressure, shape.equal(groundShape.scorch).select(scorch, shape.equal(groundShape.cracks).select(cracks, mask)));
    return mask;
  }
  private warningMask(
    n: ReturnType<FxPool['fxNodes']>,
    { p, r, noise }: ReturnType<FxPool['fxUv']>,
    shape: Shape,
    previous: Node<'float'>,
  ) {
    const { style, age, motion } = n;
    let mask = previous;
    // World-sized fine strokes: the band marks the hit area without hiding the road.
    // +X is the locked charge direction; repeating open chevrons sweep toward its end.
    const windup = age.div(motion.y.max(0.001)).clamp(0, 1);
    const stroke = float(0.12).div(style.x).min(0.12);
    // A feathered inward pressure band reads as danger on the
    // ground instead of a debug wire circle; its outer radius stays exact.
    const rim = r
      .smoothstep(float(1).sub(stroke.mul(4)), float(1).sub(stroke.mul(2)))
      .mul(float(1).sub(r.smoothstep(float(1).sub(stroke), 1)));
    const fill = r.lessThan(windup).select(0.18, 0.045);
    const ringWarning = rim.mul(0.65).add(r.lessThan(1).select(fill, 0));
    const across = p.y.abs();
    const stripe = p.x.mul(style.x.mul(0.5)).add(across.mul(0.5)).sub(age.mul(2.4)).div(1.5).fract();
    const chevrons = stripe.lessThan(0.1).and(across.lessThan(0.72)).select(0.48, 0);
    const edges = across.greaterThan(float(1).sub(float(0.12).div(style.x.mul(style.w).mul(0.5).max(0.1)))).select(0.55, 0);
    const laneWarning = edges.max(chevrons).add(p.x.lessThan(windup.mul(2).sub(1)).select(0.16, 0.045));
    const beat = sin(age.mul(Math.PI * 4))
      .mul(0.07)
      .mul(this.pulse)
      .add(0.86);
    const animated = shape.equal(2).or(shape.equal(3)).select(laneWarning, ringWarning).mul(windup.mul(0.25).add(0.65)).mul(beat).min(0.68);
    mask = shape.equal(1).or(shape.equal(2)).or(shape.equal(3)).or(shape.equal(8)).select(animated, mask.mul(0.65));
    // r32 animal tells. 11: the diving flock's shadow line, a soft dark band that darkens from the birds'
    // end of the lane as the dive nears. 12: a churned dust lane (zebra stampede, elephant charge) with
    // drifting clods along it and ragged edges.
    const soft = float(1).sub(p.x.abs().smoothstep(0.8, 1));
    const shadowBand = float(1).sub(across.smoothstep(0.25, 0.95)).mul(soft);
    const shadowSweep = p.x.lessThan(windup.mul(2.2).sub(1)).select(1, 0.45);
    const shadow = shadowBand.mul(shadowSweep).mul(windup.mul(0.35).add(0.45));
    const ragged = across.add(sin(p.x.mul(23).add(age.mul(3))).mul(0.07)).add(noise.mul(0.08));
    const clods = sin(p.x.mul(style.x.mul(0.9)).sub(age.mul(9)))
      .mul(0.5)
      .add(0.5)
      .pow(3)
      .mul(0.35);
    const dust = float(1)
      .sub(ragged.smoothstep(0.6, 1))
      .mul(soft)
      .mul(clods.add(0.22).add(p.x.lessThan(windup.mul(2).sub(1)).select(0.14, 0)))
      .mul(beat);
    mask = shape.equal(11).select(shadow, shape.equal(12).select(dust.min(0.62), mask));
    return mask;
  }
  /** Accessibility palette changes preserve live telegraph geometry and lifetime. */
  recolor(slot: number, color: number): void {
    this.tint.setHex(color);
    this.colors.setXYZ(slot, this.tint.r, this.tint.g, this.tint.b);
    this.colors.needsUpdate = true;
  }
  /** Returns a stable slot index (-1: `preserveLive` and the pool is full); callers retain it only for attack-lifetime telegraphs. */
  spawn(
    now: number,
    life: number,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    shape: number,
    color: number,
    gravity = 0,
    aspect = 1,
    preserveLive = false,
  ): number {
    let slot = this.cursor++ % this.budget;
    if (preserveLive) {
      let searched = 0;
      while (this.expires[slot] > now && searched++ < this.budget) slot = (slot + 1) % this.budget;
      // More live telegraphs than the pool
      // holds (many sim ticks between two render frames) skip the extra tell instead of stopping the game.
      if (this.expires[slot] > now) return -1;
    }
    this.origin.setXYZW(slot, x, y, z, now);
    this.motion.setXYZW(slot, vx, vy, vz, life);
    this.style.setXYZW(slot, size, shape, gravity, aspect);
    this.tint.setHex(color);
    this.colors.setXYZ(slot, this.tint.r, this.tint.g, this.tint.b);
    this.visibility.setX(slot, 1);
    this.visibility.needsUpdate = true;
    this.expires[slot] = now + life;
    this.origin.needsUpdate = this.motion.needsUpdate = this.style.needsUpdate = this.colors.needsUpdate = true;
    this.mesh.visible = true;
    return slot;
  }
  /** Fade a warning without touching its lifetime, dimensions, or pooled identity. */
  opacity(slot: number, value: number): void {
    this.visibility.setX(slot, value);
    this.visibility.needsUpdate = true;
  }
  remove(slot: number): void {
    this.expires[slot] = 0;
    this.motion.setW(slot, 0);
    this.motion.needsUpdate = true;
    this.mesh.visible = this.count > 0;
  }
  advance(now: number): void {
    this.clock.value = now;
    this.mesh.visible = this.count > 0;
  }
  get count(): number {
    let n = 0;
    for (const expiry of this.expires) if (expiry > this.clock.value) n++;
    return n;
  }
  reset(now = 0): void {
    this.expires.fill(0);
    this.motion.array.fill(0);
    this.motion.needsUpdate = true;
    this.cursor = 0;
    this.clock.value = now;
    this.mesh.visible = false;
  }
  dispose(): void {
    this.depthNode?.dispose();
    for (const texture of this.bloodTextures) texture.dispose();
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicNodeMaterial).dispose();
  }
}
