import { SightLine } from '../../game/sightLine';
/** Retained visual effect pools, random streams, clocks and feedback ledgers. */
import { type TelegraphThreat } from '../telegraphPriority';
import { Group, type BufferGeometry } from 'three/webgpu';
import { Rng } from '../../../core/Rng';
import type { TelegraphKind } from '../../../sim/world/types';
import type { SimWorld } from '../../../sim/root/SimWorld';
import { NailStream } from '../NailStream';
import { FxPool } from '../FxPool';
import { GibPool } from '../GibPool';
import type { VehicleFeedbackEvent } from '../VehicleFeedback';
import { HitStop } from '../HitStop';
import { Blasts } from '../Blasts';
import { EntityCache } from '../../EntityCache';
import { Gore, VfxTargets } from './shared';
import { LureMarkers } from '../LureMarkers';
export class VfxState extends Group {
  protected readonly specialStateListeners = new Set<() => void>();
  /** Subscribe to special-state presentation updates. */
  onSpecialState(listener: () => void): () => void {
    this.specialStateListeners.add(listener);
    return () => { this.specialStateListeners.delete(listener); };
  }
  /** Restore epoch for the per-id caches below (EntityCache). */
  readonly epoch = (): number => this.world.entities.restoreEpoch;
  readonly nails = new NailStream();
  readonly particles = new FxPool(2048, 'particle');
  readonly decals = new FxPool(600, 'ground', undefined, true);
  readonly surfaceSplats = new FxPool(64, 'wall', undefined, true);
  readonly telegraphs = new FxPool(256, 'ground', undefined, false, true);
  readonly waves = new FxPool(16, 'ground');
  gibs!: GibPool;
  readonly hitStop = new HitStop();
  /** E27 seven-beat blasts, fires, smoke columns/clouds, car parts and bullet time. */
  blasts!: Blasts;
  readonly e15Blast = { tick: -1, x: 0, z: 0 };
  rng!: Rng;
  goreRng!: Rng;
  flashUntil = 0;
  flashNear = 1;
  /** One reusable edge feather veil: no stacking, central player and HUD stay clear. */
  readonly featherVeil = typeof document === 'undefined' ? null : document.createElement('div');
  /** One transient, screen-space bearing for a scream whose source is outside the camera. */
  readonly screamBearing = typeof document === 'undefined' ? null : document.createElement('div');
  screamUntil = 0;
  screamAt = { x: 0, z: 0 };
  obstruction = { remainingTicks: 0, opacity: 0 };
  readonly pools = [this.particles, this.decals, this.surfaceSplats, this.telegraphs, this.waves];
  readonly landings = Array.from({ length: 384 }, () => ({ at: Infinity, x: 0, y: 0, z: 0, size: 0, color: 0 }));
  landingCursor = 0;
  flameSource: { id: number; until: number; direction: { x: number; z: number } } | null = null;
  readonly flameSourceSlot = { id: 0, until: 0, direction: { x: 0, z: 0 } };
  readonly flameTraceDirection = { x: 0, y: 0, z: 0 };
  readonly flameFallbackMuzzle = { x: 0, y: 0, z: 0 };
  flameEmberAt = 0;
  readonly ashPuffAt = new EntityCache<number>(this.epoch);
  lastSpray = { actionId: '', direction: { x: 1, z: 0 }, droplets: 0, chunks: 0, gravity: 9.81 };
  readonly stops: (() => void)[] = [];
  readonly tells = new Map<number, TelegraphThreat & { kind: TelegraphKind; spawned: number; endTick: number; sourceId?: number; color?: number }>();
  /** Per-attack cue counter for the animal telegraph effects (dust, stamps, eye glint), keyed by attack id. */
  readonly animalCues = new Map<number, number>();
  readonly hitIds = new Uint32Array(512);
  readonly hitUntil = new Float64Array(512);
  readonly hitPeak = new Float32Array(512);
  /** Arena bosses: 0 for everyone else, else the extra flash amplitude (0..0.9) added on top of 1 for the boss marker. */
  readonly hitBoss = new Float32Array(512);
  hitCount = 0;
  hitCursor = 0;
  /** alpha-white: start time of each target's last hit flash. Sustained fire (a soldier line, pellets) re-flashed
   * every 0.1 s and left Alphas a permanent white mass; a target flashes at most once per rest period. */
  readonly hitStarted = new EntityCache<number>(this.epoch);
  readonly vehicles = new EntityCache<VehicleFeedbackEvent>(this.epoch);
  enabled = true;
  colorblind = false;
  gore: Gore = 'Full';
  flashReduction = false;
  quality: 'high' | 'low' = 'high';
  time = 0;
  coverage = 0;
  detached = 0;
  dismemberedKills = 0;
  kills = 0;
  lastExplosionRadius = 0;
  readonly tracerRounds = new WeakMap<object, number>();
  readonly sightLine = new SightLine();
  readonly shots: { sourceId: number; tick: number; muzzle: number[]; tracerStart: number[]; end: number[] }[] = [];
  warnedMuzzle = false;
  lastMuzzleLight = -1;
  /** Explicit render clock. Paused test stepping uses this without advancing the sim. */
  waterClock = 0;
  get flash(): number {
    return this.enabled
      ? Math.max(Math.max(0, (this.flashUntil - this.time) / 0.1) * (this.flashReduction ? 0.12 : 0.6) * this.flashNear, this.blasts.flash)
      : 0;
  }
  readonly lureMarkers: LureMarkers;
  /** Short ground pulse ring out to a lure's radius. */
  lurePulse(x: number, z: number, radius: number): void {
    const ground = this.world.systems.districts?.groundHeight(x, z) ?? 0;
    this.waves.spawn(this.time, 1.2, x, ground + 0.05, z, 0, 0, 0, radius * 2, 8, 0xffd166, 1);
  }
  constructor(
    public world: SimWorld,
    public targets: VfxTargets,
    public geometries?: { limb: BufferGeometry; head: BufferGeometry },
  ) {
    super();
    this.lureMarkers = new LureMarkers(world);
    this.add(this.lureMarkers);
  }
}
