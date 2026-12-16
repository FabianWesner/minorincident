/** Infected crowd definitions, shared prepared geometry cache and frame sample types. */
import { crowdTexture } from '../characters/crowdTexture';
import { dogCoats } from '../../data/dogAppearance';
import { type CrowdViewConfig } from '../../presentation/levelPresentation';
import { isCrowdVariant, outfitRigs } from '../crowdModels';
import { cloneCrowdGeometry } from '../characters/cloneCrowdGeometry';
import { CrowdLocomotion } from '../characters/CrowdLocomotion';
import { CrowdFigureProbe } from '../characters/CrowdFigureProbe';
import {
  BufferGeometry,
  Float32BufferAttribute,
  IcosahedronGeometry,
  Color,
  Group,
  InterleavedBufferAttribute,
  InstancedMesh,
  MeshLambertNodeMaterial,
} from 'three/webgpu';
import manifest from '../../assets/manifest.json' with { type: 'json' };
import { humanInfected, infectedDefinitions } from '../../data/infected';
import type { EntitySnapshot } from '../../sim/world/types';
import { bakeInfected } from '../characters/bakeInfected';
import { alphaCrowdClips } from '../characters/crowdClipNames';
import { CrowdPosePalette } from '../characters/CrowdPosePalette';

import type { CrowdMaterials } from './CrowdMaterials';
import type { CrowdFigures } from './CrowdFigures';

export interface Batch {
  asset: string;
  animal: boolean;
  locomotion: CrowdLocomotion;
  probe: CrowdFigureProbe;
  poses: CrowdPosePalette;
  mesh: InstancedMesh;
  state: InterleavedBufferAttribute;
  tint: InterleavedBufferAttribute;
  shirt: Color;
  strideScale: number;
  standingScale: number;
  windup: number;
  texture: import('three').DataTexture;
  count: number;
  lod: string;
  role: string;
}
export type CrowdDef = { id: string; asset: string; windup: number; decay?: string; enclosureAnimal?: true };
export type CrowdLod = 'lod0' | 'lod1' | 'lod2';
/** Simulation ticks a hit flash may last at most (Vfx pulses for 0.1 s = 6 ticks at 60 Hz). */
export const hitFlashTicks = 8;
/** Arena boss flash/flinch: 0.18 s of render time (Vfx), capped in sim ticks for the same paused-stepping reason. */
export const bossHitFlashTicks = 12;
/** Active infected at which far bodies drop to the flat LOD2 (draw budget). */
export const denseCrowdLod2 = 100;
/** In such a dense crowd (high tier) the nearest bodies big enough for LOD1 keep it. At 100+ active every body, also the ring
 * around the courier or the APC, used to fall to LOD2: flat, rim-lit, blue "ghosts". 40 x ~1.7k triangles is within the budget. */
export const denseNearLod1 = 40;
export const humanRoles = new Set(humanInfected.map(def => def.id));
export const dogDef = infectedDefinitions.find(def => def.dogLook)!;
export const dogAsset = dogDef.asset,
  creamDogAsset = `${dogAsset}.cream`;
export const alphaAsset = infectedDefinitions.find(def => def.alpha)!.asset;
export const megaCycleRate = 2.2;
export function tierGait(b: {
  speed?: number;
  tier?: string;
  human?: { tier: string };
}): 'infected-frail' | 'infected-lurch' | 'infected-sprint' {
  const tier = b.human?.tier ?? b.tier,
    speed = b.speed ?? 5;
  if (tier === 'frail' || tier === 'athletic' || tier === 'average')
    return tier === 'frail' ? 'infected-frail' : tier === 'athletic' ? 'infected-sprint' : 'infected-lurch';
  return speed >= 5.35 ? 'infected-sprint' : speed >= 4.4 && speed < 4.92 ? 'infected-frail' : 'infected-lurch';
}
export type BakedBatch = ReturnType<typeof bakeInfected>;
export type PreparedBatch = BakedBatch & { corpse: BufferGeometry | null; corpseClip?: BakedBatch['clip'] };
export const preparedBatches = new Map<string, PreparedBatch>();
export const preparedBatchLimit = 48;
export const cloneBatchGeometry = cloneCrowdGeometry;
export function ashGeometry(): BufferGeometry {
  const geometry = new IcosahedronGeometry(0.5, 0),
    normals = geometry.getAttribute('normal'),
    colors: number[] = [];
  for (let i = 0; i < normals.count; i++) {
    const shade = 0.6 + 0.4 * Math.max(0, normals.getY(i));
    colors.push(shade, shade, shade);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return geometry;
}
export function crowdDefinitions(models: Set<string>, animals: string[]) {
  const nativeAssets = new Set(infectedDefinitions.map(d => d.asset));
  const variants = manifest.filter(a => isCrowdVariant(a, nativeAssets));
  const healthyDefinitions = animals.map(species => ({
    ...infectedDefinitions.find(d => d.id === `infected.${species}`)!,
    id: `healthy.${species}`,
    asset: `amb.${species}`,
  }));
  // Healthy amb.* assets are catalog props, so register their real rigs explicitly as animated crowds.
  const dogDefinitions = dogCoats.slice(1).map(coat => ({ ...dogDef, id: `${dogAsset}.${coat}`, decay: coat }));
  return [
    ...dogDefinitions,
    ...Object.entries(outfitRigs).map(([id, asset]) => ({ ...infectedDefinitions[0], id, asset })),
    ...healthyDefinitions,
    ...[...models].map(model => ({ ...infectedDefinitions[0], id: model, asset: model })),
    ...infectedDefinitions,
    { ...infectedDefinitions[0], id: 'infected.patient-zero', asset: 'npc.patient-zero-courier' },
    ...variants.map(a => ({ ...infectedDefinitions[0], id: a.id, asset: a.id })),
  ].filter(def => manifest.find(asset => asset.id === def.asset)?.crowdSkin);
}
export type CrowdClip = (typeof alphaCrowdClips)[number];
export type CrowdFigure = EntitySnapshot & { combat: NonNullable<EntitySnapshot['combat']> };
export type FigurePick = NonNullable<ReturnType<CrowdFigures['figureBatch']>>;
export type FigureState = ReturnType<CrowdFigures['figureState']>;
export type FigureClip = ReturnType<CrowdFigures['figureClip']>;
export type AnimalClip = ReturnType<CrowdFigures['animalClip']>;
export type FigurePhase = ReturnType<CrowdFigures['figurePhase']>;
export type FigurePlace = ReturnType<CrowdFigures['figurePlace']>;
export type FigureLayers = ReturnType<CrowdFigures['figureLayers']>;
export interface BatchLook {
  readonly def: { id: string; asset: string; windup: number; decay?: string; enclosureAnimal?: true };
  readonly lod: CrowdLod;
  readonly key: string;
  readonly role: string;
  readonly asset: string;
  readonly crowd: CrowdViewConfig;
  readonly atlas: ReturnType<typeof crowdTexture>;
  readonly healthy: boolean;
  readonly human: boolean;
  readonly alpha: boolean;
  readonly regularAlpha: boolean;
  readonly capacity: number;
  readonly enclosureBoss: boolean;
  readonly textured: boolean;
  readonly skinAlbedo: boolean;
  readonly infectedAtlas: boolean;
  readonly corpseLod: CrowdLod;
  readonly model: Group;
}
export type BatchSurface = ReturnType<CrowdMaterials['batchSurface']>;
export type SurfaceColor = ReturnType<CrowdMaterials['surfaceColor']>;
export type SurfaceGlow = ReturnType<CrowdMaterials['surfaceGlow']>;
export type CrowdMaterial = MeshLambertNodeMaterial;
export type SharedSkin = ReturnType<CrowdMaterials['batchMaterial']>['sharedSkin'];
