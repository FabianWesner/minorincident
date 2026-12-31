/** Retained blast meshes, pool attributes, particle cursors and fire-source ledgers. */
import { Frustum, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { Rng } from '../../../core/Rng';
import type { SimWorld } from '../../../sim/root/SimWorld';
import { FxPool } from '../FxPool';
import { EntityCache } from '../../EntityCache';
import { Column, Glow, BlastHost, PuffSource, PUFFS, FIREBALLS, DEBRIS, JET_FLAMES, wind } from './shared';
export class BlastState extends Group {
  /** Restore epoch for the per-id caches below (EntityCache). */
  readonly epoch = (): number => this.world.entities.restoreEpoch;
  readonly clock = uniform(0);
  /** Fireball/glow emissive scale; flash reduction lowers it. */
  readonly heat = uniform(1);
  readonly windNode = uniform(new Vector3(wind.x, 0, wind.z));
  readonly playerNode = uniform(new Vector3(-1000, 1, -1000));
  /** Feathers the low ground mist (heat < -1.5) into a soft plane (`softGroundMist`). */
  readonly softMist = uniform(0);
  readonly sunNode = uniform(new Vector3(0.45, 0.78, 0.43).normalize());
  fireballs!: InstancedMesh;
  fb!: Record<string, InstancedBufferAttribute>;
  puffs!: InstancedMesh;
  pf!: Record<string, InstancedBufferAttribute>;
  flames!: InstancedMesh;
  fl!: Record<string, InstancedBufferAttribute>;
  glows!: InstancedMesh;
  gl!: Record<string, InstancedBufferAttribute>;
  debris!: InstancedMesh;
  db!: Record<string, InstancedBufferAttribute>;
  parts!: InstancedMesh;
  columnShadows!: InstancedMesh;
  readonly scorch = new FxPool(64, 'ground', undefined, false, false, true);
  rng!: Rng;
  readonly puffSources = new Set<PuffSource>();
  // Storage is fixed. A draw can end well before the allocation limit.
  fireballCap = FIREBALLS;
  puffCap = PUFFS;
  fbCursor = 0;
  puffCursor = 0;
  debrisCursor = 0;
  readonly poolOverwrites = { fireballs: 0, chunks: 0 };
  readonly debrisExpiry = new Float64Array(DEBRIS);
  farmFogNext = 0;
  puffExpiry = new Float64Array(PUFFS);
  fbExpiry = new Float64Array(FIREBALLS);
  readonly frustum = new Frustum();
  readonly projection = new Matrix4();
  readonly sourcePoint = new Vector3();
  readonly columns: Column[] = [];
  readonly fireColumns = new EntityCache<Column>(this.epoch);
  readonly vehicleColumns = new EntityCache<Column>(this.epoch);
  readonly cloudColumns = new EntityCache<Column>(this.epoch);
  readonly glowList: Glow[] = [];
  readonly partMatrix = new Matrix4();
  readonly quat = new Quaternion();
  readonly pos = new Vector3();
  readonly scl = new Vector3();
  readonly hoodTurn = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
  time = 0;
  flashPeak = 0;
  flashAt = -1;
  /** Closeness of the blast being spawned to the courier (0 beyond 5.5 m, 1 within 1.5 m); dims its lobes (fbStyle.w). */
  closeness = 0;
  bullet = { scale: 1, remaining: 0, progress: 0 };
  flames4Hz = -1;
  /** The district's accent fires were burning before the courier arrived (DistrictArt.burningOnArrival). */
  burningOnArrival!: boolean;
  readonly smokeCamera = new Vector3(Infinity, Infinity, Infinity);
  glowCount = 0;
  /** Latest flamethrower discharge; a short hold bridges discrete sim attacks into one visible jet. */
  flameJet: { x: number; y: number; z: number; dx: number; dz: number; range: number; until: number; seed: number } | null = null;
  readonly jetBirth = new Float64Array(JET_FLAMES).fill(-Infinity);
  readonly jetX = new Float32Array(JET_FLAMES);
  readonly jetY = new Float32Array(JET_FLAMES);
  readonly jetZ = new Float32Array(JET_FLAMES);
  readonly jetDX = new Float32Array(JET_FLAMES);
  readonly jetDZ = new Float32Array(JET_FLAMES);
  readonly jetRange = new Float32Array(JET_FLAMES);
  jetCursor = 0;
  jetNext = 0;
  jetStopped = false;
  jetLight: { remove(): void; move?(x: number, z: number): void } | null = null;
  nozzleLight: { remove(): void; move?(x: number, z: number): void } | null = null;
  nozzleLightX = Infinity;
  nozzleLightZ = Infinity;
  jetLightX = Infinity;
  jetLightZ = Infinity;
  quality: 'high' | 'low' = 'high';
  flashReduction = false;
  slowMotion = true;
  blasts = 0;
  static readonly debrisColors = [0x2a2422, 0x4b4038, 0x6e6a64, 0x7c3a22, 0x3b3a3d];
  frameFlames = 0;
  frameGlows = 0;
  frameReserved = 0;
  frameShadows = 0;
  frameSun: { x: number; y: number; z: number } = this.sunNode.value;
  frameHorizontal = 0;
  readonly heatBlasts: { x: number; y: number; z: number; radius: number; born: number }[] = [];
  readonly heatOut = Array.from({ length: 8 }, () => ({ x: 0, y: 0, z: 0, radius: 0, strength: 0 }));
  get flash(): number {
    return this.flashAt < 0 ? 0 : this.flashPeak * Math.max(0, 1 - (this.time - this.flashAt) / 0.16);
  }
  constructor(
    public world: SimWorld,
    public host: BlastHost,
  ) {
    super();
  }
}
