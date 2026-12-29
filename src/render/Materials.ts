import { enamelRelief } from './district/wallFinish';
import { weatherSurface } from './WeatherView';
// Adapted from Bruno Simon folio-2025 Materials.js (MIT).
import {
  DataTexture,
  DoubleSide,
  FrontSide,
  NearestFilter,
  SRGBColorSpace,
  RGBAFormat,
  UnsignedByteType,
  Color,
  type Node,
  type Side,
  type Texture,
  type WebGPURenderer,
} from 'three/webgpu';
import {
  attribute,
  color,
  float,
  mix,
  positionGeometry,
  positionLocal,
  sin,
  uniform,
  vec2,
  vec3,
  texture,
  luminance,
  varying,
} from 'three/tsl';
import { palette, paletteTokens, type PaletteToken } from '../data/palette';
import { lawn, paving } from './district/surfacePaint';
import { surfaceDetail } from './SurfaceDetail';
import { worldPalette, worldPaletteKeys } from '../data/worldLook';
import { timeOfDay } from '../data/timeOfDay';
import { PaletteMaterial, type ShadingMasks } from './PaletteMaterial';
import { crowdTextureLayout } from './characters/crowdTexture';
import type { Lighting } from './Lighting';

/** Shared palette texture/material cache. Occluders request owned copies so fading cannot affect other props. */
export class Materials {
  /** Shared render clock (Lighting.clock): the district view advances it once per frame. */
  readonly wind;
  readonly wallMap?: Texture;
  readonly texture: DataTexture;
  private readonly cache = new Map<string, PaletteMaterial>();
  private readonly textureReleases = new Map<string, () => void>();
  private readonly nearestCache = new Map<string, number>();
  private readonly swatches = paletteTokens.map(token => new Color(palette[token]));
  private readonly owned: PaletteMaterial[] = [];
  constructor(
    private readonly lighting: Lighting,
    readonly renderer?: WebGPURenderer,
    readonly tiledWalls?: readonly string[],
  ) {
    if (tiledWalls?.length) this.wallMap = enamelRelief();
    this.wind = lighting.clock;
    const data = new Uint8Array(paletteTokens.length * 8);
    const sheets: Partial<Record<PaletteToken, string>>[] = [{}, worldPalette];
    for (const [sheet, overrides] of sheets.entries())
      paletteTokens.forEach((token, i) => {
        const hex = Number.parseInt((overrides[token] ?? palette[token]).slice(1), 16);
        data.set([hex >> 16, (hex >> 8) & 255, hex & 255, 255], (i + sheet * paletteTokens.length) * 4);
      });
    this.texture = new DataTexture(data, paletteTokens.length * 2, 1, RGBAFormat, UnsignedByteType);
    // Every palette lookup supplies explicit coordinates into this fixed sheet.
    this.texture.matrixAutoUpdate = false;
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.minFilter = this.texture.magFilter = NearestFilter;
    this.texture.needsUpdate = true;
  }
  get lamps() {
    return this.lighting.lamps;
  }
  get headlampOn() {
    return this.lighting.headlampOn;
  }
  /** E25 light field, for small self-lit emitters that glint where pools reach them (road studs). */
  get field() {
    return this.lighting.field;
  }
  get look() {
    return this.lighting.look;
  }
  applyLook(): void {
    const data = this.texture.image.data as Uint8Array;
    let changed = false;
    for (const sheet of [0, 1])
      paletteTokens.forEach((token, i) => {
        const key = worldPaletteKeys[token as keyof typeof worldPaletteKeys];
        const value =
          timeOfDay[this.lighting.preset].liveGrass && token === 'grass'
            ? this.look.values.grass
            : sheet && key && (this.look.has(key) || this.look.palette[token] === palette[token])
              ? this.look.values[key]
              : this.look.palette[token];
        const hex = Number.parseInt(value.slice(1), 16),
          rgb = [hex >> 16, (hex >> 8) & 255, hex & 255];
        rgb.forEach((value, channel) => {
          const offset = (i + sheet * paletteTokens.length) * 4 + channel;
          if (data[offset] !== value) {
            data[offset] = value;
            changed = true;
          }
        });
      });
    if (changed) this.texture.needsUpdate = true;
  }
  /** All world batches sample the second half of this single sheet; figures retain identity colors. */
  sample(index: Node<'float'>): Node<'vec3'> {
    const offset = index.lessThan(0).select(paletteTokens.length, this.lighting.worldPaletteEnabled.mul(paletteTokens.length));
    return texture(
      this.texture,
      vec2(
        index
          .add(offset)
          .add(0.5)
          .div(paletteTokens.length * 2),
        0.5,
      ),
    ).rgb;
  }
  /** District-owned road material with a local wear mask for deposited ash. */
  sweptAsphalt(ashSweep: Node<'float'>): PaletteMaterial {
    const base = surfaceDetail('asphalt', color(palette.asphalt).rgb, this.look.nodes);
    return this.shaded(paving(base, true), undefined, { road: float(1), ashSweep });
  }
  world(
    token: PaletteToken,
    emissive = 0,
    vertexColors = false,
    side: Side = FrontSide,
    surfaceClass = 0,
    transparent = false,
    opacity = 1,
    depthWrite = true,
  ): PaletteMaterial {
    const key = `world:${token}:${emissive}:${vertexColors}:${side}:${surfaceClass}:${transparent}:${opacity}:${depthWrite}`;
    let material = this.cache.get(key);
    if (!material) {
      const swatch = this.sample(uniform(paletteTokens.indexOf(token)));
      const original = vertexColors ? swatch.mul(attribute('color', 'vec3')) : surfaceDetail(token, swatch, this.look.nodes);
      const base =
        token === 'grass'
          ? lawn(original)
          : !vertexColors && (token === 'asphalt' || token === 'sidewalk')
            ? paving(token === 'asphalt' ? original : this.look.nodes.sidewalk.rgb, token === 'asphalt')
            : original;
      const wallMap = token === 'sidewalk' && side === DoubleSide ? this.wallMap : undefined;
      material = new PaletteMaterial(token, this.texture, this.lighting, 0, undefined, false, {
        base: wallMap ? swatch : base,
        wallMap,
        surface: surfaceClass ? uniform(surfaceClass) : undefined,
        glow: emissive ? base.div(luminance(base).max(0.001)).mul(emissive) : undefined,
      });
      material.color.set(palette[token]);
      material.vertexColors = vertexColors;
      material.side = side;
      material.transparent = transparent;
      material.opacity = opacity;
      material.fade.value = opacity;
      material.depthWrite = depthWrite;
      material.forceSinglePass = transparent;
      material.name = `${emissive ? 'emi' : 'pal'}_${token}`;
      material.userData.emissiveStrength = emissive;
      material.userData.surfaceClass = surfaceClass;
      this.cache.set(key, material);
    }
    return material;
  }
  /** Imported palette identity remains available to batching and figure bake consumers. */
  asset(
    token: PaletteToken,
    emissive = 0,
    vertexColors = false,
    side: Side = FrontSide,
    surfaceClass = 0,
    transparent = false,
    opacity = 1,
    depthWrite = true,
  ): PaletteMaterial {
    const key = `asset:${token}:${emissive}:${vertexColors}:${side}:${surfaceClass}:${transparent}:${opacity}:${depthWrite}`;
    let material = this.cache.get(key);
    if (!material) {
      const base = texture(this.texture, vec2((paletteTokens.indexOf(token) + 0.5) / (paletteTokens.length * 2), 0.5)).rgb.mul(
        vertexColors ? attribute('color', 'vec3') : 1,
      );
      material = new PaletteMaterial(token, this.texture, this.lighting, 0, undefined, false, {
        base,
        surface: surfaceClass ? uniform(surfaceClass) : undefined,
        glow: emissive ? base.div(luminance(base).max(0.001)).mul(emissive) : undefined,
      });
      material.color.set(palette[token]);
      material.vertexColors = vertexColors;
      material.side = side;
      material.transparent = transparent;
      material.opacity = opacity;
      material.fade.value = opacity;
      material.depthWrite = depthWrite;
      material.forceSinglePass = transparent;
      material.name = `${emissive ? 'emi' : 'pal'}_${token}`;
      material.userData.emissiveStrength = emissive;
      material.userData.surfaceClass = surfaceClass;
      this.cache.set(key, material);
    }
    return material;
  }
  nearest(color: Color): number {
    const key = [color.r, color.g, color.b].map(value => Math.round(value * 4096)).join(':');
    const cached = this.nearestCache.get(key);
    if (cached !== undefined) return cached;
    let nearest = 0,
      distance = Infinity;
    this.swatches.forEach((swatch, i) => {
      const d = (swatch.r - color.r) ** 2 + (swatch.g - color.g) ** 2 + (swatch.b - color.b) ** 2;
      if (d < distance) {
        distance = d;
        nearest = i;
      }
    });
    this.nearestCache.set(key, nearest);
    return nearest;
  }
  get(token: PaletteToken, emissive = 0): PaletteMaterial {
    const key = `${token}:${emissive}`;
    let material = this.cache.get(key);
    if (!material) {
      material = new PaletteMaterial(token, this.texture, this.lighting, emissive);
      this.cache.set(key, material);
    }
    return material;
  }
  /** Imported hero detail swatches retain their authored colors with the same stylized shading (`surfaceClass`: 2 metal, 1 gloss, 0 matte). */
  fromColor(name: string, color: Color, emissive = 0, world = false, surfaceClass = 0): PaletteMaterial {
    const key = `swatch:${name}:${color.getHexString()}:${emissive}:${world}:${surfaceClass}`;
    let material = this.cache.get(key);
    if (!material) {
      material = new PaletteMaterial(
        'picketWhite',
        this.texture,
        this.lighting,
        emissive,
        world ? undefined : color.clone(),
        false,
        world
          ? { base: this.sample(uniform(this.nearest(color))) }
          : surfaceClass
            ? // The authored glTF metalness/roughness as the shared environment-reflection + highlight class (2 metal, 1 gloss).
              { base: uniform(color.clone()).rgb, surface: uniform(surfaceClass) }
            : undefined,
      );
      material.color.copy(color);
      material.name = name;
      material.userData.emissiveStrength = emissive;
      this.cache.set(key, material);
    }
    return material;
  }
  /** Textured-figure route (3D pipeline): an opaque glTF base-colour map through the full game graph (shadow, bounce,
   * fill/rim, fog, weather, blood feedback). ONE route for every textured lane (skinned courier, textured crowds/props):
   * one material per map+tint+side (custom surfaces also keyed by name), ref-counted per map. Callers either pair each fromTexture with releaseTexture, or
   * (registry-owned atlases) rely on the map's dispose event; the last release drops the materials (the map stays with its asset). */
  private readonly textureOwners = new Map<string, number>();
  private readonly textureKeys = new Map<string, Set<string>>();
  private readonly figureGraphs = new Map<string, PaletteMaterial>();
  fromTexture(
    name: string,
    map: Texture,
    tint: Color = new Color(0xffffff),
    side: Side = FrontSide,
    surface?: () => Node<'vec3'>,
    /** Figures with one `graph` name share the shader graph of the first: `surface` must then read its texture per draw
     * (crowdTextureForDraw), and the material's own uniforms are those of the first. */
    graph?: string,
  ): PaletteMaterial {
    const key = `${surface ? name : ''}texture:${map.uuid}:${tint.getHexString()}:${side}`;
    let material = this.cache.get(key);
    if (!material) {
      const layout = graph && `${graph}:${side}:${tint.getHexString()}:${crowdTextureLayout(map)}`,
        first = layout ? this.figureGraphs.get(layout) : undefined;
      material = first?.frozenCopy() ?? this.shaded((surface?.() ?? texture(map).rgb).mul(uniform(tint.clone())));
      if (layout && !first) this.figureGraphs.set(layout, material);
      material.name = name;
      material.color.copy(tint);
      material.side = side;
      material.map = map;
      material.userData.sharedPalette = true;
      material.userData.textureKey = key;
      this.cache.set(key, material);
      let keys = this.textureKeys.get(map.uuid);
      if (!keys) {
        keys = new Set();
        this.textureKeys.set(map.uuid, keys);
        const release = () => {
          map.removeEventListener('dispose', release);
          this.textureReleases.delete(map.uuid);
          this.dropTexture(map);
        };
        map.addEventListener('dispose', release);
        this.textureReleases.set(map.uuid, release);
      }
      keys.add(key);
    }
    this.textureOwners.set(map.uuid, (this.textureOwners.get(map.uuid) ?? 0) + 1);
    return material;
  }
  releaseTexture(map: Texture): void {
    const owners = (this.textureOwners.get(map.uuid) ?? 0) - 1;
    if (owners > 0) {
      this.textureOwners.set(map.uuid, owners);
      return;
    }
    this.dropTexture(map);
  }
  private dropTexture(map: Texture): void {
    this.textureOwners.delete(map.uuid);
    for (const key of this.textureKeys.get(map.uuid) ?? []) {
      const material = this.cache.get(key);
      for (const [layout, first] of this.figureGraphs) if (first === material) this.figureGraphs.delete(layout);
      material?.dispose();
      this.cache.delete(key);
    }
    this.textureKeys.delete(map.uuid);
  }
  /** Live textured-figure maps (diagnostics/tests). */
  get texturedMaterials(): number {
    return this.textureKeys.size;
  }
  /** Rigid character parts share their authored vertex swatches and blood mask. */
  fromVertexColors(name: string, wall = false): PaletteMaterial {
    const key = `vertices:${name}:${wall}`;
    let material = this.cache.get(key);
    if (!material) {
      material = wall && this.wallMap
        ? this.shaded(attribute('color', 'vec3'), undefined, { wallMap: this.wallMap })
        : new PaletteMaterial('picketWhite', this.texture, this.lighting, 0, undefined, true);
      material.name = name;
      this.cache.set(key, material);
    }
    return material;
  }
  /** Owned GPU crowd/prop graph: same light as heroes, with caller-authored swatches/eyes. */
  shaded(base: Node<'vec3'>, glow?: Node<'vec3'>, masks?: ShadingMasks): PaletteMaterial {
    return new PaletteMaterial('picketWhite', this.texture, this.lighting, 0, undefined, false, { base, glow, ...masks });
  }
  /** One shared material for every tree/hedge LOD; bottom vertices remain rooted. */
  foliage(world = false): PaletteMaterial {
    const key = `wind-foliage:${world}`;
    let material = this.cache.get(key);
    if (!material) {
      const ramp = positionGeometry.y.smoothstep(0.25, 1.7);
      const tint = mix(
        this.look.nodes.foliageDark.rgb.div(color('#4a7533').rgb),
        this.look.nodes.foliageLight.rgb.div(color('#98b94f').rgb),
        ramp,
      ).mul(this.look.nodes.foliage.rgb.div(color('#789c4c').rgb));
      material = this.shaded(
        world ? varying(this.sample(attribute('_palette', 'float')), 'worldPaletteColor') : attribute('color', 'vec3').mul(tint),
      );
      const weight = positionGeometry.y.smoothstep(0.25, 1.7).mul(0.055).mul(this.look.nodes.windStrength).mul(weatherSurface.windStrength);
      const gust = sin(positionLocal.x.mul(0.7).add(positionLocal.z.mul(0.4)).add(this.wind.mul(1.2)));
      material.positionNode = positionLocal.add(vec3(gust.mul(weight), 0, gust.mul(weight).mul(0.6)));
      material.name = 'pal_wind-foliage';
      this.cache.set(key, material);
    }
    return material;
  }
  uniqueWorld(token: PaletteToken, vertexColors = false): PaletteMaterial {
    const base = this.sample(uniform(paletteTokens.indexOf(token))).mul(vertexColors ? attribute('color', 'vec3') : 1);
    const material = new PaletteMaterial(token, this.texture, this.lighting, 0, undefined, false, { base });
    material.color.set(palette[token]);
    this.owned.push(material);
    return material;
  }
  unique(token: PaletteToken, emissive = 0, transparent = false): PaletteMaterial {
    const material = new PaletteMaterial(token, this.texture, this.lighting, emissive);
    material.transparent = transparent;
    this.owned.push(material);
    return material;
  }
  dispose(): void {
    for (const release of this.textureReleases.values()) release();
    for (const material of this.cache.values()) material.dispose();
    for (const material of this.owned) material.dispose();
    this.cache.clear();
    this.nearestCache.clear();
    this.owned.length = 0;
    this.wallMap?.dispose();
    this.texture.dispose();
  }
}
