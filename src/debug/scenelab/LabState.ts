import { type LevelVehicleMotion } from '../../sim/level/levelTools';
/** Per-scene probe ledgers and authored actor state shared by Scene Lab services. */
import { Mesh, Object3D, Raycaster, Vector3, type SkinnedMesh } from 'three';
import { AssetRegistry } from '../../render/assets/registry';
import { type HouseEmergence } from '../../sim/outbreak/HouseEmergence';
import { type InfectedDef } from '../../data/infected';
import { type Doorway } from '../../data/buildingDoors';
import { type BuiltScene, type CameraSpec, type SceneSpec } from './spec';
import { type StaticClip, type TriangleSet } from './geometry';
import { Walker } from '../../sim/bot/Walker';
import { LabActor, Hit } from './labTypes';

/** Per-scene probe ledgers and authored actor state, shared by Scene Lab services. */
export class LabState {
  convoyOverlapFrames = 0;
  animalLimbs = { samples: 0, gapMaxCm: 0, frame: -1, actor: null as string | null };
  corgiTongue = {
    idleSamples: 0,
    idleOutFrames: 0,
    firstIdleOut: -1,
    movingSamples: 0,
    movingInFrames: 0,
    firstMovingIn: -1,
    rest: 0,
    moving: 0,
    lastRun: -Infinity,
  };
  courierAttachments = {
    samples: 0,
    gapMaxCm: 0,
    frame: -1,
    worst: null as string | null,
    worstAt: null as number[] | null,
    attachments: 0,
  };
  spec: SceneSpec | null = null;
  built: BuiltScene | null = null;
  frame = 0;
  readonly actors = new Map<string, LabActor>();
  readonly vehicles = new Map<string, number>();
  /** `trace`: per-frame vehicle samples (frame, x, y, z, yaw deg, pitch/roll deg of the presented body, ground under it). */
  vehicleMotion = new Map<string, LevelVehicleMotion & {
      ride?: unknown;
      tiltMaxDeg?: number;
      tiltFrame?: number;
      slipMaxDeg?: number;
      slipFrame?: number;
      darkFrames?: number;
      firstDarkFrame?: number;
      x?: number;
      z?: number;
    }>();
  vehicleTrack = new Map<string, number[][]>();
  camera: CameraSpec | null = null;
  /** Frames in which a building/prop placement was drawn from a coarser stand-in mesh than its selected LOD band (lod-pop). */
  placeholders = { frames: 0, firstFrame: -1, assets: new Set<string>() };
  perf: {
    drawCalls: number;
    triangles: number;
    shadowDrawCalls: number;
    shadowTriangles: number;
    stepMs: number;
    categories: Record<string, number>;
    /** Face animation (emotion/faceBudget.ts), running totals: CPU ms, faces animated, faces considered (people + infected). */
    faceMs?: number;
    faces?: number;
    faceCandidates?: number;
  }[] = [];
  specials: { frame: number; sourceId: number; move: string; stage: string }[] = [];
  hits = new Map<string, Hit>();
  /** Actor pairs whose torsos/heads interpenetrate (worst depth, frame, sampled-frame count). */
  bodies = new Map<string, { a: string; b: string; depthCm: number; frame: number; count: number }>();
  attackOverlap = { depthCm: 0, frame: 0, actor: '' };
  readonly gunBodyHits = new Map<string, Hit>();
  heldPropSamples = 0;
  heldPropClips = new Map<string, StaticClip & { actor: string; frame: number }>();
  /** Small hand props (mug, phone) per actor: lowest drawn prop centre between hip (0) and shoulders (1), and the straightest
   * right arm (shoulder-wrist distance over arm length), per LOD band. PO 10-13 "Coffee cup still wrong" (seated, low tier). */
  /** Frames the solid-occluder courier hole was open, its largest radius and low props drawn with a cut material. */
  seeThroughOpen = {
    frames: 0,
    solidRadiusMax: 0,
    occluders: [] as string[],
    cutLowProps: [] as string[],
    cutPlacements: [] as string[],
  };
  holds = new Map<
    string,
    {
      prop: string;
      samples: number;
      heightMin: number;
      heightFrame: number;
      straightMax: number;
      straightFrame: number;
      lods: Record<string, number>;
    }
  >();
  companion = { overlapMaxCm: 0, overlapFrame: 0, runLagMaxM: 0, runLagFrame: 0, samples: 0, runningSamples: 0 };
  /** Hand-over choreographies in progress (actor id -> route, start frame, pause). */
  handovers = new Map<string, { route: { x: number; z: number }[]; length: number; start: number; pause: number; face?: number }>();
  /** Door gate per doored placement: frames an actor stood in the aperture/leaf sweep while the door was not fully open. */
  doors = new Map<
    string,
    { way: Doorway; closedFrames: number; firstClosedFrame: number | null; inDoorwayFrames: number; maxOpen: number }
  >();
  staticSets: TriangleSet[] | null = null;
  metroClosed = 0;
  staticClips: StaticClip[] | null = null;
  visible: { frame: number; sim: Record<string, number>; drawn: Record<string, number> } | null = null;
  /** Drawn tyre bottom against the drawn ground per vehicle wheel: `${vehicle}|${wheel}` -> gap range (spawn frames 0-2 excluded). */
  wheels = new Map<
    string,
    {
      vehicle: string;
      wheel: number;
      gapMinCm: number;
      gapMaxCm: number;
      minFrame: number;
      maxFrame: number;
      at: number[];
      samples: number;
      surface: string | null;
      rayCheckCm: number;
    }
  >();
  propSinkMaxCm = 0;
  propGroundSamples = 0;
  wheelTrack = new Map<string, (number | string)[][]>();
  /** Hub heights of every wheel over the last two frames, the worst one-frame spike (up then down, or down then up: the smaller
   * of the two moves) and the largest one-frame move, per `${vehicle}|${wheel}`. */
  hubs = new Map<string, { last: number[]; spikeCm: number; spikeFrame: number; stepCm: number; stepFrame: number }>();
  /** Courier bike presence: frames its sim entity was in view, frames it was then not drawn (or drawn > 0.6 m off its sim spot). */
  bike = { inViewFrames: 0, missedFrames: 0, offFrames: 0, maxOffsetCm: 0, firstMissedFrame: -1 };
  groundMeshes: Mesh[] | null = null;
  readonly ray = new Raycaster();
  readonly registry = new AssetRegistry(() => {});
  readonly log: string[] = [];
  readonly point = new Vector3();
  /** `emerge`: the game's house emergence (HouseEmergence) running in the scene; residents become actors `<id>-N`. */
  emergence: (HouseEmergence & { count: number; stagger: [number, number]; start: number; base: string; openFrame: number | null }) | null =
    null;

  /** Build and load a scene; returns the resolved placements/actors so a caller can address them by id. */
  readonly barOverrides = new Map<InfectedDef, boolean | undefined>();
  readonly playerWalker = new Walker();
  readonly clicks: {
    frame: number;
    tick: number;
    actor: string;
    part: string;
    picked: string | null;
    until: number;
    started: number | null;
  }[] = [];
  /** Per-frame probes: foot/torso tracks, LOD and visibility of every actor; bone-vs-prop clipping every 3rd frame. */
  /**
   * Infected pursuit QA, per L1-brain infected actor:
   * `stuckRunMax` longest run of frames it should be moving (chasing beyond arm's reach, searching, attracted, wandering to a
   * goal; not pausing, winding up, biting, staggered or emerging) yet moves < 0.1 m/s; `lostNearFrames` frames it is not
   * chasing/attacking although the living courier is within 6 m in clear line of sight; `overshootMaxM` how far it got ahead
   * of a courier running > 2 m/s while chasing her (along her running direction).
   */
  readonly pursuit = new Map<
    string,
    { stuckRun: number; stuckRunMax: number; stuckFrame: number; lostNearFrames: number; overshootMaxM: number }
  >();
  attacks = { courier: 0, swings: 0, firstFrame: -1, bites: 0, firstBiteFrame: -1, hull: 0, hullHits: 0 };
  aim: {
    intent: { x: number; z: number } | null;
    shots: { frame: number; attackId: number; errorDeg: number }[];
    hit: Set<number>;
  } = { intent: null, shots: [], hit: new Set() };
  propPenetration = new Map<string, { actor: string; prop: string; run: number; max: number; frames: number }>();
  propPenetrationSamples = 0;
  propPenetrationTick = -1;
  readonly paws = new WeakMap<Object3D, { node: Object3D; local: Vector3 }>();
  readonly weightedSoles = new WeakMap<Object3D, { body: SkinnedMesh; vertices: number[] }>();
  megaProbeModels = new Map<number, string | undefined>();
}
