// Adapted from Bruno Simon folio-2025 Materials/MeshDefaultMaterial.js (MIT).
import { wallFinish } from './district/wallFinish';
import { canopyLight } from './lighting/surfaceLight';
import { tideSurface } from './GroundTide';
import { courierForegroundOn, courierXray } from './characters/courierDepth';
import { weatherSurface, trackMask, weatherMaterialFlags } from './WeatherView';
import { BackSide, DoubleSide, FrontSide, MeshLambertNodeMaterial, NodeUpdateType, Vector3, type Texture, type Node, type Color } from 'three/webgpu';
import {
  sharedUniformGroup,
  Fn,
  If,
  Discard,
  attribute,
  float,
  max,
  vec3,
  mix,
  normalWorld,
  normalView,
  positionWorld,
  texture,
  uniform,
  vec2,
  vec4,
  luminance,
  rangeFogFactor,
  positionGeometry,
  color,
  positionView,
  cameraPosition,
  reflect,
} from 'three/tsl';
import { paletteTokens, type PaletteToken } from '../data/palette';
import type { Lighting } from './Lighting';
import { bloodSplatMask, cloudShadowMask, noise, surfaceDetail } from './SurfaceDetail';
import { keepTrim, placementShadow, seeThroughKeep, seeThroughKeepBoss, seeThroughKeepHull, seeThroughKeepPlacedHull } from './SeeThrough';
import { sectionFill, sectionKeep } from './SectionCut';
import type { SectionPlan } from '../presentation/levelViewConfig';
import { hashArray, hashString } from 'three/src/nodes/core/NodeUtils.js';

export interface ShadingMasks {
  wallMap?: Texture;
  /** 1 where a merged batch draws asphalt (palette attribute): the night road lift applies there. */ road?: Node<'float'>;
  /** Skin on a living, untextured figure. Fades as the infection takes hold. */
  livingSkin?: Node<'float'>;
  /** Exclude lit surface/bounce/rim on emissive eye vertices in a merged figure. */ emissiveOnly?: Node<'float'>;
  /** 0 healthy, 1 infected: keep underground body highlights below the red eyes. */ threat?: Node<'float'>;
  /** 1 where a resident has turned: takes the night lift of the infected. */ turned?: Node<'float'>;
  opacity?: Node<'float'>;
  surface?: Node<'float'>;
  /** Preserve separate figure/headwear lighting inside one draw. */ figureMask?: Node<'float'>;
  shadowReceiver?: Node<'float'>;
  interior?: Node<'float'>;
  /** Fraction of deposited ash swept off a busy surface. Snow and footprints remain independent. */
  ashSweep?: Node<'float'>;
}

/** Three's `positionViewDirection` without its own vertex output: `positionView` already has one, and figures must stay
 * within the portable count (tests/e2e/crowd-gpu-limits.spec.ts). A new node per use: one that is shared between the
 * arms of a branch is only set in the first. The game draws lit surfaces with perspective cameras only. */
const towardsCamera = () => positionView.negate().normalize();

/** Node cache keys use node ids: one shared mask lets every placement batch share its shadow and beauty builds. */
let placementShadowMask: Node | undefined;

/** Palette-sampled Lambert node material with Bruno's captured drop-shadow, core shade and terrain bounce. */
export class PaletteMaterial extends MeshLambertNodeMaterial {
  // Material-local values are identical across its meshes during one render.
  // Keep them separate from the global lighting group and per-object matrices.
  private readonly _uniformGroup = sharedUniformGroup('palette', 0, NodeUpdateType.RENDER);
  readonly fade = uniform(1).setGroup(this._uniformGroup);
  readonly emissivePower = uniform(1).setGroup(this._uniformGroup);
  /** Accumulated blood amount controls broad surface splats, not a fragment probability. */
  readonly bloodCoverage = uniform(0).setGroup(this._uniformGroup);
  /** Render-only emissive hit pulse. */
  readonly hitFlash = uniform(0).setGroup(this._uniformGroup);
  /** E27 burned variant: 0 = authored surface, 1 = charred soot (exploded cars). */
  readonly char = uniform(0).setGroup(this._uniformGroup);
  /** E25 silhouette rim strength: restrained on crowds, full on the driven hero vehicle. */
  readonly figureRim = uniform(0).setGroup(this._uniformGroup);
  /** Share of the warm daylight outline. It is additive: on near-black cloth and coarse LODs it reads as beige paint. */
  readonly figureShine = uniform(1).setGroup(this._uniformGroup);
  /** Moon bounce on crowd clothing, independent of the driven vehicle's hero rim. */
  readonly figureFill = uniform(0).setGroup(this._uniformGroup);
  /** Preserve figure albedo when cool moon rim would otherwise blue-wash infected skin and clothing. */
  readonly figureFillNeutral = uniform(0).setGroup(this._uniformGroup);
  /** Painted infected, 0..1: lifts their dark paint under the night presets only, with at least this much moon bounce. */
  readonly figureNightLift = uniform(0).setGroup(this._uniformGroup);
  /** Animal bosses retain coat detail above the ordinary infected night ceiling. */
  readonly animalNightRead = uniform(0).setGroup(this._uniformGroup);
  /** Light caught on grazing edges by day. */
  readonly edgeLight = uniform(new Vector3(1, 0.68, 0.34)).setGroup(this._uniformGroup);
  /** Only courier meshes receive the continuous survivor surface fill. */
  readonly heroFigure = uniform(0).setGroup(this._uniformGroup);
  /** Extra night read for the textured heroine (muted red/denim/brown map), 0..1; only inside the night key branch. */
  readonly heroNightLift = uniform(0).setGroup(this._uniformGroup);
  /** Companion coat retains its identity outside the subway headlamp cone. */
  readonly companion = uniform(0).setGroup(this._uniformGroup);
  /** Moving figures shed ash; snow still accumulates as on the rest of the world. */
  readonly movingFigure = uniform(0).setGroup(this._uniformGroup);
  // Frozen copies borrow the same immutable output graphs and source shading uniforms.
  private _outputs = new Map<string, Node>();
  private _corpseOutputs = new Map<string, Node>();
  private readonly _propertyHashes = new Map<string, number>();
  private readonly _programValues: number[] = [];
  private outputFor: (mode: number, corpse?: boolean) => Node;
  private readonly newCopy: () => PaletteMaterial;
  private weatherMode = -1;
  private _section?: { plan: SectionPlan; open: boolean };
  /** Constructor inputs of the output graph (underscore: not part of the program cache key). */
  private readonly _graph;
  constructor(
    readonly token: PaletteToken,
    palette: Texture,
    lighting: Lighting,
    emissive = 0,
    swatch?: Color,
    vertexSwatches = false,
    nodes?: ShadingMasks & {
      base: Node<'vec3'>;
      glow?: Node<'vec3'>;
    },
  ) {
    super();
    this.newCopy = () => new PaletteMaterial(token, palette, lighting, emissive, swatch, vertexSwatches, nodes);
    this.name = `${emissive ? 'emi' : 'pal'}_${token}`;
    this.normalNode = normalView;
    // The swatch is data: palette colors share shader source instead of embedding
    // a different texture coordinate literal in every fragment program.
    const original =
      nodes?.base ??
      (vertexSwatches
        ? attribute('color', 'vec3')
        : swatch
          ? uniform(swatch).setGroup(this._uniformGroup).rgb
          : texture(
              palette,
              vec2(uniform((paletteTokens.indexOf(token) + 0.5) / (paletteTokens.length * 2)).setGroup(this._uniformGroup), 0.5),
            ).rgb);
    const base = !swatch && !vertexSwatches && !nodes && !emissive ? surfaceDetail(token, original, lighting.look.nodes) : original;
    const caughtShadow = float(1).toVar();
    this.receivedShadowNode = Fn(([shadow]: [Node<'vec3'>]) => {
      caughtShadow.mulAssign(mix(1, shadow.r, nodes?.shadowReceiver ?? 1));
      return float(1);
    }) as unknown as NonNullable<MeshLambertNodeMaterial['receivedShadowNode']>;
    this._graph = { lighting, nodes, token, emissive, base, caughtShadow, vertexSwatches };
    this.outputFor = (mode, corpse = false) => Fn(() => this.outputGraph(mode, corpse))();
    lighting.paletteMaterials.add(this);
    this.addEventListener('dispose', () => lighting.paletteMaterials.delete(this));
    this.setWeatherMode(lighting.weatherMode);
    // Fog is applied above; avoid a second neutral scene-fog blend.
    this.fog = false;
  }
  private passInputs(mode: number, corpse: boolean) {
    const { lighting, nodes } = this._graph;
    // Frozen bodies keep directional shading: the living crowd's pale additive key made distant bodies look translucent.
    const figureRimAmount = this.figureRim.mul(nodes?.figureMask ?? 1).mul(corpse ? lighting.corpseRim.add(0.2) : 1);
    const figureFillAmount = this.figureFill.mul(nodes?.figureMask ?? 1).mul(corpse ? 0.25 : 1);
    return { ...this._graph, mode, corpse, flags: weatherMaterialFlags, figureRimAmount, figureFillAmount };
  }
  /** The palette output graph for one weather mode (`corpse`: the frozen-body variant). */
  private outputGraph(mode: number, corpse: boolean) {
    const p = this.passInputs(mode, corpse);
    const { nodes, flags, lighting } = p,
      probe = mode >> flags.probeShift;
    // Diagnostics use their own graph, rather than adding mask samplers to game shaders.
    if (probe) {
      const snow = weatherSurface.accumulation.mul(normalWorld.y.smoothstep(0.5, 0.75)).mul(trackMask().oneMinus());
      const wet = weatherSurface.wetness.greaterThan(0.3).select(weatherSurface.wetness, 0).mul(normalWorld.y.max(0));
      const mask =
        probe === 1
          ? normalWorld.y.greaterThan(0.5).select(vec3(1), vec3(0))
          : probe === 2
            ? vec3(snow)
            : probe === 3
              ? vec3(wet)
              : vec3(trackMask());
      return vec4(mask, this.fade.mul(nodes?.opacity ?? 1));
    }
    const terms = this.surfaceTerms(p),
      { surface } = terms;
    const field = this.fieldTerm(p);
    const { shaded, facing, fresnel } = this.figureLighting(p, terms, field);
    this.worldAccents(p, surface, shaded);
    const result = this.atmosphere(p, terms, field, shaded);
    this.subwayDark(p, surface, field, result);
    const { graded, courierRead } = this.courierGrade(p, surface, result, facing);
    if (p.vertexSwatches || nodes?.livingSkin) {
      // The night key was tuned for a painted texture with its own baked
      // shading. Restore planes on the new unlit swatches, including the
      // backs of the ears. Preserve the local pools of light and fog.
      const light = normalView
        .dot(vec3(-0.67, 0.69, 0.27))
        .mul(0.5)
        .add(0.5);
      const bounce = mix(vec3(0.44, 0.44, 0.55), vec3(1.21, 1.04, 0.83), light);
      const glint = normalView
        .dot(vec3(0.55, 0.73, -0.4))
        .max(0)
        .pow(3);
      const edge = vec3(1, 0.55, 0.26).mul(glint.mul(0.26));
      const form = surface.mul(bounce).add(edge);
      const portraitBounce = 0.28;
      if (nodes?.livingSkin) {
        // Use the same soft key under brims and on hands. Keep local light pools
        // and never use this fill to see through the underground blackout.
        const weight = nodes.livingSkin.mul(lighting.undergroundDarkness.oneMinus()).mul(portraitBounce);
        result.assign(mix(result, form, weight));
      } else {
        const lead = mix(result, form, float(portraitBounce).add(courierRead.mul(0.25)));
        const dog = mix(result, form, 0.46);
        result.assign(mix(mix(result, lead, this.heroFigure), dog, this.companion));
      }
    }
    // The final composite's shoulder lowered dense-fog courier contrast just
    // below 3:1. Keep a small, hue-preserving visibility margin on her figure
    // after the fog/night key, without lifting the surrounding ground ring.
    if (mode & flags.fog) result.mulAssign(float(1).add(this.heroFigure.mul(weatherSurface.fog.smoothstep(0.4, 0.8)).mul(0.08)));
    if (nodes?.threat && nodes.emissiveOnly) {
      // Warm headlamp highlights on pale hair used to outshine the bounded red emitter.
      // Scale RGB together: preserve the infected's authored colours and keep healthy people unchanged.
      const body = nodes.threat.mul(nodes.emissiveOnly.oneMinus()).mul(lighting.nightThreat);
      // Apply the eye/body hierarchy to every night preset, after rim, pools and fog.
      // Preserve the darker subway ceiling and scale RGB together to retain authored hues.
      // Preserve authored skin/clothing hue on the body; the grazing moon rim stays untouched.
      const ownHue = surface.div(luminance(surface).max(0.02)).mul(luminance(result));
      const bodyColour = this.figureFillNeutral.mul(body).mul(fresnel.oneMinus()).mul(0.85);
      result.assign(mix(result, ownHue, bodyColour));
      const ceiling = mix(0.1, lighting.nightSight.mul(0.06).add(0.05), lighting.undergroundDarkness).add(this.animalNightRead.mul(0.3));
      result.mulAssign(mix(1, ceiling.div(luminance(result).max(ceiling)), body));
    }
    if (lighting.wetLegs && !corpse && (this.movingFigure.value || this.figureFill.value))
      result.mulAssign(lighting.wetLegs.mul(0.59).oneMinus());
    if (nodes?.wallMap) result.assign(wallFinish(nodes.wallMap, result, surface));
    result.addAssign(this.hitFlash);
    // Palette output bypasses three's emissiveNode. Apply the foreground
    // courier contour here as well so its full edge survives at distant zoom.
    If(this.heroFigure.mul(courierForegroundOn).greaterThan(0), () => {
      // Behind a vehicle hull on foot she reads as seen through it: the wide-zoom x-ray contour at every distance.
      const distant = cameraPosition.distance(positionWorld).smoothstep(14, 26).max(courierXray);
      // Suppress clothing detail and tint the vehicle x-ray as a dim silhouette.
      // A fully lit body over a whole hull reads as standing on its roof.
      result.assign(mix(result, vec3(0.035, 0.075, 0.095), courierXray.mul(0.92)));
      const courierEdge = normalView
        .dot(towardsCamera())
        .abs()
        .oneMinus()
        .pow(mix(2, 1.5, distant));
      result.addAssign(
        color('#80ddce')
          .mul(courierEdge)
          .mul(mix(0.65, mix(0.65, 0.2, courierXray), distant)),
      );
    });
    // Opaque courier meshes use scene alpha as a grade-protection mask. The
    // composite consumes it and writes opaque canvas alpha; no extra render pass.
    if (nodes?.threat) graded.mulAssign(this.figureFillNeutral.mul(nodes.threat).mul(lighting.nightThreat).oneMinus());
    return vec4(
      result,
      this.fade
        .mul(nodes?.opacity ?? 1)
        .mul(courierRead.oneMinus())
        .mul(graded),
    );
  }
  /** Albedo with weather, blood, char and road treatment, and its sun/ambient lighting. */
  private surfaceTerms(p: ReturnType<PaletteMaterial['passInputs']>) {
    const { lighting, caughtShadow, base, mode, flags, nodes, token, emissive } = p;
    const core = normalWorld.dot(lighting.direction).smoothstep(lighting.coreShadowEdgeHigh, lighting.coreShadowEdgeLow);
    // Atmosphere 2: drifting cloud shadows on day levels (look.cloudShadow, 0 at night) join the sun shadow term,
    // so cloud patches take the authored shadow tint. Two crossed sines: ALU only, no texture fetch.
    const look = lighting.look.nodes,
      cloudUv = positionWorld.xz
        .div(look.cloudScale)
        .mul(6.283)
        .add(vec2(lighting.clock.mul(look.cloudSpeed).mul(0.3), lighting.clock.mul(look.cloudSpeed).mul(0.18)));
    const cloud = cloudShadowMask({ strength: look.cloudShadow, point: cloudUv });
    const shadow = max(max(core, caughtShadow.oneMinus()), cloud).clamp(0, 1).mul(lighting.look.nodes.shadowIntensity);
    const bounce = normalWorld.y
      .negate()
      .smoothstep(-0.2, 1)
      .mul(positionWorld.y.max(0).div(2).oneMinus().max(0).pow(2))
      .mul(lighting.look.nodes.bounceStrength);
    // A few soft-edged splats in part-local space follow the animated surface.
    // A fragment hash here turned even one kill into pixel noise on skin/hair.
    const blood = bloodSplatMask({ coverage: this.bloodCoverage, point: positionGeometry.yz });
    // Build only the active surface sections; continuous strengths remain uniforms.
    const snow = float(0).toVar(),
      weatherBase = base.toVar(),
      puddle = float(0).toVar();
    if (mode & flags.accumulation)
      If(weatherSurface.accumulation.greaterThan(0), () => {
        const coating = weatherSurface.accumulation;
        snow.assign(
          mix(coating, coating.min(0.03), weatherSurface.ash.mul(nodes?.ashSweep ?? this.movingFigure))
            .mul(normalWorld.y.smoothstep(0.5, 0.75))
            .mul(trackMask().oneMinus()),
        );
        weatherBase.assign(mix(base, mix(color('#9da7b4'), color('#bcb9b5'), weatherSurface.ash), snow));
      });
    if (mode & flags.clouds) weatherBase.mulAssign(weatherSurface.clouds.mul(-0.12).add(1));
    if (mode & flags.wet)
      If(weatherSurface.wetness.greaterThan(0.3), () => {
        const pattern = positionWorld.x.mul(0.65).sin().mul(positionWorld.z.mul(0.5).sin()).mul(0.5).add(0.5);
        puddle.assign(
          pattern
            .smoothstep(weatherSurface.wetness.oneMinus(), weatherSurface.wetness.oneMinus().add(0.15))
            .mul(normalWorld.y.max(0).pow(8))
            .mul(weatherSurface.wetness.smoothstep(0.3, 0.4)),
        );
        weatherBase.assign(mix(weatherBase, weatherBase.mul(0.78), puddle));
      });
    const authored = mix(mix(weatherBase, color('#b3121f'), blood), color('#1d1a18'), this.char);
    // look.roadNeutral: the mauve asphalt swatch reads as grey, dry tarmac under the moon; pools on it keep their hue.
    const roadMask = nodes?.road ?? (token === 'asphalt' && !emissive ? float(1) : undefined);
    const surface = tideSurface(
      roadMask ? mix(authored, vec3(luminance(authored)), roadMask.min(1).mul(lighting.look.nodes.roadNeutral)) : authored,
    );
    const albedo = mix(surface, lighting.bounce, bounce);
    const ambient = mix(lighting.groundAmbient, lighting.skyAmbient, normalWorld.y.mul(0.5).add(0.5))
      .mul(lighting.look.nodes.ambientStrength)
      .mul(lighting.look.nodes.hemisphereIntensity.mul(2));
    const lit = albedo.mul(lighting.color.rgb.add(ambient)).mul(lighting.intensity);
    return { shadow, surface, lit, puddle };
  }
  // E25 light field: practical pools (lamps, windows, headlights, fires) light ground, walls and figures.
  // At night the moon/hero shadow map also darkens the pools behind casters (fieldShadow).
  // Inside a hero shadow the pool keeps a dim bounce in the shadow tint (specs/06 §4: colored, never black).
  private fieldTerm(p: ReturnType<PaletteMaterial['passInputs']>) {
    const { lighting, caughtShadow, mode, flags } = p;
    const field = vec3(0).toVar();
    if (mode & flags.field) {
      const pool = lighting.field.sample().mul(normalWorld.y.mul(0.35).add(0.65));
      const shadowedPool = mix(vec3(luminance(pool)).mul(lighting.shadowHue).mul(0.3), pool, caughtShadow);
      // PCF penumbrae must keep the shadow tint too. Mixing the warm pool straight
      // back into a blue bounce made half-shadowed asphalt pink. Separate hue from
      // attenuation. Preserve peak strength (and the fully shadowed bounce),
      // rather than boosting blue to match the warm pool's luminance.
      const peak = max(max(shadowedPool.r, shadowedPool.g), shadowedPool.b);
      const tintedPool = vec3(peak).mul(lighting.shadowHue);
      const tintedShadow = mix(shadowedPool, tintedPool, caughtShadow.oneMinus().smoothstep(0, 0.5));
      field.assign(mix(pool, tintedShadow, lighting.fieldShadow));
    }
    return field;
  }
  private figureLighting(
    p: ReturnType<PaletteMaterial['passInputs']>,
    { surface, lit, shadow }: ReturnType<PaletteMaterial['surfaceTerms']>,
    field: ReturnType<PaletteMaterial['fieldTerm']>,
  ) {
    const { lighting, mode, flags, figureRimAmount, figureFillAmount } = p;
    // Night rim: the survivor (a world-space capsule around the feet) and flagged crowd figures.
    const facing = normalView.dot(towardsCamera()).clamp(0, 1);
    const fresnel = facing.oneMinus().smoothstep(0.62, 0.95);
    const heroMask = float(0).toVar();
    if (mode & (flags.hero | flags.fog)) {
      heroMask.assign(
        positionWorld.xz.sub(lighting.hero.xz).length().smoothstep(1.3, 0.6).mul(positionWorld.y.sub(lighting.hero.y).smoothstep(0.1, 0.3)),
      );
    }
    const rim = lighting.rimColor.mul(
      fresnel.mul(max(heroMask, figureRimAmount)).mul(lighting.rim.add(lighting.heroSmokeRim.mul(this.heroFigure))),
    );
    // The survivor's own aura fill (readability rule): lifts the hero, not the ground ring around it.
    // Preserve the established aura on other presets (including driven vehicles).
    const fillFigure = lighting.heroSurfaceFill.greaterThan(0).select(this.heroFigure, 1);
    const fill = lighting.heroFillColor.mul(heroMask.mul(fillFigure).mul(lighting.heroFill).mul(normalWorld.y.mul(0.3).add(0.7)));
    // A narrow Fresnel alone turns dark clothing into disconnected pale seams.
    // Moon bounce carries the whole crowd surface; a restrained rim keeps its outline.
    // Near-black jackets otherwise disappear into the night road between
    // their bright creases. Keep a continuous moonlit surface on figures,
    // including the dark swatches; ordinary world surfaces keep their albedo.
    // The corgi's moon bounce is a neutral lift of its own coat: the blue rim tint turned its orange salmon and its white pink.
    const figureFillTint = mix(mix(lighting.rimColor, vec3(0.6), this.companion), vec3(0.6), this.figureFillNeutral);
    // The painted infected are darker than the night can show: under the night grade their moon bounce takes a lifted,
    // slightly stronger tone of their own paint. Daylight and healthy people keep the plain one.
    const lifted = mix(vec3(luminance(surface)), surface, 1.35).max(0).pow(vec3(0.75)).mul(1.5);
    const night = this.figureNightLift.mul(p.nodes?.turned ?? 1).mul(lighting.nightThreat);
    const figureFill = mix(surface, lifted, night)
      .max(vec3(0.12))
      .mul(figureFillTint)
      .mul(figureFillAmount.max(night.mul(p.corpse ? 0.25 : 1))).mul(lighting.rim).mul(0.9);
    const heroSurfaceFill = surface
      .mul(lighting.heroFillColor)
      .mul(this.heroFigure)
      .mul(lighting.heroSurfaceFill)
      .mul(normalWorld.y.mul(0.3).add(0.7));
    const key = lighting.canopyShade
      ? canopyLight(
          lighting,
          surface,
          p.caughtShadow.mul(
            cloudShadowMask({
              strength: lighting.look.nodes.cloudShadow,
              point: positionWorld.xz.mul(0.43).add(lighting.clock.mul(0.1)),
            }).oneMinus(),
          ),
          max(max(this.heroFigure, this.movingFigure), figureFillAmount.mul(0.25).saturate()),
          this.figureShine,
          this.edgeLight,
        )
      : mix(lit, surface.mul(lighting.shadow), shadow);
    const shaded = key
      .add(surface.mul(field.add(fill)))
      .add(heroSurfaceFill)
      .add(figureFill)
      .add(rim)
      .toVar();
    // Keep identity colours in the face/clothes; the camera-sized rim carries the silhouette.
    If(this.heroFigure.greaterThan(0), () => {
      const edge = lighting.heroRimEdge;
      const band = facing.smoothstep(edge.sub(0.08), edge).oneMinus();
      shaded.addAssign(surface.max(vec3(0.06)).mul(lighting.rimColor).mul(band).mul(lighting.heroRim));
    });
    return { shaded, facing, fresnel };
  }
  private worldAccents(
    p: ReturnType<PaletteMaterial['passInputs']>,
    surface: ReturnType<PaletteMaterial['surfaceTerms']>['surface'],
    shaded: ReturnType<PaletteMaterial['figureLighting']>['shaded'],
  ): void {
    const { lighting, nodes, token, emissive, mode, flags } = p,
      look = lighting.look.nodes;
    // Night ground breakup (look.groundBreakup; 0 except the night-crossing look): broad dry/damp patches and grit on upward faces, so open
    // moonlit fields and long lanes are not flat planes. Two world-space value-noise octaves, no texture.
    If(look.groundBreakup.greaterThan(0), () => {
      // look-l9b: biased towards darkening (damp/burnt patches); pale highlights are capped so the breakup never reads as
      // bright polygons on a night ground.
      const breakup = noise(positionWorld.xz.mul(0.11))
        .mul(0.6)
        .add(noise(positionWorld.xz.mul(0.8)).mul(0.4))
        .sub(0.5)
        .mul(2)
        .clamp(-1, 0.35);
      shaded.mulAssign(float(1).add(breakup.mul(look.groundBreakup).mul(normalWorld.y.smoothstep(0.7, 0.95))));
    });
    // Distant fire glow (look.glowAmount; 0 except burning city ahead): a warm fill that grows along the authored world
    // direction, strongest on surfaces turned towards it, with a slow breathing flicker. Uniform ALU only, no pass.
    If(look.glowAmount.greaterThan(0), () => {
      const glowDir = vec2(look.glowDirX, look.glowDirZ),
        glowAlong = positionWorld.xz.dot(glowDir).smoothstep(look.glowStart, look.glowEnd);
      const glowFacing = normalWorld.xz.dot(glowDir).mul(0.5).add(0.5).max(normalWorld.y.mul(0.25));
      shaded.addAssign(
        surface.mul(look.glow).mul(
          glowAlong
            .mul(glowFacing)
            .mul(look.glowAmount)
            .mul(lighting.clock.mul(0.7).sin().mul(0.06).add(lighting.clock.mul(2.3).sin().mul(0.03)).add(0.91)),
        ),
      );
    });
    // Night route read (E31-AC16): asphalt keeps a moon-pale sheen that no shadow removes, so the road is a pale band between dark verges.
    const road = nodes?.road ?? (token === 'asphalt' && !emissive ? float(1) : undefined);
    // Strongest around the camera focus (the survivor, or the vehicle being driven: the route ahead reads), easing to 40 % towards the screen edge so the night stays dark.
    if (road)
      shaded.addAssign(
        surface
          .mul(lighting.roadLiftColor)
          .mul(lighting.roadLift)
          .mul(road)
          .mul(positionWorld.xz.sub(lighting.roadFocus.xz).length().smoothstep(46, 14).mul(0.6).add(0.4)),
      );
    // Dense fog gives the courier only a restrained albedo-scaled lift. The former neutral
    // additive fill bleached her clothing and skin while leaving nearby companions unchanged.
    if (mode & flags.fog)
      shaded.addAssign(surface.mul(0.16).mul(this.heroFigure).mul(weatherSurface.fog).mul(weatherSurface.fog.smoothstep(0.4, 0.8)));
    if (nodes?.surface)
      If(nodes.surface.greaterThan(0), () => {
        const view = cameraPosition.sub(positionWorld).normalize(),
          reflected = reflect(view.negate(), normalWorld);
        const metal = nodes.surface!.greaterThan(1.5).select(1, 0);
        const environment = lighting.environmentNode.context({ getUV: () => reflected, getTextureLevel: () => float(0.2) });
        const half = view.add(lighting.direction).normalize();
        const highlight = normalWorld.dot(half).max(0).pow(70).mul(lighting.intensity).mul(0.8);
        shaded.assign(mix(shaded, environment.rgb.mul(mix(vec3(1), surface, metal)), metal.mul(0.75).add(0.18)).add(highlight));
      });
  }
  /** Saturation, fog, haze and weather glints over the shaded surface. */
  private atmosphere(
    p: ReturnType<PaletteMaterial['passInputs']>,
    { puddle }: ReturnType<PaletteMaterial['surfaceTerms']>,
    field: ReturnType<PaletteMaterial['fieldTerm']>,
    shaded: ReturnType<PaletteMaterial['figureLighting']>['shaded'],
  ) {
    const { lighting, nodes, emissive, base, corpse, mode, flags } = p;
    const controlled = mix(luminance(shaded), shaded, lighting.look.nodes.saturation).mul(nodes?.emissiveOnly?.oneMinus() ?? 1);
    const output =
      emissive > 0
        ? base.div(luminance(base).max(0.001)).mul(emissive).mul(this.emissivePower)
        : mix(
            controlled.add(nodes?.glow ? nodes.glow.mul(this.emissivePower).mul(corpse ? 0.25 : 1) : 0),
            lighting.radialFog,
            rangeFogFactor(lighting.fogNear, lighting.fogFar),
          );
    const result = output.toVar();
    // Atmosphere 2: low camera-relative haze. Starts beyond the focus (the courier never hazes), thickest near the
    // ground so roofs and lamp heads stand out of it; emissive eyes/lamps skip it (threat readability).
    if (!emissive) {
      const low = positionWorld.y.div(lighting.look.nodes.hazeHeight).clamp(0, 1).oneMinus().mul(0.6).add(0.4);
      result.assign(
        mix(
          result,
          lighting.look.nodes.haze,
          rangeFogFactor(lighting.hazeNear, lighting.hazeFar).mul(low).mul(lighting.look.nodes.hazeAmount),
        ),
      );
    }
    if (mode & flags.flash) result.addAssign(weatherSurface.flash);
    if (mode & flags.wet)
      If(weatherSurface.wetness.greaterThan(0.3), () => {
        const wet = weatherSurface.wetness.mul(normalWorld.y.max(0));
        // Broken, unequal puddle glints rather than a continuous set of evenly
        // spaced sine bands. World-space noise keeps them anchored as we move.
        const phase = noise(positionWorld.xz.mul(0.6))
          .mul(5)
          .add(noise(positionWorld.xz.mul(2.4)).mul(1.1));
        const breakup = noise(positionWorld.xz.mul(vec2(2.3, 0.45))).smoothstep(0.3, 0.75);
        const streak = positionWorld.x
          .mul(4.1)
          .add(phase)
          .sin()
          .abs()
          .pow(12)
          .mul(breakup)
          .mul(wet)
          .mul(puddle)
          .mul(field)
          .mul(0.2)
          .clamp(0, 0.08);
        result.addAssign(streak);
      });
    if (mode & flags.fog) {
      const mask = weatherSurface.fog
        .mul(positionWorld.y.negate().add(3).div(3).clamp(0, 1))
        .mul(positionWorld.xz.sub(lighting.hero.xz).length().smoothstep(2, 18))
        .clamp(0, 0.7);
      result.assign(mix(result, lighting.radialFog.add(field.mul(0.2)), mask));
    }
    // The low departure sees the map's distant surface/sky boundary. Height haze above can tint fully fogged
    // surfaces differently from the backdrop; make both converge to the same colour before the common post grade.
    if (!emissive)
      result.assign(mix(result, lighting.backdropFog, rangeFogFactor(lighting.fogNear, lighting.fogFar).mul(lighting.backdropHaze)));
    return result;
  }
  private subwayDark(
    p: ReturnType<PaletteMaterial['passInputs']>,
    surface: ReturnType<PaletteMaterial['surfaceTerms']>['surface'],
    field: ReturnType<PaletteMaterial['fieldTerm']>,
    result: ReturnType<PaletteMaterial['atmosphere']>,
  ): void {
    const { lighting, nodes, emissive, figureFillAmount } = p;
    if (!emissive)
      If(lighting.undergroundDarkness.greaterThan(0), () => {
        const offset = positionWorld.xz.sub(lighting.hero.xz),
          reach = offset.length();
        const facing = offset.dot(lighting.headlampAim).div(reach.max(0.01));
        // At eye height the headlamp follows the optical axis, including
        // elevation. A distant camera keeps the character's horizontal beam.
        const atEye = cameraPosition.xz.distance(lighting.hero.xz).lessThan(0.6);
        const focus = atEye.select(towardsCamera().z.smoothstep(0.948, 0.995), facing.smoothstep(0.78, 0.92));
        const distance = atEye.select(cameraPosition.distance(positionWorld), reach);
        const cone = focus.mul(distance.smoothstep(17, 3)).mul(lighting.headlampOn);
        const courierGlow = reach.smoothstep(1.7, 0.35).mul(0.18);
        // Preserve small coloured practical pools and emissive infected eyes.
        const accent = max(
          luminance(field).smoothstep(0.26, 1.1).mul(0.35),
          nodes?.glow ? luminance(nodes.glow).mul(this.emissivePower).smoothstep(0.05, 0.15) : float(0),
        );
        const colour = max(max(max(cone.mul(0.56), courierGlow), accent), this.companion.mul(0.4));
        // A dim albedo-scaled emergency fill keeps
        // every surface's own colour; floors take more than walls so ledges, track bed and wall edges separate.
        // The grade-level district ground outside the kit (y 0; every metro floor sits at 0.35 m or above) stays black.
        // The retreat column must read beyond the courier's cone as people,
        // retaining clothing/skin hues rather than disappearing into grey silhouettes.
        const figureEmergency = surface
          .mul(float(0.025).div(luminance(surface).max(0.08)))
          .mul(max(this.movingFigure, figureFillAmount.greaterThan(0).select(1, 0)));
        const emergency = max(surface.max(vec3(0.05)).mul(lighting.undergroundFill), figureEmergency)
          .mul(normalWorld.y.abs().mul(0.45).add(0.55))
          .mul(positionWorld.y.smoothstep(0.15, 0.3))
          .toVar();
        // Each way a surface faces has its own share, so that edges show where a floor meets a wall.
        const form = normalWorld.abs().dot(vec3(0.62, 1, 0.42)).clamp(0.4, 1);
        const person = max(this.movingFigure, figureFillAmount.greaterThan(0).select(1, 0));
        const near = mix(reach.smoothstep(27, 13), reach.smoothstep(38, 25).mul(1.5), person);
        emergency.assign(max(emergency, surface.max(vec3(0.07)).mul(vec3(0.17, 0.23, 0.31)).mul(form).mul(near).mul(lighting.nightSight)));
        const dark = max(mix(vec3(0.045, 0.065, 0.09).mul(luminance(result)).add(0.002), result, colour), emergency);
        const lamp = cone.mul(atEye.select(1.16, 0)).mul(distance.smoothstep(0.15, 1.9));
        const reflection = surface.max(vec3(0.075)).mul(lamp).mul(normalView.z.abs().clamp(0.32, 1));
        result.assign(mix(result, dark.add(reflection), lighting.undergroundDarkness));
        // Outside the rooms: dark earth, whatever lamp shines beyond the wall.
        const earth = vec3(0.022, 0.028, 0.037).mul(luminance(surface));
        result.assign(mix(result, earth, positionWorld.y.smoothstep(0.15, 0.3).oneMinus().mul(lighting.nightSight)));
      });
  }
  private courierGrade(
    p: ReturnType<PaletteMaterial['passInputs']>,
    surface: ReturnType<PaletteMaterial['surfaceTerms']>['surface'],
    result: ReturnType<PaletteMaterial['atmosphere']>,
    facing: ReturnType<PaletteMaterial['figureLighting']>['facing'],
  ) {
    const { lighting, emissive, mode, flags, figureFillAmount } = p;
    const graded = float(1).toVar();
    const courierRead = this.heroFigure.mul(max(lighting.heroSurfaceFill.greaterThan(0).select(1, 0), lighting.undergroundDarkness));
    if (!emissive && mode & flags.hero) {
      // Underground uses the same local separation on low, where the flashlight has no shadow.
      // A soft contact shade separates the courier from the night road without
      // raising her highlights. Moving figures (including the corgi) keep their lighting.
      const contact = positionWorld.xz
        .sub(lighting.hero.xz)
        .length()
        .smoothstep(4.5, 0.6)
        .mul(normalWorld.y.smoothstep(0.5, 0.9))
        .mul(this.movingFigure.oneMinus())
        .mul(max(lighting.heroSurfaceFill.greaterThan(0).select(1, 0), lighting.undergroundDarkness));
      result.mulAssign(contact.mul(lighting.undergroundDarkness.mul(-0.08).sub(0.6)).add(1));
      // The same local shade reaches the figures pressed around her (followers, corgi), so the
      // courier's own key light separates her from the crowd instead of a whitening lift.
      const crowded = positionWorld.xz
        .sub(lighting.hero.xz)
        .length()
        .smoothstep(3.4, 1.6)
        .mul(figureFillAmount.greaterThan(0).select(1, 0))
        .mul(this.heroFigure.oneMinus())
        .mul(max(lighting.heroSurfaceFill.greaterThan(0).select(1, 0), lighting.undergroundDarkness));
      result.mulAssign(crowded.mul(-0.55).add(1));
      If(courierRead.greaterThan(0), () => {
        // Hue-preserving albedo lift: scale RGB together so HSV hue/saturation stay authored
        // (auburn hair, teal/yellow outfit, peach skin) while dark swatches climb out of the night.
        const top = max(max(surface.r, surface.g), surface.b).max(1e-4);
        // A bounded albedo multiplier preserves the dark hair, red shirt and denim. The former
        // exponential shoulder plus warm-white mix pushed every swatch toward the same pale value.
        const lifted = surface.mul(top.min(1).mul(-0.4).add(1.6));
        // Daylight-like key after the lift, so the form keeps its light and shade: a camera-relative
        // warm key and neutral fill, plus a little of the night light (pools, moon) so she belongs there.
        const key = normalView
          .dot(vec3(-0.42, 0.62, 0.66))
          .mul(0.5)
          .add(0.5);
        const keyed = lifted
          .mul(mix(vec3(0.66, 0.66, 0.72), vec3(1, 0.97, 0.9), key.mul(key)))
          .add(result.max(vec3(0)).mul(0.2))
          .toVar();
        const lift = this.heroNightLift;
        const peak = max(max(keyed.r, keyed.g), keyed.b),
          cap = lift.mul(0.06).add(0.9);
        keyed.mulAssign(cap.div(peak.max(cap)));
        // Narrow back rim in her own (brightened) colours, warm-white biased: the outline reads at
        // every zoom without a mint/grey veil over the face and clothes.
        const band = facing.smoothstep(0, lighting.heroRimEdge.mul(0.45)).oneMinus();
        const tint = mix(surface.div(max(max(surface.r, surface.g), surface.b).max(0.02)), vec3(1, 0.9, 0.75), 0.45).mul(0.9);
        result.assign(
          mix(
            keyed,
            tint,
            band.mul(lighting.heroRim.add(lighting.undergroundDarkness.mul(0.2)).mul(lift.mul(0.5).add(1)).mul(3.6)).clamp(0, 0.8),
          ),
        );
      }).Else(() => {
        // Other night presets (dusk aura, practical pools): the aura and pools stack on her and the
        // survivors beside her. Scale RGB together so the brightest channel stays below clipping: the
        // hue and saturation survive instead of bleaching to white (QA #28).
        If(max(this.heroFigure, figureFillAmount.greaterThan(0).select(1, 0)).greaterThan(0), () => {
          const top = max(max(result.r, result.g), result.b);
          result.mulAssign(float(0.86).div(top.max(0.86)));
        });
        // The warm dusk grade would lift her skin/clothes past white again; she keeps the protection mask.
        // The corgi shares that protection under the night key: the purple/orange grade turned its orange salmon and its white pink.
        graded.assign(max(this.heroFigure, this.companion.mul(lighting.heroSurfaceFill.greaterThan(0).select(1, 0))).oneMinus());
      });
    }
    return { graded, courierRead };
  }
  /** Frozen geometry keeps the source shading uniforms and follows future weather changes. */
  frozenCopy(corpse = false): PaletteMaterial {
    const copy = this.newCopy();
    copy.copy(this);
    copy.outputFor = corpse ? mode => this.outputFor(mode, true) : this.outputFor;
    // Atlas-specific living copies already share their shader and uniforms.
    // Their frozen copies need the same shared corpse graph for each weather mode.
    copy._corpseOutputs = this._corpseOutputs;
    copy._outputs = corpse ? this._corpseOutputs : this._outputs;
    copy._section = this._section;
    copy.weatherMode = -1;
    copy.setWeatherMode(this.weatherMode);
    return copy;
  }
  /** Same key as NodeMaterial, without allocating a child record and hashing
   * its property name on every submitted mesh. Re-read every node/key so graph
   * replacement and node-version changes still invalidate the pipeline. */
  override customProgramCacheKey(): string {
    const values = this._programValues;
    values.length = 0;
    for (const property of Object.getOwnPropertyNames(this)) {
      if (property.startsWith('_')) continue;
      const child = (this as unknown as Record<string, { isNode?: boolean; getCacheKey(): number } | null>)[property];
      if (child?.isNode !== true) continue;
      let name = this._propertyHashes.get(property);
      if (name === undefined) {
        name = hashString(property.slice(0, -4));
        this._propertyHashes.set(property, name);
      }
      values.push(name, child.getCacheKey());
    }
    return this.type + hashArray(values);
  }
  setWeatherMode(mode: number): void {
    if (mode === this.weatherMode) return;
    this.weatherMode = mode;
    const reveal = this.userData.seeThrough ?? false,
      section = this._section,
      key = `${mode}:${reveal}${section ? `:${section.open}` : ''}`;
    let output = this._outputs.get(key);
    if (!output) {
      const base = this.outputFor(mode);
      output = reveal || section
        ? Fn(() => {
            if (reveal) Discard(surfaceMask(reveal).not());
            if (!section) return base;
            const solid = this.side === DoubleSide;
            Discard(sectionKeep(section.plan, section.open && !reveal, solid).not());
            return solid ? sectionFill(base as Node<'vec4'>) : base;
          })()
        : base;
      this._outputs.set(key, output);
    }
    this.outputNode = output;
    this.needsUpdate = true;
  }
  /** Diagnostic silhouettes must discard the same foreground fragments as the shipping material. */
  probeMaskOutput(rgb: Node<'vec3'>): Node {
    const reveal = this.userData.seeThrough ?? false;
    return Fn(() => {
      if (reveal) Discard(surfaceMask(reveal).not());
      return vec4(rgb, this.fade);
    })();
  }
  /** Scenery of rooms that are sawn open from above. A `closed` model shows its inside as the surface of the cut; `open`: it also
   * makes way for her. */
  sawn(plan: SectionPlan | undefined, open = false, closed = true): this {
    if (!plan || this._section) return this;
    this._section = { plan, open };
    if (closed && this.side === FrontSide) {
      this.side = DoubleSide;
      this.shadowSide = BackSide;
    }
    const mode = this.weatherMode;
    this.weatherMode = -1;
    this.setWeatherMode(mode);
    return this;
  }
  /** Keep the see-through wrapper on every weather graph. */
  seeThrough(enabled: Reveal = true): this {
    // A first-person wall can sit inside the projected player capsule. Keep its near face intact.
    if (this._graph.nodes?.wallMap) enabled = false;
    if ((this.userData.seeThrough ?? false) === enabled) return this;
    this.userData.seeThrough = enabled;
    // The selected building's full shadow would remain an opaque slab after
    // its surfaces fade. Sibling instances retain their ordinary shadows.
    this.maskShadowNode = enabled === 'placement' ? (placementShadowMask ??= placementShadow(attribute('_occluder', 'float'))) : null;
    const mode = this.weatherMode;
    this.weatherMode = -1;
    this.setWeatherMode(mode);
    return this;
  }
}

type Reveal = boolean | 'trim' | 'boss' | 'placement' | 'deck' | 'hull' | 'placed-hull';

function surfaceMask(reveal: Reveal) {
  if (reveal === 'boss') return seeThroughKeepBoss();
  if (reveal === 'hull') return seeThroughKeepHull();
  if (reveal === 'placed-hull') return seeThroughKeepPlacedHull(attribute('_occluder', 'float'));
  if (reveal === 'trim') return keepTrim();
  const placement = reveal === 'placement' || reveal === 'deck';
  return seeThroughKeep(placement ? attribute('_occluder', 'float') : undefined, reveal === 'deck');
}
