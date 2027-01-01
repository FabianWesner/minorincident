/** Blast fireball, puff, flame, glow and debris shader graph assembly. */
import { groundDepth, groundLayers } from '../../GroundLayers';
import { InstancedMesh, MeshBasicNodeMaterial, MeshLambertNodeMaterial, PlaneGeometry, type Node } from 'three/webgpu';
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
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { blastHole } from './shared';
import type { BlastState } from './BlastState';
import type { BlastServices } from './BlastServices';
export class BlastShaders {
  constructor(
    private readonly state: BlastState,
    private readonly services: BlastServices,
  ) {}

  fireballNodes() {
    const clock = this.state.clock;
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
    return { o, prm, st, soot, flashKind, age, progress, alive, seed };
  }
  shadeFireballs(fbMaterial: MeshBasicNodeMaterial): void {
    const clock = this.state.clock,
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
  fireballColor({ prm, st, soot, flashKind, age, progress, alive, seed }: ReturnType<BlastShaders['fireballNodes']>) {
    const clock = this.state.clock,
      heat = this.state.heat,
      host = this.state.host;
    const n = mx_noise_float(
      positionGeometry
        .mul(3.35)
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
    // Deep vermilion between lobes. Retain the hot front where the
    // breakup reaches the core, then cool it towards the silhouette.
    const h = n.mul(1.7).sub(0.32).add(normalView.z.abs().mul(0.096)).mul(float(1).sub(progress).pow(1.15));
    const sootTone = vec3(0.07, 0.055, 0.05),
      red = vec3(0.76, 0.055, 0.012),
      orange = vec3(1, 0.265, 0.023),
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
    const sun = normalWorld.dot(this.state.sunNode).mul(0.5).add(0.5);
    const ambient = host.ambient ? host.ambient.clamp(0.18, 1) : float(1);
    const under = float(1).sub(progress).pow(2).mul(normalWorld.y.negate().mul(0.5).add(0.5));
    const pocket = smoothstep(0.74, 0.96, n).mul(float(1).sub(progress.mul(3.2)).clamp(0, 1));
    // Dark albedo reflects sun and practical light alike: field radiance multiplies it instead of adding a bright veil.
    const albedo = vec3(0.054, 0.043, 0.053).mul(n.add(0.48)),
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
    const color = mix(mix(fire, sootColor, soot), flashColor, flashKind);
    // Premultiplied: fire covers little and adds its light, soot covers what is behind it.
    const cover = this.lobeCover(n.sub(erode), age, prm.z, soot, flashKind, st.w);
    return vec4(color.mul(cover), cover.mul(mix(0.82, 1, soot)));
  }
  /** How much of a lobe stands in front of what is behind it: soft towards its rim and its breaks. Near the lens the fire is gone within
   * a quarter of a second and the soot is thin, so one looks through it; at a distance it stays a dense ball. */
  private lobeCover(left: Node<'float'>, age: Node<'float'>, delay: Node<'float'>, soot: Node<'float'>, flash: Node<'float'>, close: Node<'float'>) {
    const rim = smoothstep(0.02, mix(0.5, 0.75, soot), normalView.z.abs());
    const body = smoothstep(0, mix(0.16, 0.24, soot), left);
    const away = positionWorld.sub(cameraPosition).length();
    const near = smoothstep(5, 13, away).oneMinus().max(close.mul(0.35));
    const burnt = smoothstep(0.08, 0.25, age.add(delay)).mul(0.95).oneMinus();
    const thin = mix(burnt, smoothstep(0, 0.3, age).mul(0.1).add(0.14), soot);
    // From further off the soot closes over the fire, it does not hide it from the start.
    const dense = mix(1, smoothstep(0.1, 0.6, age).mul(0.8).add(0.2), soot);
    return rim
      .mul(body)
      .mul(mix(dense, mix(thin, 1, flash), near))
      .mul(smoothstep(0.5, 2.2, away));
  }
  puffNodes() {
    const clock = this.state.clock;
    const o = attribute('pOrigin', 'vec4'),
      m = attribute('pMotion', 'vec4'),
      st = attribute('pStyle', 'vec4');
    const age = clock.sub(o.w).max(0),
      progress = age.div(m.w.max(0.001)).clamp(0, 1),
      alive = age.lessThan(m.w).select(1, 0);
    const seed = vec3(o.x.mul(0.37), o.w.mul(3.7).fract().mul(9), o.z.mul(0.41));
    return { o, m, st, age, progress, alive, seed };
  }
  shadePuffs(puffMaterial: MeshBasicNodeMaterial): void {
    const f = this.puffNodes(),
      { o, m, st, age, progress, alive, seed } = f;
    puffMaterial.positionNode = Fn(() => {
      const size = mix(st.x, st.y, progress.pow(0.6)).mul(alive);
      const bump = mx_noise_float(positionGeometry.mul(1.4).add(seed)).mul(0.3).add(1);
      // Rise decelerates; wind bends the column more the higher (older) a puff is.
      const drift = m.xyz
        .mul(age.mul(float(1).sub(progress.mul(0.35))))
        .add(this.state.windNode.mul(age.mul(progress.mul(1.5).add(0.2))).mul(st.z.greaterThan(1.5).select(0.1, 1)));
      // Mist is a low ground bank: upright survivors remain above it.
      // Street columns billow round instead of stretching into vertical curtain panels.
      const shape = positionGeometry.mul(st.z.greaterThan(1.5).select(vec3(0.8, 1, 0.8), vec3(1, st.z.lessThan(-1.5).select(0.14, 1), 1)));
      return o.xyz.add(drift).add(shape.mul(size).mul(bump));
    })();
    puffMaterial.outputNode = Fn(() => {
      // The first progress read is in the street-only colour branch.
      // Hoist both values so ordinary plumes and mist also get a clock.
      const age = f.age.toVar('puffAge');
      const progress = age.div(f.m.w.max(0.001)).clamp(0, 1).toVar('puffProgress');
      return this.puffOutput({ ...f, age, progress, alive: age.lessThan(f.m.w).select(1, 0) });
    })();
    this.state.puffs.renderOrder = 3;
  }
  /** Side-lit smoke, with a warm lower lip over the source and a cool
   * core. Use the existing puff surface so the light follows the lobes. */
  private columnLight(progress: Node<'float'>) {
    const facing = normalWorld.dot(vec3(-0.74, 0.53, 0.41)).mul(0.5).add(0.5);
    const edge = normalView.z.abs().oneMinus().mul(0.42).add(0.58);
    const cinder = normalWorld.y.negate().mul(0.5).add(0.5).mul(smoothstep(0.04, 0.56, progress).oneMinus());
    const soot = mix(vec3(0.024, 0.027, 0.055), vec3(0.165, 0.118, 0.103), facing);
    return soot.add(vec3(0.46, 0.225, 0.083).mul(facing.pow(3)).mul(edge))
      .add(vec3(0.42, 0.081, 0.012).mul(cinder));
  }
  /** Puff color: soot/mist tones, fire glow from below and the practical light field (damped on the player ray). */
  puffColor({ st, progress }: ReturnType<BlastShaders['puffNodes']>) {
    const host = this.state.host;
    const ray = cameraPosition.sub(this.state.playerNode),
      length = ray.length().max(0.001),
      direction = ray.div(length);
    const along = dot(positionWorld.sub(this.state.playerNode), direction).clamp(0, length);
    const streetSmoke = st.z.greaterThan(1.5);
    const vehicleSmoke = st.z.greaterThan(2.5);
    const nearRay = positionWorld
      .sub(this.state.playerNode.add(direction.mul(along)))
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
      .mul(smoothstep(0.5, 3, positionWorld.y).oneMinus())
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
    const lit = streetSmoke.and(vehicleSmoke.not()).select(this.columnLight(progress), color);
    return { color: lit, nearRay, streetSmoke, vehicleSmoke };
  }
  puffOutput(f: ReturnType<BlastShaders['puffNodes']>) {
    const { st, age, progress, alive, seed } = f,
      { color, nearRay, streetSmoke, vehicleSmoke } = this.puffColor(f);
    // Street columns get a softer rim so stacked puffs blend instead of drawing ring arcs.
    const rim = normalView.z.abs().smoothstep(0.08, 0.84),
      edge = st.z.greaterThan(1.5).select(rim.mul(rim), rim);
    // Carry the texture with the expanding lobe. A world-space pattern
    // makes rising smoke look as though it is passing behind a screen.
    const noise = mx_noise_float(
      positionGeometry
        .mul(2.85)
        .add(seed)
        .add(vec3(0, age.mul(-0.53), 0)),
    );
    const hotSmoke = st.z.greaterThan(0).and(streetSmoke.not());
    const grain = noise.mul(hotSmoke.select(0.49, 0.25)).add(hotSmoke.select(0.68, 0.85)).clamp(0, 1);
    // Dark (soot) puffs stay dense for most of their life and fade late, so a blast column reads as a solid dark plume.
    const dark = smoothstep(0.07, 0.16, st.w).oneMinus().mul(st.z.greaterThanEqual(0).select(1, 0));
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
    // A soft ground mist (`softGroundMist`) is a ground-plane cloud. A radial feather
    // hides the low-poly puff silhouette without changing the other mists.
    const playableMist = st.z.lessThan(-1.5).and(this.state.softMist.greaterThan(0.5));
    const groundRadius = positionGeometry.x.mul(positionGeometry.x).add(positionGeometry.z.mul(positionGeometry.z)).sqrt();
    const groundFeather = float(1).sub(smoothstep(0.52, 1, groundRadius));
    const mistOpacity = st.z.lessThan(-2.5).select(0.12, playableMist.select(0.13, 0.2));
    // A nonzero alpha floor accumulated across overlapping puffs until the
    // courier disappeared. Every foreground layer clears the subject disc.
    // Feather the authored street plumes over the squad. Project the fragment
    // back to the courier's plane so the clear area tracks zoom and elevation.
    // Vehicle exhaust uses the wider veil for its silhouettes.
    const plane = this.state.playerNode.y,
      lens = cameraPosition,
      above = positionWorld.y.greaterThan(plane);
    const reach = lens.y.sub(plane).div(lens.y.sub(positionWorld.y).max(0.01));
    const landing = above.select(lens.add(positionWorld.sub(lens).mul(reach)), positionWorld);
    const radius = vec2(landing.x.sub(this.state.playerNode.x), landing.z.sub(this.state.playerNode.z)).length();
    const veil = vehicleSmoke.select(mix(0.8, 1, smoothstep(9, 14, radius)), mix(0.015, 0.68, smoothstep(2.4, 6.8, radius)));
    return vec4(
      color.mul(hotSmoke.select(noise.mul(0.43).add(0.95), 1)),
      edge
        .mul(grain)
        .mul(fade)
        .mul(st.z.lessThan(-1.5).select(mistOpacity, streetSmoke.select(0.8, 0.97)))
        .mul(playableMist.select(groundFeather, float(1)))
        .mul(alive)
        .mul(streetSmoke.select(veil, blastHole())),
    );
  }
  flameNodes() {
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
  shadeFlames(flameMaterial: MeshBasicNodeMaterial): void {
    const clock = this.state.clock,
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
    // depth writes, so placing this.state pooled mesh at render order 4 made
    // flames behind the windshield overlay it regardless of their depth.
    // Opaque hull parts still depth-test the cards and reject hidden flames.
    this.state.flames.renderOrder = -1;
  }
  flameColor({ o, st, jet, directional, hash, SPREAD }: ReturnType<BlastShaders['flameNodes']>) {
    const clock = this.state.clock,
      heat = this.state.heat;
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
  shadeGlows(glowMaterial: MeshBasicNodeMaterial): void {
    const heat = this.state.heat;
    const o = attribute('gOrigin', 'vec4'),
      c = attribute('gColor', 'vec4');
    glowMaterial.positionNode = o.xyz.add(positionGeometry.mul(o.w));
    glowMaterial.outputNode = Fn(() => {
      const r = uv().sub(0.5).mul(2).length(),
        falloff = float(1).sub(r).max(0).pow(2);
      return vec4(c.rgb.mul(c.w).mul(falloff).mul(heat), falloff);
    })();
    this.state.glows.renderOrder = 1;
  }
  shadeDebris(debrisMaterial: MeshLambertNodeMaterial): void {
    const clock = this.state.clock,
      heat = this.state.heat;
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
        .mul(float(1).sub(smoothstep(v.w.sub(0.6), v.w, age)))
        // One that flies at the lens does not fill the picture.
        .mul(smoothstep(0.8, 3, o.xyz.add(v.xyz.mul(flight)).sub(cameraPosition).length()));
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
    // Each side glows on its own: an even light made a flat plate of the stone.
    const sides = normalView.z.abs().pow(3).mul(0.9).add(0.1);
    (debrisMaterial as unknown as { emissiveNode: Node }).emissiveNode = vec3(1, 0.3, 0.05)
      .mul(prm.w)
      .mul(float(1).sub(age.div(1.1)).clamp(0, 1).pow(2))
      .mul(sides.mul(1.7))
      .mul(heat);
  }
  /** Ground shadow strips under smoke columns, tinted by the scene ambient. */
  columnShadowMesh(): InstancedMesh {
    const host = this.state.host;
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
}
