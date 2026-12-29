/** Retained civilian batch pose attributes, rig transforms, caches and routine state. */
import { type CrowdSurfaceBinding } from '../../../characters/crowdTexture';
import type { CrowdAccessories } from '../../../characters/CrowdAccessories';
import { CrowdVisibility } from '../../../CrowdVisibility';
import { StaticCorpses } from '../../../characters/StaticCorpses';
import { CrowdFootwork } from '../../../characters/CrowdFootwork';
import { CrowdLocomotion } from '../../../characters/CrowdLocomotion';
import { InfectedMoves } from '../../../characters/InfectedMoves';
import { GaitPhase } from '../../../characters/GaitPhase';
import { CrowdFigureProbe } from '../../../characters/CrowdFigureProbe';
import { Color, Group, InstancedMesh, InterleavedBufferAttribute, Matrix4, Quaternion, Vector3, type DataTexture } from 'three/webgpu';
import type { Materials } from '../../../Materials';
import { AssetRegistry } from '../../../assets/registry';
import type { SimWorld } from '../../../../sim/root/SimWorld';
import { RoutineProps } from '../../RoutineProps';
import type { CrowdClip } from '../../../assets/crowd';
import { CrowdPosePalette } from '../../../characters/CrowdPosePalette';
import { MotionPresentation, crowdTurnRate } from '../../../characters/MotionPresentation';
import { CrowdGunAim } from '../../../characters/GunAim';
import { MotionPhase } from '../../../characters/MotionPhase';
import { EntityCache, fixedEpoch } from '../../../EntityCache';
import { ConversationPosition } from '../shared';
export class CivilianState extends Group {
  street?: import('../../../GroundField').StreetHeight;
  readonly corpses = new StaticCorpses();
  readonly probe = new CrowdFigureProbe();
  locomotion!: CrowdLocomotion;
  gunAim!: CrowdGunAim;
  poses!: CrowdPosePalette;
  mesh!: InstancedMesh;
  releaseMaterial?: () => void;
  bakedClip!: CrowdClip;
  sculpted = false;
  panicPanel = false;
  readonly hand = new Matrix4();
  readonly gunDirection = new Vector3();
  readonly squashScale = new Vector3(1.16, 0.08, 1.16);
  readonly carryRotation = new Quaternion();
  readonly carryScale = new Vector3();
  readonly carryDirection = new Vector3();
  readonly carryFore = new Matrix4();
  readonly tilt = new Matrix4();
  readonly spoutPoint = new Vector3();
  gripTriangles: Float32Array = new Float32Array();
  gripReach = 0.07;
  cupHands?: Record<'L' | 'R', Float32Array>;
  texture!: DataTexture;
  readonly transform = new Matrix4();
  readonly sway = new Matrix4();
  readonly epoch = (): number => this.world.entities.restoreEpoch;
  readonly motion = new MotionPhase(this.epoch);
  strideScale = 1;
  seatHipCorrection = 0;
  capacity!: number;
  corpseLod!: 'lod0' | 'lod1' | 'lod2';
  frame!: InterleavedBufferAttribute;
  tint!: InterleavedBufferAttribute;
  /** Infection overlay per instance: x skin blend toward warm pallor, y eye glow, z blood (2 selects turned skin, negative for grip); w is the
   * displayed pose-atlas row. Packed so the draw stays within WebGPU's 8 vertex buffers (a separate `_pose_frame`
   * buffer made the pipeline invalid: every pedestrian vanished on WebGPU while props and shadows still drew). */
  overlay!: InterleavedBufferAttribute;
  readonly shirt = new Color();
  registry?: AssetRegistry;
  surface?: CrowdSurfaceBinding;
  source = 'glb';
  readonly deadFeet = new EntityCache<{ id: number; x: number; y: number; z: number }>(this.epoch);
  /** lod2 = the far band; lod1 = the near band; lod0 = the few closest figures (CrowdVisibility heroes). */
  get distant(): boolean {
    return this.lod === 'lod2';
  }
  constructor(
    public world: SimWorld,
    public model: string,
    public lod: 'lod0' | 'lod1' | 'lod2',
    public visibility: CrowdVisibility,
    public shading?: Materials,
    public props?: RoutineProps,
    public gait = new GaitPhase(),
    public footwork = new CrowdFootwork(),
    public moves = new InfectedMoves(),
    public presentation = new MotionPresentation(crowdTurnRate),
    public accessories?: CrowdAccessories,
    public sharedRegistry?: AssetRegistry,
    public conversationPositions = new EntityCache<ConversationPosition>(fixedEpoch),
    public lowTier: () => boolean = () => false,
  ) {
    super();
  }
}
