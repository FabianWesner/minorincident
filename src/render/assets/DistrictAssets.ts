import { separateSpill } from '../loose/scatter';
import { carFinish, carMaterial } from '../vehicles/vehicleFinish';
import { cedar, cedarFences, houseGlass, paneCoordinates } from '../district/houseFinishes';
import { streetMetal } from '../district/streetMetal';
import { lanternReveal } from '../district/lampOcclusion';
import { parcelPanel } from '../district/mailboxes';
import { entryGlass, roofTiles, shopFinish } from '../district/surfacePaint';
import { wardEnds } from '../district/wardEnds';
import { maizeCards } from '../district/maize';
import { cornMaterial } from '../Corn';
import { groundDepth } from '../GroundLayers';
import { spinNodes } from '../../data/spinNodes';
import { Box3, Group, Mesh, Object3D, Vector3, type BufferGeometry, type WebGPURenderer, type Material } from 'three/webgpu';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { PaletteToken } from '../../data/palette';
import { paletteTokens } from '../../data/palette';
import type { Materials } from '../Materials';
import { PaletteMaterial } from '../PaletteMaterial';
import { placeholder } from './districtPlaceholders';
import { isStructuralOccluder, wallDressing, worldAssets } from '../../content/assets/worldDefinitions';
import { AssetRegistry } from './registry';
import { atLeast, variantPath } from '../../assets/types';
import type { AssetQuality } from '../../assets/types';
import { dinerSign } from '../DinerSign';
import { attribute, varying } from 'three/tsl';
import { surfaceDetail } from '../SurfaceDetail';
import { anchorsFor } from '../../data/placedLights';
import { staticBatchSharingKey, staticBatch, staticBatchAsync } from './staticBatch';
import { buildingDoors } from '../../data/buildingDoors';
import { loadGate, loadGltf } from './loadGate';
import { productionIds } from '../../assets/productionIds';
import staticBakes from '../../assets/staticBakes.json' with { type: 'json' };
import { decodeStaticBake } from './staticBakeData';
import { decompressCivilianBake } from './civilianBakeData';
import { addHighwayRailJoints } from './highwayRailJoints';
import { vehicleDoors } from '../../data/vehicleDoors';
import { embedTrack } from './embeddedTrack';
import { openFireStationBays } from './fireStationBays';
import { openShopRoom } from './shopRoom';
import { vehicleDecayFallback } from './vehicleDecay';
import { lodHeightSlack, occluderMinHeight } from '../SeeThrough';
import { fullSizeModel } from './fullSizeModel';
import { assemblyAt, assetView } from '../../assets/viewTraits';
/** Low furniture keeps every fragment; fences/walls can still hide the courier from a nearer camera position. */
export const isUncutProp = (id: string, drawnHeight = Infinity): boolean =>
  worldAssets[id]?.category === 'prop' &&
  !worldAssets[id].foliage &&
  !isStructuralOccluder(id) &&
  (!!assetView(id)?.uncut || Math.min(worldAssets[id].dimensions.y, drawnHeight) < occluderMinHeight * lodHeightSlack);
/** Deduplicated runtime URLs for the placement tiers requested by HTTP prefetch. */
export function districtAssetUrls(
  id: string,
  definition: (id: string) => import('../../assets/types').AssetDef,
  lods: ('lod1' | 'lod2')[] = ['lod1', 'lod2'],
  decay?: string,
): string[] {
  const def = definition(productionIds[id] ?? id);
  if (!atLeast(def.status, 'integrated') || def.decalTexture) return [];
  return [
    ...new Set(
      lods
        .map(lod => {
          const canonical = def.lods?.[lod] ? lod : 'lod0';
          const baked = (staticBakes as Record<string, string>)[`${def.aliasOf ?? id}:${canonical}:${decay ?? ''}`];
          const path = def.lods?.[lod] ?? def.glb;
          return (
            baked ??
            (path ? '/' + variantPath(path, vehicleDecayFallback(def, decay) ? undefined : decay).replace(/^public\//, '') : undefined)
          );
        })
        .filter((path): path is string => Boolean(path)),
    ),
  ];
}
/** Shared presentation cache owns source geometry; per-level instance batches borrow it. */
/** QA #50 (L3 supermarket, L5 pharmacy): "the building reads as a black hollow box with a lit rim". Their flat roof deck was authored
 * in the near-black UI token, so from the game camera the deck inside the light parapet cap read as an empty shell. Draw the deck
 * like every other flat roof (asphalt); the GLBs stay unchanged. */
function asphaltRoofDeck(asset: Object3D, materials: Materials): void {
  asset.getObjectByName('roof')?.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const swap = (m: Material) =>
      m.name === 'pal_uiDark' ? materials.world('asphalt', 0, m.vertexColors, m.side, m.userData.surfaceClass ?? 0) : m;
    node.material = Array.isArray(node.material) ? node.material.map(swap) : swap(node.material);
  });
}
/** With its roof lifted the fire-station bay floor (`interior`, authored in asphalt) sat in
 * the walls' morning shadow and read as a black void around the courier and corgi. Draw it as the concrete apron instead;
 * the GLB stays unchanged. */
function concreteInteriorFloor(asset: Object3D, materials: Materials): void {
  asset.getObjectByName('interior')?.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const swap = (m: Material) =>
      m.name === 'pal_asphalt' ? materials.world('sidewalk', 0, m.vertexColors, m.side, m.userData.surfaceClass ?? 0) : m;
    node.material = Array.isArray(node.material) ? node.material.map(swap) : swap(node.material);
  });
}
export class DistrictAssets {
  private readonly loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private readonly cache = new Map<string, Promise<Group>>();
  private readonly glbLeases = new Map<string, number>();
  private readonly geometries = new Set<BufferGeometry>();
  private readonly batchMaterials = new Set<Material>();
  /** One material per static-batch graph (staticBatchMaterial): identical batches share a node build. */
  private readonly batchMaterialCache = new Map<string, Material>();
  private dinerArtwork?: ReturnType<typeof dinerSign>;
  private readonly delivery = new Map<string, NonNullable<ReturnType<typeof parcelPanel>>>();
  private readonly assets: AssetRegistry;
  private readonly ktx?: KTX2Loader;
  constructor(
    private readonly materials: Materials,
    private readonly renderer?: WebGPURenderer,
    private readonly sourceLoader?: (url: string) => Promise<Object3D>,
    private modelAssets: Readonly<Record<string, string>> = {},
    private readonly courierLettering?: string,
  ) {
    this.assets = new AssetRegistry(event => console.info(JSON.stringify(event)), { renderer, materials, load: sourceLoader });
    if (renderer) {
      this.ktx = new KTX2Loader().setTranscoderPath('/assets/basis/').detectSupport(renderer);
      this.loader.setKTX2Loader(this.ktx);
    }
  }
  private remember(root: Group, keepRgb = false): Group {
    root.traverse(o => {
      if (o instanceof Mesh) {
        // World batches sample _palette; their decoded RGB copy is unused.
        // Drop it before instance wrappers borrow the arrays (large L7 bodies
        // otherwise retain another 32 MB apiece). Figure/color graphs keep it.
        // Offline registries preserve the lossless bake format, including RGB.
        if (this.renderer && !keepRgb && !Array.isArray(o.material) && o.material.userData.worldPaletteOnly)
          o.geometry.deleteAttribute('color');
        this.geometries.add(o.geometry);
      }
    });
    return root;
  }
  async glb(url: string, lit = true, terrain = false): Promise<Group> {
    const key = `${url}:${lit}${terrain ? ':terrain' : ''}`;
    if (!this.cache.has(key))
      this.cache.set(
        key,
        loadGltf(this.loader, url)
          .then(({ scene }) => {
            scene.traverse(o => {
              if (!(o instanceof Mesh)) return;
              const remap = (m: Material) => {
                const token = m.name.replace(/^(pal|emi)_/, '') as PaletteToken;
                if (!paletteTokens.includes(token)) throw new Error(`Unknown palette material ${m.name} in ${url}`);
                const emi = m.name.startsWith('emi_');
                const layer = Number(m.userData.groundLayer ?? 0);
                m.dispose();
                const material = this.materials.world(emi && !lit ? 'backpackTeal' : token, emi && lit ? 2 : 0).seeThrough();
                if (!layer) return material;
                const key = `ground:${token}:${+emi}:${+lit}:${layer}`;
                let biased = this.sharedMaterials.get(key);
                if (!biased) {
                  biased = groundDepth(material.frozenCopy(), layer);
                  this.sharedMaterials.set(key, biased);
                  this.batchMaterials.add(biased);
                }
                return biased;
              };
              o.material = Array.isArray(o.material) ? o.material.map(remap) : remap(o.material);
              o.castShadow = true;
              o.receiveShadow = true;
            });
            if (terrain) {
              // Raw InstancedMesh nodes capture a new matrix buffer in their node
              // graph for every cell. Reuse the district's vertex-attribute batch
              // path and shared material so revisits never compile cold shaders.
              const batch = staticBatch(scene, true, this.materials, false, this.batchMaterialCache);
              this.share(batch);
              scene.traverse(node => {
                if (node instanceof Mesh) node.geometry.dispose();
              });
              return this.remember(batch);
            }
            return this.remember(scene);
          })
          .catch(e => {
            this.cache.delete(key);
            throw e;
          }),
      );
    return this.cache.get(key)!;
  }
  /** Streamed terrain borrows the existing cache while resident. Last release
   * evicts CPU arrays and GPU buffers, including a load finishing after unload. */
  leaseGlb(url: string): { ready: Promise<Group>; release: () => void } {
    const key = `${url}:true:terrain`;
    this.glbLeases.set(key, (this.glbLeases.get(key) ?? 0) + 1);
    const ready = this.glb(url, true, true),
      cached = this.cache.get(key);
    let released = false;
    return {
      ready,
      release: () => {
        if (released) return;
        released = true;
        const count = (this.glbLeases.get(key) ?? 1) - 1;
        if (count) {
          this.glbLeases.set(key, count);
          return;
        }
        this.glbLeases.delete(key);
        if (this.cache.get(key) === cached) this.cache.delete(key);
        void ready
          .then(root =>
            root.traverse(node => {
              if (!(node instanceof Mesh)) return;
              this.geometries.delete(node.geometry);
              node.geometry.dispose();
            }),
          )
          .catch(() => {});
      },
    };
  }
  /** Every static batch of a role (body, lit windows, unlit windows) has the same node graph: one
   * shared material means one node build and cache key for all of them, so later LOD0 swaps reuse
   * the warmed render state (no per-asset shader builds during play). */
  private readonly sharedMaterials = new Map<string, Material>();
  private share(root: Group): void {
    for (const child of root.children) {
      // Split roofs use the same feature graphs as bodies/windows. Share them
      // across LODs too, so a streamed roof does not rebuild nodes during play.
      if (!(child instanceof Mesh) || !['window-light', 'static-body', 'roof', 'roof-light'].includes(child.name)) continue;
      // Window/gloss graphs require different vertex inputs; sharing solely by
      // mesh name silently replaced those graphs with the first matte batch.
      const key = staticBatchSharingKey(child.name, child.material as Material);
      const shared = this.sharedMaterials.get(key);
      // The graph cache can lend this material to another role (for example a
      // roof). Keep every borrowed graph alive until the presentation cache retires.
      this.batchMaterials.add(child.material as Material);
      if (shared) child.material = shared;
      else {
        this.sharedMaterials.set(key, child.material as Material);
        this.batchMaterials.add(child.material as Material);
      }
      // Batched light-bearing dressing keeps the world's existing player cutaway.
      if (child.material instanceof PaletteMaterial) child.material.seeThrough();
    }
  }
  /** Levels of one town share this registry and may put other models at the same placements (L1's staffed Annex, L2's
   * burnt one): the next level names its own before it asks for anything. */
  useModels(modelAssets: Readonly<Record<string, string>> = {}): void {
    this.modelAssets = modelAssets;
  }
  /** Prototypes are kept by placement and by the model drawn for it, or a level would get the building of the one before. */
  private cacheId(id: string): string {
    const model = this.modelAssets[id];
    return model ? `${id}=${model}` : id;
  }
  private prototypeId(id: string) {
    return this.modelAssets[id] ?? productionIds[id] ?? worldAssets[id]?.aliasOf ?? id;
  }
  /** Crown locations belong to the same render asset as its trunk. */
  foliage(id: string) {
    const model = this.modelAssets[id];
    return (model ? this.assets.definition(model).foliage : undefined) ?? worldAssets[id]?.foliage;
  }
  /** Start download, parse and batching of a placement prototype before its layout GLB arrives. */
  prefetch(id: string, lod: AssetQuality = 'lod1', decay?: string): void {
    try {
      if (worldAssets[id] && atLeast(this.assets.definition(this.prototypeId(id)).status, 'integrated'))
        void this.base(id, lod, decay).catch(() => {});
    } catch {
      /* unknown ids report through asset() */
    }
  }
  private canonical(id: string, lod: AssetQuality): AssetQuality {
    const assetDef = this.assets.definition(this.prototypeId(id));
    return (lod === 'lod1' || lod === 'lod2') && !assetDef.lods?.[lod] ? 'lod0' : lod;
  }
  /** Powered and unpowered placements share their large diffuse geometry. */
  private base(id: string, lod: AssetQuality, decay?: string): Promise<Group> {
    const def = worldAssets[id],
      model = this.modelAssets[id],
      productionId = this.prototypeId(id),
      canonical = this.canonical(id, lod);
    const baseKey = `${this.cacheId(id)}:batch:${canonical}:${decay ?? ''}`;
    if (!this.cache.has(baseKey))
      this.cache.set(
        baseKey,
        (async () => {
          // A baked prototype includes the source geometry. Never borrow
          // an older model under the placement's semantic key.
          // A wreck with a replacement model uses the damaged prototype, including in the bake cache.
          if (
            !decay &&
            productionId !== id &&
            assetView(id)?.wreck &&
            this.assets.definition(productionId).decayVariants.includes('wrecked')
          )
            decay = 'wrecked';
          const bakeId = model ?? def?.aliasOf ?? id;
          const url = !this.sourceLoader && (staticBakes as Record<string, string>)[`${bakeId}:${canonical}:${decay ?? ''}`];
          if (url) {
            try {
              const response = await fetch(url);
              if (!response.ok) throw Error(`Static bake ${response.status}`);
              const root = decodeStaticBake(
                await decompressCivilianBake(await response.arrayBuffer()),
                this.materials,
                anchorsFor(id).length > 0,
                this.batchMaterialCache,
              );
              return this.finishBatch(id, this.remember(root, assetView(id)?.lod === 'crop'), canonical);
            } catch {
              /* Source loading remains the quality-preserving fallback. */
            }
          }
          const asset = await this.assets.loadAsset(productionId, canonical, decay);
          await loadGate.wait();
          if (productionIds[id] && !model) {
            const source = this.assets.definition(productionId).dimensions,
              target = def.dimensions;
            const straight = Math.min(1, target.x / source.x, target.z / source.z),
              turned = Math.min(1, target.x / source.z, target.z / source.x);
            // Fit legacy footprints while retaining human-sized doors/floors.
            const fit = Math.max(straight, turned);
            asset.scale.set(fit, 1, fit);
            if (turned > straight) asset.rotation.y = Math.PI / 2;
          }
          openFireStationBays(id, asset);
          openShopRoom(id, decay, asset);
          embedTrack(id, asset);
          // While a level is playable, batching is sliced over frames (one gate slot per slice).
          if (assetView(id)?.splitRoof) asset.userData.splitRoof = true;
          if (assetView(id)?.darkRoofDeck) asphaltRoofDeck(asset, this.materials);
          if (assetView(id)?.concreteInteriorFloor) concreteInteriorFloor(asset, this.materials);
          const leaves = buildingDoors[id]?.leaves ?? vehicleDoors[id]?.leaves,
            splitDoors = assetView(id)?.splitDoors;
          if (leaves?.length) asset.userData.splitDoors = leaves.map(l => l.node);
          // Moving parts (gates, the Metro shutter, flaps) stay independent of their static shell.
          if (splitDoors) asset.userData.splitDoors = [...splitDoors];
          if (spinNodes[id]) asset.userData.splitDoors = spinNodes[id].map(s => s.node);
          // Preserve the HMG's authored barrel frame and socket through static batching.
          const machineGun = assetView(id)?.machineGunMount ? asset.getObjectByName('gun') : undefined;
          const muzzle = machineGun && asset.getObjectByName('muzzle');
          asset.updateWorldMatrix(true, true);
          const muzzleLocal = machineGun && muzzle ? machineGun.worldToLocal(muzzle.getWorldPosition(new Vector3())) : undefined;
          if (machineGun) asset.userData.splitDoors = ['gun'];
          asset.userData.assetId = id;
          // LOD0 can arrive during driving even with an unpaced load gate (Scene Lab
          // and foreground loads). Slice the same batch work instead of blocking a frame.
          const paced = loadGate.paced;
          const pause = () => (paced ? loadGate.wait() : new Promise<void>(resolve => setTimeout(resolve, 0)));
          // The crop shader consumes authored RGB; retain it before finishBatch replaces
          // the ordinary palette-only batch material with that graph.
          const root = this.remember(
            paced || canonical === 'lod0'
              ? await staticBatchAsync(asset, true, this.materials, pause, 4, this.batchMaterialCache)
              : staticBatch(asset, true, this.materials, false, this.batchMaterialCache),
            assetView(id)?.lod === 'crop',
          );
          if (muzzleLocal) {
            const gun = root.children.find(n => n.userData.door === 'gun');
            if (gun) {
              gun.name = 'gun';
              const socket = new Object3D();
              socket.name = 'muzzle';
              socket.position.copy(muzzleLocal);
              gun.add(socket);
            }
          }
          root.userData.placeholder = asset.userData.placeholder === true;
          // Bake only the source batch. Both paths attach canvas artwork and procedural trim at runtime.
          return this.sourceLoader ? root : this.finishBatch(id, root, canonical);
        })(),
      );
    return this.cache.get(baseKey)!;
  }
  /** One uncut twin per shared batch material, so every low prop of a role still shares one node build. */
  private readonly uncutMaterials = new Map<Material, PaletteMaterial>();
  private readonly courierMaterials = new Map<Material, PaletteMaterial>();
  private readonly deckMaterials = new Map<Material, PaletteMaterial>();
  private highwayRoad?: PaletteMaterial;
  private vehicles?: PaletteMaterial;
  private windows?: PaletteMaterial;
  private enamel?: PaletteMaterial;
  private wood?: PaletteMaterial;
  private shop?: PaletteMaterial;
  private tileRoof?: PaletteMaterial;
  private frostedGlass?: PaletteMaterial;
  private courierCut(material: PaletteMaterial): PaletteMaterial {
    let twin = this.courierMaterials.get(material);
    if (!twin) {
      twin = material.frozenCopy().seeThrough('hull');
      twin.name = `${material.name}:courier`;
      this.courierMaterials.set(material, twin);
    }
    return twin;
  }
  private deckCut(material: PaletteMaterial): PaletteMaterial {
    let twin = this.deckMaterials.get(material);
    if (!twin) {
      twin = material.frozenCopy().seeThrough();
      twin.userData.seeThroughDeck = true;
      twin.name = `${material.name}:deck`;
      this.deckMaterials.set(material, twin);
      this.batchMaterials.add(twin);
    }
    return twin;
  }
  private uncut(material: PaletteMaterial): PaletteMaterial {
    let twin = this.uncutMaterials.get(material);
    if (!twin) {
      twin = material.frozenCopy().seeThrough(false);
      twin.name = `${material.name}:uncut`;
      this.uncutMaterials.set(material, twin);
      this.batchMaterials.add(twin);
    }
    return twin;
  }
  /** Share the layout's asphalt detail across all adjoining decks. */
  private finishRoad(root: Group) {
    if (!this.highwayRoad) {
      // Ambient occlusion can give neighbour vertices different swatches.
      // Interpolate the sampled colours, never the atlas addresses.
      const index = attribute('_palette', 'float');
      const base = varying(this.materials.sample(index), 'worldPaletteColor');
      const road = varying(index.sub(paletteTokens.indexOf('asphalt')).abs().lessThan(0.5).select(1, 0));
      const lit = road.greaterThan(0.5).select(surfaceDetail('asphalt', base, this.materials.look.nodes), base);
      this.highwayRoad = this.materials.shaded(lit, undefined, { road });
      this.highwayRoad.userData.worldPaletteOnly = true;
      this.batchMaterials.add(this.highwayRoad);
    }
    root.traverse(node => {
      if (node instanceof Mesh && node.name === 'static-body') node.material = this.highwayRoad!;
    });
  }
  private shareBatch(id: string, root: Group, crop: boolean): void {
    if (crop) {
      let material = this.sharedMaterials.get(id);
      if (!material) {
        material = cornMaterial(this.materials);
        this.sharedMaterials.set(id, material);
        this.batchMaterials.add(material);
      }
      root.traverse(node => {
        if (node instanceof Mesh) {
          maizeCards(node.geometry);
          node.material = material!;
          node.castShadow = false;
        }
      });
    } else {
      // The shared crop shader parts stalks locally. A screen-space group
      // cut can clear a whole plot when a crowd crosses its edge.
      this.share(root);
    }
  }
  private finishBatch(id: string, root: Group, lod: AssetQuality): Group {
    const modelId = this.prototypeId(id);
    const placement = assetView(id);
    const model = assetView(modelId);
    if (placement?.spill === 'rack' || placement?.spill === 'case') separateSpill(root, placement.spill);
    this.shareBatch(id, root, placement?.lod === 'crop');
    if (placement?.medicalPaint === 'ward' || placement?.medicalPaint === 'mark') root.traverse(node => {
      if (node instanceof Mesh) wardEnds(node.geometry, placement.medicalPaint === 'mark');
    });
    if (placement?.highwaySurface || model?.highwaySurface) this.finishRoad(root);
    if (placement?.neonSign) {
      // The artwork is identical at every LOD. New maps/materials per streamed
      // prototype rebuilt the same neon shader when the district changed.
      const sign = (this.dinerArtwork ??= dinerSign());
      root.add(sign.root.clone());
      this.geometries.add(sign.geometry);
    }
    const sign = this.delivery.get(id) ?? parcelPanel(id, this.materials, this.courierLettering);
    if (sign) {
      this.delivery.set(id, sign);
      root.add(sign.root.clone());
      this.geometries.add(sign.geometry);
    }
    const trim = streetMetal(modelId, lod !== 'lod0');
    if (trim) {
      this.geometries.add(trim);
      const metal = new Mesh(trim, this.materials.fromVertexColors('surface:street-metal'));
      metal.material.userData.batchFeatures = 'surface:street-metal';
      metal.castShadow = metal.receiveShadow = true;
      metal.name = 'street-metal';
      root.add(metal);
    }
    // Furniture lower than an occluder (benches, hydrants, beds) is never cut by the courier hole: it cannot hide her,
    // and the group-sized hole at close zoom otherwise dissolved everything above 0.3 m (bench without planks).
    const solid = isUncutProp(id, new Box3().setFromObject(root).getSize(new Vector3()).y);
    // fix68-a (L3-13): the raised ramp is a deck the courier walks ON: the full courier hole dissolved the near jersey rail into a sawtooth
    // fan, cut the inner edge away and left a lighter slab beside her. Its materials keep everything within 1.6 m of her feet; only the
    // gantry sign above her head still dissolves (it did hide her at x 150).
    const deck = placement?.deckSurface || model?.deckSurface;
    root.traverse(node => {
      if (node instanceof Mesh) {
        if (node.material instanceof PaletteMaterial && placement?.lod !== 'crop') {
          if (!node.userData.interior && node.geometry.hasAttribute('_palette')) {
            // The instance path checks each placement before cutting away a
            // foreground surface. Without it even a door behind the dog was cut.
            const house = placement?.placeholder === 'gable';
            if (house && node.name === 'window-light' && paneCoordinates(node.geometry)) {
              node.material = this.windows ??= houseGlass(this.materials);
            } else if (node.name === 'static-body' && carFinish(placement?.carProfileM ? id : modelId, node.geometry)) {
              node.material = this.vehicles ??= carMaterial(this.materials);
            } else if (node.name === 'static-body' && this.materials.tiledWalls?.includes(id)) {
              if (!this.enamel) {
                const base = varying(this.materials.sample(attribute('_palette', 'float')), 'worldPaletteColor');
                this.enamel = this.materials.shaded(base, undefined, { wallMap: this.materials.wallMap });
                this.enamel.userData.batchFeatures = 'surface:enamel';
                this.batchMaterials.add(this.enamel);
              }
              node.material = this.enamel;
            } else if (node.name === 'static-body' && cedarFences.has(id)) {
              this.wood ??= this.materials.shaded(cedar(this.materials.sample(attribute('_palette', 'float'))));
              this.wood.userData.batchFeatures = 'surface:cedar';
              node.material = this.wood;
            } else if (
              (placement?.darkRoofDeck || placement?.brickCladding || model?.brickCladding) &&
              (node.name === 'roof' || node.name === 'static-body')
            ) {
              this.shop ??= this.materials.shaded(shopFinish(this.materials.sample(attribute('_palette', 'float'))));
              this.shop.userData.batchFeatures = 'surface:storefront';
              node.material = this.shop;
            } else if (house && (node.name === 'roof' || node.name === 'static-body')) {
              this.tileRoof ??= this.materials.shaded(roofTiles(this.materials.sample(attribute('_palette', 'float'))));
              this.tileRoof.userData.batchFeatures = 'surface:roof-tiles';
              node.material = this.tileRoof;
            } else if (node.userData.door?.startsWith('door_main') && node.name === 'static-body') {
              this.frostedGlass ??= this.materials.shaded(entryGlass(this.materials.sample(attribute('_palette', 'float'))));
              this.frostedGlass.userData.batchFeatures = 'surface:glass';
              node.material = this.frostedGlass;
            }
          }
          // A cutaway model can already omit the camera-side wall. Its roof
          // retains normal reveal until the player steps inside.
          if (solid || (model?.uncut && node.name !== 'roof')) node.material = this.uncut(node.material);
          else if ((placement?.courierCut || model?.courierCut) && node.name !== 'roof') node.material = this.courierCut(node.material);
          else if (deck) node.material = this.deckCut(node.material);
          else node.material.seeThrough();
          if (placement?.metalwork === 'lantern') node.material = lanternReveal(this.materials.look).fitting(node.material);
        }
        this.batchMaterials.add(node.material as Material);
      }
    });
    if (placement?.railJoints) {
      const material = this.uncut(this.materials.fromVertexColors('highway-rail-joint'));
      for (const geometry of addHighwayRailJoints(root, material)) this.geometries.add(geometry);
    }
    return root;
  }
  /** `decay`: a reviewed decay variant of the asset (`w2`/`w3` buildings, `wrecked` vehicles; E21 per-placement damage). */
  async asset(id: string, lit = true, lod: AssetQuality = 'lod1', decay?: string, rise = 1): Promise<Group> {
    const assembly = assemblyAt(id, rise);
    if (assembly) {
      const powered = assembly.kind === 'mast' || assembly.kind === 'pole';
      const key = powered ? `assembly:${this.cacheId(id)}:${lit}:${lod}:${decay ?? ''}` : `assembly:${id}`;
      if (!this.cache.has(key)) {
        const source = powered ? this.asset(id, lit, lod, decay) : Promise.resolve(new Group());
        this.cache.set(
          key,
          source.then(root => this.remember(fullSizeModel(root, assembly, this.materials), true)),
        );
      }
      return this.cache.get(key)!;
    }
    const def = worldAssets[id];
    // Registered decals, camp kits and character dressing have no world footprint.
    // Keep their original materials (including decal alpha/texture) in static instances.
    if (!def) {
      const key = `dressing:${this.cacheId(id)}:${lod}:${decay ?? ''}`;
      if (!this.cache.has(key))
        this.cache.set(
          key,
          this.assets.loadAsset(this.prototypeId(id), lod, decay).then(root => {
            if (wallDressing.has(id) || assetView(id)?.staticDressing || (anchorsFor(id).length && !/^veh\./.test(id))) {
              root.userData.assetId = id;
              const batch = staticBatch(root, true, this.materials, false, this.batchMaterialCache);
              this.share(batch);
              return this.remember(batch);
            }
            const group = new Group();
            group.add(root);
            return this.remember(group);
          }),
        );
      return this.cache.get(key)!;
    }
    const productionId = this.prototypeId(id);
    if (atLeast(this.assets.definition(productionId).status, 'integrated')) {
      const canonical = this.canonical(id, lod);
      const key = `${this.cacheId(id)}:${lit}:${canonical}:${decay ?? ''}`;
      const baseKey = `${this.cacheId(id)}:batch:${canonical}:${decay ?? ''}`;
      void this.base(id, lod, decay);
      if (!this.cache.has(key))
        this.cache.set(
          key,
          this.cache.get(baseKey)!.then(source => {
            if (lit || (anchorsFor(id).length && !/^veh\./.test(id))) return source;
            const root = source.clone(true);
            root.traverse(node => {
              if (!(node instanceof Mesh) || node.name !== 'window-light') return;
              let material = this.sharedMaterials.get('window-light:unlit');
              if (!material) {
                material = this.materials.shaded(this.materials.sample(attribute('_palette', 'float')).mul(0.08)).seeThrough();
                material.userData.batchFeatures = 'unlit-windows';
                material.name = 'emi_static-windows';
                this.sharedMaterials.set('window-light:unlit', material);
                this.batchMaterials.add(material);
              }
              node.material = material;
            });
            return root;
          }),
        );
      return this.cache.get(key)!;
    }
    const key = `${id}:${lit}`;
    if (!this.cache.has(key)) this.cache.set(key, Promise.resolve(this.remember(placeholder(def, this.materials, lit))));
    return this.cache.get(key)!;
  }
  dispose(): void {
    for (const geometry of this.geometries) geometry.dispose();
    this.geometries.clear();
    for (const material of new Set([...this.batchMaterials, ...this.batchMaterialCache.values()])) material.dispose();
    this.batchMaterials.clear();
    this.sharedMaterials.clear();
    this.uncutMaterials.clear();
    this.courierMaterials.clear();
    this.deckMaterials.clear();
    this.batchMaterialCache.clear();
    this.dinerArtwork?.texture.dispose();
    for (const sign of this.delivery.values()) sign.texture.dispose();
    this.delivery.clear();
    this.dinerArtwork = undefined;
    this.cache.clear();
    this.glbLeases.clear();
    void this.assets.dispose();
    this.ktx?.dispose();
  }
}
