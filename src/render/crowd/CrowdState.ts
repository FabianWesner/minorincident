/** Retained infected crowd render caches, meshes and per-agent presentation state. */
import { K9Vest } from '../characters/K9Vest';
import { type CrowdViewConfig, viewConfigOf } from '../../presentation/levelPresentation';
import type { CrowdAccessories } from '../characters/CrowdAccessories';
import { CrowdVisibility } from '../CrowdVisibility';
import { StaticCorpses } from '../characters/StaticCorpses';
import { CrowdFootwork } from '../characters/CrowdLocomotion';
import { AnimalMoves } from '../characters/AnimalMoves';
import { InfectedMoves } from '../characters/InfectedMoves';
import { GaitPhase } from '../characters/GaitPhase';
import {
  BoxGeometry,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  MeshLambertNodeMaterial,
  MeshBasicNodeMaterial,
  Frustum,
  Sphere,
  Vector3,
} from 'three/webgpu';
import { texture as sampleTexture } from 'three/tsl';
import { poseTexture } from '../assets/crowd';
import type { Materials } from '../Materials';
import { AssetRegistry } from '../assets/registry';
import type { EntitySnapshot } from '../../sim/world/types';
import type { SimWorld } from '../../sim/root/SimWorld';
import { AlphaMoves } from '../characters/AlphaMoves';
import { MotionPresentation, crowdTurnRate } from '../characters/MotionPresentation';
import { regularInfectedModels } from '../../data/crowdAppearance';
import { MotionPhase } from '../characters/MotionPhase';
import { EntityCache } from '../EntityCache';
import { Batch, CrowdDef, CrowdLod, BakedBatch, ashGeometry } from './shared';
import { alphaLookAssets } from '../../data/alphaLooks';

const crowdDrawLimit = 30;
const fixedEffectDraws = 4;
export const foregroundLimit = 8;
const lowForegroundLimit = 4;
const closePortraitMetres = 5;

export class CrowdState extends Group {
  registry!: AssetRegistry;
  readonly definitions = new Map<string, CrowdDef>();
  readonly pairedAnimalModels = new Set<string>();
  readonly plannedLods = new Map<string, CrowdLod[]>();
  streaming = false;
  streamingReady?: Promise<void>;
  streamRevision = -1;
  streamX = Infinity;
  streamZ = Infinity;
  warmBatch?: (batch: import('three').Object3D) => Promise<void>;
  /** Restore epoch for the per-id caches below (EntityCache). */
  readonly epoch = (): number => this.world.entities.restoreEpoch;
  readonly modelAliases = new Map<string, string>();
  readonly pending = new Map<string, Promise<void>>();
  readonly heroSlots = new Map<string, InstancedMesh>();
  readonly visibility = new CrowdVisibility(this.epoch);
  private readonly heroRoles = new Set<string>();
  readonly heroIds = new Set<number>();
  readonly previousHeroes = new Set<number>();
  readonly nearest: { id: number; distance: number; role: string }[] = [];
  readonly nearBodies: { id: number; distance: number }[] = [];
  readonly nearIds = new Set<number>();
  readonly heroBands = new EntityCache<boolean>(this.epoch);
  readonly rolePixels = new Map<string, number>();
  readonly roleLods = new Map<string, 'lod1' | 'lod2'>();
  readonly frustum = new Frustum();
  readonly projection = new Matrix4();
  readonly arenaScale = new Vector3(1.4, 1.4, 1.4);
  readonly flinchScale = new Vector3();
  readonly shadowMatrix = new Matrix4();
  readonly bounds = new Sphere(new Vector3(), 1);
  disposed = false;
  readonly batches = new Map<string, Batch>();
  readonly sharedSkinMaterials = new Map<
    string,
    { material: MeshLambertNodeMaterial; pose: ReturnType<typeof poseTexture>; atlas: ReturnType<typeof sampleTexture> }
  >();
  readonly transform = new Matrix4();
  /** Displayed turn rate cap (rad/s): sim facing snaps become stepped turns. */
  readonly presentation = new MotionPresentation(crowdTurnRate, this.epoch);
  readonly motion = new MotionPhase(this.epoch);
  readonly gait = new GaitPhase(this.epoch);
  /** Courier footwork for the infected inside the close pixel band (budgeted per frame; phones solve fewer). */
  readonly footwork = new CrowdFootwork(40, this.epoch);
  readonly footBands = new EntityCache<'lod1' | 'lod2'>(this.epoch);
  readonly moves = new InfectedMoves(this.epoch);
  readonly alphaMoves = new AlphaMoves(this.epoch);
  readonly silhouette = new Vector3();
  readonly animalMoves = new AnimalMoves(this.epoch);
  readonly staticCorpses = new StaticCorpses();
  sharedDogCoats = false;
  readonly dogCoatTints = [new Color(0, 0, 0), new Color(1, 0, 0)];
  readonly ashTint = new Color('#171713');
  readonly ashSwatch = new Color();
  readonly charAsh = new Color('#302d29');
  readonly corpseGeometry = new Map<string, BufferGeometry>();
  readonly corpseClips = new Map<string, BakedBatch['clip']>();
  entityRevision = -1;
  frozenRevision = -1;
  readonly figures: EntitySnapshot[] = [];
  k9Vest?: K9Vest;
  shadows!: InstancedMesh;
  readonly feedback = new EntityCache<{ mask: number; strength: number; at: number }>(this.epoch);
  readonly caps = new InstancedMesh(new BoxGeometry(0.18, 0.06, 0.18), new MeshBasicNodeMaterial({ color: '#b3121f' }), 1750);
  /** A metal nail beside the planted foot for each currently pinned infected. */
  readonly nails = new InstancedMesh(new BoxGeometry(0.07, 0.38, 0.07), new MeshBasicNodeMaterial({ color: '#c4c8c5' }), 350);
  ashHeaps: InstancedMesh<BufferGeometry, MeshLambertNodeMaterial> = new InstancedMesh(
    ashGeometry(),
    new MeshLambertNodeMaterial({ color: '#ffffff', vertexColors: true }),
    2800,
  );
  ashBones: InstancedMesh<BufferGeometry, MeshLambertNodeMaterial> = new InstancedMesh(
    new CapsuleGeometry(0.025, 0.24, 2, 6).rotateZ(Math.PI / 2),
    new MeshLambertNodeMaterial({ color: '#423a32' }),
    700,
  );
  goreEnabled = true;
  texturedCaps = 0;
  cullDistance = 60;
  readonly logs: { id: string; reason: string }[] = [];
  /** Scene Lab probe: frozen corpses as drawn (feet position). */
  readonly deadFeet = new EntityCache<{ id: number; x: number; y: number; z: number }>(this.epoch);
  /** Grant full-detail slots in distance order after reserving background draws. */
  protected assignForeground(): number {
    // Variant batches consume the same E07 draw budget as archetypes. Keep the four fixed effects in reserve;
    // dense mixed hordes use LOD1 instead of adding an extra LOD0 draw for every near model.
    this.heroRoles.clear();
    const heroDrawBudget = Math.max(0, crowdDrawLimit - fixedEffectDraws - this.rolePixels.size);
    // Small groups can afford close portraits on both tiers. In a LOW
    // horde reserve any slots past the closest four for large Alpha faces.
    const crowded = this.nearBodies.length > foregroundLimit;
    for (let rank = 0; rank < this.nearest.length; rank++) {
      const e = this.nearest[rank];
      if (this.low && rank >= lowForegroundLimit) {
        if (e.distance > closePortraitMetres) break;
        if (crowded && !alphaLookAssets.includes(this.definitions.get(e.role)!.asset)) continue;
      }
      if (this.heroRoles.has(e.role) || this.heroRoles.size < heroDrawBudget) {
        this.heroIds.add(e.id);
        this.heroRoles.add(e.role);
      }
    }
    return heroDrawBudget;
  }
  /** Share the tier choice between page warm-up and the last moving pose.
   * Printed coats need their own high-detail mesh and matching UV atlas. */
  nearCorpseTier(key: string, asset: string, ordinaryHuman: boolean): CrowdLod | undefined {
    if (this.pairedAnimalModels.has(key)) return 'lod0';
    // The street cast loses fingers and entire facial features on the reduced
    // mesh. Freeze the same surface the player saw during the close fall.
    if (regularInfectedModels.some(id => id === asset)) return this.low ? 'lod1' : 'lod0';
    if (ordinaryHuman) return this.low ? 'lod1' : 'lod0';
    return undefined;
  }
  get staged(): boolean {
    return /^L(?:[1-9]|10)$/.test(this.world.scenario ?? '') && !!this.world.systems.missions;
  }
  /** Corpses persist until a level/checkpoint resets their sim IDs. */
  get corpseTicks(): number {
    return Infinity;
  }
  get crowd(): CrowdViewConfig {
    return viewConfigOf(this.world).crowd;
  }
  constructor(
    public world: SimWorld,
    public low = false,
    public shading?: Materials,
    public accessories?: CrowdAccessories,
    public sharedRegistry?: AssetRegistry,
  ) {
    super();
  }
}
