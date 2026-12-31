import { medicalPaint } from './medicalPaint';
import { prepareVertexSkin } from './figure';
import { groundDepth, groundLayers } from '../GroundLayers';
// Adapted from Bruno Simon's ResourcesLoader (MIT): loaders + promise cache.
import {
  Box3,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  type Object3D,
  type WebGPURenderer,
} from 'three/webgpu';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import manifest from '../../assets/manifest.json' with { type: 'json' };
import { atLeast, variantPath, type AssetDef, type AssetQuality } from '../../assets/types';
import { placeholder } from './placeholders';
import type { Materials } from '../Materials';
import { AssetMaterials } from './materials';
import { acquireFigureAlbedo, figureAlbedoMemory, releaseFigureAlbedo } from './figureAlbedo';
import { loadGltf } from './loadGate';
import { applyVehicleDecay, vehicleDecayFallback } from './vehicleDecay';
import { assetView } from '../../assets/viewTraits';

export type PlaceholderLog = { type: 'asset.placeholder'; id: string; reason: string };
type Loader = (url: string) => Promise<Object3D>;

/** Match the validator's visible rest geometry. Belts and packs contribute
 * to character bounds. Dormant pose meshes can extend far beyond them. */
function costumeBounds(root: Object3D) {
  const box = new Box3();
  const part = new Box3();
  root.updateWorldMatrix(true, true);
  root.traverseVisible(node => {
    if (!(node instanceof Mesh)) return;
    if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
    box.union(part.copy(node.geometry.boundingBox).applyMatrix4(node.matrixWorld));
  });
  return box;
}

/** Free the embedded figure atlas of a prototype whose batches draw a fitted albedo (`albedoFigures`). The material
 * keeps its colour; `assetTextureMode` stays set so the crowd still treats the figure as textured. */
function dropFigureAtlas(root: Object3D): void {
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      const m = material as import('three').MeshStandardMaterial;
      if (!m.map) continue;
      (m.map.image as { close?: () => void } | undefined)?.close?.();
      m.map.dispose();
      m.map = null;
    }
  });
}

/** Every registry that is not disposed: diagnostics sum their figure atlases (`figureTextureMemory`). */
const liveRegistries = new Set<AssetRegistry>();
/** Decoded figure-texture allocation (QA, `Game.perf().figureTextures`): each registry's own texture-mode atlases plus
 * the shared fitted-figure albedos, which count once however many registries hold them. */
export function figureTextureMemory(): {
  registries: number;
  count: number;
  decodedBytes: number;
  shared: { count: number; decodedBytes: number };
} {
  const shared = figureAlbedoMemory();
  let count = shared.count,
    decodedBytes = shared.decodedBytes;
  for (const registry of liveRegistries) {
    const m = registry.textureMemory();
    count += m.count;
    decodedBytes += m.decodedBytes;
  }
  return { registries: liveRegistries.size, count, decodedBytes, shared };
}

export class AssetRegistry {
  private readonly definitions: Map<string, AssetDef>;
  private readonly cache = new Map<string, Promise<Object3D>>();
  private readonly materials: AssetMaterials;
  private readonly skinMaps = new Map<string, Promise<import('three').Texture>>();
  private readonly figureTextures = new Set<import('three').Texture>();
  private textureTier: 'high' | 'low' = 'high';
  private readonly atlasReady = new WeakMap<import('three').Texture, Promise<void>>();
  private readonly decalTextures = new Set<import('three').Texture>();
  private readonly ktx?: KTX2Loader;
  private readonly load: Loader;
  private readonly textureSize: 512 | 1024;
  /** Crowd/civilian batch registries: a figure LOD that draws a fitted skin albedo never keeps its old embedded atlas. */
  private readonly albedoFigures: boolean;
  constructor(
    private readonly log: (event: PlaceholderLog) => void,
    options: {
      manifest?: AssetDef[];
      load?: Loader;
      renderer?: WebGPURenderer;
      materials?: Materials;
      textureSize?: 512 | 1024;
      /** Drop the embedded atlas of rig models whose skin LOD has a `skinAlbedo` (batches draw the albedo instead). */
      albedoFigures?: boolean;
    } = {},
  ) {
    liveRegistries.add(this);
    this.materials = new AssetMaterials(options.materials);
    this.textureSize = options.textureSize ?? 1024;
    this.albedoFigures = !!options.albedoFigures;
    this.textureTier = this.textureSize === 512 ? 'low' : 'high';
    this.definitions = new Map((options.manifest ?? (manifest as AssetDef[])).map(a => [a.id, a]));
    const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const renderer = options.renderer ?? options.materials?.renderer;
    if (renderer) {
      this.ktx = new KTX2Loader().setTranscoderPath('/assets/basis/').detectSupport(renderer);
      gltf.setKTX2Loader(this.ktx);
    }
    this.load =
      options.load ??
      (async url => {
        const parsed = await loadGltf(gltf, url);
        // GLTFLoader sanitizes ':' and '.' for animation binding; restore contract IDs.
        parsed.scene.traverse(node => {
          const index = parsed.parser.associations.get(node)?.nodes;
          if (index !== undefined) node.name = parsed.parser.json.nodes[index].name ?? node.name;
        });
        parsed.scene.animations = parsed.animations;
        return parsed.scene;
      });
  }
  has(id: string): boolean {
    return this.definitions.has(id);
  }
  definition(id: string): AssetDef {
    const def = this.definitions.get(id);
    if (!def) throw new Error(`Unknown asset ID ${id}`);
    return def;
  }
  async loadSkin(name: string, lod: AssetQuality): Promise<Group> {
    const root = await this.loadAsset('skin.' + name, lod);
    if (!(root instanceof Group) || root.userData.placeholder) throw Error('Missing vertex skin ' + name);
    return root;
  }
  async loadAsset(id: string, quality: AssetQuality = 'high', decay?: string): Promise<Object3D> {
    const def = this.definition(id);
    id = def.id;
    // Abilities and UI entries deliberately have no geometry or placeholder.
    if (def.nonModel) {
      const root = new Group();
      root.name = id;
      root.userData.assetId = id;
      return root;
    }
    const requested = quality === 'high' ? 'lod0' : quality === 'low' ? 'lod1' : quality;
    const lod = requested !== 'lod0' && !def.lods?.[requested] ? 'lod0' : requested;
    if (decay && !def.decayVariants.includes(decay) && !vehicleDecayFallback(def, decay))
      throw new Error(`Unknown decay variant ${id}:${decay}`);
    const key = `${id}:${quality === 'low' && def.lowGlb ? 'low' : lod}:${decay ?? ''}`;
    let pending = this.cache.get(key);
    if (!pending) {
      pending = this.prototype(def, lod, decay, quality === 'low' ? def.lowGlb : undefined);
      this.cache.set(key, pending);
    }
    const prototype = await pending;
    if (def.vertexSkin && !prototype.userData.placeholder) return prepareVertexSkin(cloneSkeleton(prototype) as Group);
    return def.crowdSkin ? cloneSkeleton(prototype) : prototype.clone(true);
  }
  /** The character rig batches, remaps and disposes its own attachments.
   * Keep the manifest, node checks and LOD fallback but never mutate a shared prototype. */
  async loadRigPart(id: string, low: boolean): Promise<Group> {
    const def = this.definition(id);
    const root = await this.prototype(def, low && def.lods?.lod1 ? 'lod1' : 'lod0', undefined, undefined, 'rig');
    if (!(root instanceof Group) || root.userData.placeholder) throw Error('Missing rig part ' + id);
    return root;
  }
  private async prototype(
    def: AssetDef,
    lod: 'lod0' | 'lod1' | 'lod2',
    decay?: string,
    lowGlb?: string,
    owner: 'registry' | 'rig' = 'registry',
  ): Promise<Object3D> {
    const finer = () => {
      const next = lod === 'lod2' ? 'lod1' : 'lod0';
      return owner === 'rig' ? this.prototype(def, next, decay, undefined, owner) : this.loadAsset(def.id, next, decay);
    };
    const fallback = (reason: string): Group => {
      this.log({ type: 'asset.placeholder', id: def.id, reason });
      console.warn(`[assets] ${def.id}${decay ? ':' + decay : ''} fell back to a PLACEHOLDER BOX (${reason}). Never ship this.`);
      return placeholder(def);
    };
    if (!atLeast(def.status, 'integrated')) return fallback(`status ${def.status}`);
    if (def.decalTexture) return this.decalPrototype(def, def.decalTexture, fallback);
    const highPath = lowGlb ?? (lod === 'lod0' ? def.glb : (def.lods?.[lod] ?? def.glb));
    // Keep the L8 gorilla's charcoal coat stable across quality tiers. Its
    // reduced atlas variant shifts the nighttime body toward pale grey; the
    // shared high atlas is small enough for this single hero species and uses
    // the exact same geometry and draw path.
    const path =
      def.textureMode && !def.textureAtlasLow && this.textureSize === 512 && !assetView(def.id)?.fullAtlasOnLow
        ? highPath.replace(/\.glb$/, '.low.glb')
        : highPath;
    if (!path) return fallback(`missing ${lod}`);
    let root: Object3D | undefined;
    try {
      root = await this.load('/' + variantPath(path, vehicleDecayFallback(def, decay) ? undefined : decay).replace(/^public\//, ''));
      const contract = { ...def, ...(decay ? def.decayNodes?.[decay] : undefined) };
      // Decorative decay variants are never driven or boarded: seat/exit sockets are only required of the intact model.
      for (const name of [...contract.requiredNodes, ...contract.animatedNodes, ...(decay ? [] : contract.sockets)])
        if (!root.getObjectByName(name)) throw new Error(`missing node ${name}`);
      root.traverse(node => {
        if (node.name.startsWith('stump_') || node.userData.hidden) node.visible = false;
      });
      if (lod !== 'lod0' && def.lods?.[lod]) {
        const bounds = def.crowdSkin && !assetView(def.id)?.wholeBounds ? costumeBounds(root) : new Box3().setFromObject(root);
        const size = bounds.getSize(new Vector3());
        const dimensions = decay ? { ...def.dimensions, ...def.decayDimensions } : def.dimensions;
        if (
          bounds.isEmpty() ||
          ['x', 'y', 'z'].some(
            axis => Math.abs(size[axis as 'x' | 'y' | 'z'] / dimensions[axis as 'x' | 'y' | 'z'] - 1) > dimensions.tolerance,
          )
        ) {
          // A malformed LOD must not stretch a building beyond its authored lot.
          root.traverse(node => {
            if (node instanceof Mesh) {
              node.geometry.dispose();
              for (const material of Array.isArray(node.material) ? node.material : [node.material]) material.dispose();
            }
          });
          console.info(JSON.stringify({ type: 'asset.lod-fallback', id: def.id, lod, reason: 'dimensions' }));
          return finer();
        }
      }
      root.userData.assetId = def.id;
      if (def.vertexSkin || owner === 'rig') return root;
      root.userData.assetTextureMode = def.textureMode;
      if (def.textureMode) await this.prepareTextureMode(root, def, lod);
      root.userData.diner = !!assetView(def.id)?.neonSign;
      root.userData.paletteWorld = !def.textureMode && !/^(char|npc|inf)\./.test(def.id);
      root.userData.paletteHydrant = !!assetView(def.id)?.hydrantPalette;
      if (vehicleDecayFallback(def, decay)) applyVehicleDecay(root, decay!);
      const paint = assetView(def.id)?.medicalPaint;
      if (paint) medicalPaint(root, paint);
      this.materials.swap(root, root.userData.paletteWorld, root.userData.paletteHydrant, decay === 'wrecked' || decay === 'burned');
      return root;
    } catch (error) {
      root?.traverse(node => {
        if (node instanceof Mesh) {
          node.geometry.dispose();
          for (const material of Array.isArray(node.material) ? node.material : [node.material]) material.dispose();
        }
      });
      if (lod !== 'lod0') {
        console.info(JSON.stringify({ type: 'asset.lod-fallback', id: def.id, lod, reason: String(error) }));
        return finer();
      }
      // A broken decay variant of a vehicle must never become a box: reuse the intact shell with the damage tint instead.
      if (decay && def.category === 'vehicle' && !vehicleDecayFallback(def, decay)) {
        console.warn(
          `[assets] ${def.id}:${decay} failed to load (${String(error)}); using the intact shell with the ${decay} tint. Fix the variant GLB.`,
        );
        return this.prototype({ ...def, decayVariants: def.decayVariants.filter(v => v !== decay) }, lod, decay, lowGlb);
      }
      return fallback(String(error));
    }
  }
  /** A flat ground decal built from the asset's texture. */
  private async decalPrototype(def: AssetDef, decalTexture: string, fallback: (reason: string) => Group): Promise<Object3D> {
    try {
      const texture = await new TextureLoader().loadAsync('/' + decalTexture.replace(/^public\//, ''));
      texture.colorSpace = SRGBColorSpace;
      this.decalTextures.add(texture);
      const material = new MeshBasicNodeMaterial({ map: texture, transparent: true, depthWrite: false });
      groundDepth(material, groundLayers.footprint);
      const geometry = new PlaneGeometry(def.dimensions.x, def.dimensions.z);
      geometry.rotateX(-Math.PI / 2);
      const mesh = new Mesh(geometry, material);
      mesh.name = 'root';
      mesh.position.y = 0.015;
      const root = new Group();
      root.add(mesh);
      return root;
    } catch (error) {
      return fallback(String(error));
    }
  }
  /** The authored albedo of a fitted figure LOD: one shared texture for every registry and batch (figureAlbedo.ts). */
  skinAlbedo(path: string): Promise<import('three').Texture> {
    let pending = this.skinMaps.get(path);
    if (!pending) {
      pending = acquireFigureAlbedo(path);
      this.skinMaps.set(path, pending);
    }
    return pending;
  }
  /** Sharpens and registers the figure textures of a texture-mode asset and builds its atlas tiers. */
  private async prepareTextureMode(root: Object3D, def: AssetDef, lod: 'lod0' | 'lod1' | 'lod2'): Promise<void> {
    if (this.albedoFigures && this.drawsSkinAlbedo(def.id, lod)) return dropFigureAtlas(root);
    const maps = new Set<import('three').Texture>();
    root.traverse(node => {
      if (!(node instanceof Mesh)) return;
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        const map = (material as import('three').MeshStandardMaterial).map;
        // crowd-texture-quality: the oblique game camera minifies faces along one axis; isotropic mips smeared them.
        if (map) {
          map.anisotropy = Math.max(map.anisotropy, 8);
          this.figureTextures.add(map);
          maps.add(map);
        }
      }
    });
    if (def.textureAtlasLow) await Promise.all([...maps].map(map => this.prepareAtlasTiers(map, def)));
  }
  /** The rig model's crowd skin (crowdModels.ts `crowdSkinName`) has a fitted albedo for this LOD. */
  private drawsSkinAlbedo(id: string, lod: 'lod0' | 'lod1' | 'lod2'): boolean {
    const skin = 'skin.' + id.replace(/^npc\./, '');
    return this.definitions.has(skin) && !!this.definitions.get(skin)!.skinAlbedo?.[lod];
  }
  /** Decoded RGBA8 atlas allocation, including generated mip levels (not file bytes). */
  textureMemory(): { count: number; decodedBytes: number } {
    let decodedBytes = 0;
    for (const map of this.figureTextures) {
      const image = map.image as { width?: number; height?: number } | undefined;
      let width = image?.width ?? 0,
        height = image?.height ?? 0;
      if (!width || !height) continue;
      do {
        decodedBytes += width * height * 4;
        if (!map.generateMipmaps || (width === 1 && height === 1)) break;
        width = Math.max(1, Math.floor(width / 2));
        height = Math.max(1, Math.floor(height / 2));
      } while (true);
    }
    return { count: this.figureTextures.size, decodedBytes };
  }
  /** Change the image behind the existing Materials.fromTexture map and cache entry. */
  setTextureTier(tier: 'high' | 'low'): void {
    this.textureTier = tier;
    for (const map of this.figureTextures) {
      const images = map.userData.textureTierImages as
        | Partial<Record<'high' | 'low', { width: number; height: number; close?: () => void }>>
        | undefined;
      const image = images?.[tier];
      if (image && map.image !== image) {
        map.image = image;
        map.needsUpdate = true;
      }
    }
  }
  private prepareAtlasTiers(map: import('three').Texture, def: AssetDef): Promise<void> {
    const images = map.userData.textureTierImages as
      | Partial<Record<'high' | 'low', { width: number; height: number; close?: () => void }>>
      | undefined;
    if (images?.high && images.low) return Promise.resolve();
    let pending = this.atlasReady.get(map);
    if (!pending) {
      const image = map.image as { width?: number; height?: number; close?: () => void } | undefined;
      if (!image?.width || !image.height || !def.textureAtlasLow) return Promise.resolve();
      const first = image.width <= 512 ? 'low' : 'high';
      const other = first === 'low' ? 'high' : 'low';
      const url =
        other === 'low'
          ? '/' + def.textureAtlasLow.replace(/^public\//, '')
          : '/' + def.glb!.replace(/^public\//, '').replace(/[^/]+$/, `${def.id}.atlas.webp`);
      pending = new TextureLoader().loadAsync(url).then(alternate => {
        map.userData.textureTierImages = { ...(map.userData.textureTierImages ?? {}), [first]: image, [other]: alternate.image };
        alternate.dispose();
        this.setTextureTier(this.textureTier);
      });
      this.atlasReady.set(map, pending);
    }
    return pending;
  }
  async dispose(): Promise<void> {
    liveRegistries.delete(this);
    const geometries = new Set<import('three').BufferGeometry>(),
      materials = new Set<import('three').Material>();
    for (const pending of this.cache.values())
      (await pending).traverse(node => {
        const mesh = node as import('three').Mesh;
        if (mesh.geometry) geometries.add(mesh.geometry);
        if (mesh.material) for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material);
      });
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) if (!material.userData.sharedPalette) material.dispose();
    for (const texture of this.decalTextures) texture.dispose();
    this.decalTextures.clear();
    for (const texture of this.figureTextures) {
      texture.dispose();
      const images = texture.userData.textureTierImages as Partial<Record<'high' | 'low', { close?: () => void }>> | undefined;
      const ownedImages = new Set(Object.values(images ?? {}));
      if (texture.image) ownedImages.add(texture.image as { close?: () => void });
      for (const image of ownedImages) image?.close?.();
      delete texture.userData.textureTierImages;
    }
    this.figureTextures.clear();
    for (const path of this.skinMaps.keys()) releaseFigureAlbedo(path);
    this.skinMaps.clear();
    this.cache.clear();
    this.materials.dispose();
    this.ktx?.dispose();
  }
}
