import { viewConfigOf } from '../../presentation/levelPresentation';
import { groundDepth, groundLayers } from '../GroundLayers';
import { texture as sampleTexture } from 'three/tsl';
import { worldTiers } from '../../content/districts/types';
// Assembly/reference pattern adapted from folio-2025 World.js / References.js (Bruno Simon, MIT).
import {
  BoxGeometry,
  CircleGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  FrontSide,
  PlaneGeometry,
  Path,
  Shape,
  ShapeGeometry,
  Box3,
  BufferGeometry,
  CanvasTexture,
  ConeGeometry,
  Group,
  Sphere,
  SRGBColorSpace,
  Uint16BufferAttribute,
  Vector2,
  Vector3,
  InstancedMesh,
  Mesh,
  MeshBasicNodeMaterial,
  Object3D,
  SphereGeometry,
  type Material,
} from 'three/webgpu';
import type { DistrictWorld } from '../../sim/world/DistrictWorld';
import type { DistrictAssets } from '../../assets/DistrictAssets';
import type { Materials } from '../Materials';
import { anchorsFor, placedLightId } from '../../data/placedLights';
import { worldAssets } from '../../assets/worldDefinitions';
import manifest from '../../assets/manifest.json' with { type: 'json' };
import type { AssetDef } from '../../assets/types';
import type { PaletteToken } from '../../data/palette';
import { InstancedGroup } from '../InstancedGroup';
import { Grass } from '../Grass';
import { resolvePosition } from '../../content/districts/validate';
import type { CameraPose } from '../View';
import { AmbientLife } from '../AmbientLife';
import { timeOfDay } from '../../data/timeOfDay';
import type { Foliage } from '../Foliage';
import { GroundField } from '../GroundField';
import { initialDistrictLods, lodPolicy, type Lod } from '../lodPolicy';
import { stripStrayDecorations } from '../decorationFilter';
import { layoutTerrainChunks } from '../../sim/world/TerrainChunks';
import { TerrainView } from '../TerrainView';
import { heightSteps } from '../../sim/world/HeightSteps';
import { HeightStepEdges } from '../HeightStepEdges';
import { batchPerimeterPosts, type PerimeterBox } from '../PerimeterPosts';
import { NightAccents, nightAccents } from '../NightAccents';
import { interiorLiner, linedBuildings } from './InteriorLiner';
import { DistrictDecals } from './DistrictDecals';
import { artsOf, districtArt, districtArts, type DistrictArt, type DistrictArtBuild } from '../districtArt';

const crownTokens = new Map<string, [PaletteToken, PaletteToken]>(
  Object.values(worldAssets).flatMap(asset =>
    asset.foliage ? [[asset.foliage.colors.join(':'), asset.foliage.tokens ?? ['foliageDark', 'foliageLight']]] : [],
  ),
);

export interface LodBatch {
  hero: InstancedGroup;
  near: InstancedGroup;
  far: InstancedGroup;
  refs: Object3D[];
  origin: [number, number];
  height: number;
  radius: number;
  half: number;
  /** Local footprint of LOD0 (centre offset and half extents): occluder tests use the real oriented box, not the longest side squared. */ foot: {
    cx: number;
    cz: number;
    hx: number;
    hz: number;
  };
  id: string;
  decay?: string;
  lit: boolean;
  loaded: boolean;
  nearLoaded: boolean;
  farLoaded: boolean;
  heroShown: Lod;
  bands: (Lod | undefined)[];
}
export interface DressingEntry {
  id: string;
  batch: InstancedGroup;
  refs: Object3D[];
  origin: [number, number];
  center: Vector3;
  radius: number;
  foot: LodBatch['foot'];
  height: number;
}

/** Everything a district load builds: instanced batches, baked layout, terrain, facade signs and owned resources. */
export class DistrictParts {
  readonly spots = new Map<string, CameraPose>();
  readonly batches: InstancedGroup[] = [];
  readonly dressingBatches: InstancedGroup[] = [];
  readonly dressingEntries: DressingEntry[] = [];
  readonly lodBatches: LodBatch[] = [];
  readonly windows: Mesh[] = [];
  readonly machineGuns: { root: Object3D; gun: Object3D; muzzle: Object3D }[] = [];
  readonly grass: Grass[] = [];
  readonly districtRoots: { root: Group; bounds: Box3 }[] = [];
  /** The drawn ground (baked roads, paving, lawns) for tyre contacts: see GroundField. */
  readonly ground = new GroundField();
  readonly mergedLayout: Mesh[] = [];
  /** Parts a district art kept for the level views to pose (DistrictArtBuild.keep), by key. */
  readonly artParts = new Map<string, Object3D[]>();
  readonly ownedGeometry: BufferGeometry[] = [];
  readonly perimeterPosts: InstancedMesh[] = [];
  readonly ownedMaterials: Material[] = [];
  readonly signs: string[] = [];
  readonly signBatches: {
    geometry: BufferGeometry;
    district: string;
    origin: [number, number];
    ids: string[];
    indicesBySign: number[][];
    supports: { asset: string; position: [number, number, number] }[];
    visible: string;
  }[] = [];
  readonly textures: CanvasTexture[] = [];
  ambient?: AmbientLife;
  /** Night accents (studs, flares, lanterns, blinkers); render-only. */
  accents?: NightAccents;
  decals?: DistrictDecals;
  terrain?: TerrainView;
  stepEdges?: HeightStepEdges;
  terrainHorizon?: Group;
  backdrop?: Mesh;
  maxBarTerrainHeight = 0;
  /** Releases exactly what the build created; the registry's shared assets are borrowed and never touched. */
  dispose(): void {
    this.terrain?.dispose();
    this.stepEdges?.dispose();
    this.ambient?.dispose();
    this.accents?.dispose();
    this.decals?.dispose();
    for (const b of this.batches) b.dispose();
    for (const b of this.dressingBatches) b.dispose();
    this.dressingBatches.length = 0;
    for (const g of this.grass) g.dispose();
    for (const mesh of this.perimeterPosts) {
      if (mesh.userData.staticInstanceAttributes) mesh.geometry.dispose();
      mesh.dispose();
    }
    this.perimeterPosts.length = 0;
    for (const g of this.ownedGeometry) g.dispose();
    for (const m of this.ownedMaterials) m.dispose();
    for (const t of this.textures) t.dispose();
    this.machineGuns.length = 0;
  }
}

export interface DistrictBuildDeps {
  /** The DistrictView group the parts join. */
  readonly view: Group;
  readonly world: DistrictWorld;
  readonly materials: Materials;
  readonly registry: DistrictAssets;
  readonly grassMaterial: ReturnType<typeof Grass.material>;
  readonly foliage: Foliage;
  /** Read live: the quality tier may change while the load awaits. */
  readonly low: () => boolean;
  readonly instanceCapacity?: number;
}

/** Load the district's layout GLBs and assets and assemble its static batches into `parts`, in the established scene order. */
export async function buildDistrict(
  parts: DistrictParts,
  deps: DistrictBuildDeps,
  seed: number,
  focus?: { x: number; z: number },
  heroAtSpawn = false,
): Promise<void> {
  await buildDecals(parts, deps, focus);
  buildAtmosphere(parts, deps);
  buildBackdrop(parts, deps);
  const lab = deps.world.composition.scene;
  buildPerimeter(parts, deps, lab);
  const initialLods = prefetchDistrictAssets(deps, focus, heroAtSpawn);
  await Promise.all(deps.world.districts.map(d => buildOneDistrict(parts, deps, d, { seed, focus, lab, initialLods })));
  // Runtime-only emitter placeholders; gameplay damage remains in the fixed-step sim.
  for (const f of deps.world.fires) {
    for (let i = 0; i < 3; i++) {
      const geometry = new ConeGeometry(0.55, 2.4 - i * 0.4, 7),
        mesh = new Mesh(geometry, deps.materials.get(i === 0 ? 'sirenRed' : 'schoolBusYellow', i === 0 ? 1.4 : 3));
      mesh.position.set(f.x + (i - 1) * 0.45, 1.2 - i * 0.2, f.z);
      parts.ownedGeometry.push(geometry);
      deps.view.add(mesh);
    }
    const geometry = new SphereGeometry(1.3, 8, 6),
      material = new MeshBasicNodeMaterial({
        color: '#443d54',
        transparent: true,
        opacity: 0.55,
      });
    parts.ownedMaterials.push(material);
    for (let i = 0; i < 3; i++) {
      const mesh = new Mesh(geometry, material);
      mesh.position.set(f.x + 0.5 * i, 3 + i * 1.2, f.z);
      deps.view.add(mesh);
    }
    parts.ownedGeometry.push(geometry);
  }
}

/** What every district of one build shares. */
interface DistrictBuildPass {
  readonly seed: number;
  readonly focus: { x: number; z: number } | undefined;
  readonly lab: DistrictWorld['composition']['scene'];
  readonly initialLods: ReadonlyMap<string, ReadonlySet<Lod>>;
}
type District = DistrictWorld['districts'][number];

/** Every district art's decals in one atlas draw per art. */
async function buildDecals(parts: DistrictParts, deps: DistrictBuildDeps, focus: { x: number; z: number } | undefined): Promise<void> {
  for (const [id, art] of districtArts()) {
    const decalDistrict = art.decals && deps.world.districts.find(d => d.id === id);
    if (!decalDistrict) continue;
    const rows = art.decals!(decalDistrict.decay.placements).map(d => ({
      ...d,
      position: [d.position[0] + decalDistrict.origin[0], d.position[1], d.position[2] + decalDistrict.origin[1]] as [
        number,
        number,
        number,
      ],
    }));
    if (rows.length && art.decalAtlas) {
      parts.decals = await DistrictDecals.load(rows, art.decalAtlas);
      parts.decals.update(focus ?? { x: deps.world.playerStart[0], z: deps.world.playerStart[1] }, deps.low());
      deps.view.add(parts.decals);
    }
  }
}

/** The concrete-boundary height, terrain step edges, ambient life and night accents of the loaded world. */
function buildAtmosphere(parts: DistrictParts, deps: DistrictBuildDeps): void {
  const config = viewConfigOf(deps.world);
  if (config.district.concreteBoundaries) {
    parts.maxBarTerrainHeight = Math.max(
      0,
      ...deps.world.districts.flatMap(d => [
        ...d.layout.surfaces.map(s => s.height ?? 0),
        ...d.decay.colliders.filter(c => c.walkable).map(c => c.aabb.max[1]),
      ]),
    );
  }
  const steps = heightSteps(deps.world);
  if (steps.length) {
    parts.stepEdges = new HeightStepEdges(steps, deps.materials);
    deps.view.add(parts.stepEdges);
  }
  const ambient = timeOfDay[deps.world.composition.timeOfDay].ambient;
  if (ambient) {
    parts.ambient = new AmbientLife(deps.materials, ambient);
    parts.ambient.setQuality(deps.low());
    deps.view.add(parts.ambient);
  }
  const accents = nightAccents(deps.world);
  if (accents.points.length) {
    parts.accents = new NightAccents(accents, deps.materials.field);
    deps.view.add(parts.accents);
  }
}

/** The grass backdrop beyond the bounded town (with a district art's sunken stretch left open). */
function buildBackdrop(parts: DistrictParts, deps: DistrictBuildDeps): void {
  // Backdrop reaches beyond the camera far plane; it is scenery outside the bounded town.
  // A district art's sunken stretch (DistrictArt.backdropHole) must not be covered by it.
  const gully = deps.world.composition.districts.flatMap(d =>
    artsOf(d.id).flatMap(art => (art.backdropHole ? [{ d, hole: art.backdropHole }] : [])),
  )[0];
  let terrain: BufferGeometry = new PlaneGeometry(2400, 2400);
  if (gully) {
    const outer = new Shape([new Vector2(-1200, -1200), new Vector2(1200, -1200), new Vector2(1200, 1200), new Vector2(-1200, 1200)]);
    const {
      d: hole,
      hole: [hx0, hx1, hz0, hz1],
    } = gully;
    const [x0, x1, z0, z1] = [hx0 + hole.origin[0], hx1 + hole.origin[0], hz0 + hole.origin[1], hz1 + hole.origin[1]];
    // The mesh is rotated -90 degrees about X, which maps shape y to world -z.
    outer.holes.push(new Path([new Vector2(x0, -z1), new Vector2(x0, -z0), new Vector2(x1, -z0), new Vector2(x1, -z1)]));
    terrain = new ShapeGeometry(outer);
  }
  parts.ownedGeometry.push(terrain);
  const backdrop = new Mesh(terrain, deps.materials.get('grass'));
  parts.backdrop = backdrop;
  backdrop.rotation.x = -Math.PI / 2;
  backdrop.position.y = -0.12;
  backdrop.receiveShadow = true;
  deps.view.add(backdrop);
}

/** Bound the slice with a visible fence on the actual terrain perimeter (Scene Lab flat ground, boundary rails and posts,
 * district art aprons and puddles). Every collider has matching rails and posts; internal seams stay open. */
function buildPerimeter(parts: DistrictParts, deps: DistrictBuildDeps, lab: DistrictBuildPass['lab']): void {
  const perimeter = new Group();
  perimeter.name = 'slice-perimeter';
  deps.view.add(perimeter);
  if (lab && !lab.glb && lab.ground !== 'grass') buildLabGround(parts, deps, lab.ground);
  const posts = new Map<number, [number, number, number][]>();
  const rails = new Map<string, { token: PaletteToken; layer: number; row: PerimeterBox[] }>();
  const rail = (token: PaletteToken, size: [number, number, number], p: [number, number, number], layer = 0) => {
    const key = `${token}:${layer}`;
    let batch = rails.get(key);
    if (!batch) {
      batch = { token, layer, row: [] };
      rails.set(key, batch);
    }
    batch.row.push([...p, size]);
  };
  for (const fence of lab && !lab.perimeter ? [] : deps.world.boundaries) fenceRails(deps, fence, rail, posts);
  for (const district of deps.world.districts) apronRails(parts, deps, perimeter, district, rail);
  for (const [height, row] of posts) {
    const geometry = new BoxGeometry(0.16, height, 0.16);
    parts.ownedGeometry.push(geometry);
    const batches = batchPerimeterPosts(row, geometry, deps.materials.get('woodWarm'));
    parts.perimeterPosts.push(...batches);
    perimeter.add(...batches);
  }
  for (const { token, layer, row } of rails.values()) {
    const geometry = new BoxGeometry(1, 1, 1);
    parts.ownedGeometry.push(geometry);
    const material = layer ? groundDepth(deps.materials.get(token).frozenCopy(), layer) : deps.materials.get(token);
    if (layer) parts.ownedMaterials.push(material);
    const batches = batchPerimeterPosts(row, geometry, material);
    parts.perimeterPosts.push(...batches);
    perimeter.add(...batches);
  }
}

/** Scene Lab flat ground: one paved slab over the synthetic bounds (the backdrop stays grass). */
function buildLabGround(parts: DistrictParts, deps: DistrictBuildDeps, ground: PaletteToken): void {
  for (const d of deps.world.districts) {
    const xs = d.layout.bounds.map(p => p[0]),
      zs = d.layout.bounds.map(p => p[1]);
    const plane = new PlaneGeometry(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
    parts.ownedGeometry.push(plane);
    const slab = new Mesh(plane, deps.materials.get(ground));
    slab.name = 'scene-ground';
    slab.rotation.x = -Math.PI / 2;
    slab.receiveShadow = true;
    slab.position.set(d.origin[0] + (Math.max(...xs) + Math.min(...xs)) / 2, 0.002, d.origin[1] + (Math.max(...zs) + Math.min(...zs)) / 2);
    deps.view.add(slab);
    slab.updateMatrixWorld(true);
    parts.ground.add(slab);
  }
}

type PerimeterRail = (token: PaletteToken, size: [number, number, number], p: [number, number, number], layer?: number) => void;

/** One boundary collider's rails (concrete barricades or a picket fence) and its posts. */
function fenceRails(
  deps: DistrictBuildDeps,
  fence: DistrictWorld['boundaries'][number],
  rail: PerimeterRail,
  posts: Map<number, [number, number, number][]>,
): void {
  const x = (fence.min[0] + fence.max[0]) / 2,
    z = (fence.min[2] + fence.max[2]) / 2;
  const width = fence.max[0] - fence.min[0],
    depth = fence.max[2] - fence.min[2];
  const height = fence.max[1] - fence.min[1],
    base = fence.min[1];
  if (viewConfigOf(deps.world).district.concreteBoundaries) {
    // Military concrete barricades close the ruined city; the Northgate
    // terrace gets the same visible obstruction as its physics boundary.
    rail('sidewalk', [width, height, depth], [x, base + height / 2, z]);
    rail('schoolBusYellow', [width + 0.02, 0.12, depth + 0.02], [x, fence.max[1] - 0.3, z]);
  } else for (const y of [0.35, height - 0.25]) rail('picketWhite', [width, 0.15, depth], [x, base + y, z]);
  const length = Math.max(width, depth),
    count = Math.ceil(length / 2);
  let row = posts.get(height);
  if (!row) {
    row = [];
    posts.set(height, row);
  }
  for (let i = 0; i <= count; i++)
    row.push([
      width > depth ? fence.min[0] + (length * i) / count : x,
      base + height / 2,
      depth > width ? fence.min[2] + (length * i) / count : z,
    ]);
}

/** A district art's paved aprons, kerbs and extra asphalt surfaces as rails, and its puddles. */
function apronRails(parts: DistrictParts, deps: DistrictBuildDeps, perimeter: Group, district: District, rail: PerimeterRail): void {
  const art = districtArt(district.id),
    aprons = art?.aprons;
  if (!aprons) return;
  const [ox, oz] = district.origin;
  for (const [x, y, z, size] of [...aprons.paving, ...aprons.kerbs]) rail('sidewalk', size, [x + ox, y, z + oz], groundLayers.paving);
  for (const surface of art.surfaces?.(district.decay.placements) ?? []) {
    const xs = surface.polygon.map(p => p[0]),
      zs = surface.polygon.map(p => p[1]),
      minX = Math.min(...xs),
      maxX = Math.max(...xs),
      minZ = Math.min(...zs),
      maxZ = Math.max(...zs);
    rail('asphalt', [maxX - minX, 0.008, maxZ - minZ], [(minX + maxX) / 2 + ox, 0, (minZ + maxZ) / 2 + oz], groundLayers.paving);
  }
  const geometry = new CircleGeometry(1, 9);
  geometry.rotateX(-Math.PI / 2);
  parts.ownedGeometry.push(geometry);
  const puddleMaterial = groundDepth(deps.materials.world('tealDark', 0, false, FrontSide, 1).frozenCopy(), groundLayers.puddle);
  parts.ownedMaterials.push(puddleMaterial);
  const puddles = batchPerimeterPosts(
    aprons.puddles.map(([x, y, z, size]) => [x + ox, y, z + oz, size]),
    geometry,
    puddleMaterial,
  );
  parts.perimeterPosts.push(...puddles);
  perimeter.add(...puddles);
}

/** Placement asset ids are known from the layout JSON: start their downloads now instead of after each multi-megabyte layout
 * GLB has arrived and been parsed. Returns the LODs each asset starts with. */
function prefetchDistrictAssets(
  deps: DistrictBuildDeps,
  focus: { x: number; z: number } | undefined,
  heroAtSpawn: boolean,
): Map<string, Set<Lod>> {
  const initialLods = new Map<string, Set<Lod>>();
  for (const d of deps.world.districts)
    for (const p of d.layout.placements) {
      if (p.minTier > deps.world.composition.tier || p.maxTier < deps.world.composition.tier) continue;
      const distance = focus ? Math.hypot(p.position[0] + d.origin[0] - focus.x, p.position[2] + d.origin[1] - focus.z) : 0;
      const lods = initialLods.get(p.assetId) ?? new Set<Lod>();
      for (const lod of initialDistrictLods(deps.low(), worldAssets[p.assetId]?.category === 'prop', distance, focus !== undefined))
        lods.add(lod);
      initialLods.set(p.assetId, lods);
      // These tiers are required by prepare() before revealing phone play.
      // Start their decode beside the layout GLB, rather than after it finishes.
      if (deps.low() && worldAssets[p.assetId]?.category !== 'prop' && distance <= viewConfigOf(deps.world).loading.routeLodCap)
        deps.registry.prefetch(p.assetId, 'lod1', p.decay);
      if (viewConfigOf(deps.world).loading.routeLodPrepare && !deps.low()) {
        deps.registry.prefetch(p.assetId, 'lod0', p.decay);
        deps.registry.prefetch(p.assetId, 'lod1', p.decay);
      }
      if (heroAtSpawn && focus && distance <= lodPolicy.lod1From) deps.registry.prefetch(p.assetId, 'lod0', p.decay);
    }
  if (heroAtSpawn && focus)
    for (const d of deps.world.districts)
      for (const p of d.decay.placements) {
        if (Math.hypot(p.position[0] + d.origin[0] - focus.x, p.position[2] + d.origin[1] - focus.z) <= lodPolicy.lod1From)
          deps.registry.prefetch(p.assetId, 'lod0', p.decay);
      }
  for (const [id, lods] of initialLods) for (const lod of lods) deps.registry.prefetch(id, lod);
  return initialLods;
}

/** One district: its root, baked layout, placement references, instanced batches, blockers, grass, signs and photo spots. */
async function buildOneDistrict(parts: DistrictParts, deps: DistrictBuildDeps, d: District, pass: DistrictBuildPass): Promise<void> {
  const { seed, lab, initialLods } = pass;
  const root = districtRoot(parts, deps, d);
  const { scenes, arts } = await addBakedLayout(parts, deps, d, root, pass);
  const { references, crowns } = markerReferences(deps, d, scenes[0]);
  applyFrontageEdits(deps, d, references, crowns);
  placementCrowns(d, crowns);
  if (d.layout.terrainChunks?.length || viewConfigOf(deps.world).district.decayReferences || lab)
    placementReferences(deps, d, arts, references);
  // Static vehicles (parked cars, wrecks, the APC) are authored on the y = 0 plane: rest them on the drawn road or paving under their wheels.
  for (const [key, refs] of references)
    if (/^veh\./.test(key)) for (const ref of refs) restOnGround(parts.ground, ref, key.split(':')[0], d.origin);
  for (const [colors, refs] of crowns) deps.foliage.addCrowns(refs, crownTokens.get(colors) ?? ['foliageDark', 'foliageLight'], d.origin);
  await Promise.all([...references].map(([key, refs]) => addInstanceBatch(parts, deps, d, root, key, refs, initialLods)));
  // Dynamic nav-blockers use the same positions/extents as their Rapier colliders.
  for (const blocker of d.blockers) {
    const s = blocker.max.map((v, i) => v - blocker.min[i]),
      p = blocker.min.map((v, i) => (v + blocker.max[i]) / 2);
    box(parts, deps.materials, root, 'woodWarm', s as [number, number, number], p as [number, number, number]);
  }
  const extraSurfaces = districtArt(d.id)?.surfaces;
  const grassLayout = extraSurfaces ? { ...d.layout, surfaces: [...d.layout.surfaces, ...extraSurfaces(d.decay.placements)] } : d.layout;
  for (const grass of Grass.tiles(grassLayout, deps.grassMaterial, seed)) {
    parts.grass.push(grass);
    root.add(grass);
  }
  // A label may outlive its placement in later decay tiers. Only sign buildings
  // that are actually present in this district load.
  const present = new Set(d.decay.placements.map(p => p.id));
  const signPlacements = d.decay.placements.map(p => {
    if (!d.layout.buildings.some(b => b.id === p.id)) return p;
    const ref = [...references.entries()]
      .filter(([key]) => key.startsWith(`${p.assetId}:`))
      .flatMap(([, refs]) => refs)
      .find(r => r.position.distanceToSquared(new Vector3().fromArray(p.position)) < 0.0001);
    return ref ? { ...p, scale: ref.scale.toArray() as [number, number, number], yaw: ref.rotation.y } : p;
  });
  buildFacadeSigns(
    parts,
    root,
    d.id,
    d.origin,
    d.layout.buildings.filter(b => present.has(b.id) && !d.decay.removed.includes(b.id)),
    signPlacements,
    deps.materials,
  );
  for (const spot of d.gameplay.photoSpots) {
    const p = resolvePosition(spot.target, d.layout),
      target: [number, number, number] = [p[0] + d.origin[0], 0, p[1] + d.origin[1]];
    for (const tier of worldTiers)
      parts.spots.set(`${d.id}/W${tier}/${spot.name}`, {
        target,
        position: [target[0] + spot.offset[0], spot.offset[1], target[2] + spot.offset[2]],
      });
  }
}

/** The district's root group and its bounds. */
function districtRoot(parts: DistrictParts, deps: DistrictBuildDeps, d: District): Group {
  const root = new Group();
  root.name = d.id;
  root.position.set(d.origin[0], 0, d.origin[1]);
  root.updateMatrix();
  root.matrixAutoUpdate = false;
  deps.view.add(root);
  parts.districtRoots.push({
    root,
    bounds: new Box3(
      new Vector3(d.origin[0] + Math.min(...d.layout.bounds.map(p => p[0])), -2, d.origin[1] + Math.min(...d.layout.bounds.map(p => p[1]))),
      new Vector3(
        d.origin[0] + Math.max(...d.layout.bounds.map(p => p[0])),
        Math.max(0, ...d.layout.placements.map(p => p.visualAabb.max[1])) + 2,
        d.origin[1] + Math.max(...d.layout.bounds.map(p => p[1])),
      ),
    ),
  });
  return root;
}

/** The baked layout GLBs (per world tier) with the district arts' edits, the frozen ground, the arts' dressing and the
 * terrain chunks. */
async function addBakedLayout(parts: DistrictParts, deps: DistrictBuildDeps, d: District, root: Group, { lab, focus }: DistrictBuildPass) {
  const scenes =
    lab && !lab.glb
      ? []
      : await Promise.all(
          // Preserve legacy W0–W5 loading; W6 geometry is opt-in by an authored layer.
          worldTiers
            .filter(tier => tier <= deps.world.composition.tier && tier <= Math.max(5, ...d.layout.layers.map(layer => layer.tier)))
            .map(tier =>
              deps.registry.glb(
                `/assets/layouts/${d.id}.${tier === 0 ? (d.layout.terrainChunks?.length ? 'horizon' : 'base') : `w${tier}`}.glb`,
              ),
            ),
        );
  const arts = artsOf(d.id);
  const build: DistrictArtBuild = {
    world: deps.world,
    district: d,
    materials: deps.materials,
    ownedMaterials: parts.ownedMaterials,
    keep: (key, part) => {
      if (!parts.artParts.has(key)) parts.artParts.set(key, []);
      parts.artParts.get(key)!.push(part);
    },
  };
  for (const scene of scenes) {
    const clone = cloneLayoutGeometry(scene);
    for (const art of arts) if (art.bakedLayout) parts.ownedGeometry.push(...art.bakedLayout(clone, build));
    // Baked layout nodes never move; avoid recomposing every hidden placement marker each frame.
    clone.traverse(o => {
      o.updateMatrix();
      o.matrixAutoUpdate = false;
    });
    clone.traverse(o => {
      if (d.decay.removed.includes(o.name)) o.visible = false;
    });
    // Baked daisies on paths/paving are dropped (shared soil rule with the sim).
    stripStrayDecorations(clone, d.layout);
    root.add(clone);
    if (d.layout.terrainChunks?.length) parts.terrainHorizon = clone;
  }
  // Base paving (tier 0): roads top out at 5 cm, road paint and kerbs above them; decay-removed nodes are not ground.
  root.updateMatrixWorld(true);
  for (const groundLayer of root.children.slice(-scenes.length)) {
    groundLayer.traverse(o => {
      if (o instanceof Mesh && !(o instanceof InstancedMesh) && o.visible && typeof o.userData.assetId !== 'string') {
        parts.ground.add(o);
        parts.mergedLayout.push(o);
      }
      // Baked ground and placement markers are static in every tier.
      // Their world transforms were composed above; camera frames need no recomposition.
      o.matrixWorldAutoUpdate = false;
    });
    freezeLayout(groundLayer);
  }
  for (const art of arts) if (art.dressing) parts.ownedGeometry.push(...art.dressing(root, build));
  if (d.layout.terrainChunks?.length && scenes.length) {
    parts.terrain = new TerrainView(
      layoutTerrainChunks(d.layout, d.origin),
      d.layout.terrainChunks[0].size,
      id => `/assets/layouts/${d.id}.chunks/${id}.glb`,
      deps.registry,
      deps.low() ? 'low' : 'high',
    );
    deps.view.add(parts.terrain);
    parts.terrain.update(focus ? [focus.x, focus.z] : deps.world.playerStart);
    await parts.terrain.ready();
  }
  return { scenes, arts };
}

/** Instance references and foliage crowns from the baked layout markers (exporter TRS records, else the GLB empties). */
function markerReferences(deps: DistrictBuildDeps, d: District, base: Object3D | undefined) {
  const references = new Map<string, Object3D[]>();
  const crowns = new Map<string, Object3D[]>();
  base?.updateMatrixWorld(true);
  const reference = (o: Pick<Object3D, 'userData' | 'name' | 'matrixWorld'>) => {
    if (
      o.userData.foliageColors &&
      o.userData.minTier <= deps.world.composition.tier &&
      o.userData.maxTier >= deps.world.composition.tier
    ) {
      const key = o.userData.foliageColors.join(':'),
        ref = new Object3D();
      o.matrixWorld.decompose(ref.position, ref.quaternion, ref.scale);
      if (!crowns.has(key)) crowns.set(key, []);
      crowns.get(key)!.push(ref);
    }
    if (
      typeof o.userData.assetId !== 'string' ||
      o.userData.minTier > deps.world.composition.tier ||
      o.userData.maxTier < deps.world.composition.tier
    )
      return;
    const lit = d.decay.lights.includes(o.userData.lightGroup),
      key = `${o.userData.assetId}:${lit}:`;
    const reference = new Object3D();
    reference.userData.placementId = `${d.id}/${o.userData.name ?? o.name}`;
    const first = anchorsFor(o.userData.assetId)[0];
    if (first)
      reference.userData.lightBase = deps.materials.lamps.base(
        placedLightId(d.id, d.origin, o.userData.name ?? o.name, first.name),
        anchorsFor(o.userData.assetId),
      );
    o.matrixWorld.decompose(reference.position, reference.quaternion, reference.scale);
    if (typeof o.userData.tint === 'string') reference.userData.tint = o.userData.tint;
    if (!references.has(key)) references.set(key, []);
    references.get(key)!.push(reference);
  };
  const markers = base?.userData.layoutMarkers as
    | { extras: Record<string, unknown>[]; records: [string, number, number[] | null, number[] | null, number[] | null][] }
    | undefined;
  if (markers) {
    // Exact exporter TRS values and order, without GLTF's per-marker object
    // hierarchy/promises. Only the final instance references are allocated.
    const transform = new Object3D();
    for (const [name, extras, position, rotation, scale] of markers.records) {
      transform.position.fromArray(position ?? [0, 0, 0]);
      transform.quaternion.fromArray(rotation ?? [0, 0, 0, 1]);
      transform.scale.fromArray(scale ?? [1, 1, 1]);
      transform.updateMatrix();
      reference({ name, userData: { name, ...markers.extras[extras] }, matrixWorld: transform.matrix });
    }
  } else base?.traverse(reference);
  return { references, crowns };
}

/** A level that keeps the baked Grove markers draws its few runtime frontage edits (levels/L1/layout.ts) on top: the added
 * hedge rows, and the courier van turned into its passage. */
function applyFrontageEdits(
  deps: DistrictBuildDeps,
  d: District,
  references: Map<string, Object3D[]>,
  crowns: Map<string, Object3D[]>,
): void {
  const frontageEdits = viewConfigOf(deps.world).district.runtimeFrontageEdits;
  if (frontageEdits)
    for (const p of d.decay.placements) {
      if (p.assetId === 'veh.courier-van') {
        for (const [key, refs] of references)
          if (key.startsWith('veh.courier-van:'))
            for (const ref of refs) {
              ref.position.fromArray(p.position);
              ref.rotation.set(0, p.yaw, 0);
            }
      } else if (p.id.startsWith(frontageEdits)) {
        const key = `${p.assetId}:${d.decay.lights.includes(p.lightGroup)}:`,
          ref = new Object3D();
        ref.position.fromArray(p.position);
        ref.rotation.y = p.yaw;
        ref.scale.fromArray(p.scale);
        if (!references.has(key)) references.set(key, []);
        references.get(key)!.push(ref);
        // Hedge foliage is drawn as crowns, as the placement path does.
        for (const crown of worldAssets[p.assetId]?.foliage?.crowns ?? []) {
          const colors = worldAssets[p.assetId].foliage!.colors.join(':'),
            c = new Object3D(),
            [cx, cy, cz] = crown.position.map((v, a) => v * p.scale[a]);
          c.position.set(
            p.position[0] + cx * Math.cos(p.yaw) + cz * Math.sin(p.yaw),
            p.position[1] + cy,
            p.position[2] - cx * Math.sin(p.yaw) + cz * Math.cos(p.yaw),
          );
          c.scale.set(crown.radius[0] * p.scale[0], crown.radius[1] * p.scale[1], crown.radius[2] * p.scale[2]);
          if (!crowns.has(colors)) crowns.set(colors, []);
          crowns.get(colors)!.push(c);
        }
      }
    }
}

/** Crowns need placement identities to follow fire and checkpoint state: build them from the resolved placements, including
 * runtime layout edits. */
function placementCrowns(d: District, crowns: Map<string, Object3D[]>): void {
  crowns.clear();
  for (const p of d.decay.placements)
    for (const crown of worldAssets[p.assetId]?.foliage?.crowns ?? []) {
      const key = worldAssets[p.assetId].foliage!.colors.join(':'),
        ref = new Object3D();
      const [cx, cy, cz] = crown.position.map((v, a) => v * p.scale[a]);
      ref.position.set(
        p.position[0] + cx * Math.cos(p.yaw) + cz * Math.sin(p.yaw),
        p.position[1] + cy,
        p.position[2] - cx * Math.sin(p.yaw) + cz * Math.cos(p.yaw),
      );
      ref.scale.set(crown.radius[0] * p.scale[0], crown.radius[1] * p.scale[1], crown.radius[2] * p.scale[2]);
      ref.userData.placementId = `${d.id}/${p.id}`;
      if (!crowns.has(key)) crowns.set(key, []);
      crowns.get(key)!.push(ref);
    }
}

/** Author their dressing (and its per-placement decay variants) in the loaded layout copy: the references use those
 * placements, rather than the unchanged baked GLB empties. */
function placementReferences(
  deps: DistrictBuildDeps,
  d: District,
  arts: readonly DistrictArt[],
  references: Map<string, Object3D[]>,
): void {
  references.clear();
  for (const p of d.decay.placements) {
    const lit = d.decay.lights.includes(p.lightGroup),
      key = `${p.assetId}:${lit}:${p.decay ?? ''}`;
    const reference = new Object3D();
    reference.position.fromArray(p.position);
    reference.rotation.y = p.yaw;
    reference.scale.fromArray(p.scale);
    if (p.highOnly) reference.userData.highOnly = true;
    reference.userData.placementId = `${d.id}/${p.id}`;
    const first = anchorsFor(p.assetId)[0];
    if (first)
      reference.userData.lightBase = deps.materials.lamps.base(placedLightId(d.id, d.origin, p.id, first.name), anchorsFor(p.assetId));
    if (p.tint) reference.userData.tint = p.tint;
    const scatter = arts.reduce<number | undefined>((index, art) => index ?? art.scatterIndex?.(p.id), undefined);
    if (scatter !== undefined) reference.userData.scatter = scatter;
    if (!references.has(key)) references.set(key, []);
    references.get(key)!.push(reference);
  }
}

/** One instance key's batches: machine-gun nests, non-world dressing, or the hero/near/far LOD batches. */
async function addInstanceBatch(
  parts: DistrictParts,
  deps: DistrictBuildDeps,
  d: District,
  root: Group,
  key: string,
  refs: Object3D[],
  initialLods: DistrictBuildPass['initialLods'],
): Promise<void> {
  const [id, power, variant] = key.split(':'),
    decay = variant || undefined;
  if (id === 'prop.hmg-nest') return addMachineGuns(parts, deps, root, id, power, decay, refs);
  if (!worldAssets[id]) return addDressingBatch(parts, deps, d, root, id, power, decay, refs);
  return addLodBatch(parts, deps, d, root, id, power, decay, refs, initialLods);
}

/** HMG nests keep their authored gun/muzzle hierarchy (one clone per placement). */
async function addMachineGuns(
  parts: DistrictParts,
  deps: DistrictBuildDeps,
  root: Group,
  id: string,
  power: string,
  decay: string | undefined,
  refs: Object3D[],
): Promise<void> {
  const prototype = await deps.registry.asset(id, power === 'true', deps.low() ? 'lod2' : 'lod0', decay);
  for (const ref of refs) {
    const nest = prototype.clone(true);
    nest.position.copy(ref.position);
    nest.quaternion.copy(ref.quaternion);
    nest.scale.copy(ref.scale);
    root.add(nest);
    const gun = nest.getObjectByName('gun'),
      muzzle = nest.getObjectByName('muzzle');
    if (gun && muzzle) parts.machineGuns.push({ root: nest, gun, muzzle });
  }
}

/** Non-world dressing (decals, kits, emergency vehicles) has no LOD bands: the low tier takes its LOD2 when authored. */
async function addDressingBatch(
  parts: DistrictParts,
  deps: DistrictBuildDeps,
  d: District,
  root: Group,
  id: string,
  power: string,
  decay: string | undefined,
  refs: Object3D[],
): Promise<void> {
  const prototype = await deps.registry.asset(id, power === 'true', deps.low() ? 'lod2' : 'lod0', decay);
  const batch = new InstancedGroup(prototype, refs.slice(), deps.instanceCapacity ?? refs.length);
  if (deps.low() && viewConfigOf(deps.world).district.lowBatchShadowsOff)
    batch.traverse(node => {
      if (node instanceof Mesh) node.castShadow = false;
    });
  const box = new Box3().setFromObject(prototype),
    bounds = box.getBoundingSphere(new Sphere()),
    size = box.getSize(new Vector3());
  parts.dressingEntries.push({
    id,
    batch,
    refs,
    origin: d.origin,
    center: bounds.center,
    radius: bounds.radius,
    foot: { cx: bounds.center.x, cz: bounds.center.z, hx: size.x / 2, hz: size.z / 2 },
    height: size.y,
  });
  parts.dressingBatches.push(batch);
  root.add(batch);
  freezeBatch(batch);
}

/** A world asset's hero/near/far batches (initial tiers, corn, phone-tier shadows, windows, interior liners). */
async function addLodBatch(
  parts: DistrictParts,
  deps: DistrictBuildDeps,
  d: District,
  root: Group,
  id: string,
  power: string,
  decay: string | undefined,
  refs: Object3D[],
  initialLods: DistrictBuildPass['initialLods'],
): Promise<void> {
  const corn = id === 'veg.corn-block';
  const nearLoaded = corn && deps.low() ? true : (initialLods.get(id)?.has('lod1') ?? true);
  const farLoaded = initialLods.get(id)?.has('lod2') ?? true;
  const prototypes = await Promise.all(
    [nearLoaded ? 'lod1' : 'lod2', farLoaded ? 'lod2' : 'lod1'].map(lod =>
      deps.registry.asset(id, power === 'true', lod as 'lod1' | 'lod2', decay),
    ),
  );
  // A level uses the shared vertex-attribute instancing path; live counts stay
  // unchanged while shader code no longer depends on placement capacity.
  const capacity = Math.max(refs.length, deps.instanceCapacity ?? refs.length);
  // Corn keeps one visible tier per quality; make it resident before the
  // first draw so a late placeholder replacement cannot pop an entire field.
  const cornHero = corn && !deps.low();
  const heroPrototype = cornHero ? await deps.registry.asset(id, power === 'true', 'lod0', decay) : prototypes[0];
  const hero = new InstancedGroup(heroPrototype, refs.slice(), capacity),
    near = new InstancedGroup(prototypes[0], refs.slice(), capacity),
    far = new InstancedGroup(prototypes[1], refs.slice(), capacity);
  // Distant low-tier props keep their shaded production art without a shadow draw.
  if (deps.low())
    far.traverse(node => {
      if (node instanceof Mesh) node.castShadow = false;
    });
  // Phone tier: a building heavier than 30k triangles per placement would be drawn twice (view + shadow) for little shade.
  if (deps.low()) {
    let triangles = 0;
    prototypes[0].traverse(node => {
      if (node instanceof Mesh) triangles += (node.geometry.index?.count ?? node.geometry.getAttribute('position').count) / 3;
    });
    if (triangles > 30000)
      for (const batch of [hero, near])
        batch.traverse(node => {
          if (node instanceof Mesh) node.castShadow = false;
        });
  }
  for (const batch of [hero, near, far]) {
    batch.name = `inst:${id}`;
    parts.batches.push(batch);
    root.add(batch);
    freezeBatch(batch);
    batch.traverse(o => {
      if (o instanceof Mesh && o.name === 'window-light') parts.windows.push(o);
    });
  }
  const footBox = new Box3().setFromObject(prototypes[0]),
    dimensions = footBox.getSize(new Vector3()),
    footCenter = footBox.getCenter(new Vector3());
  parts.lodBatches.push({
    foot: { cx: footCenter.x, cz: footCenter.z, hx: dimensions.x / 2, hz: dimensions.z / 2 },
    hero,
    near,
    far,
    refs,
    id,
    decay,
    lit: power === 'true',
    loaded: cornHero,
    nearLoaded,
    farLoaded,
    heroShown: cornHero ? 'lod0' : nearLoaded ? 'lod1' : 'lod2',
    bands: [],
    origin: d.origin,
    height: dimensions.y,
    radius: Math.hypot(dimensions.x, dimensions.y, dimensions.z) * 0.55,
    half: Math.max(dimensions.x, dimensions.z) / 2,
  });
  if (linedBuildings(id)) {
    const liner = interiorLiner(id, refs, deps.materials);
    root.add(liner.mesh);
    parts.ownedGeometry.push(liner.geometry);
  }
}

function restOnGround(ground: GroundField, ref: Object3D, id: string, origin: [number, number]): void {
  const size = (manifest as AssetDef[]).find(a => a.id === id)?.dimensions;
  if (!size || ref.position.y > 0.01 || /^veh\.(train|helicopter)/.test(id)) return;
  const hx = size.x * ref.scale.x * 0.32,
    hz = size.z * ref.scale.z * 0.4,
    c = Math.cos(ref.rotation.y),
    s = Math.sin(ref.rotation.y);
  const heights = [
    [hx, hz],
    [hx, -hz],
    [-hx, hz],
    [-hx, -hz],
  ]
    .map(([x, z]) => ground.height(origin[0] + ref.position.x + x * c + z * s, origin[1] + ref.position.z - x * s + z * c))
    .filter((h): h is number => h !== null)
    .sort((a, b) => a - b);
  if (heights.length < 2) return;
  // Median of the four wheel spots: a lane stripe or a kerb under one wheel does not lift the whole car.
  const middle = heights.length / 2,
    height = heights.length % 2 ? heights[Math.floor(middle)] : (heights[middle - 1] + heights[middle]) / 2;
  ref.position.y = Math.max(ref.position.y, height);
}
function box(
  parts: DistrictParts,
  materials: Materials,
  root: Group,
  token: PaletteToken,
  size: [number, number, number],
  p: [number, number, number],
  shadow = true,
): void {
  const geometry = new BoxGeometry(...size);
  parts.ownedGeometry.push(geometry);
  const mesh = new Mesh(geometry, materials.get(token));
  mesh.position.fromArray(p);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  root.add(mesh);
}
/** One static facade sign per distinct authored facility name, packed into one atlas and one mesh. */
function buildFacadeSigns(
  parts: DistrictParts,
  root: Group,
  district: string,
  origin: [number, number],
  buildings: { id: string; assetId: string; label: string; aabb: { min: number[]; max: number[] } }[],
  placements: { id: string; position: [number, number, number]; yaw: number; scale: [number, number, number] }[],
  materials: Materials,
): void {
  // A district art's freestanding signs (DistrictArt.freestandingSigns) stand on two posts in front of their building.
  const freestanding = (id: string) => artsOf(district).some(art => art.freestandingSigns?.some(prefix => id.startsWith(prefix)));
  const generic =
    /^(?:.*\bhouse|residential fringe|countryside|city edge|next city|farm outbuilding|outbuilding|building|kessler's cellar)$/i;
  const chosen = new Map<string, (typeof buildings)[number]>();
  // These assets already carry named physical signs in their authored LODs. The fire station keeps its own
  // "SUNSET GROVE / FIRE DEPT" board; a second "Fire Station 3" atlas board over it flipped with the see-through cut.
  for (const building of buildings)
    if (
      !/^bld\.(gas-station|maple-hardware|school|substation|fire-station):/.test(building.id) &&
      (!building.id.startsWith('bld.joes-diner:') || building.label.trim().toLowerCase() === 'food court') &&
      (!generic.test(building.label.trim()) ||
        building.label.trim().toLowerCase() === 'primate house' ||
        building.label.trim().toLowerCase() === 'reptile house') &&
      !chosen.has(building.label.trim().toLowerCase())
    )
      chosen.set(building.label.trim().toLowerCase(), building);
  const rows = [...chosen.values()];
  if (!rows.length) return;
  const cellW = 512,
    cellH = 128,
    columns = 4,
    canvas = document.createElement('canvas');
  canvas.width = cellW * columns;
  canvas.height = cellH * Math.ceil(rows.length / columns);
  const ctx = canvas.getContext('2d')!;
  const positions: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  rows.forEach((b, i) => {
    const x = i % columns,
      y = Math.floor(i / columns),
      px = x * cellW,
      py = y * cellH;
    ctx.fillStyle = '#17242b';
    ctx.fillRect(px + 2, py + 2, cellW - 4, cellH - 4);
    ctx.strokeStyle = '#c4d2d2';
    ctx.lineWidth = 6;
    ctx.strokeRect(px + 8, py + 8, cellW - 16, cellH - 16);
    const title = b.label.trim().replace(/(^|\s)\S/g, c => c.toUpperCase());
    ctx.fillStyle = '#f5f3e9';
    ctx.font = b.id.startsWith('bld.cure-lab-main:') ? '600 96px Arial, sans-serif' : '600 60px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, px + cellW / 2, py + cellH / 2, cellW - 50);
    parts.signs.push(title);
    const min = b.aabb.min,
      max = b.aabb.max;
    const width = Math.max(0.95, Math.min(2.35, (max[0] - min[0]) * 0.46));
    const height = 0.58,
      cx = (min[0] + max[0]) / 2,
      z = max[2] + 0.045;
    const cy = Math.max(1.65, Math.min(3.1, min[1] + (max[1] - min[1]) * 0.55));
    const base = positions.length / 3,
      u0 = (px + 1) / canvas.width,
      u1 = (px + cellW - 1) / canvas.width;
    const v0 = 1 - (py + cellH - 1) / canvas.height,
      v1 = 1 - (py + 1) / canvas.height;
    if (b.id.startsWith('bld.cure-lab-main:')) {
      // The vestibule wall above the canopy backs the full board.
      const faceX = cx + 13.705,
        cz = (min[2] + max[2]) / 2,
        signY = 4.1,
        halfWidth = 2.3,
        halfHeight = 0.19;
      positions.push(
        faceX,
        signY - halfHeight,
        cz + halfWidth,
        faceX,
        signY - halfHeight,
        cz - halfWidth,
        faceX,
        signY + halfHeight,
        cz - halfWidth,
        faceX,
        signY + halfHeight,
        cz + halfWidth,
      );
    } else if (b.id.startsWith('bld.supermarket:') || b.id.startsWith('bld.pharmacy:')) {
      const p = placements.find(row => row.id === b.id)!;
      const market = b.id.startsWith('bld.supermarket:');
      const c = Math.cos(p.yaw),
        s = Math.sin(p.yaw),
        faceZ = (market ? 4.563 : 3.22) * p.scale[2];
      const vertex = (side: number, vertical: number) => {
        const x = side * 1.1 * p.scale[0];
        positions.push(
          p.position[0] + c * x + s * faceZ,
          p.position[1] + (3.1 + vertical * 0.2) * p.scale[1],
          p.position[2] - s * x + c * faceZ,
        );
      };
      vertex(-1, -1);
      vertex(1, -1);
      vertex(1, 1);
      vertex(-1, 1);
    } else if (freestanding(b.id)) {
      const p = placements.find(row => row.id === b.id)!;
      const c = Math.cos(p.yaw),
        s = Math.sin(p.yaw),
        faceZ = 5.1 * p.scale[2];
      const vertex = (side: number, vertical: number) => {
        const x = (3 + side * 1.1) * p.scale[0];
        positions.push(
          p.position[0] + c * x + s * faceZ,
          p.position[1] + (1.65 + vertical * 0.3) * p.scale[1],
          p.position[2] - s * x + c * faceZ,
        );
      };
      vertex(-1, -1);
      vertex(1, -1);
      vertex(1, 1);
      vertex(-1, 1);
    } else if (b.id.startsWith('bld.gym:')) {
      // The camera-facing entrance is on local +Z; a tree screens the +X side.
      const p = placements.find(row => row.id === b.id)!;
      const c = Math.cos(p.yaw),
        s = Math.sin(p.yaw),
        faceZ = 7.05 * p.scale[2];
      const vertex = (side: number, vertical: number) => {
        const x = side * 1.5 * p.scale[0];
        positions.push(
          p.position[0] + c * x + s * faceZ,
          p.position[1] + (3.2 + vertical * 0.35) * p.scale[1],
          p.position[2] - s * x + c * faceZ,
        );
      };
      vertex(-1, -1);
      vertex(1, -1);
      vertex(1, 1);
      vertex(-1, 1);
    } else if (b.id.startsWith('bld.joes-diner:')) {
      // The Food Court reuses the diner lot; its low entrance monument is not tree-screened.
      const p = placements.find(row => row.id === b.id)!;
      const c = Math.cos(p.yaw),
        s = Math.sin(p.yaw),
        faceX = 1.405 * p.scale[0];
      const vertex = (side: number, vertical: number) => {
        const z = (4.2175 + side * 1.35) * p.scale[2];
        positions.push(
          p.position[0] + c * faceX + s * z,
          p.position[1] + (2.24 + vertical * 0.9) * p.scale[1],
          p.position[2] - s * faceX + c * z,
        );
      };
      vertex(1, -1);
      vertex(-1, -1);
      vertex(-1, 1);
      vertex(1, 1);
    } else if (
      /^bld\.(garage-detached|hospital|mainstreet-brick|park-lodge|zoo-gate|police|police-station|cure-security-post|cure-motor-shelter|cure-warehouse):/.test(
        b.id,
      )
    ) {
      // These entrance headers and fascia face local +X; rotate with the lot.
      // The hospital LOD2 board covers the unlettered top row of its entrance directory.
      const p = placements.find(row => row.id === b.id)!;
      const garage = b.id.startsWith('bld.garage-detached:'),
        lodge = b.id.startsWith('bld.park-lodge:'),
        zoo = b.id.startsWith('bld.zoo-gate:'),
        police = b.id.startsWith('bld.police-station:');
      const legacyPolice = b.id.startsWith('bld.police:'),
        hospital = b.id.startsWith('bld.hospital:'),
        mall = b.id.startsWith('bld.mainstreet-brick:');
      const security = b.id.startsWith('bld.cure-security-post:'),
        motor = b.id.startsWith('bld.cure-motor-shelter:'),
        warehouse = b.id.startsWith('bld.cure-warehouse:');
      const c = Math.cos(p.yaw),
        s = Math.sin(p.yaw),
        faceX =
          (garage
            ? 1.53
            : hospital
              ? 10.54
              : mall
                ? 2.86
                : lodge
                  ? 3.955
                  : zoo
                    ? 4.75
                    : police
                      ? 4.19
                      : legacyPolice
                        ? (4.19 * 10) / 12
                        : security
                          ? 4.69
                          : motor
                            ? 4.45
                            : warehouse
                              ? 12.61
                              : 2.785) * p.scale[0],
        y =
          p.position[1] +
          (garage
            ? 3.25
            : hospital
              ? 3.09
              : mall
                ? 5.6
                : lodge
                  ? 2.64
                  : zoo
                    ? 3.21
                    : police
                      ? 2.96
                      : legacyPolice
                        ? (2.96 * 5) / 6.85
                        : security
                          ? 4.38
                          : motor
                            ? 4.3
                            : warehouse
                              ? 5.75
                              : 2.84) *
            p.scale[1];
      const vertex = (side: number, vertical: number) => {
        const localZ =
          (garage
            ? side * 0.7
            : zoo
              ? side * 0.9
              : police
                ? 3 + side * 1.2
                : legacyPolice
                  ? 1.5 + side * 0.6
                  : hospital
                    ? -8 + side * 2.35
                    : mall
                      ? -0.025 + side * 0.525
                      : security
                        ? -0.25 + side * 1.1
                        : lodge || motor || warehouse
                          ? side * 1.1
                          : -0.65 + side * 0.55) * p.scale[2];
        positions.push(
          p.position[0] + c * faceX + s * localZ,
          y +
            vertical *
              (garage
                ? 0.09
                : lodge
                  ? 0.075
                  : zoo || police
                    ? 0.17
                    : legacyPolice
                      ? (0.17 * 5) / 6.85
                      : hospital
                        ? 0.35
                        : mall
                          ? 0.25
                          : motor
                            ? 0.2
                            : warehouse
                              ? 0.1
                              : 0.12) *
              p.scale[1],
          p.position[2] - s * faceX + c * localZ,
        );
      };
      vertex(1, -1);
      vertex(-1, -1);
      vertex(-1, 1);
      vertex(1, 1);
    } else if (b.id.startsWith('bld.reptile-house:')) {
      // Replace the lettering on the authored entrance board, on the +X face.
      const faceX = cx + 5.08,
        cz = (min[2] + max[2]) / 2,
        y = min[1] + 3;
      positions.push(faceX, y - 0.28, cz + 1.2, faceX, y - 0.28, cz - 1.2, faceX, y + 0.28, cz - 1.2, faceX, y + 0.28, cz + 1.2);
    } else
      positions.push(
        cx - width / 2,
        cy - height / 2,
        z,
        cx + width / 2,
        cy - height / 2,
        z,
        cx + width / 2,
        cy + height / 2,
        z,
        cx - width / 2,
        cy + height / 2,
        z,
      );
    uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  const indicesBySign = rows.map((_, i) => indices.slice(i * 6, i * 6 + 6));
  // The lodge entrance marker is freestanding; its two posts share the sign batch.
  rows.forEach((b, i) => {
    if (!freestanding(b.id)) return;
    const p = placements.find(row => row.id === b.id)!,
      c = Math.cos(p.yaw),
      s = Math.sin(p.yaw);
    const uvX = ((i % columns) * cellW + 24) / canvas.width,
      uvY = 1 - (Math.floor(i / columns) * cellH + 24) / canvas.height;
    const vertex = (x: number, y: number, z: number) => [
      p.position[0] + c * x * p.scale[0] + s * z * p.scale[2],
      p.position[1] + y * p.scale[1],
      p.position[2] - s * x * p.scale[0] + c * z * p.scale[2],
    ];
    const face = (vertices: number[][]) => {
      const n = positions.length / 3;
      for (const v of vertices) {
        positions.push(...v);
        uvs.push(uvX, uvY);
      }
      indicesBySign[i].push(n, n + 1, n + 2, n, n + 2, n + 3);
    };
    for (const x of [2.05, 3.95]) {
      const x0 = x - 0.06,
        x1 = x + 0.06,
        z0 = 5.04,
        z1 = 5.16;
      face([vertex(x0, 0, z1), vertex(x1, 0, z1), vertex(x1, 1.4, z1), vertex(x0, 1.4, z1)]);
      face([vertex(x1, 0, z0), vertex(x0, 0, z0), vertex(x0, 1.4, z0), vertex(x1, 1.4, z0)]);
      face([vertex(x0, 0, z0), vertex(x0, 0, z1), vertex(x0, 1.4, z1), vertex(x0, 1.4, z0)]);
      face([vertex(x1, 0, z1), vertex(x1, 0, z0), vertex(x1, 1.4, z0), vertex(x1, 1.4, z1)]);
    }
  });
  // The zoo board stands clear of raised original lettering; two short brackets
  // connect it to the old entrance panel without adding a draw call.
  rows.forEach((b, i) => {
    if (!b.id.startsWith('bld.reptile-house:')) return;
    const cx = (b.aabb.min[0] + b.aabb.max[0]) / 2,
      cz = (b.aabb.min[2] + b.aabb.max[2]) / 2;
    const x0 = cx + 4.755,
      x1 = cx + 5.08,
      y0 = b.aabb.min[1] + 2.96,
      y1 = b.aabb.min[1] + 3.04;
    const uvX = ((i % columns) * cellW + 24) / canvas.width,
      uvY = 1 - (Math.floor(i / columns) * cellH + 24) / canvas.height;
    const face = (vertices: number[][]) => {
      const n = positions.length / 3;
      for (const v of vertices) {
        positions.push(...v);
        uvs.push(uvX, uvY);
      }
      indicesBySign[i].push(n, n + 1, n + 2, n, n + 2, n + 3);
    };
    for (const z of [cz - 1.1, cz + 1.1]) {
      const z0 = z - 0.04,
        z1 = z + 0.04;
      face([
        [x0, y0, z0],
        [x1, y0, z0],
        [x1, y0, z1],
        [x0, y0, z1],
      ]);
      face([
        [x0, y1, z1],
        [x1, y1, z1],
        [x1, y1, z0],
        [x0, y1, z0],
      ]);
      face([
        [x0, y0, z0],
        [x0, y1, z0],
        [x1, y1, z0],
        [x1, y0, z0],
      ]);
      face([
        [x0, y0, z1],
        [x1, y0, z1],
        [x1, y1, z1],
        [x0, y1, z1],
      ]);
    }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(new Uint16BufferAttribute(indicesBySign.flat(), 1).setUsage(DynamicDrawUsage));
  geometry.computeVertexNormals();
  parts.signBatches.push({
    geometry,
    district,
    origin,
    ids: rows.map(b => b.id),
    indicesBySign,
    supports: rows.map(b => ({ asset: b.assetId, position: placements.find(p => p.id === b.id)!.position })),
    visible: 'uninitialized',
  });
  parts.ownedGeometry.push(geometry);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.generateMipmaps = true;
  parts.textures.push(texture);
  const material = materials.shaded(sampleTexture(texture).rgb.mul(2.5));
  material.side = DoubleSide;
  parts.ownedMaterials.push(material);
  const mesh = new Mesh(geometry, material);
  mesh.name = 'facility-signs';
  mesh.frustumCulled = true;
  root.add(mesh);
}
/** Baked layout transforms are immutable after attachment. Visibility and
 * material cutaways remain live, but rendering need not revisit every child matrix. */
function freezeLayout(root: Object3D): void {
  root.updateWorldMatrix(true, true);
  root.traverse(node => {
    node.matrixAutoUpdate = false;
    node.matrixWorldAutoUpdate = false;
  });
  root.updateMatrixWorld = () => {};
}
/** Batch placement matrices (doors, roofs, physics props) live in instance buffers.
 * The batch's own transform stays fixed under the district's immutable origin. */
export function freezeBatch(batch: InstancedGroup): void {
  batch.visible = batch.references.length > 0;
  batch.freezeWorld();
}
/** Placement/crown data is read from the source GLB below. Its cloned empty
 * markers draw nothing, but otherwise enter every frame's matrix/shadow walk. */
/** Keep the source markers for reference assembly without allocating a second
 * copy of thousands of invisible leaves that would immediately be discarded. */
function cloneLayoutGeometry<T extends Object3D>(root: T): T {
  const clone = root.clone(false);
  for (const child of root.children) {
    if (!(child instanceof Mesh) && !child.children.length && (typeof child.userData.assetId === 'string' || child.userData.foliageColors))
      continue;
    clone.add(cloneLayoutGeometry(child));
  }
  return clone;
}
