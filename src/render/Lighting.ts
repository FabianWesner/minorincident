import { qualityBudgets, type QualityTier } from '../core/Quality';
// Adapted from Bruno Simon folio-2025 Ligthing.js / Fog.js (MIT).
import {
  Color,
  DataTexture,
  RGBAFormat,
  UnsignedByteType,
  type WebGPURenderer,
  SpotLight,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Scene,
  Vector2,
  Vector3,
  Plane,
  Ray,
  type DepthTexture,
  type Node,
} from 'three/webgpu';
import { renderGroup, uniform, mix, vec2, viewportUV, Fn, If, texture, reference, float, pmremTexture } from 'three/tsl';
import { cameraFraming } from '../data/cameraFraming';
import { currentTimeOfDay, moonRimColor, timeOfDay, type TimeOfDay } from '../data/timeOfDay';
import type { View } from './View';
import { worldLook } from '../data/worldLook';
import { LookUniforms } from './LookUniforms';
import { Environment } from './lighting/Environment';
import { PracticalEffects } from './lighting/PracticalEffects';
import { LampPowerView } from './lighting/LampPowerView';
import { canopy } from './lighting/canopy';
import { LightField } from './LightField';
import { weatherMaterialFlags } from './WeatherView';
import type { PaletteMaterial } from './PaletteMaterial';

// r186's default PCF rotates five taps with per-pixel noise. A fixed weighted
// grid keeps the soft penumbra without stipple, including the WebGL2 fallback.
type ShadowFilterInputs = {
  depthTexture: DepthTexture;
  shadowCoord: Node<'vec3'>;
  shadow: DirectionalLight['shadow'];
  depthLayer: Node<'float'>;
};
const stableSunShadow = Fn(({ depthTexture, shadowCoord, shadow, depthLayer }: ShadowFilterInputs) => {
  const step = reference('radius', 'float', shadow).div(reference('mapSize', 'vec2', shadow));
  let filtered: Node<'float'> = float(0);
  for (const x of [-1, 0, 1])
    for (const y of [-1, 0, 1]) {
      let sample = texture(depthTexture, shadowCoord.xy.add(vec2(x, y).mul(step)));
      if (depthTexture.isArrayTexture) sample = sample.depth(depthLayer);
      const visibility = sample.compare(shadowCoord.z) as unknown as Node<'float'>;
      filtered = filtered.add(visibility.mul(((x === 0 ? 2 : 1) * (y === 0 ? 2 : 1)) / 16));
    }
  return filtered;
});

// A level retains both light nodes so a lamp promotion changes uniforms rather than every material graph.
// Skip the inactive map's taps, preserving the exact active sun/spot filters and one refreshed shadow map.
const activeShadowFilter = (filter: (inputs: ShadowFilterInputs) => Node<'float'>) =>
  Fn(({ depthTexture, shadowCoord, shadow, depthLayer }: ShadowFilterInputs) => {
    const visibility = float(1).toVar(),
      weight = reference('intensity', 'float', shadow);
    (weight as typeof weight & { setGroup(group: typeof renderGroup): unknown }).setGroup(renderGroup);
    If(weight.greaterThan(0), () => {
      visibility.assign(filter({ depthTexture, shadowCoord, shadow, depthLayer }));
    });
    return visibility;
  });
// A level keeps the moon and the APC headlight in every material graph, so each graph carries both
// filters. Cheaper kernels for the night-crossing look only: the moon uses 4 hardware-compared taps at +-1 texel (bilinear compare, so the
// same +-2 texel penumbra as the 3x3 grid), the 512 px headlight map one tap. Saves ~0.3 s of load-time shader compile.
const quadSunShadow = Fn(({ depthTexture, shadowCoord, shadow, depthLayer }: ShadowFilterInputs) => {
  const step = reference('radius', 'float', shadow)
    .div(reference('mapSize', 'vec2', shadow))
    .mul(0.5);
  let filtered: Node<'float'> = float(0);
  for (const x of [-1, 1])
    for (const y of [-1, 1]) {
      let sample = texture(depthTexture, shadowCoord.xy.add(vec2(x, y).mul(step)));
      if (depthTexture.isArrayTexture) sample = sample.depth(depthLayer);
      filtered = filtered.add((sample.compare(shadowCoord.z) as unknown as Node<'float'>).mul(0.25));
    }
  return filtered;
});
const liteSpotShadow = Fn(({ depthTexture, shadowCoord, depthLayer }: ShadowFilterInputs) => {
  let sample = texture(depthTexture, shadowCoord.xy);
  if (depthTexture.isArrayTexture) sample = sample.depth(depthLayer);
  return sample.compare(shadowCoord.z) as unknown as Node<'float'>;
});
const activeSunShadow = activeShadowFilter(stableSunShadow);
const activeSpotShadow = activeShadowFilter(stableSunShadow);
const softOpenGroundSunShadow = activeShadowFilter(quadSunShadow);
const softOpenGroundSpotShadow = activeShadowFilter(liteSpotShadow);

/** Seconds the shadows of a lamp need to go, and those of the next one to come. */
const shadowFadeS = 1;
/** Seconds the one shadow map stays with a lamp before another may have it: both fades, and a while of rest. */
const promotionRestS = 4;
/** Metres of street around her that cast shadows while the camera stands at her height. */
const heroShadowRadius = 26;
/** One sun, a hemisphere and shared stylized lighting uniforms. Shadows follow the visible ground region. */
export class Lighting {
  wetLegs?: Node<'float'>;
  courierWading = false;
  private environment?: Environment;
  private readonly fallbackEnvironment = new DataTexture(new Uint8Array([45, 45, 60, 255]), 1, 1, RGBAFormat, UnsignedByteType);
  private projectedLeaves?: Awaited<ReturnType<typeof canopy>>;
  get canopyShade() { return timeOfDay[this.preset].canopyShade ?? 0; }
  get leaves() { return this.projectedLeaves!; }
  async loadCanopy() {
    if (this.canopyShade && !this.projectedLeaves) this.projectedLeaves = await canopy();
  }
  readonly environmentNode = pmremTexture(this.fallbackEnvironment);
  readonly sun = new DirectionalLight(0xffffff, 1);
  readonly hemisphere = new HemisphereLight(worldLook.skyAmbient, worldLook.groundAmbient, 0.5);
  readonly direction = uniform(new Vector3());
  readonly color = uniform(new Color());
  readonly intensity = uniform(1);
  readonly worldPaletteEnabled = uniform(0);
  readonly shadow = uniform(new Color());
  readonly skyAmbient = uniform(this.hemisphere.color);
  readonly groundAmbient = uniform(this.hemisphere.groundColor);
  readonly fogColor = uniform(new Color());
  readonly coreShadowEdgeHigh;
  readonly coreShadowEdgeLow;
  readonly fogColorA = uniform(new Color());
  readonly fogCenter = uniform(new Vector2(0.5, 0.35));
  readonly fogRadialStart;
  readonly fogRadialEnd;
  readonly radialFog;
  readonly backdropFog;
  /** Low departure shot exposes the skyline: far ground haze and sky must meet in the same colour. */
  readonly backdropHaze = uniform(0).setGroup(renderGroup);
  private readonly ground = new Plane(new Vector3(0, 1, 0), 0);
  private readonly ray = new Ray();
  private readonly corner = new Vector3();
  /** Render clock in seconds (the district wind phase): drifts cloud shadows and ambient life. */
  readonly clock = uniform(0).setGroup(renderGroup);
  /** Atmosphere haze range in metres, following the camera distance (look.hazeStart/End are multiples of it). */
  readonly hazeNear = uniform(30).setGroup(renderGroup);
  readonly hazeFar = uniform(60).setGroup(renderGroup);
  readonly fogNear = uniform(55);
  readonly fogFar = uniform(140);
  /** High camera needs clear air down to the whole-level ground plane. */
  panorama = false;
  readonly bounce;
  readonly fogA = this.fogColorA;
  readonly fogB = this.fogColor;
  readonly fogGradient;
  preset: TimeOfDay = 'golden';
  /** E23 sunset gloom: the sun intensity factor (1 = the preset's full sun), applied by `applyLook`. */
  gloom = 1;
  /** E25 layer 2: practical-light pools around the focus (LightField). */
  readonly field = new LightField();
  readonly lamps = new LampPowerView();
  readonly practicalEffects = new PracticalEffects();
  readonly spot = new SpotLight('#fff1d6', 0.001, 35, Math.PI / 4, 0.5, 2);
  private promoted: import('./LightField').FieldLight | null = null;
  private promotedAt = -Infinity;
  private promotionChanges = 0;
  private shadowLight: import('./LightField').FieldLight | null = null;
  private shadowFade = 1;
  /** Fallback for presets without `stableShadows` whose level still promotes a practical: after the first promotion both
   * lights stay in the list until the next preset, so later handoffs change uniforms instead of rebuilding every program. */
  private promotedStable = false;
  private quality: QualityTier = 'high';
  /** Night readability (specs/06 §2): the player's feet (xyz) for the hero rim, and the preset rim weight. */
  /** Darkness is part of the existing palette output, never an extra pass. */
  readonly undergroundDarkness = uniform(0).setGroup(renderGroup);
  /** Night infected bodies retain their colours below the bounded red eye emitter. */
  readonly nightThreat = uniform(0).setGroup(renderGroup);
  readonly headlampOn = uniform(0).setGroup(renderGroup);
  /** Dim emergency fill (albedo x colour) so no walkable surface reads pure black outside the headlamp cone. */
  readonly undergroundFill = uniform(new Color(0.05, 0.065, 0.08)).setGroup(renderGroup);
  /** Street cameras under the ground: what stands about her keeps a little night light, further off it stays black. 0 for the view from above. */
  readonly nightSight = uniform(0).setGroup(renderGroup);
  readonly headlampAim = uniform(new Vector2(1, 0)).setGroup(renderGroup);
  readonly hero = uniform(new Vector3(0, -100, 0));
  readonly rim = uniform(0);
  readonly rimColor = uniform(new Color(moonRimColor));
  readonly corpseRim = uniform(0);
  /** Survivor-only fill at night (preset `aura`), warm lantern white. */
  readonly heroFill = uniform(0);
  /** Extra continuous courier fill; authored separately from the world-space aura. */
  readonly heroSurfaceFill = uniform(0);
  readonly heroRim = uniform(0);
  readonly heroRimEdge = uniform(0.72);
  /** Smoke readability belongs to the courier, without lifting surrounding crowds. */
  readonly heroSmokeRim = uniform(0);
  readonly heroFillColor = uniform(new Color('#ffe9cf'));
  /** Night route read (preset `roadLift`): moon-pale sheen added to asphalt, independent of the moon's shadow term. */
  readonly roadLift = uniform(0);
  readonly roadLiftColor = uniform(new Color('#86a8c0'));
  /** Centre of the road lift: the camera focus (the survivor on foot, the vehicle when driving). */
  readonly roadFocus = uniform(new Vector3());
  /** Weight of the sun/moon shadow map on light-field pools (hero shadows at night). */
  readonly fieldShadow = uniform(0);
  /** The preset shadow colour at full brightness: the hue light-field pools keep inside hero shadows. */
  readonly shadowHue = uniform(new Color());
  /** Direction towards the shadow-casting light: the sun/moon, or the promoted hero lamp at night. */
  private readonly shadowDirection = new Vector3(0, 1, 0);
  private readonly lightDir = new Vector3();
  private readonly lightRight = new Vector3();
  private readonly lightUp = new Vector3();
  private readonly shadowCenter = new Vector3();
  private readonly worldUp = new Vector3(0, 1, 0);
  private heroTime = -1;
  /** Name of the promoted hero light for diagnostics (null: the sun/moon casts). */
  heroLight: string | null = null;
  readonly paletteMaterials = new Set<PaletteMaterial>();
  weatherMode = 0;
  private weatherFeatures = 0;
  /** Shader features reserved by the active level for weather that may arrive later. */
  reservedWeatherFeatures = 0;
  /** Compile only the surface effects currently needed, including residual wetness/snow. */
  setWeatherMode(features: number): void {
    this.weatherFeatures = features;
    const flags = weatherMaterialFlags;
    const mode = features | flags.field | (this.rim.value > 0 || this.heroFill.value > 0 ? flags.hero : 0);
    if (mode === this.weatherMode) return;
    this.weatherMode = mode;
    for (const material of this.paletteMaterials) material.setWeatherMode(mode);
  }
  constructor(
    private readonly scene: Scene,
    readonly look = new LookUniforms(),
    private readonly renderer?: WebGPURenderer,
    private readonly sharedEnvironment?: Environment,
  ) {
    this.fallbackEnvironment.needsUpdate = true;
    if (renderer) this.environment = sharedEnvironment ?? new Environment(renderer);
    // These values describe the entire view; they are identical for every world draw.
    for (const node of [
      this.direction,
      this.color,
      this.intensity,
      this.worldPaletteEnabled,
      this.shadow,
      this.skyAmbient,
      this.groundAmbient,
      this.fogColor,
      this.fogColorA,
      this.fogCenter,
      this.fogNear,
      this.fogFar,
      this.hero,
      this.rim,
      this.rimColor,
      this.corpseRim,
      this.roadLift,
      this.roadLiftColor,
      this.roadFocus,
      this.heroFill,
      this.heroSurfaceFill,
      this.heroRim,
      this.heroRimEdge,
      this.heroSmokeRim,
      this.heroFillColor,
      this.fieldShadow,
      this.shadowHue,
    ])
      node.setGroup(renderGroup);
    this.bounce = look.nodes.bounce;
    this.coreShadowEdgeHigh = look.nodes.coreLightEdge;
    this.coreShadowEdgeLow = look.nodes.coreShadowEdge;
    this.fogRadialStart = look.nodes.fogRatioA;
    this.fogRadialEnd = look.nodes.fogRatioB;
    this.radialFog = mix(
      this.fogColorA,
      this.fogColor,
      vec2(viewportUV.xy).sub(this.fogCenter).length().smoothstep(this.fogRadialStart, this.fogRadialEnd),
    );
    this.backdropFog = mix(this.radialFog, this.look.nodes.haze, this.look.nodes.hazeAmount.mul(this.backdropHaze));
    this.fogGradient = this.radialFog;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.08;
    this.sun.shadow.radius = 2;
    // LightShadow.filterNode is public at runtime but omitted from @types/three.
    (this.sun.shadow as typeof this.sun.shadow & { filterNode: typeof stableSunShadow }).filterNode = stableSunShadow;
    this.spot.castShadow = true;
    this.spot.shadow.mapSize.set(512, 512);
    this.spot.shadow.bias = -0.0005;
    this.spot.shadow.normalBias = 0.03;
    this.spot.shadow.radius = 2;
    this.spot.visible = false;
    this.scene.add(this.spot, this.spot.target, this.practicalEffects);
    this.scene.add(this.sun, this.sun.target, this.hemisphere);
    this.set('golden');
  }
  /** Keep powered fixtures, their light pools and reflected beams in sync. */
  setStaticLampBrightness(value: number): void {
    this.lamps.brightness = this.field.staticBrightness = value;
  }
  setQuality(tier: QualityTier): void {
    this.quality = tier;
    this.field.setQuality(tier);
    // Never flip castShadow at runtime (see spotShadowOff); the low tier only zeroes the spot shadow.
    this.setShadowSource(this.spotSource);
    const size = qualityBudgets[tier].shadowSize;
    if (this.sun.shadow.mapSize.x === size) return;
    // ShadowNode retains this target and its sampled depth texture. Allocate
    // the resized attachments now, before a beauty pass can bind the old-sized
    // depth texture and the nested shadow pass destroys it in the same submit.
    this.sun.shadow.mapSize.set(size, size);
    if (this.sun.shadow.map) {
      this.sun.shadow.map.setSize(size, size);
      this.renderer?.initRenderTarget(this.sun.shadow.map);
    }
    this.sun.shadow.needsUpdate = true;
  }
  set(preset: TimeOfDay): void {
    // Test probes and Scene Lab steps may still pass a former preset name.
    const name = currentTimeOfDay(preset);
    if (!(name in timeOfDay)) throw new Error(`Unknown time-of-day preset: ${name}`);
    this.promoted = this.shadowLight = null;
    this.promotedStable = false;
    this.shadowFade = 1;
    this.promotedAt = -Infinity;
    this.heroLight = null;
    this.promotionChanges = 0;
    this.heroTime = -1;
    this.spot.visible = !!timeOfDay[name].underground;
    this.sun.visible = !this.spot.visible;
    this.worldPaletteEnabled.value = Number(!!timeOfDay[name].authoredLook);
    this.preset = name;
    // District resources survive handovers. Drop the previous route’s dimmer before the next power upload.
    this.setStaticLampBrightness(1);
    const p = timeOfDay[name];
    this.corpseRim.value = p.corpseRim ?? 0;
    (this.sun.shadow as typeof this.sun.shadow & { filterNode: typeof stableSunShadow }).filterNode =
      p.shadowFilter === 'soft-open-ground' ? softOpenGroundSunShadow : p.shadowFilter === 'active' ? activeSunShadow : stableSunShadow;
    (this.spot.shadow as typeof this.spot.shadow & { filterNode: typeof stableSunShadow }).filterNode =
      p.shadowFilter === 'soft-open-ground' ? softOpenGroundSpotShadow : p.shadowFilter === 'active' ? activeSpotShadow : stableSunShadow;
    this.look.setPreset(p.look ?? {});
    this.rimColor.value.set(p.rimColor ?? moonRimColor);
    this.roadLiftColor.value.set(p.roadColor ?? '#86a8c0');
    if (this.environment) {
      this.environmentNode.value = this.environment.get(name).texture;
      // The exit changes the reflection preset in play. Generate its PMREM behind
      // the loading card, before a synchronous GPU submission can stall the exit frame.
      const prewarm = timeOfDay[name].prewarmEnvironment;
      if (prewarm) this.environment.get(prewarm as TimeOfDay);
    }
    this.heroSurfaceFill.value = p.heroFill ?? 0;
    this.heroRim.value = p.heroRim ?? 0;
    this.heroSmokeRim.value = 0;
    this.field.strength.value = p.practical ?? 0;
    this.rim.value = p.rim ?? 0;
    this.roadLift.value = p.roadLift ?? 0;
    this.heroFill.value = (p.aura ?? 0) * 3.2;
    this.direction.value.setFromSphericalCoords(1, p.polar, p.azimuth);
    this.color.value.set(p.sun);
    this.intensity.value = p.intensity;
    this.shadow.value.set(p.shadow);
    this.sun.color.set(p.sun);
    this.sun.intensity = p.intensity;
    this.fogColorA.value.set(p.sky);
    this.fogColor.value.set(p.fog);
    this.scene.backgroundNode = this.backdropFog;
    this.fogNear.value = p.fogNear;
    this.fogFar.value = p.fogFar;
    if (this.scene.background instanceof Color) this.scene.background.set(p.sky);
    else this.scene.background = new Color(p.sky);
    if (this.scene.fog instanceof Fog) {
      this.scene.fog.color.set(p.fog);
      this.scene.fog.near = p.fogNear;
      this.scene.fog.far = p.fogFar;
    } else this.scene.fog = new Fog(p.fog, p.fogNear, p.fogFar);
    this.undergroundDarkness.value = timeOfDay[name].underground ? 1 : 0;
    this.nightThreat.value = timeOfDay[name].nightThreat ? 1 : 0;
    this.applyLook();
    this.setShadowSource(!!timeOfDay[name].underground);
  }
  /** Keep both night shadow graphs resident. A light-list change retires Three's render
   * objects (and their last-used programs), so compiling both lists at load is insufficient.
   * The inactive light contributes neither illumination nor shadow and does not redraw its map. */
  /**
   * At low quality draws no spot shadow. This used to be `spot.castShadow = false`, but with the spot
   * in the stable light list a quality switch flipped castShadow at runtime: three disposes the light's ShadowNode
   * (shadowMap = null) while cached material graphs still run its updateBefore, so updateShadow threw on
   * `shadowMap.depthTexture` every frame (WebGL2 view blank, WebGPU validation errors). castShadow stays true; the low
   * tier only zeroes the shadow weight and stops refreshing the map, both plain uniforms/flags.
   */
  private spotShadowOff(): boolean {
    return !!timeOfDay[this.preset].underground && this.quality === 'low';
  }
  private spotSource = false;
  private get shadowWeight(): number {
    return this.shadowFade * (this.shadowLight?.drivenHeadlight ? 0.45 : 1);
  }
  private setShadowSource(spot: boolean): void {
    this.spotSource = spot;
    // Crossing: the driven APC's headlight is the promoted shadow spot; when its lights die at the
    // durability floor the list flipped back to the moon and rebuilt ~110 programs (5.4 s frame at the first boarder wave).
    const stable = !!timeOfDay[this.preset].stableShadows || this.promotedStable;
    delete this.scene.userData.shadowVariant;
    const spotOff = this.spotShadowOff();
    this.spot.visible = stable || spot;
    this.sun.visible = stable || !spot;
    this.spot.shadow.intensity = spotOff || !spot ? 0 : this.shadowWeight;
    this.sun.shadow.intensity = spot ? 0 : this.shadowWeight;
    this.spot.shadow.autoUpdate = !spotOff && spot;
    this.sun.shadow.autoUpdate = !spot;
    // Draw each reserved map once at load, including the currently inactive source.
    if (stable) {
      if (!this.sun.shadow.map) this.sun.shadow.needsUpdate = true;
      if (!this.spot.shadow.map) this.spot.shadow.needsUpdate = true;
    }
    this.sun.intensity = spot ? 0 : this.intensity.value;
    if (!spot && stable) this.spot.intensity = 0;
  }
  /** Temporary compile/draw source. Restore immediately, including when the
   * callback returns an asynchronous compilation or throws. */
  withShadowSource<T>(spot: boolean, prepare: () => T): T {
    const source = this.spotSource;
    try {
      this.setShadowSource(spot);
      return prepare();
    } finally {
      this.setShadowSource(source);
    }
  }
  /** The gloom ramp (quantised to 0.5 % so a slow fade does not re-apply the look every frame). */
  setGloom(factor: number): void {
    const next = Math.round(Math.max(0, Math.min(1, factor)) * 200) / 200;
    if (next === this.gloom) return;
    this.gloom = next;
    this.applyLook();
  }
  /** Copy the fog uniforms onto the scene fog (after a level wrote them directly). */
  syncSceneFog(): void {
    if (this.scene.fog instanceof Fog) {
      this.scene.fog.color.copy(this.fogColor.value);
      this.scene.fog.near = this.fogNear.value;
      this.scene.fog.far = this.fogFar.value;
    }
  }
  /** Reapply authored presets plus explicit live overrides; gameplay never reads these values. */
  applyLook(): void {
    const p = timeOfDay[this.preset],
      v = this.look.values;
    this.direction.value.setFromSphericalCoords(
      1,
      this.look.has('sunPolar') || !!timeOfDay[this.preset].authoredLook ? v.sunPolar : p.polar,
      this.look.has('sunAzimuth') || !!timeOfDay[this.preset].authoredLook ? v.sunAzimuth : p.azimuth,
    );
    this.color.value.set(this.look.has('sun') || !!timeOfDay[this.preset].authoredLook ? v.sun : p.sun);
    this.sun.color.copy(this.color.value);
    this.intensity.value =
      (this.look.has('sunIntensity') || !!timeOfDay[this.preset].authoredLook ? v.sunIntensity : p.intensity) * this.gloom;
    this.sun.intensity = this.intensity.value;
    this.shadow.value.set(this.look.has('shadow') || !!timeOfDay[this.preset].authoredLook ? v.shadow : p.shadow);
    const s = this.shadow.value;
    this.shadowHue.value.copy(s).multiplyScalar(1 / Math.max(s.r, s.g, s.b, 1e-3));
    this.skyAmbient.value.set(v.skyAmbient);
    this.groundAmbient.value.set(v.groundAmbient);
    this.hemisphere.intensity = v.hemisphereIntensity;
    this.fogColor.value.set(this.look.has('fog') || !!timeOfDay[this.preset].authoredLook ? v.fog : p.fog);
    this.fogA.value.set(
      this.look.has('fog') && !this.look.has('fogA')
        ? v.fog
        : this.look.has('sky') && !this.look.has('fogA')
          ? v.sky
          : this.look.has('fogA') || !!timeOfDay[this.preset].authoredLook
            ? v.fogA
            : p.sky,
    );
    this.fogB.value.set(
      this.look.has('fog') && !this.look.has('fogB')
        ? v.fog
        : this.look.has('fogB') || !!timeOfDay[this.preset].authoredLook
          ? v.fogB
          : p.fog,
    );
    this.scene.background = new Color(this.look.has('sky') || !!timeOfDay[this.preset].authoredLook ? v.sky : p.sky);
    this.fogCenter.value.set(v.fogCenterX, v.fogCenterY);
    this.scene.backgroundNode = this.backdropFog;
    if (this.scene.fog instanceof Fog) this.scene.fog.color.copy(this.fogColor.value);
    this.sun.shadow.bias = v.shadowBias;
    this.sun.shadow.normalBias = v.shadowNormalBias;
    this.sun.shadow.radius = v.shadowRadius;
    this.sun.shadow.needsUpdate = this.sun.shadow.autoUpdate || !this.sun.shadow.map;
    this.practicalEffects.beamStrength.value = v.beamStrength;
    this.setWeatherMode(this.weatherFeatures);
  }
  update(view: View): void {
    // Broaden the coloured rim as the courier occupies fewer screen pixels; keep its energy bounded.
    const distance = view.radius / cameraFraming.radiusM;
    this.heroRimEdge.value = Math.min(0.9, 0.72 * Math.sqrt(distance));
    this.heroRim.value = timeOfDay[this.preset].heroRim ?? 0;
    this.roadFocus.value.copy(view.focus);
    // Portrait framing pulls the camera back to retain the playable circle.
    // Fog must follow that offset so it still starts beyond the nearby action.
    const preset = timeOfDay[this.preset],
      p = {
        fogNear: this.look.has('fogNear') || !!timeOfDay[this.preset].authoredLook ? this.look.values.fogNear : preset.fogNear,
        fogFar: this.look.has('fogFar') || !!timeOfDay[this.preset].authoredLook ? this.look.values.fogFar : preset.fogFar,
      };
    // Use the follow framing radius: authored cinematic positions must retain distance fog.
    const fogOffset = Math.max(0, view.radius * view.driveScale - 19);
    this.fogNear.value = p.fogNear + fogOffset;
    this.fogFar.value = p.fogFar + fogOffset;
    const lens = view.radius * view.driveScale,
      haze = this.look.values;
    this.hazeNear.value = lens * haze.hazeStart;
    this.hazeFar.value = lens * haze.hazeEnd;
    if (this.panorama) {
      const distance = view.camera.position.distanceTo(view.cameraTarget);
      this.fogNear.value = Math.max(this.fogNear.value, distance * 1.6);
      this.fogFar.value = Math.max(this.fogFar.value, distance * 3);
      this.hazeNear.value = Math.max(this.hazeNear.value, distance * 1.6);
      this.hazeFar.value = Math.max(this.hazeFar.value, distance * 3);
    }
    if (this.scene.fog instanceof Fog) {
      this.scene.fog.near = this.fogNear.value;
      this.scene.fog.far = this.fogFar.value;
    }
    // Bound the view's ground-plane corners, then enclose that area in the light's orthographic frustum.
    let visibleRadius = 0;
    for (const x of [-1, 1])
      for (const y of [-1, 1]) {
        this.corner.set(x, y, 0.5).unproject(view.camera).sub(view.camera.position).normalize();
        this.ray.set(view.camera.position, this.corner);
        if (this.ray.intersectPlane(this.ground, this.corner)) visibleRadius = Math.max(visibleRadius, this.corner.distanceTo(view.focus));
      }
    // Upper corners of a level picture meet no ground, or meet it at the horizon: a fixed stretch of street instead.
    if (view.heroLevel) visibleRadius = view.streetLevel && view.look ? 15 : heroShadowRadius;
    // Quarter-metre radius steps keep the texel size fixed while the view only translates.
    const radius = Math.ceil(Math.max(8, visibleRadius) * 1.1 * 4) / 4;
    // Stable shadows while scrolling: move the shadow frustum in whole texels of its own light-space grid,
    // otherwise every static shadow edge resamples (swims/flickers) as the follow camera glides.
    const direction = this.lightDir.copy(this.direction.value).normalize();
    const right = this.lightRight.crossVectors(this.worldUp, direction);
    if (right.lengthSq() < 1e-8) right.set(1, 0, 0);
    right.normalize();
    const up = this.lightUp.crossVectors(direction, right);
    const texel = (2 * radius) / this.sun.shadow.mapSize.x,
      a = view.focus.dot(right),
      b = view.focus.dot(up);
    const center = this.shadowCenter
      .copy(view.focus)
      .addScaledVector(right, Math.round(a / texel) * texel - a)
      .addScaledVector(up, Math.round(b / texel) * texel - b);
    this.sun.target.position.copy(center);
    this.sun.position
      .copy(direction)
      .multiplyScalar(radius * 2)
      .add(center);
    const camera = this.sun.shadow.camera;
    camera.left = camera.bottom = -radius;
    camera.right = camera.top = radius;
    camera.near = 0.1;
    camera.far = radius * 4;
    camera.updateProjectionMatrix();
  }
  /** One refreshed shadow map. Another lamp takes it over in the dark: its shadows need a second to go and the
   * new ones a second to come, so nothing in the picture changes from one moment to the next. */
  setHeroLight(light: import('./LightField').FieldLight | null, focus: { x: number; y: number; z: number }, time: number): void {
    const first = this.heroTime < 0,
      night = this.field.strength.value >= 0.5;
    if (!night) light = null;
    const current = this.promoted && this.field.latest(this.promoted);
    const elapsed = Math.max(0, time - this.heroTime);
    // A retry sets the clock back.
    this.promotedAt = Math.min(this.promotedAt, time);
    const same = (a: typeof light, b: typeof light) => a === b || (!!a?.id && a.id === b?.id);
    // A clear advantage avoids ties churning the source, but a stronger practical
    // can replace the current lamp before the player leaves its pool.
    const strength = current ? this.field.heroStrength(current, focus.x, focus.z) : 0;
    const retain = current?.on && light && strength > 0.02 && strength >= this.field.heroStrength(light, focus.x, focus.z) * 0.6;
    // Whoever no longer lights her loses its shadows at once, even while the next one has to wait.
    let leaving = !!current && !current.on;
    if (!same(light, current) && (retain || time - this.promotedAt < promotionRestS)) {
      leaving ||= !!current && !retain && strength <= 0.02;
      light = current;
    }
    if (!same(light, current)) {
      this.promotedAt = time;
      this.promotionChanges++;
    }
    this.promoted = light;
    let step = elapsed / shadowFadeS;
    if (first) this.shadowFade = 1;
    else if (!same(light, this.shadowLight)) {
      const left = this.shadowFade - step;
      this.shadowFade = Math.max(0, left);
      step = Math.max(0, -left);
    }
    if (first || this.shadowFade === 0 || same(light, this.shadowLight)) {
      this.shadowLight = light;
      if (!first) this.shadowFade = Math.max(0, Math.min(1, this.shadowFade + (leaving ? -step : step)));
    }
    this.heroLight = light?.id ?? (light ? 'fire' : null);
    this.heroTime = time;
    const source = this.shadowLight;
    this.fieldShadow.value = Number(!!source && night);
    const soft = Number(!!light && night),
      softness = this.field.visibilitySoftness.value;
    this.field.visibilitySoftness.value = first ? soft : softness + Math.max(-elapsed, Math.min(elapsed, soft - softness));
    if (source) {
      // A single promoted bulb represents both beams. Exclude bumper-range
      // occluders that otherwise project across the entire windscreen, and
      // retain the other beam's fill behind more distant obstacles.
      const camera = this.spot.shadow.camera;
      const near = source.drivenHeadlight ? 2.4 : 0.5;
      if (camera.near !== near) {
        camera.near = near;
        camera.updateProjectionMatrix();
      }
      this.spot.position.set(source.x, source.y ?? 3, source.z);
      // Authored spots (headlamps/headlights/work lights) retain their forward
      // aim. Point lamps use the focus to fit the one perspective shadow map.
      const aimed = Math.hypot(source.aimX, source.aimZ) > 0.01;
      // A low fire aimed across the road projects the shadow texels at
      // grazing incidence. Fit its circular pool from directly overhead.
      if (source.groundY !== undefined) this.spot.target.position.set(source.x, source.groundY, source.z);
      else this.spot.target.position.set(aimed ? source.x + source.aimX : focus.x, focus.y, aimed ? source.z + source.aimZ : focus.z);
      const reach = this.spot.position.distanceTo(this.spot.target.position);
      this.spot.distance = Math.max(10, reach + source.radius * source.stretch * 2);
      this.spot.angle = Math.min(1.45, Math.atan2(source.radius * source.stretch, Math.max(1, reach)));
      this.shadowDirection.set(source.x - focus.x, Math.max(0.5, (source.y ?? 3) - focus.y), source.z - focus.z).normalize();
    } else this.shadowDirection.copy(this.direction.value);
    this.spot.intensity = source ? 0.001 : 0;
    if (source) this.promotedStable = true;
    this.setShadowSource(!!timeOfDay[this.preset].underground || !!source);
    this.practicalEffects.update(
      this.lamps.state,
      this.field.strength.value,
      focus,
      this.quality === 'low',
      timeOfDay[this.preset].lampInsects,
      time,
      this.field.staticBrightness,
    );
  }
  /** E27 keeps the survivor's capsule and rim readable inside an active smoke cloud. */
  setPlayerSmoke(covered: boolean): void {
    const p = timeOfDay[this.preset];
    this.heroFill.value = (p.aura ?? 0) * 3.2 + (covered ? 1 : 0);
    const isolated = (p.heroFill ?? 0) > 0;
    this.rim.value = (p.rim ?? 0) + (!isolated && covered ? 0.2 : 0);
    this.heroSmokeRim.value = isolated && covered ? 0.2 : 0;
    this.setWeatherMode(this.weatherFeatures);
  }
  /** Includes live fog ranges so viewport changes can be checked without shader inspection. */
  getState() {
    const p = timeOfDay[this.preset];
    return {
      promotionBlend: this.promoted === this.shadowLight ? (1 + this.shadowFade) / 2 : (1 - this.shadowFade) / 2,
      heroLight: this.heroLight,
      lamps: this.lamps.snapshot(),
      heroLights: Number(this.spot.visible && this.spot.shadow.intensity > 0),
      heroShadowMaps: Number(this.spot.visible && this.spot.castShadow && this.spot.shadow.autoUpdate),
      promotionChanges: this.promotionChanges,
      stableLights: !!timeOfDay[this.preset].stableShadows || this.promotedStable,
      practicalEffects: this.practicalEffects.snapshot(),
      shadowSize: this.sun.shadow.mapSize.x,
      preset: this.preset,
      sunDirection: this.direction.value.toArray(),
      sunColor: `#${this.color.value.getHexString()}`,
      sky: this.look.has('sky') || !!timeOfDay[this.preset].authoredLook ? this.look.values.sky : p.sky,
      fog: `#${this.fogColor.value.getHexString()}`,
      fogNear: this.fogNear.value,
      fogFar: this.fogFar.value,
      intensity: this.intensity.value,
      shadowColor: this.shadow.value.getHexString(),
      coreShadowEdges: [this.coreShadowEdgeHigh.value, this.coreShadowEdgeLow.value],
      shadowRadius: this.sun.shadow.radius,
      normalBias: this.sun.shadow.normalBias,
      shadowArea: this.sun.shadow.camera.right,
      fogColors: [`#${this.fogA.value.getHexString()}`, `#${this.fogB.value.getHexString()}`],
      rim: this.rim.value,
      fieldShadow: this.fieldShadow.value,
      shadowDirection: this.shadowDirection.toArray(),
      lightField: this.field.snapshot(),
    };
  }
  dispose(): void {
    this.scene.remove(this.sun, this.sun.target, this.hemisphere);
    this.sun.dispose();
    if (!this.sharedEnvironment) this.environment?.dispose();
    this.projectedLeaves?.dispose();
    this.fallbackEnvironment.dispose();
    this.field.dispose();
    this.lamps.dispose();
    this.practicalEffects.dispose();
    this.scene.remove(this.spot, this.spot.target, this.practicalEffects);
    this.spot.dispose();
    this.scene.backgroundNode = null;
  }
}
