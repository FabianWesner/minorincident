import { ticks } from '../../core/maths';
import { setupL2Release, setupL6Subway, setupL3Rendezvous, setupL4Convoy, setupL7Group } from './missionFixtures';
import { spawnSetPiece } from '../../sim/missions/kit/setPiece';
import { l3 } from '../../levels/L3/data';
import { cure, curePursuitRoute } from '../../levels/L10/district';
import { cureEncounters, cureEncounterSlots, cureEncounterSpot } from '../../levels/L10/encounters';
import { cureReached } from '../../levels/L10/CureFront';
import { levelTenMission } from '../../levels/L10/mission';
import { resolveCampaignMission } from '../../sim/missions/campaignMission';
import type { Mission } from '../../sim/missions/Mission';
import { convoyFootprint, convoyOverlaps } from '../../levels/L4/L4ConvoyClearance';
import { preset } from '../../sim/progression/Campaign';
import { applyCampaign } from '../../sim/progression/apply';
import { completeCampaignLevel } from '../../sim/progression/carryover';
import { levelNineMission } from '../../levels/L9/mission';
import { crowdVariety } from '../../render/characters/CrowdAppearance';
import { propFootprint } from '../../sim/interact/PropSystem';
import {
  Box3,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Raycaster,
  Vector3,
  type BufferAttribute,
  type InstancedMesh,
  type InterleavedBufferAttribute,
  type SkinnedMesh,
} from 'three';
import { ArmyCheckpointBoom } from '../../levels/L3/ArmyCheckpointBoom';
import { l2 } from '../../levels/L2/data';
import manifest from '../../assets/manifest.json' with { type: 'json' };
import type { AssetDef } from '../../assets/types';
import { AssetRegistry } from '../../render/assets/registry';
import { assetUrl } from '../../render/assets/assetUrl';
import { addHighwayRailJoints } from '../../render/assets/highwayRailJoints';
import { openFireStationBays } from '../../render/assets/fireStationBays';
import type { Game } from '../../Game';
import type { DistrictLayout, Point } from '../../content/districts/types';
import type { CivilianActivity } from '../../sim/npc/types';
import type { EntitySnapshot } from '../../sim/world/types';
import type { SimWorld } from '../../sim/root/SimWorld';
import { emptyInput, type InputFrame } from '../../core/InputFrame';
import { SimPhase } from '../../core/EventBus';
import { l2TruckPath } from '../../levels/L2/data';
import { levelTwoLayouts } from '../../levels/L2/layout';
import { levelEightLayouts } from '../../levels/L8/layout';
import { levelTenLayouts } from '../../levels/L10/layout';
import { L2TruckDrive, truckPoseAt, truckBodyOverlap, truckWallOverlap, type TruckRideState } from '../../levels/L2/L2TruckDrive';
import { installGroveOutbreak } from '../../levels/grove/outbreak';
import { doorExit, emergeResident, layoutHouseDoors, walkResidents, type HouseEmergence } from '../../sim/outbreak/HouseEmergence';
import { standNear } from '../../sim/npc/gardening';
import { seatAnchor } from '../../sim/npc/seats';
import { allyState } from '../../sim/npc/types';
import { infectedDef, type InfectedDef } from '../../data/infected';
import { l4 } from '../../levels/L4/data';
import { cameraFraming } from '../../data/cameraFraming';
import { levelThreeLayouts } from '../../levels/L3/layout';
import { levelFourLayouts } from '../../levels/L4/layout';
import { levelSevenLayouts } from '../../levels/L7/layout';
import { levelFiveLayouts } from '../../content/districts/fairhaven/aftermathLayout';
import { inside } from '../../content/districts/validate';
import { CrowdFigureProbe } from '../../render/characters/CrowdFigureProbe';
import type { TimeOfDay } from '../../data/timeOfDay';
import { buildingDoors, doorwayOf, inDoorway, type Doorway } from '../../data/buildingDoors';
import { doorRoute, routeAt, routeLength } from '../../levels/L1/doorRoute';
import { installMegaPursuit } from '../../sim/ai/MegaPursuit';
import { megaAlpha } from '../../data/megaAlpha';
import { alphaLooks } from '../../data/alphaLooks';
import {
  buildScene,
  validateSpec,
  type Action,
  type ActorSpec,
  type BuiltScene,
  type CameraSpec,
  type EffectSpec,
  type PropSpec,
  type SceneSpec,
} from './spec';
import {
  bodyOverlap,
  boneClipping,
  boxOf,
  staticClipping,
  type Bone,
  type BoneHit,
  type StaticClip,
  type TriangleSet,
  type Vec3,
} from './geometry';
import { footYaw, summarizeMotion, torsoPitch, unplantedClips, type FootSample, type MotionFrame } from './motion';
import { Status } from '../../sim/status/Status';
import { seeThrough } from '../../render/SeeThrough';
import { Walker } from '../bot/Walker';
import { l5Of } from '../../levels/L5/access';
import { l9Of } from '../../levels/L9/access';
import { l10Of } from '../../levels/L10/access';
import { poseMetroShutter } from '../../levels/L5/views';

const assets = new Map((manifest as AssetDef[]).map(a => [a.id, a]));
const rad = (deg: number) => (deg * Math.PI) / 180;
type Plan =
  | { type: 'path'; points: Point[]; index: number; run: boolean; loop: boolean }
  | { type: 'moveTo'; point: Point; run: boolean }
  | { type: 'turn'; yaw: number }
  | { type: 'autoAim'; move: Point; at: number; until: number; side: 'LEFT' | 'RIGHT' }
  | { type: 'attack'; target: string; until: number; side: 'LEFT' | 'RIGHT'; move?: Point; aiming?: boolean; strafe?: boolean }
  | { type: 'mount'; bike: string; at: number }
  | { type: 'click'; entity: number; at: number }
  | { type: 'drive'; throttle: number; steer: number; until: number }
  | { type: 'interact' }
  | { type: 'gun'; at: Point | string | null; until: number };
export interface LabActor {
  distanceM?: number;
  lastAt?: { x: number; z: number };
  maxX?: number;
  id: string;
  kind: ActorSpec['kind'];
  entity: number;
  spec: ActorSpec;
  plan: Plan | null;
  track: MotionFrame[];
  lod: Record<string, number>;
  drawn: number;
  /** Frames the living actor was inside the camera frustum, and how many of those it was not drawn. */ inView: number;
  missed: number;
  sole?: number;
  /** First drawn frame and sim position; for `emerge` residents also how far past the door threshold (m, + = outside). */
  first?: { frame: number; at: [number, number]; outM?: number };
  /** Frames drawn with the far LOD (lod2) within `closeLodM` of the camera. */
  farClose: number;
  /** Spawned by `emerge` (a resident coming out of a building door). */
  emerge?: boolean;
}
/** Camera distance (m) inside which a crowd figure must not draw its far LOD. */
const closeLodM = 14;
interface Hit extends BoneHit {
  actor: string;
  frame: number;
  count: number;
}
const toPoint = (p: Point | number[]) => (Array.isArray(p) ? { x: p[0], z: p[1] } : p);

/**
 * Scene Lab runtime (window.__SCENE__): builds an isolated scene with the real Game (composition, renderer, materials,
 * LOD, crowd, NPC/infected AI, physics) and steps it with a fixed 60 Hz tick while recording QA metrics.
 * Driven by tools/scenelab (CLI runner and MCP server); see docs/tools/scene-lab.md.
 */
type LabProbes = ReturnType<Game['view']['labProbes']>;
type CrowdFigure = ReturnType<Game['view']['crowdFigures']>[number];
type VehicleMotion = SceneLab['vehicleMotion'] extends Map<string, infer M> ? M : never;
/** Per-frame accumulators the actor samplers share. */
interface SampleFrame {
  probes: LabProbes;
  figures: Map<number, CrowdFigure>;
  submittedFigures: CrowdFigure[];
  sim: Record<string, number>;
  drawn: Record<string, number>;
  clip: false | TriangleSet[] | null;
  torsos: { id: string; bones: Bone[] }[];
  attackerArms: { id: string; bones: Bone[] }[];
  dogBodies: Bone[][];
  courierBody?: Bone[];
  courierTorso?: Bone[];
}
/** What the samplers read of an actor's drawn pose. */
interface ActorPose {
  feet: FootSample[];
  joints: Record<string, number[]> | null;
  forward: number[];
  lod: string;
  visible: boolean;
  clipName?: string;
  label?: string;
  soleLowestY?: number;
}
export class SceneLab {
  private convoyOverlapFrames = 0;
  private animalLimbs = { samples: 0, gapMaxCm: 0, frame: -1, actor: null as string | null };
  private corgiTongue = {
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
  private courierAttachments = {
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
  private vehicleMotion = new Map<
    string,
    {
      yaw: number;
      yawRateMaxDegS: number;
      overlaps: number;
      ride?: TruckRideState;
      tiltMaxDeg?: number;
      tiltFrame?: number;
      slipMaxDeg?: number;
      slipFrame?: number;
      darkFrames?: number;
      firstDarkFrame?: number;
      x?: number;
      z?: number;
    }
  >();
  private vehicleTrack = new Map<string, number[][]>();
  private camera: CameraSpec | null = null;
  /** Frames in which a building/prop placement was drawn from a coarser stand-in mesh than its selected LOD band (lod-pop). */
  private placeholders = { frames: 0, firstFrame: -1, assets: new Set<string>() };
  private perf: {
    drawCalls: number;
    triangles: number;
    shadowDrawCalls: number;
    shadowTriangles: number;
    stepMs: number;
    categories: Record<string, number>;
  }[] = [];
  private specials: { frame: number; sourceId: number; move: string; stage: string }[] = [];
  private hits = new Map<string, Hit>();
  /** Actor pairs whose torsos/heads interpenetrate (worst depth, frame, sampled-frame count). */
  private bodies = new Map<string, { a: string; b: string; depthCm: number; frame: number; count: number }>();
  private attackOverlap = { depthCm: 0, frame: 0, actor: '' };
  private readonly gunBodyHits = new Map<string, Hit>();
  private heldPropSamples = 0;
  private heldPropClips = new Map<string, StaticClip & { actor: string; frame: number }>();
  /** Small hand props (mug, phone) per actor: lowest drawn prop centre between hip (0) and shoulders (1), and the straightest
   * right arm (shoulder-wrist distance over arm length), per LOD band. PO 10-13 "Coffee cup still wrong" (seated, low tier). */
  /** Frames the solid-occluder courier hole was open, its largest radius and low props drawn with a cut material. */
  private seeThroughOpen = {
    frames: 0,
    solidRadiusMax: 0,
    occluders: [] as string[],
    cutLowProps: [] as string[],
    cutPlacements: [] as string[],
  };
  private holds = new Map<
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
  private companion = { overlapMaxCm: 0, overlapFrame: 0, runLagMaxM: 0, runLagFrame: 0, samples: 0, runningSamples: 0 };
  /** Hand-over choreographies in progress (actor id -> route, start frame, pause). */
  private handovers = new Map<string, { route: { x: number; z: number }[]; length: number; start: number; pause: number; face?: number }>();
  /** Door gate per doored placement: frames an actor stood in the aperture/leaf sweep while the door was not fully open. */
  private doors = new Map<
    string,
    { way: Doorway; closedFrames: number; firstClosedFrame: number | null; inDoorwayFrames: number; maxOpen: number }
  >();
  private staticSets: TriangleSet[] | null = null;
  private metroClosed = 0;
  private staticClips: StaticClip[] | null = null;
  private visible: { frame: number; sim: Record<string, number>; drawn: Record<string, number> } | null = null;
  /** Drawn tyre bottom against the drawn ground per vehicle wheel: `${vehicle}|${wheel}` -> gap range (spawn frames 0-2 excluded). */
  private wheels = new Map<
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
  private propSinkMaxCm = 0;
  private propGroundSamples = 0;
  private wheelTrack = new Map<string, (number | string)[][]>();
  /** Hub heights of every wheel over the last two frames, the worst one-frame spike (up then down, or down then up: the smaller
   * of the two moves) and the largest one-frame move, per `${vehicle}|${wheel}`. */
  private hubs = new Map<string, { last: number[]; spikeCm: number; spikeFrame: number; stepCm: number; stepFrame: number }>();
  /** Courier bike presence: frames its sim entity was in view, frames it was then not drawn (or drawn > 0.6 m off its sim spot). */
  private bike = { inViewFrames: 0, missedFrames: 0, offFrames: 0, maxOffsetCm: 0, firstMissedFrame: -1 };
  private groundMeshes: Mesh[] | null = null;
  private readonly ray = new Raycaster();
  private readonly registry = new AssetRegistry(() => {});
  private readonly log: string[] = [];
  private readonly point = new Vector3();
  /** `emerge`: the game's house emergence (HouseEmergence) running in the scene; residents become actors `<id>-N`. */
  private emergence:
    | (HouseEmergence & { count: number; stagger: [number, number]; start: number; base: string; openFrame: number | null })
    | null = null;
  constructor(private readonly game: Game) {
    CrowdFigureProbe.joints = true;
  }
  private get world(): SimWorld {
    return this.game.world;
  }

  /** Build and load a scene; returns the resolved placements/actors so a caller can address them by id. */
  private readonly barOverrides = new Map<InfectedDef, boolean | undefined>();
  async load(spec: SceneSpec) {
    this.resetProbes();
    // A scene that set a campaign must not leak it into the next scene: a later pickup save would write it against another world.
    this.game.campaign = null;
    if (spec.cureEncounter) spec = withCureEncounter(spec, spec.cureEncounter);
    if (!spec.megaHud) {
      delete this.game.ui.hud.root.dataset.sceneHud;
      if ((this.spec?.hud || this.spec?.megaHud) && !this.game.ui.enabled) this.game.ui.hud.root.remove();
    }
    const errors = validateSpec(spec, assets);
    if (errors.length) throw new Error(`Invalid scene spec:\n${errors.join('\n')}`);
    const source = await layoutSource(spec);
    this.resetSamples(spec);
    const built = (this.built = buildScene(spec, assets, source));
    this.game.view.labProbes().districts?.setMachineryActive(!!spec.dispersal?.active);
    if (spec.armyBoom && !spec.armyBoom.closed)
      for (const p of built.layout.placements) if (p.assetId === 'kit.army-checkpoint') p.boomOpen = true;
    for (const p of built.placements) {
      const way = buildingDoors[p.assetId]?.leaves.length ? doorwayOf(p) : null;
      if (way) this.doors.set(p.id, { way, closedFrames: 0, firstClosedFrame: null, inDoorwayFrames: 0, maxOpen: 0 });
    }
    try {
      for (const id of spec.barArchetypes ?? []) {
        const def = infectedDef(id);
        if (!this.barOverrides.has(def)) this.barOverrides.set(def, def.bar);
        def.bar = true;
      }
      await this.game.loadLevel('scene-lab', {
        seed: spec.seed ?? 1,
        tier: spec.tier,
        source: { composition: built.composition, layouts: [built.layout] },
        setup: world => this.setup(world, spec),
      });
    } finally {
      for (const [def, bar] of this.barOverrides) def.bar = bar;
      this.barOverrides.clear();
    }
    this.game.clock.pause();
    this.emergence = spec.emerge ? this.emergenceFor(spec.emerge) : null;
    this.game.view.settings({ cameraShake: false, cheapDof: spec.dof ?? true, timeOfDay: spec.time ?? 'morning' });
    this.camera = spec.camera ?? { mode: 'game', target: built.center };
    this.applyCamera();
    if (this.boom) this.game.view.labProbes().districts?.updateArmyBoom(spec.armyBoom?.closed ? 0 : 1);
    if (spec.marketDoors)
      this.game.view.labProbes().districts?.marketDoors(!!spec.marketDoors.open && spec.marketDoors.openAtFrame === undefined, true);
    // Prop triangles for the per-frame bone checks (LOD0 GLBs, cached by the registry across loads).
    await Promise.all([this.game.screenshotReady(), this.prepareClipping()]);
    if (spec.hud || spec.megaHud) {
      document.body.dataset.uiScreen = 'game';
      this.game.ui.hud.root.dataset.sceneHud = '';
      document.querySelector('#game')!.append(this.game.ui.hud.root);
      this.game.ui.hud.loaded();
      this.game.ui.hud.update();
    }
    if (spec.menuScreen) {
      this.game.ui.init(true);
      this.game.campaign = preset('L10-default');
      this.game.ui.show(spec.menuScreen);
    }
    this.calibrateSole();
    return this.describe();
  }
  /** Sim assembly before the view loads: systems, actors and vehicles exist when the presentation is built. */
  /** Clears the per-scene probe counters that are read before the layout loads. */
  private resetProbes(): void {
    this.specials = [];
    this.attackOverlap = { depthCm: 0, frame: 0, actor: '' };
    this.convoyOverlapFrames = 0;
    this.animalLimbs = { samples: 0, gapMaxCm: 0, frame: -1, actor: null };
    this.corgiTongue = {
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
    this.courierAttachments = { samples: 0, gapMaxCm: 0, frame: -1, worst: null, worstAt: null, attachments: 0 };
  }
  /** Clears every sample, track and report of the previous scene and stores the new spec. */
  private resetSamples(spec: SceneSpec): void {
    this.propSinkMaxCm = 0;
    this.propGroundSamples = 0;
    this.propPenetration.clear();
    this.propPenetrationSamples = 0;
    this.propPenetrationTick = -1;
    this.cureStats = null;
    this.vehicleMotion.clear();
    this.pursuit.clear();
    this.mega = null;
    this.gunStats = null;
    this.attacks = { courier: 0, swings: 0, firstFrame: -1, bites: 0, firstBiteFrame: -1, hull: 0, hullHits: 0 };
    this.aim = { intent: null, shots: [], hit: new Set() };
    this.playerWalker.reset();
    this.spec = structuredClone(spec);
    this.companion = { overlapMaxCm: 0, overlapFrame: 0, runLagMaxM: 0, runLagFrame: 0, samples: 0, runningSamples: 0 };
    this.frame = 0;
    this.heldPropSamples = 0;
    this.heldPropClips.clear();
    this.holds.clear();
    this.seeThroughOpen = { frames: 0, solidRadiusMax: 0, occluders: [], cutLowProps: [], cutPlacements: [] };
    this.gunBodyHits.clear();
    this.actors.clear();
    this.vehicles.clear();
    this.perf = [];
    this.hits.clear();
    this.bodies.clear();
    this.vehicleTrack.clear();
    this.handovers.clear();
    this.doors.clear();
    this.wheels.clear();
    this.wheelTrack.clear();
    this.hubs.clear();
    this.bike = { inViewFrames: 0, missedFrames: 0, offFrames: 0, maxOffsetCm: 0, firstMissedFrame: -1 };
    this.groundMeshes = null;
    this.staticSets = null;
    this.metroClosed = 0;
    this.staticClips = null;
    this.visible = null;
    this.log.length = 0;
    this.clicks.length = 0;
    this.placeholders = { frames: 0, firstFrame: -1, assets: new Set() };
  }
  private boom: ArmyCheckpointBoom | null = null;
  private boomClosedAt = 0;
  private setup(world: SimWorld, spec: SceneSpec): void {
    const fixtureHost = {
      tier: this.game.quality.tier,
      actors: this.actors,
      vehicles: this.vehicles,
      teleport: (entity: EntitySnapshot, position: { x: number; z: number }) => this.teleport(entity, position),
    };
    this.setupWeatherAndProps(world, spec);
    if (spec.layout?.level === 'L5' || spec.layout?.level === 'L1' || spec.layout?.level === 'L7' || spec.layout?.level === 'L3')
      world.scenario = spec.layout.level;
    const outbreak = installGroveOutbreak(world, { civilians: 0 });
    // Simulation ownership follows the authored actor/vehicle, independently of the shot camera.
    const focus = spec.actors?.find(a => a.kind === 'courier')?.at ?? spec.vehicles?.[0]?.at;
    if (focus) world.chunks?.update(focus);
    if (spec.infectedCap !== undefined) world.requireInfected().population.levelCap = spec.infectedCap;
    // An L2 layout scene plays with the L2 infected toughness (the mission sets it in LevelTwoRescue; scenes have no mission).
    // Hand-overs move in the missions phase, like the L1 story beats, so AgentMotion publishes their walking speed.
    world.events.on('sim.tick', () => this.driveHandovers(), SimPhase.missions);
    const combat = world.requireCombat();
    combat.damage.god = true;
    combat.assist.setting = spec.aimAssist ?? 'Default';
    this.listenLabEvents(world, combat);
    const player = world.entities.get(1)!;
    const courier = spec.actors?.find(a => a.kind === 'courier');
    if (!courier) player.hidden = true;
    for (const e of [...world.entities.iterate()])
      if (e.companion && !spec.actors?.some(a => a.kind === 'corgi')) {
        world.entities.delete(e.id);
        world.spatial.delete(e.id);
      }
    this.setupVehicles(world, spec);
    this.spawnActors(world, spec);
    if (spec.l1Placement) this.setupL1Placement(world, spec.l1Placement);
    setupL2Release(world, spec, fixtureHost);
    setupL6Subway(world, spec);
    setupL3Rendezvous(world, spec);
    setupL4Convoy(world, spec, fixtureHost);
    if (spec.l5Aftermath) this.setupL5Aftermath(world, spec.l5Aftermath, player, courier);
    if (spec.l5Aftermath?.alphaAt) this.stageL5Alpha(world, spec.l5Aftermath.alphaAt);
    if (spec.crossingCrash) this.setupCrossingCrash(world, spec.crossingCrash);
    if (spec.minigun) this.setupMinigun(world, spec.minigun);
    if (spec.megaAlpha) this.setupMegaAlpha(world, spec.megaAlpha);
    if (spec.cureProgression) this.setupCureProgression(world, spec, spec.cureProgression, combat);
    setupL7Group(world, spec, fixtureHost);
    // Dress the authored crowd before view initialization. Otherwise its first
    // tick replaces runners with civilian skins whose batches are still loading.
    outbreak.dressInfected();
    this.setupArmyBoom(world, spec);
    // The emergence runs inside the tick in the mission phase, as LevelOneOutbreak does (motion is published from it).
    world.events.on('sim.tick', () => this.emergeStep(), SimPhase.missions);
  }

  /** Weather override/timeline/warm-up and authored pushable rotations. */
  private setupWeatherAndProps(world: SimWorld, spec: SceneSpec): void {
    if (spec.weather) world.weather?.setOverride(spec.weather);
    if (spec.weatherTimeline) world.weather?.setTimeline(spec.weatherTimeline);
    for (let i = 0; i < Math.round((spec.weatherWarmup ?? 0) * 60); i++) {
      world.tick++;
      world.weather?.update();
    }
    for (const prop of spec.props ?? [])
      if (prop.rotation) {
        const item = world.props?.items.find(p => p.id.endsWith(`/${prop.id}`));
        if (!item) throw new Error(`Rotation fixture needs a pushable id: ${prop.id}`);
        world.props!.place(item, { p: [...item.pose.p], q: prop.rotation });
      }
  }
  /** Aim, special-move, pursuit, hull and bite counters fed by world events. */
  private listenLabEvents(world: SimWorld, combat: ReturnType<SimWorld['requireCombat']>): void {
    // Q-196 keyboard aim: each courier gun shot against the autoAim intent, and whether it struck a living infected.
    world.events.on('combat.attack', ev => {
      if (
        ev.type !== 'combat.attack' ||
        ev.sourceId !== 1 ||
        !this.aim.intent ||
        combat.runner.loadout.definition(ev.actionId).category !== 'ranged'
      )
        return;
      const i = this.aim.intent,
        d = ev.direction;
      this.aim.shots.push({
        frame: this.frame,
        attackId: ev.attackId,
        errorDeg: (Math.abs(Math.atan2(i.x * d.z - i.z * d.x, i.x * d.x + i.z * d.z)) * 180) / Math.PI,
      });
    });
    world.events.on('combat.hit', ev => {
      if (ev.type === 'combat.hit' && ev.sourceId === 1 && world.entities.get(ev.targetId)?.faction === 'infected')
        this.aim.hit.add(ev.attackId);
    });
    world.events.on('infected.special', ev => {
      if (ev.type === 'infected.special') this.specials.push({ frame: this.frame, sourceId: ev.sourceId, move: ev.move, stage: ev.stage });
    });
    // Pursuit metrics: infected swings at the courier and bites on pedestrians (first frame of each).
    world.events.on('infected.attack', ev => {
      if (ev.type === 'infected.attack' && ev.targetId === 1) {
        this.attacks.courier++;
        if (this.attacks.firstFrame < 0) this.attacks.firstFrame = this.frame;
      }
    });
    world.events.on('telegraph', ev => {
      if (ev.type === 'telegraph' && ev.sourceId !== undefined && world.entities.get(ev.sourceId)?.infected?.human?.targetId === 1)
        this.attacks.swings++;
    });
    // E31 hull attacks on the APC: wind-ups and landed durability hits (contact and attack sources).
    world.events.on('vehicle.attack-windup', ev => {
      if (ev.type === 'vehicle.attack-windup') this.attacks.hull++;
    });
    world.events.on('vehicle.durability-hit', ev => {
      if (ev.type === 'vehicle.durability-hit' && ev.source === 'attack') this.attacks.hullHits++;
    });
    world.events.on('outbreak.bite', ev => {
      if (ev.type === 'outbreak.bite') {
        this.attacks.bites++;
        if (this.attacks.firstBiteFrame < 0) this.attacks.firstBiteFrame = this.frame;
      }
    });
  }
  /** Authored vehicles: decay, floor, health, the driven autopilot and the L2 truck ride. */
  private setupVehicles(world: SimWorld, spec: SceneSpec): void {
    for (const v of spec.vehicles ?? []) {
      const id = v.id ?? v.asset,
        pose = v.l2Ride ? truckPoseAt(v.l2Ride.distanceM ?? 0) : null;
      const entity = this.addVehicle(
        id,
        v.asset,
        pose ? [pose.x, pose.z] : v.at,
        pose ? (pose.yaw * 180) / Math.PI : (v.yaw ?? 0),
        v.path,
        v.panic,
      );
      if (v.decay) world.entities.get(entity)!.vehicle!.decay = v.decay;
      if (v.floor) world.vehicles!.setFloorPolicy(entity, true);
      if (v.health !== undefined) {
        const car = world.entities.get(entity)!;
        world.vehicles!.damage(entity, Math.max(0, car.health.current - v.health));
      }
      if (v.driven) {
        // The courier drives (L9: the APC is always the player's): her inputs steer the real active-vehicle path, so the
        // view shows what the player sees (headlights, hull rim, aura). The authored path's autopilot supplies the inputs.
        world.vehicles!.active = entity;
        world.entities.get(entity)!.vehicle!.driver = 1;
        world.vehicles!.rebuild();
        const frame = emptyInput(),
          drive = { throttle: 0, steer: 0, brake: true, boost: false };
        world.events.on(
          'sim.tick',
          () => {
            const car = world.entities.get(entity),
              pilot = world.vehicles!.autopilot.get(entity);
            if (!car || world.vehicles!.active !== entity) return;
            drive.throttle = drive.steer = 0;
            drive.brake = true;
            pilot?.(drive, car);
            frame.drive = { throttle: drive.throttle, steer: drive.steer };
            frame.brake = drive.brake;
            world.applyInput(frame, 'keyboard');
          },
          SimPhase.input - 0.25,
        );
      }
      if (v.l2Ride) {
        const state = { truckId: entity, rideS: v.l2Ride.distanceM ?? 0, rideV: v.l2Ride.speedMs ?? 0 },
          driver = new L2TruckDrive(world, state);
        driver.prepare();
        this.vehicleMotion.set(id, { yaw: pose!.yaw, yawRateMaxDegS: 0, overlaps: 0, ride: state });
        let arrived = false;
        world.events.on(
          'sim.tick',
          () => {
            if (!arrived) arrived = driver.step();
          },
          SimPhase.missions,
        );
      }
      if (!v.l2Ride) this.vehicleMotion.set(id, { yaw: world.entities.get(entity)!.transform.yaw, yawRateMaxDegS: 0, overlaps: 0 });
    }
  }
  /** Spawns the authored actors (cure-encounter actors move to a clear slot first). */
  private spawnActors(world: SimWorld, spec: SceneSpec): void {
    spec.actors?.forEach((a, i) => {
      if (spec.cureEncounter && a.id?.startsWith(`${spec.cureEncounter}:`)) {
        const at = cureEncounterSpot(
          world.requireInfected().nav,
          { x: a.at![0], z: a.at![1], archetype: a.archetype! },
          () => true,
          spec.cureEncounter === 'dispersal-assault' ? 129 : 17,
        );
        if (!at) throw new Error(`No clear cure encounter slot: ${a.id}`);
        a = { ...a, at: [at.x, at.z] };
      }
      this.spawn(a, i);
      if (spec.cureEncounter === 'dispersal-assault' && a.kind === 'infected') {
        const e = world.entities.get(this.actors.get(a.id!)!.entity)!;
        e.infected!.state = 'chase';
      }
    });
  }
  /** L1 mission start, optionally at the fire-bay shutter with the companion trailing. */
  private setupL1Placement(world: SimWorld, placement: NonNullable<SceneSpec['l1Placement']>): void {
    world.scenario = 'L1';
    const mission = world.loadMission(resolveCampaignMission('L1', world.districts!));
    mission.begin();
    if (placement === 'shutter') {
      const door = mission.def.anchors['fire-bay-door'],
        inside = mission.def.anchors['fire-bay-trigger'];
      this.teleport(world.entities.get(1)!, inside);
      const dog = [...world.entities.iterate()].find(e => e.companion);
      if (!dog) throw new Error('L1 shutter fixture needs the companion');
      const dx = inside.x - door.x,
        dz = inside.z - door.z,
        length = Math.hypot(dx, dz);
      if (
        !world.solids.relocate(
          dog,
          { x: door.x - (dx / length) * 2, z: door.z - (dz / length) * 2, y: dog.transform.y },
          'scene.trailing-companion',
          2,
          false,
        )
      )
        throw new Error('L1 trailing companion placement blocked');
      mission.setGate('fire-shutter', false);
      if (mission.state.gates['fire-shutter']) throw new Error('L1 companion admission did not permit closure');
    }
  }
  /** L5 at the emerge beat with the listed survivors found, other infected released and the courier placed. */
  private setupL5Aftermath(
    world: SimWorld,
    l5: NonNullable<SceneSpec['l5Aftermath']>,
    player: EntitySnapshot,
    courier: ActorSpec | undefined,
  ): void {
    world.scenario = 'L5';
    applyCampaign(world, preset('L5-default'));
    const mission = world.loadMission(resolveCampaignMission('L5', world.districts!));
    mission.begin();
    mission.completeObjective('emerge');
    l5Of(mission)!.advance();
    // Fixture setup uses the shipped discovery interaction, then restores its checkpoint.
    for (const key of l5.found) {
      const ring = mission.def.anchors[`l5-ring-${key}`];
      if (!ring) throw new Error(`Unknown L5 survivor ${key}`);
      Object.assign(player.transform, ring);
      world.physics.playerBody!.setTranslation(player.transform, true);
      for (let tick = 0; tick < 61; tick++) world.update();
    }
    if (l5.found.length) mission.restore(`survivor-${l5.found.length}`);
    mission.state.subtitle = null;
    // Isolate discovery and fear from unrelated infected elsewhere in Fairhaven.
    const alphaId = l5.alphaAt ? world.requireInfected().active.find(e => e.archetype === 'infected.alpha')?.id : undefined;
    for (const infected of [...world.requireInfected().active]) if (infected.id !== alphaId) world.requireInfected().release(infected);
    if (courier?.at) {
      Object.assign(player.transform, { x: courier.at[0], z: courier.at[1] });
      world.physics.playerBody!.setTranslation(player.transform, true);
      world.physics.playerBody!.setNextKinematicTranslation(player.transform);
      Object.assign(world.previousPlayer!, player.transform);
      world.spatial.set(1, player.transform.x, player.transform.z);
    }
    this.stageL5Followers(world, l5, mission, player);
    if (l5.metroIngress) this.stageL5MetroIngress(world, mission, player);
  }
  /** Stages the following L5 survivors behind the courier as lab actors. */
  private stageL5Followers(world: SimWorld, l5: NonNullable<SceneSpec['l5Aftermath']>, mission: Mission, player: EntitySnapshot): void {
    for (const [i, r] of mission.state.l5!.survivors.filter(r => r.status === 'following').entries()) {
      const e = world.entities.get(r.id)!;
      const hp = l5.health?.[r.key];
      if (hp !== undefined) {
        if (!Number.isFinite(hp) || hp < 0 || hp > e.health.max) throw new RangeError(`Invalid L5 fixture health for ${r.key}`);
        e.health.current = hp;
      }
      const x = player.transform.x - (l5.alphaAt ? 4 : 2) - i,
        z = player.transform.z + (l5.alphaAt ? 2 : 0);
      if (!world.solids.relocate(e, { x, z, y: world.districts!.groundHeight(x, z) + 0.7, yaw: e.transform.yaw }, 'scene.l5-followers', 6))
        throw new Error(`Cannot stage L5 follower ${r.key}`);
      this.actors.set(r.key, {
        id: r.key,
        kind: 'pedestrian',
        entity: r.id,
        spec: { id: r.key, kind: 'pedestrian' },
        plan: null,
        track: [],
        lod: {},
        drawn: 0,
        inView: 0,
        missed: 0,
        farClose: 0,
      });
    }
  }
  /** L5 metro-ingress fixture at the stairs. */
  private stageL5MetroIngress(world: SimWorld, mission: Mission, player: EntitySnapshot): void {
    // Recorded real-input jam: the standing corgi and all five people at the
    // stairs. The production controller must walk the group through it.
    const poses = [
      [38.25599, -47.54761],
      [37.20675, -48.27262],
      [37.75909, -48.02834],
      [37.21383, -47.56967],
      [38.38523, -48.24918],
    ];
    mission.state.l5!.survivors.forEach((r, i) => {
      const e = world.entities.get(r.id)!;
      Object.assign(e.transform, { x: poses[i][0], z: poses[i][1] });
      delete e.locomotion;
      world.spatial.set(e.id, e.transform.x, e.transform.z);
    });
    player.transform.y = world.districts!.groundHeight(player.transform.x, player.transform.z) + 0.72;
    world.physics.playerBody!.setTranslation(player.transform, true);
    world.physics.playerBody!.setNextKinematicTranslation(player.transform);
    Object.assign(world.previousPlayer!, player.transform);
    const dog = world.entities.get(world.npcs!.companion.spawn())!;
    Object.assign(dog.transform, { x: 37.77191, z: -49.34055, y: 0.975 });
    delete dog.locomotion;
    Object.assign(dog.companion!, { state: 'follow', following: false, velocity: { x: 0, z: 0 }, pickup: null });
    world.spatial.set(dog.id, dog.transform.x, dog.transform.z);
  }
  /** Moves the L5 Alpha (and its territory) to the authored spot. */
  private stageL5Alpha(world: SimWorld, at: NonNullable<NonNullable<SceneSpec['l5Aftermath']>['alphaAt']>): void {
    const alpha = world.requireInfected().active.find(e => e.archetype === 'infected.alpha')!;
    const id = alpha.id;
    Object.assign(alpha.transform, { x: at[0], z: at[1], yaw: 0 });
    world.spatial.set(id, at[0], at[1]);
    if (alpha.infected!.territory) Object.assign(alpha.infected!.territory, { x: at[0], z: at[1] });
    this.actors.set('alpha', {
      id: 'alpha',
      kind: 'infected',
      entity: id,
      spec: { id: 'alpha', kind: 'infected', archetype: 'infected.alpha' },
      plan: null,
      track: [],
      lod: {},
      drawn: 0,
      inView: 0,
      missed: 0,
      farClose: 0,
    });
  }
  /** L9 crossing: the crash approach (or the full drive from the start) with the APC at the authored health. */
  private setupCrossingCrash(world: SimWorld, crash: NonNullable<SceneSpec['crossingCrash']>): void {
    const def = levelNineMission((_district, name) => {
      const a = world.districts!.districts[0].layout.anchors[name];
      if (!a) throw new Error(`Crash fixture missing anchor ${name}`);
      return { x: a.position[0], y: a.position[1], z: a.position[2], radius: 2 };
    });
    if (crash.driveFromStart) {
      const id = this.vehicles.get('apc');
      if (id === undefined) throw new Error('Full crossing needs an authored APC');
      world.vehicles!.active = id;
      world.entities.get(id)!.vehicle!.driver = 1;
      world.vehicles!.rebuild();
    } else def.anchors['crossing-start'] = { ...def.anchors['crash-approach'] };
    if (crash.handover) {
      const save = preset('L8-default');
      save.completedLevels = 8;
      save.unlockedLevel = 9;
      applyCampaign(world, save);
      world.events.on('level.completed', e => {
        if (e.type === 'level.completed') completeCampaignLevel(save, 'L9', e.result, world);
      });
    }
    const mission = world.loadMission(def);
    if (crash.driveFromStart) {
      const frame = emptyInput(),
        drive = { throttle: 0, steer: 0, brake: true, boost: false };
      world.events.on(
        'sim.tick',
        () => {
          if (l9Of(mission)!.state.phase !== 'driving') return;
          const id = l9Of(mission)!.state.carId,
            car = world.entities.get(id)!;
          world.vehicles!.autopilot.get(id)?.(drive, car);
          frame.drive = { throttle: drive.throttle, steer: drive.steer };
          frame.brake = drive.brake;
          world.applyInput(frame, 'keyboard');
        },
        SimPhase.input - 0.25,
      );
    }
    mission.begin();
    const id = l9Of(mission)!.state.carId;
    world.vehicles!.damage(id, 1000 - crash.health);
    this.vehicles.set('apc', id);
  }
  /** Mounted minigun fixture and its round counter. */
  private setupMinigun(world: SimWorld, minigun: NonNullable<SceneSpec['minigun']>): void {
    const a = minigun.at,
      three = a.length === 3;
    world.installMountedGun({ x: a[0], z: three ? a[2] : a[1], y: three ? a[1] : 0, yaw: minigun.yaw ?? 0 });
    this.gunStats = {
      hudFrames: 0,
      hudHeatErrorMax: 0,
      rounds: 0,
      heatPeak: 0,
      lockedFrames: 0,
      mountedFrames: 0,
      firstRoundFrame: -1,
      dismountTicks: [],
      feetMin: Infinity,
    };
    world.events.on('combat.attack', ev => {
      if (ev.type === 'combat.attack' && ev.actionId === 'weapon.rotary-minigun' && this.gunStats) {
        this.gunStats.rounds++;
        if (this.gunStats.firstRoundFrame < 0) this.gunStats.firstRoundFrame = this.frame;
      }
    });
  }
  /** The Mega Alpha pursuit, introduced at the authored spot. */
  private setupMegaAlpha(world: SimWorld, m: NonNullable<SceneSpec['megaAlpha']>): void {
    const box = m.resident;
    const pursuit = installMegaPursuit(world, {
      introduceTick: null,
      route: m.route === 'cure' ? curePursuitRoute : m.route,
      ...(box
        ? {
            resident: (x: number, z: number) =>
              x >= Math.min(box[0][0], box[1][0]) &&
              x <= Math.max(box[0][0], box[1][0]) &&
              z >= Math.min(box[0][1], box[1][1]) &&
              z <= Math.max(box[0][1], box[1][1]),
          }
        : {}),
    });
    const id = m.id ?? 'mega',
      entity = pursuit.introduce({ x: m.at[0], z: m.at[1] });
    this.actors.set(id, {
      id,
      kind: 'infected',
      entity,
      spec: { id, kind: 'infected', archetype: megaAlpha.archetype },
      plan: null,
      track: [],
      lod: {},
      drawn: 0,
      inView: 0,
      missed: 0,
      farClose: 0,
    });
    this.mega = { last: null, speeds: [], stepMaxM: 0, stepFrame: -1, modes: {}, samples: [], stuckLevelMax: 0, distanceMinM: Infinity };
  }
  /** L10 cure finale at the authored checkpoint, charge or epilogue state. */
  private setupCureProgression(
    world: SimWorld,
    spec: SceneSpec,
    cp: NonNullable<SceneSpec['cureProgression']>,
    combat: ReturnType<SimWorld['requireCombat']>,
  ): void {
    world.scenario = 'L10';
    this.cureStats = {
      mistPuffs: 0,
      smokeOverBudget: 0,
      healthyDamage: 0,
      lateDeaths: 0,
      insideMisses: 0,
      health: {},
      chargeTicks: 0,
      insideFrames: 0,
      boundaryFrames: 0,
      outsideFrames: 0,
      outsideAdvance: 0,
      releaseCount: 0,
      radius: 0,
      titleFrames: 0,
      creditsFrames: 0,
      playableTravel: 0,
      survivors: 0,
      fanFrames: 0,
      pullScale: 1,
      last: null,
      samples: [],
    };
    world.events.on('mission.signal', event => {
      if (event.type === 'mission.signal' && event.name === 'cure-released' && this.cureStats) this.cureStats.releaseCount++;
    });
    const save = preset('L10-default');
    const model = spec.actors?.find(actor => actor.kind === 'courier')?.look?.model;
    if (model === 'male' || model === 'female') save.character = model;
    applyCampaign(world, save);
    this.game.campaign = save;
    const at = { ...world.entities.get(1)!.transform };
    const mission = world.loadMission(
      levelTenMission(name => {
        const anchor = spec.cureProgression?.anchors?.[name] ?? (spec.cureProgression?.authored ? cure.anchors[name] : undefined);
        return anchor
          ? { x: anchor[0], z: anchor[1], radius: 2 }
          : !spec.cureProgression?.checkpoint && name !== 'cure-crash'
            ? undefined
            : { x: at.x, z: at.z, radius: 2 };
      }),
    );
    mission.begin();
    if (cp.checkpoint) {
      mission.loadCheckpoint(cp.checkpoint);
      // Reconstructing a later checkpoint replays its prior radio action at tick zero.
      // Its recording has already finished in the real route; keep the finale HUD readable.
      if (mission.state.steps.research.status === 'completed') mission.state.subtitle = null;
    }
    if (cp.chargeActive) mission.state.states['charge-active'] = true;
    if (cp.releaseReady) {
      mission.state.states['charge-active'] = mission.state.states['charge-ready'] = mission.state.states['mega-dead'] = true;
      mission.state.counters['charge-ticks'] = 3600;
      mission.state.steps.hold.status = 'completed';
      mission.state.steps.release.status = 'active';
    }
    if (cp.authored) {
      Object.assign(world.entities.get(1)!.transform, at);
      world.physics.playerBody!.setTranslation(at, true);
    }
    if (cp.epilogueElapsed !== undefined) {
      const ticks = cp.epilogueElapsed;
      if (!Number.isSafeInteger(ticks) || ticks < 0 || ticks > 9000) throw new Error('Invalid epilogue fixture clock');
      mission.state.states['cure-released'] = true;
      mission.state.steps.release.status = 'completed';
      mission.state.steps.epilogue.status = 'active';
      l10Of(mission)!.cure.release();
      // Same as a real release: the beat always has a small cured crowd around her.
      if (ticks < 8 * 60) l10Of(mission)!.epilogue.gatherCured();
      mission.state.cureFront!.elapsed = ticks;
      mission.state.cureFront!.radius = ticks / 6;
      l10Of(mission)!.epilogue.update();
      l10Of(mission)!.cure.apply();
    }
    combat.runner.loadout.state.selectedSide = cp.checkpoint ? 'RIGHT' : 'LEFT';
  }
  /** Army checkpoint boom that closes once the courier and her followers are through. */
  private setupArmyBoom(world: SimWorld, spec: SceneSpec): void {
    this.boom = spec.armyBoom ? new ArmyCheckpointBoom(world, spec.armyBoom.x, spec.armyBoom.z) : null;
    this.boomClosedAt = spec.armyBoom?.closed ? world.tick : 0;
    if (this.boom) {
      this.boom.set(!!spec.armyBoom?.closed);
      world.events.on(
        'sim.tick',
        () => {
          if (this.boomClosedAt || spec.armyBoom?.closed) return;
          const ids = [1, ...[...world.entities.iterate()].filter(e => e.civilian?.ally?.follow && !e.infection).map(e => e.id)];
          if (this.boom!.ready(ids) || (this.boom!.clearBystanders(ids), this.boom!.ready(ids))) {
            this.boomClosedAt = world.tick;
            this.boom!.set(true);
          }
        },
        SimPhase.missions,
      );
    }
  }
  /** The house door of `emerge.house` in this scene's layout (the same door table and doorstep rule as L1 beat 9). */
  private emergenceFor(e: NonNullable<SceneSpec['emerge']>): NonNullable<SceneLab['emergence']> {
    const doors = layoutHouseDoors(this.built!.layout),
      door = doors.find(d => d.house === e.house);
    if (!door)
      throw new Error(`emerge.house ${e.house}: no house door in the scene; houses: ${doors.map(d => d.house).join(', ') || 'none'}`);
    const courier = this.world.entities.get(1)!.transform,
      exit = doorExit(this.world, door, courier);
    if (!exit) throw new Error(`emerge.house ${e.house}: no way out from the door to the courier`);
    const stagger: [number, number] = typeof e.staggerS === 'number' ? [e.staggerS, e.staggerS] : (e.staggerS ?? [1.5, 4]);
    return {
      door: door.door,
      house: door.house,
      x: door.x,
      z: door.z,
      nx: door.nx,
      nz: door.nz,
      floor: door.floor,
      ...exit,
      next: 0,
      ids: [],
      ...(e.speedMs ? { speedMs: e.speedMs } : {}),
      count: e.count ?? 3,
      stagger,
      start: e.frame ?? 30,
      base: e.id ?? 'resident',
      openFrame: null,
    };
  }
  /** One tick of the emergence: residents step out of the door one by one, then chase the courier (L1 `rush`). */
  private emergeStep(): void {
    const em = this.emergence;
    if (!em) return;
    const world = this.world,
      tick = world.tick,
      courier = world.entities.get(1)!.transform;
    for (const id of walkResidents(world, em, tick)) world.infected!.rush(id, { x: courier.x, z: courier.z }, tick + 600);
    if (this.frame < em.start || em.ids.length >= em.count || tick < em.next || !world.infected!.pool.length) return;
    const entity = emergeResident(world, em, tick),
      k = em.ids.length;
    if (em.openFrame === null) em.openFrame = this.frame;
    const id = `${em.base}-${k}`;
    this.actors.set(id, {
      id,
      kind: 'infected',
      entity,
      spec: { id, kind: 'infected' },
      plan: null,
      track: [],
      lod: {},
      drawn: 0,
      inView: 0,
      missed: 0,
      farClose: 0,
      emerge: true,
    });
    // Deterministic stagger from the scene seed (L1 draws 1.5-4 s from the world seed).
    const u = (((Math.sin((this.spec?.seed ?? 1) * 12.9898 + k * 78.233) * 43758.5453) % 1) + 1) % 1;
    em.next = tick + Math.round((em.stagger[0] + u * (em.stagger[1] - em.stagger[0])) * 60);
  }
  /** Add a static prop. Static instancing and collision are baked at load, so this reloads the scene (frame resets). */
  async place(prop: PropSpec) {
    if (!this.spec) throw new Error('load_scene first');
    (this.spec.props ??= []).push(prop);
    return this.load(this.spec);
  }
  /** Spawn an actor into the running scene (also recorded in the spec, so reset() keeps it). */
  spawnActor(actor: ActorSpec): string[] {
    if (!this.spec) throw new Error('load_scene first');
    (this.spec.actors ??= []).push(actor);
    const ids = this.spawn(actor, this.spec.actors.length - 1);
    this.game.view.update(1);
    return ids;
  }
  private spawn(a: ActorSpec, index: number): string[] {
    const world = this.world,
      base = a.id ?? `${a.kind}${index}`,
      count = a.count ?? 1,
      ids: string[] = [];
    for (let k = 0; k < count; k++) {
      const id = count > 1 ? `${base}-${k + 1}` : base;
      const ring = count > 1 ? (k / count) * Math.PI * 2 : 0,
        r = count > 1 ? (a.spread ?? 1.5) : 0;
      const at = { x: (a.at?.[0] ?? 0) + Math.cos(ring) * r, z: (a.at?.[1] ?? 0) + Math.sin(ring) * r };
      const yaw = rad(a.yaw ?? 0);
      let entity: number;
      if (a.kind === 'courier') {
        entity = this.spawnCourier(a, at, yaw);
      } else if (a.kind === 'pedestrian') {
        const o = world.npcs!.civilians.outbreak!;
        entity = o.spawnPedestrian(at, {
          model: a.look?.model,
          tint: a.look?.tint,
          accessories: a.look?.accessories,
          handProp: a.look?.handProp ?? null,
          tier: a.look?.tier,
          role: a.look?.role,
          yaw,
          schedule: [this.stand(at, yaw)],
        });
      } else if (a.kind === 'animal') {
        if (!a.species && !a.pet) throw new Error('Animal fixture requires a zoo species or pet');
        entity = world.npcs!.civilians.spawn(a.species ?? 'dog', at, {
          ...(a.pet ? { pet: a.pet } : { enclosureAnimal: a.species }),
          waypoints: [at],
        });
        world.entities.get(entity)!.transform.yaw = yaw;
      } else if (a.kind === 'infected') {
        entity = this.spawnInfected(a, at, yaw);
      } else {
        entity = world.npcs!.companion.spawn();
        const dog = world.entities.get(entity)!;
        if (a.at) this.teleport(dog, at);
        dog.transform.yaw = yaw;
      }
      if (a.floorY !== undefined) {
        const e = world.entities.get(entity)!;
        if (!world.solids.relocate(e, { x: at.x, z: at.z, y: a.floorY + (e.companion ? 0.3 : 0.7), yaw }, 'scene.deck'))
          throw new Error(`Cannot stage raised actor ${id}`);
        if (entity === 1) {
          world.physics.playerBody!.setTranslation(e.transform, true);
          world.physics.playerBody!.setNextKinematicTranslation(e.transform);
          Object.assign(world.previousPlayer!, e.transform);
        }
        if (e.civilian) e.civilian.floorY = a.floorY;
      }
      if (a.supportFeet && world.entities.get(entity)?.civilian) world.entities.get(entity)!.civilian!.supportFeet = true;
      const actor: LabActor = {
        id,
        kind: a.kind,
        entity,
        spec: a,
        plan: null,
        track: [],
        lod: {},
        drawn: 0,
        inView: 0,
        missed: 0,
        farClose: 0,
      };
      this.actors.set(id, actor);
      ids.push(id);
      if (a.state) this.command(id, a.state);
    }
    return ids;
  }
  /** Places the courier with the fixture's look, loadout and god mode; she is always entity 1. */
  private spawnCourier(a: ActorSpec, at: { x: number; z: number }, yaw: number): number {
    const world = this.world;
    const player = world.entities.get(1)!;
    if (a.at) this.teleport(player, at);
    player.transform.yaw = yaw;
    Object.assign(world.previousPlayer!, player.transform);
    // Game handovers preserve cosmetics; independent lab fixtures must not inherit the preceding scene's campaign gear.
    const variant =
      a.look?.model === 'male' || a.look?.model === 'female'
        ? a.look.model
        : this.game.params.get('survivor') === 'male'
          ? 'male'
          : 'female';
    const tier = a.look?.gearTier ?? 0;
    if (![0, 1, 2, 3, 4].includes(tier)) throw new Error('Courier gear tier must be 0–4');
    world.player!.select(variant, tier as import('../../data/survivor').GearTier);
    // L1 parity: the courier starts empty-handed (Game.loadLevel clears the L1 loadout); `loadout` arms her.
    if (a.loadout) world.combat!.setLoadout([a.loadout[0]].flat(), [a.loadout[1]].flat());
    else world.combat!.clearLoadout();
    world.combat!.damage.god = a.god ?? true;
    return 1;
  }
  /** An infected fixture with its archetype, Alpha type and an exact named look when one is given. */
  private spawnInfected(a: ActorSpec, at: { x: number; z: number }, yaw: number): number {
    const world = this.world;
    const entity = world.infected!.spawn(a.archetype ?? 'infected.runner', at, {
      yaw,
      state: 'idle',
      ...(a.alphaType ? { alphaType: a.alphaType } : {}),
      ...(a.look?.model ? { variant: a.look.model } : {}),
      ...(a.look?.tier ? { tier: a.look.tier } : {}),
    });
    // A named turned-person fixture owns its appearance. Outbreak dressing
    // otherwise replaces the requested variant with a random resident body.
    if (a.look?.model?.startsWith('npc.'))
      world.entities.get(entity)!.appearance = {
        entityId: entity,
        asset: a.look.model,
        tint: a.look.tint ?? '#ffffff',
        accessories: a.look.accessories ?? [],
        handProp: a.look.handProp ?? null,
        tier: a.look.tier ?? 'average',
        bornInfected: true,
      };
    // A named Mega look is drawn exactly (the shipped Mega variant otherwise takes a look by entity id, CrowdView.alphaKey).
    if (a.look?.model && alphaLooks['inf.mega-alpha'].includes(a.look.model)) world.entities.get(entity)!.infected!.model = a.look.model;
    // L3 layout fixtures have no mission controller to apply the corridor's contact damage.
    return entity;
  }
  private teleport(e: EntitySnapshot, p: { x: number; z: number }): void {
    this.world.solids.relocate(
      e,
      { ...p, y: (this.world.districts?.groundHeight(p.x, p.z) ?? 0) + (e.companion ? 0.305 : 0.705) },
      'scene.teleport',
    );
    if (e.id === 1) {
      this.world.physics.playerBody!.setTranslation(e.transform, true);
      this.world.physics.playerBody!.setNextKinematicTranslation(e.transform);
      this.world.player!.setCheckpoint(e.transform);
    }
  }
  private stand(at: { x: number; z: number }, yaw: number): CivilianActivity {
    return {
      activity: 'stand',
      anchor: 'lab/stand',
      target: { ...at },
      ticks: 1e9,
      facing: { x: at.x + Math.cos(yaw) * 3, z: at.z - Math.sin(yaw) * 3 },
    };
  }
  private addVehicle(id: string, asset: string, at: Point, yawDeg: number, path?: Point[], panic?: boolean): number {
    const world = this.world,
      yaw = rad(yawDeg);
    let entity: number;
    if (asset === 'vehicle.bicycle') entity = world.vehicles!.bicycle.spawn(toPoint(at), -yaw);
    else if (asset.startsWith('veh.')) entity = spawnSetPiece(world, asset, { ...toPoint(at), yaw }).id;
    else if (asset === 'traffic') entity = world.npcs!.traffic.spawn([toPoint(at), ...(path ?? []).map(toPoint)], panic);
    else {
      entity = world.vehicles!.spawn(asset, toPoint(at), yaw);
      if (path?.length) this.drive(entity, path.map(toPoint));
    }
    this.vehicles.set(id, entity);
    return entity;
  }
  /** Pure-pursuit autopilot on the real vehicle physics (Vehicles.autopilot); brakes at the last point. */
  private drive(entity: number, route: { x: number; z: number }[]): void {
    let index = 0;
    this.world.vehicles!.autopilot.set(entity, (intent, e) => {
      while (index < route.length - 1 && Math.hypot(route[index].x - e.transform.x, route[index].z - e.transform.z) < 3) index++;
      const target = route[index],
        dx = target.x - e.transform.x,
        dz = target.z - e.transform.z,
        distance = Math.hypot(dx, dz);
      const last = index === route.length - 1,
        delta = Math.atan2(Math.sin(-Math.atan2(dz, dx) - e.transform.yaw), Math.cos(-Math.atan2(dz, dx) - e.transform.yaw));
      intent.steer = Math.max(-1, Math.min(1, delta * 2));
      intent.throttle = last && distance < 6 ? 0 : 0.7;
      intent.brake = last && distance < 6;
    });
  }

  /** Give an actor an action now (see `Action` in spec.ts). */
  command(id: string, action: Action): void {
    const actor = this.actors.get(id);
    if (!actor) throw new Error(`Unknown actor ${id}; known: ${[...this.actors.keys()].join(', ')}`);
    const world = this.world,
      e = world.entities.get(actor.entity);
    if (!e) throw new Error(`Actor ${id} no longer exists`);
    const a: Exclude<Action, string> =
      typeof action === 'string'
        ? action === 'idle'
          ? { idle: true }
          : action === 'chase'
            ? { chase: 'courier' }
            : action === 'flee'
              ? { flee: [e.transform.x - 1, e.transform.z] }
              : action === 'infect'
                ? { infect: {} }
                : { idle: true }
        : action;
    actor.plan = null;
    if ('boardCar' in a || 'exitCar' in a) {
      const id = this.vehicles.get('boardCar' in a ? a.boardCar : a.exitCar);
      if (id === undefined || !('boardCar' in a ? world.vehicles!.boardPassenger(id, e.id) : world.vehicles!.disembarkPassenger(id, e.id)))
        throw new Error(`Transport doorway unavailable: ${actor.kind} ${'boardCar' in a ? 'board' : 'exit'} at frame ${this.frame}`);
      return;
    }
    if ('corpse' in a && e.infected) return this.corpseInfected(e, a);
    // r2-corpse: a killed civilian (Damage.ts: finished + health 0) settles into the permanent-corpse layer after 120 ticks.
    if ('corpse' in a && e.civilian) {
      e.health.current = 0;
      e.civilian.state = 'finished';
      e.civilian.entered = world.tick - 120;
      e.civilian.story = null;
      return;
    }
    if (actor.kind === 'courier') return this.commandCourier(actor, a);
    if (actor.kind === 'animal') return this.commandAnimal(e, a);
    if (actor.kind === 'pedestrian') return this.commandPedestrian(id, actor, e, a);
    if (actor.kind === 'infected') return this.commandInfected(e, a);
    // Corgi: it always follows the courier (Companion); turn/teleport are the only overrides.
    if ('turn' in a) e.transform.yaw = rad(a.turn);
    else if ('moveTo' in a) this.teleport(e, toPoint(a.moveTo));
  }
  /** Kills an infected fixture into a corpse of the given age, or burns it to ash. */
  private corpseInfected(e: EntitySnapshot, a: Extract<Exclude<Action, string>, { corpse: unknown }>): void {
    const world = this.world;
    if (a.ash) {
      world.combat!.damage.apply({
        attackId: 0,
        actionId: 'weapon.flamethrower',
        sourceId: 1,
        targetId: e.id,
        origin: world.entities.get(1)!.transform,
        direction: { x: 1, z: 0 },
        base: e.health.current * 100,
        multiplier: 1,
        type: 'bullet',
        permanent: true,
        knockback: 0,
        stagger: 0,
      });
      return;
    }
    e.health.current = 0;
    e.infected!.state = 'dead';
    e.infected!.deadAt = world.tick - (a.ageTicks ?? 120);
    e.infected!.recoverAt = -1;
    return;
  }
  /** Courier plans: walk/run/moveTo/turn, aiming and attacks, bike, driving, guns and hits. */
  private commandCourier(actor: LabActor, a: Exclude<Action, string>): void {
    const world = this.world;
    if ('god' in a) world.combat!.damage.god = a.god;
    else if ('walk' in a || 'run' in a)
      actor.plan = { type: 'path', points: 'walk' in a ? a.walk : a.run, index: 0, run: 'run' in a, loop: !!a.loop };
    else if ('moveTo' in a) actor.plan = { type: 'moveTo', point: a.moveTo, run: a.pace !== 'walk' };
    else if ('turn' in a) actor.plan = { type: 'turn', yaw: rad(a.turn) };
    else if ('autoAim' in a) {
      actor.plan = {
        type: 'autoAim',
        move: a.autoAim.move,
        at: this.frame,
        until: this.frame + ticks(a.autoAim.seconds ?? 1),
        side: a.autoAim.side ?? 'RIGHT',
      };
      const [mx, mz] = a.autoAim.move,
        length = Math.hypot(mx, mz),
        yaw = world.entities.get(actor.entity)!.transform.yaw;
      this.aim.intent = length ? { x: mx / length, z: mz / length } : { x: Math.cos(yaw), z: -Math.sin(yaw) };
    } else if ('aim' in a)
      actor.plan = {
        type: 'attack',
        target: a.aim,
        until: this.frame + ticks(a.seconds ?? 2),
        side: world.combat!.runner.loadout.state.selectedSide,
        move: a.move ?? [0, 0],
        aiming: true,
        strafe: a.strafe,
      };
    else if ('attack' in a)
      actor.plan = { type: 'attack', target: a.attack, until: this.frame + ticks(a.seconds ?? 2), side: a.side ?? 'LEFT', move: a.move };
    else if ('select' in a) {
      const l = world.combat!.runner.loadout.state;
      l.selectedSide = a.select;
      if (a.index !== undefined) l[a.select].index = a.index;
    } else if ('click' in a) this.click(a.click, a.part ?? 'chest');
    else if ('mountBike' in a) actor.plan = { type: 'mount', bike: a.mountBike, at: this.frame };
    else if ('dismount' in a) actor.plan = { type: 'mount', bike: '', at: this.frame };
    else if ('drive' in a) {
      this.game.input.scheme = 'keyboard';
      actor.plan = {
        type: 'drive',
        throttle: a.drive.throttle,
        steer: a.drive.steer ?? 0,
        until: this.frame + ticks(a.drive.seconds ?? 1),
      };
    } else if ('interact' in a) actor.plan = { type: 'interact' };
    else if ('mountGun' in a || 'dismountGun' in a) actor.plan = { type: 'interact' };
    else if ('fireGun' in a) actor.plan = { type: 'gun', at: a.fireGun.at ?? null, until: this.frame + ticks(a.fireGun.seconds ?? 2) };
    else if ('hit' in a) world.player!.damage(a.hit.amount ?? 5, world.tick);
    return;
  }
  /** Animal fixtures: infection, or a pet walking/running its loop or fleeing. */
  private commandAnimal(e: EntitySnapshot, a: Exclude<Action, string>): void {
    const world = this.world;
    if ('infect' in a) world.npcs!.civilians.outbreak!.infect(e, a.infect.by ? (this.actors.get(a.infect.by)?.entity ?? 0) : 0);
    // Pets on the shipped pet routine: walk (1.5 m/s) or run (jog routine, 2.5 m/s, trot) a waypoint loop, or flee (4.8 m/s).
    else if (e.civilian?.pet && ('walk' in a || 'run' in a)) {
      const c = e.civilian;
      c.owner = null;
      c.state = 'calm';
      c.pauseUntil = 0;
      c.routine = 'run' in a ? 'jog' : 'pet';
      c.waypoints = ('walk' in a ? a.walk : a.run).map(toPoint);
      c.waypoint = 0;
    } else if (e.civilian?.pet && 'flee' in a) {
      const c = e.civilian;
      c.threat.x = a.flee[0];
      c.threat.z = a.flee[1];
      c.state = 'flee';
      c.entered = world.tick;
    }
    return;
  }
  /** Pedestrian schedules, routines, flight, infection, ally roles, survivors and hand-overs. */
  private commandPedestrian(id: string, actor: LabActor, e: EntitySnapshot, a: Exclude<Action, string>): void {
    const world = this.world;
    const c = e.civilian!,
      reset = (schedule: CivilianActivity[]) => {
        c.schedule = schedule;
        c.scheduleStep = 0;
        c.activityUntil = 0;
        c.activityStarted = 0;
        c.pauseUntil = 0;
        c.path.length = 0;
        c.goal = -1;
        c.state = 'calm';
      };
    if ('idle' in a) reset([this.stand(e.transform, e.transform.yaw)]);
    else if ('turn' in a) reset([this.stand(e.transform, rad(a.turn))]);
    else if ('walk' in a || 'run' in a) {
      const points = ('walk' in a ? a.walk : a.run).map(toPoint);
      if (c.panic) c.panic.walkSpeed = 'run' in a ? 3.2 : c.panic.walkSpeed;
      reset(points.map(p => ({ activity: 'walk', anchor: 'lab/walk', target: p, ticks: 1 })));
      if (!a.loop) c.schedule!.push(this.stand(points[points.length - 1], e.transform.yaw));
    } else if ('moveTo' in a) {
      const p = toPoint(a.moveTo);
      reset([{ activity: 'walk', anchor: 'lab/walk', target: p, ticks: 1 }, this.stand(p, e.transform.yaw)]);
    } else if ('routine' in a) {
      reset([this.stand(e.transform, e.transform.yaw)]);
      c.story = {
        clip:
          a.routine === 'sit'
            ? 'npc-sit'
            : a.routine === 'rest'
              ? 'death-side'
              : a.routine === 'talk'
                ? 'npc-gesture'
                : a.routine === 'share'
                  ? 'npc-give'
                  : 'npc-cower',
        start: world.tick,
      };
    } else if ('sit' in a) reset(this.sitSchedule(a.sit, a.seconds));
    else if ('water' in a) reset(this.waterSchedule(a.water, a.seconds));
    else if ('flee' in a) {
      c.threat.x = a.flee[0];
      c.threat.z = a.flee[1];
      c.state = 'flee';
      c.entered = world.tick;
    } else if ('infect' in a) {
      const by = a.infect.by ? (this.actors.get(a.infect.by)?.entity ?? 0) : 0;
      if (a.infect.instant) world.npcs!.civilians.outbreak!.turnNow(e);
      else world.npcs!.civilians.outbreak!.infect(e, by);
    } else if ('hit' in a) this.hit(e, a.hit);
    else if ('ally' in a) this.commandAlly(e, c, a.ally);
    else if ('survivor' in a) {
      c.survivor = {
        key: id,
        mode: 'follow',
        slot: a.survivor.slot ?? 0,
        leader: 0,
        cover: false,
        waitAt: world.tick + 600,
        foundAt: world.tick,
      };
      c.state = 'calm';
      c.schedule = [this.stand(e.transform, e.transform.yaw)];
      c.scheduleStep = 0;
      c.pauseUntil = 0;
    } else if ('handover' in a) this.startHandover(actor, e, a.handover);
    return;
  }
  /** Allied fighter setups: the L1/L2 firefighter, the L4 soldier/civilian v3 and the L3 officer/soldier v2. */
  private commandAlly(
    e: EntitySnapshot,
    c: NonNullable<EntitySnapshot['civilian']>,
    ally: Extract<Exclude<Action, string>, { ally: unknown }>['ally'],
  ): void {
    if (ally.role === 'firefighter') {
      // The L1/L2 allied firefighter (axe swing, l2.allies.firefighter numbers), engaged where he stands.
      c.ally = { ...allyState('firefighter', { x: e.transform.x, z: e.transform.z }), engaged: true };
      e.health = { current: l2.allies.firefighter.hp, max: l2.allies.firefighter.hp };
    } else if (ally.weapon || ally.role === 'civilian') {
      // The L4 allied fighter v3 setup (LevelFourWar.spawnSoldiers / engageAll): soldier rifle, HMG crew, armed civilians.
      const w = ally.weapon ?? 'rifle',
        role = ally.role ?? 'soldier',
        post = { x: e.transform.x, z: e.transform.z };
      const gun =
        w === 'hmg'
          ? l4.soldiers.hmg
          : w === 'rifle'
            ? l4.soldiers.rifle
            : w === 'pistol'
              ? l4.civilians.pistol
              : w === 'hunting-rifle'
                ? l4.civilians.rifle
                : null;
      c.ally = {
        ...allyState(role, gun ? post : null, !!gun),
        engaged: true,
        runSpeed: 3.4,
        ...(gun
          ? {
              gun: { ...gun },
              weapon: (w === 'rifle' || w === 'hmg' || w === 'pistol' || w === 'hunting-rifle' ? w : 'rifle') as 'rifle',
              range: gun.rangeM,
            }
          : { melee: { ...l4.civilians.melee }, range: 8 }),
      };
      e.health = {
        current: role === 'soldier' ? l4.soldiers.hp : l4.civilians.hp,
        max: role === 'soldier' ? l4.soldiers.hp : l4.civilians.hp,
      };
      if (e.appearance) e.appearance.handProp = w === 'hmg' ? 'rifle' : w;
    } else {
      // The L3 allied fighter v2 setup (LevelThreeCollapse.officer/fallback): a gun, engaged, a post or a squad slot.
      const role = ally.role ?? 'officer',
        leader = ally.follow ? this.actors.get(ally.follow)?.entity : undefined,
        f = l3.officers.squad,
        slot = ally.slot ?? 0;
      c.ally = {
        ...allyState(role, leader ? null : { x: e.transform.x, z: e.transform.z }, !leader),
        gun: { ...(role === 'soldier' ? l3.soldiers.gun : leader ? f.gun : l3.officers.gun) },
        engaged: true,
        runSpeed: f.moveMs,
      };
      if (leader)
        c.ally.follow = {
          targetId: leader,
          slot,
          minM: f.minFollowM,
          maxM: f.maxFollowM,
          engageM: f.engageM,
          leashM: f.leashM,
          moveMs: f.moveMs - slot * f.slowerMs,
        };
      e.health = {
        current: role === 'soldier' ? l3.soldiers.hp : l3.officers.hp,
        max: role === 'soldier' ? l3.soldiers.hp : l3.officers.hp,
      };
    }
  }
  /** Infected fixtures: specials, idle/chase/grab/attack, turns, hits, a real wander walk or a noise lure. */
  private commandInfected(e: EntitySnapshot, a: Exclude<Action, string>): void {
    const world = this.world;
    const b = e.infected!;
    if ('special' in a) {
      const t = world.entities.get(this.actors.get(a.target)?.entity ?? 0);
      if (!t) throw new Error(`Unknown special target ${a.target}`);
      const dx = t.transform.x - e.transform.x,
        dz = t.transform.z - e.transform.z,
        d = Math.hypot(dx, dz) || 1;
      world.infected!.startSpecial(
        e.id,
        a.special,
        { id: t.id, x: t.transform.x, z: t.transform.z },
        { x: e.transform.x, z: e.transform.z, radius: a.special === 'alpha.roar' ? 18 : 1, dx: dx / d, dz: dz / d },
      );
    } else if ('idle' in a) {
      b.state = 'idle';
      delete e.noiseTarget;
    } else if ('chase' in a) {
      b.state = 'chase';
      const target = this.actors.get(a.chase);
      if (target && target.entity !== 1) e.noiseTarget = { id: target.entity, until: world.tick + 1e6 };
    } else if ('grab' in a) {
      const target = this.world.entities.get(this.actors.get(a.grab)?.entity ?? 0);
      if (target?.civilian) world.npcs!.civilians.outbreak!.grab(target, e);
    } else if ('attack' in a) {
      b.state = 'chase';
    } else if ('turn' in a) e.transform.yaw = rad(a.turn);
    else if ('hit' in a) this.hit(e, a.hit);
    else if ('walk' in a) {
      // Use the production half-speed wander state for a real walking probe.
      // A noise event may legitimately be ignored by an animal and cannot
      // establish that the requested walk happened.
      const p = toPoint(a.walk.at(-1)!),
        dx = p.x - e.transform.x,
        dz = p.z - e.transform.z,
        distance = Math.hypot(dx, dz);
      b.state = 'wander';
      b.dx = dx / (distance || 1);
      b.dz = dz / (distance || 1);
      b.until = world.tick + Math.ceil((distance / Math.max(0.01, b.speed / 2)) * 60);
      b.heardTargetId = 0;
      delete b.investigate;
      delete e.noiseTarget;
    } else if ('moveTo' in a || 'run' in a) {
      const p = toPoint('moveTo' in a ? a.moveTo : a.run.slice(-1)[0]);
      b.state = 'attracted' as typeof b.state;
      e.noiseTarget = undefined;
      world.infected!.noise(p, 30, true);
    }
    return;
  }
  /** L1 hand-over: the same door route as L1Story.pickup / LevelOneOutbreak.handover, driven by the frame counter. */
  private startHandover(
    actor: LabActor,
    e: EntitySnapshot,
    h: { building: string; meet: Point | string; pauseS?: number; standoff?: number; legacy?: boolean },
  ): void {
    const placements = this.built!.placements,
      p = placements.find(q => q.id === h.building) ?? placements.find(q => q.assetId === h.building);
    const way = p && doorwayOf(p);
    if (!way) throw new Error(`handover: no doored building ${h.building} (src/data/buildingDoors.ts)`);
    let meet: { x: number; z: number };
    if (typeof h.meet === 'string') {
      const t = this.world.entities.get(this.actors.get(h.meet)?.entity ?? -1);
      if (!t) throw new Error(`handover: unknown actor ${h.meet}`);
      const dx = way.door.x - t.transform.x,
        dz = way.door.z - t.transform.z,
        d = Math.hypot(dx, dz) || 1;
      meet = { x: t.transform.x + (dx / d) * (h.standoff ?? 1.05), z: t.transform.z + (dz / d) * (h.standoff ?? 1.05) };
    } else meet = toPoint(h.meet);
    let route = doorRoute(this.world.infected!.nav, way, meet);
    if (h.legacy && typeof h.meet === 'string') {
      // Pre-fix geometry (A/B evidence; run with `--query doors=0`): the depot clerk from "behind the counter" on the
      // courier's line (L1Story before 2026-10-08), the technician spawn -> lab-exit-front -> meeting point in straight lines.
      const t = this.world.entities.get(this.actors.get(h.meet)!.entity)!.transform,
        counter = { x: way.door.x + way.out.x * 2, z: way.door.z + way.out.z * 2 };
      if (p.assetId === 'bld.courier-depot') {
        const dx = counter.x - t.x,
          dz = counter.z - t.z,
          d = Math.hypot(dx, dz) || 1,
          k = Math.max(2.6, d + 1.4),
          behind = { x: t.x + (dx / d) * k, z: t.z + (dz / d) * k };
        const mx = t.x - behind.x,
          mz = t.z - behind.z,
          md = Math.hypot(mx, mz) || 1;
        route = [behind, { x: t.x - (mx / md) * 1.05, z: t.z - (mz / md) * 1.05 }];
      } else {
        const exit = { x: way.centre.x + way.out.x * 2.2, z: way.centre.z + way.out.z * 2.2 },
          dx = t.x - exit.x,
          dz = t.z - exit.z,
          d = Math.hypot(dx, dz) || 1;
        route = [
          { x: way.centre.x - way.out.x * 1.6, z: way.centre.z - way.out.z * 1.6 },
          exit,
          { x: t.x - (dx / d) * (h.standoff ?? 1.4), z: t.z - (dz / d) * (h.standoff ?? 1.4) },
        ];
      }
    }
    const c = e.civilian!;
    c.ambient = false;
    c.pauseUntil = Number.MAX_SAFE_INTEGER;
    c.routine = 'staff';
    c.state = 'calm';
    c.schedule = [this.stand(route[0], e.transform.yaw)];
    c.scheduleStep = 0;
    c.path.length = 0;
    c.goal = -1;
    this.teleport(e, route[0]);
    this.handovers.set(actor.id, {
      route,
      length: routeLength(route),
      start: this.world.tick + 1,
      pause: ticks(h.pauseS ?? 2.2),
      ...(typeof h.meet === 'string' ? { face: this.actors.get(h.meet)!.entity } : {}),
    });
    this.log.push(`handover ${actor.id}: ${route.map(q => `${q.x.toFixed(2)},${q.z.toFixed(2)}`).join(' > ')}`);
  }
  private driveHandovers(): void {
    for (const [id, h] of this.handovers) {
      const actor = this.actors.get(id),
        e = actor && this.world.entities.get(actor.entity);
      if (!e?.civilian) {
        this.handovers.delete(id);
        continue;
      }
      const walk = Math.max(1, Math.round((h.length / 1.6) * 60)),
        t = this.world.tick - h.start,
        c = e.civilian;
      const present = (clip: string, prop?: 'parcel') => {
        if (c.story?.clip !== clip || c.story.prop !== prop) c.story = { clip, start: this.world.tick, ...(prop ? { prop } : {}) };
      };
      const put = (m: number, forward: boolean) => {
        const q = routeAt(h.route, m);
        e.transform.x = q.x;
        e.transform.z = q.z;
        this.world.spatial.set(e.id, q.x, q.z);
        if (Math.hypot(q.dx, q.dz) > 1e-6) e.transform.yaw = -Math.atan2(forward ? q.dz : -q.dz, forward ? q.dx : -q.dx);
      };
      if (t < walk) {
        put((t / walk) * h.length, true);
        present('npc-carry', 'parcel');
      } else if (t < walk + h.pause) {
        put(h.length, true);
        const f = h.face !== undefined ? this.world.entities.get(h.face) : undefined;
        if (f) e.transform.yaw = -Math.atan2(f.transform.z - e.transform.z, f.transform.x - e.transform.x);
        present(t - walk < h.pause / 2 ? 'npc-give' : 'npc-wave', t - walk < h.pause / 3 ? 'parcel' : undefined);
      } else if (t < 2 * walk + h.pause) {
        put(h.length - ((t - walk - h.pause) / walk) * h.length, false);
        present('npc-walk');
      } else {
        put(0, false);
        c.story = null;
        this.handovers.delete(id);
      }
    }
  }
  /** Sit on a placement id (or the nearest placement of an asset id), the same seat rule as MorningRoutines/Population. */
  private sitSchedule(target: string, seconds = 600): CivilianActivity[] {
    const placements = this.built!.placements;
    const bench =
      placements.find(p => p.id === target) ??
      placements
        .filter(p => p.assetId === target)
        .sort((a, b) => Math.hypot(a.position[0], a.position[2]) - Math.hypot(b.position[0], b.position[2]))[0];
    if (!bench) throw new Error(`sit: no placement ${target}`);
    // Authored seat anchor (src/sim/npc/seats.ts) where one exists: hip over the seat, root lifted by `seatLift`.
    const anchored = seatAnchor(bench.assetId, bench.position, bench.yaw, bench.scale);
    const seat = anchored ?? { x: bench.position[0], z: bench.position[2] },
      front = { x: Math.cos(bench.yaw), z: -Math.sin(bench.yaw) };
    const approach = { x: seat.x + front.x * 0.9, z: seat.z + front.z * 0.9 },
      facing = { x: seat.x + front.x * 3, z: seat.z + front.z * 3 };
    return [
      {
        activity: 'sit',
        anchor: bench.id,
        target: approach,
        seat: { x: seat.x, z: seat.z },
        seatLift: anchored?.lift,
        facing,
        ticks: ticks(seconds),
      },
    ];
  }
  private waterSchedule(target: string, seconds = 600): CivilianActivity[] {
    const placements = this.built!.placements,
      nav = this.world.infected!.nav;
    const bed =
      placements.find(p => p.id === target) ??
      placements
        .filter(p => p.assetId === target)
        .sort((a, b) => Math.hypot(a.position[0], a.position[2]) - Math.hypot(b.position[0], b.position[2]))[0];
    if (!bed) throw new Error(`water: no placement ${target}`);
    const box = { x0: bed.visualAabb.min[0], z0: bed.visualAabb.min[2], x1: bed.visualAabb.max[0], z1: bed.visualAabb.max[2] };
    const spot = standNear(box, p => nav.clear(p.x, p.z, 0.35), { x: bed.position[0], z: bed.position[2] + 3 });
    if (!spot) throw new Error(`water: no standing spot at ${target}`);
    return [{ activity: 'water', anchor: bed.id, target: spot.target, facing: spot.facing, ticks: ticks(seconds), prop: 'watering-can' }];
  }
  private hit(e: EntitySnapshot, hit: { from?: string | Point; heavy?: boolean; amount?: number }): void {
    const from =
      typeof hit.from === 'string'
        ? this.world.entities.get(this.actors.get(hit.from)?.entity ?? 1)!.transform
        : hit.from
          ? toPoint(hit.from)
          : { x: e.transform.x - 1, z: e.transform.z };
    const dx = e.transform.x - from.x,
      dz = e.transform.z - from.z,
      d = Math.hypot(dx, dz) || 1;
    this.world.combat!.damage.apply({
      attackId: 9000 + this.world.tick,
      actionId: hit.heavy ? 'weapon.kick' : 'weapon.fists',
      sourceId: 1,
      targetId: e.id,
      origin: { x: from.x, z: from.z },
      direction: { x: dx / d, z: dz / d },
      base: hit.amount ?? 1,
      multiplier: 1,
      type: 'melee',
      knockback: hit.heavy ? 1.5 : 0.3,
      stagger: hit.heavy ? 30 : 12,
      knockdown: hit.heavy,
    });
  }
  effect(fx: EffectSpec): void {
    const world = this.world;
    if ('metroShutter' in fx) {
      const closed = Math.max(0, Math.min(1, fx.metroShutter)),
        dy = -1.9 * (closed - this.metroClosed);
      const districts = this.game.view.labProbes().districts;
      if (districts) poseMetroShutter(districts, closed);
      for (const set of this.staticSets ?? [])
        if (set.id.endsWith('/shutter')) {
          for (let i = 1; i < set.tris.length; i += 3) set.tris[i] += dy;
          set.box.min[1] += dy;
          set.box.max[1] += dy;
        }
      this.metroClosed = closed;
      this.staticClips = null;
    } else if ('hurtFollowers' in fx) {
      let left = fx.hurtFollowers;
      for (const e of world.entities.values())
        if (left > 0 && e.civilian?.survivor?.mode === 'follow' && e.health.current > 0) {
          e.health.current = Math.max(1, Math.round(e.health.max * fx.fraction));
          left--;
        }
    } else if ('moveProp' in fx) {
      const item = world.props?.items.find(p => p.id.endsWith(`/${fx.moveProp}`));
      if (!item) throw new Error(`moveProp: no pushable ${fx.moveProp}`);
      const h = Math.SQRT1_2;
      world.props!.place(item, {
        p: [item.pose.p[0] + fx.by[0], item.pose.p[1] + (fx.tip ? 0.3 : 0), item.pose.p[2] + fx.by[1]],
        q: fx.tip ? [h, 0, 0, h] : [...item.pose.q],
      });
    } else if ('pickup' in fx) world.pickups!.spawn(fx.pickup, toPoint(fx.at));
    else if ('weaponPickup' in fx) {
      const id = world.combat!.pickups.spawn(fx.weaponPickup, toPoint(fx.at), false, {
        surfaceY: fx.surfaceY,
        retain: true,
        interactTicks: 36,
      });
      world.entities.get(id)!.transform.yaw = ((fx.yaw ?? 0) * Math.PI) / 180;
    } else if ('barricadeHit' in fx) {
      const target = world.entities.values().find(e => e.barricade?.slot.id === fx.barricadeHit);
      if (!target) throw new Error(`Unknown barricade: ${fx.barricadeHit}`);
      world.hazards!.hit(target.id, fx.amount, 'bullet');
    } else if ('lightning' in fx) world.weather?.strike({ ...toPoint(fx.lightning), y: 0 }, fx.consequence);
    else if ('blast' in fx) world.explosions!.blast(fx.blast, toPoint(fx.at));
    else if ('wreck' in fx) {
      const id = this.vehicles.get(fx.wreck);
      if (id === undefined) throw new Error(`wreck: unknown vehicle ${fx.wreck}`);
      world.vehicles!.damage(id, 1e6);
    } else if ('hazard' in fx) {
      const id = world.hazards!.spawn(fx.hazard, toPoint(fx.at), { radius: fx.radius, duration: fx.duration });
      if (fx.trigger) world.hazards!.hit(id, 1, fx.trigger);
    } else if ('fire' in fx && fx.duration !== undefined) {
      const p = toPoint(fx.fire),
        id = world.hazards!.spawn('fire', p, { radius: fx.radius ?? 2, duration: fx.duration });
      world.entities.get(id)!.transform.y += world.districts?.groundHeight(p.x, p.z) ?? 0;
    } else {
      const kind = 'fire' in fx ? 'fire' : 'smoke',
        p = toPoint('fire' in fx ? fx.fire : fx.smoke);
      world.events.emit({ type: 'vfx.effect', tick: world.tick, kind, position: p, radius: fx.radius ?? 2 } as Parameters<
        typeof world.events.emit
      >[0]);
    }
  }
  setTime(preset: TimeOfDay): void {
    this.game.view.settings({ timeOfDay: preset });
  }
  setCamera(camera: CameraSpec): void {
    this.camera = camera;
    this.applyCamera();
    this.game.view.update(1);
  }

  /** Resolve a camera target: actor id, [x, z] or [x, y, z]. */
  private target(t: [number, number, number] | Point | string | undefined, y = 0.8, feet = false): [number, number, number] {
    // `feet`: the game camera's focus follows the feet height (View.update), so a courier on a deck or stair stays centred.
    if (typeof t === 'string') {
      const entity = this.actors.get(t)?.entity ?? this.vehicles.get(t),
        e = entity === undefined ? undefined : this.world.entities.get(entity);
      if (!e) throw new Error(`camera: unknown actor ${t}`);
      return [e.transform.x, feet && this.actors.has(t) ? Math.max(0, e.transform.y - 0.72) : y, e.transform.z];
    }
    if (!t) return [this.built!.center[0], y, this.built!.center[1]];
    return t.length === 3 ? [t[0], t[1], t[2]] : [t[0], y, t[1]];
  }
  private applyCamera(): void {
    const c = this.camera;
    if (!c) return;
    // The ambient leaf/dust field is sized for the game camera (3-5 px at zoom 1). A macro camera a few metres away
    // blows each mote up to a hand-sized pale triangle in every capture, so hide it there (harness only).
    const macro = (c.mode === 'close' || c.mode === 'orbit') && (c.radius ?? (c.mode === 'close' ? 5 : 10)) < 12;
    this.game.view.scene.traverse(n => {
      if (n.name === 'ambient-gpu-life') n.visible = !macro;
    });
    if (this.spec?.cureProgression?.epilogueElapsed !== undefined && c.mode === 'game' && c.target === 'courier') {
      const view = this.game.view.view;
      view.follow();
      view.zoom(Math.log((c.zoom ?? 1) / view.getState().targetZoom), true);
      return;
    }
    // Courier follow scenes use the production rig and player zoom; the shared
    // see-through pass handles facades without changing the camera framing.
    if (c.mode === 'follow' && this.actors.get(c.actor)?.entity === 1) {
      const rig = this.game.view.view;
      rig.follow();
      const zoom = c.zoom ?? 1,
        current = rig.getState().targetZoom;
      if (Math.abs(current - zoom) > 1e-6) rig.zoom(Math.log(zoom / current), true);
      return;
    }
    // E32 close camera: Mega fixtures run the real follow rig (boss pull-back, player zoom), not a fixed preset.
    if (this.spec?.megaAlpha && c.mode === 'game' && c.target === 'courier') {
      const rig = this.game.view.view;
      if (rig.getState().spot !== null) rig.follow();
      const zoom = c.zoom ?? 1,
        current = rig.getState().targetZoom;
      if (Math.abs(current - zoom) > 1e-6) rig.zoom(Math.log(zoom / current), true);
      return;
    }
    const view = this.game.view.view,
      spherical = (target: [number, number, number], radius: number, polar: number, azimuth: number) => {
        const s = Math.sin(polar) * radius;
        view.preset('scene-lab', {
          target,
          position: [target[0] + s * Math.sin(azimuth), target[1] + Math.cos(polar) * radius, target[2] + s * Math.cos(azimuth)],
        });
      };
    // Match View.resize's portrait framing as well as the desktop game camera.
    const aspect = view.camera.aspect,
      { radiusM, portraitWidthM, fovDeg } = cameraFraming;
    const radius = aspect >= 1 ? radiusM : Math.max(radiusM, portraitWidthM / (2 * Math.tan((fovDeg * Math.PI) / 360) * aspect));
    // Vehicle-focused fixtures mirror View's 15% driving pull-back. Otherwise
    // the APC's bumper clips at the actual closest player zoom (0.5).
    const vehicleTarget =
      c.mode === 'game' ? typeof c.target === 'string' && this.vehicles.has(c.target) : c.mode === 'follow' && this.vehicles.has(c.actor);
    const gameRadius = radius * (vehicleTarget ? 1.15 : 1);
    if (c.mode === 'game') spherical(this.target(c.target, 0), gameRadius * (c.zoom ?? 1), view.polar, view.azimuth);
    else if (c.mode === 'follow') spherical(this.target(c.actor, 0, true), gameRadius * (c.zoom ?? 1), view.polar, view.azimuth);
    else if (c.mode === 'close')
      spherical(this.target(c.target), c.radius ?? 5, view.polar, c.azimuth === undefined ? view.azimuth : rad(c.azimuth));
    else if (c.mode === 'orbit')
      spherical(this.target(c.target), c.radius ?? 10, rad(c.polar ?? 54), rad((c.azimuth ?? 45) + ((c.spin ?? 0) * this.frame) / 60));
    else view.preset('scene-lab', { position: c.position, target: c.target });
  }

  /** Advance N fixed ticks (sim + render), recording metrics every frame. */
  async step(frames = 1): Promise<number> {
    for (let i = 0; i < frames; i++) {
      // Fixed stepping can consume the two-second walking horizon in one browser task.
      // Let the previous frame's LOD requests finish before advancing again, as they
      // can at game speed. This never repairs or discards a frame already drawn:
      // missing prefetch still fails the zero-stand-in gate on its first visible tick.
      await this.game.view.labProbes().districts?.ready();
      for (const s of this.spec?.script ?? [])
        if (s.frame === this.frame) {
          if ('actor' in s) this.command(s.actor, s.do);
          else if ('spawnActor' in s) this.spawnActor(s.spawnActor);
          else if ('effect' in s) this.effect(s.effect);
          else if ('camera' in s) {
            this.camera = s.camera;
            this.applyCamera();
          } else if ('weather' in s) this.game.world.weather?.setOverride(s.weather);
          else if ('time' in s) this.setTime(s.time);
        }
      this.drivePlayer();
      if (
        this.camera?.mode === 'follow' ||
        (this.camera?.mode === 'orbit' && this.camera.spin) ||
        typeof (this.camera as { target?: unknown })?.target === 'string'
      )
        this.applyCamera();
      const start = performance.now();
      this.nextRenderFrame();
      if (this.boom)
        this.game.view
          .labProbes()
          .districts?.updateArmyBoom(
            this.spec?.armyBoom?.closed ? 0 : this.boomClosedAt ? Math.max(0, 1 - (this.world.tick - this.boomClosedAt) / 42) : 1,
          );
      if (this.spec?.marketDoors)
        this.game.view
          .labProbes()
          .districts?.marketDoors(
            !!this.spec.marketDoors.open ||
              (this.spec.marketDoors.openAtFrame !== undefined && this.frame >= this.spec.marketDoors.openAtFrame),
          );
      this.game.view.frame(1 / 60);
      await this.game.step(1);
      // `?profile` (set by the runner) attributes every submitted draw, including the PostFx scene pass and shadows.
      const stepMs = performance.now() - start,
        info = this.game.view.renderer.info.render,
        profile = Object.entries(this.game.view.renderer.profile ?? {});
      const view = profile.filter(([k]) => k !== 'shadows'),
        shadow = profile.find(([k]) => k === 'shadows')?.[1];
      this.perf.push(
        profile.length
          ? {
              drawCalls: view.reduce((n, [, v]) => n + v.drawCalls, 0),
              triangles: view.reduce((n, [, v]) => n + v.triangles, 0),
              shadowDrawCalls: shadow?.drawCalls ?? 0,
              shadowTriangles: shadow?.triangles ?? 0,
              stepMs,
              categories: Object.fromEntries(profile.map(([k, v]) => [k, v.drawCalls])),
            }
          : { drawCalls: info.drawCalls, triangles: info.triangles, shadowDrawCalls: 0, shadowTriangles: 0, stepMs, categories: {} },
      );
      if (this.spec?.hud || this.spec?.megaHud) this.game.ui.hud.update();
      if (this.spec?.cureProgression) this.game.campaignUI.update();
      this.frame++;
      this.sample();
      const standIns = this.game.view.labProbes().districts?.placeholderDraws() ?? [];
      if (standIns.length) {
        this.placeholders.frames++;
        if (this.placeholders.firstFrame < 0) this.placeholders.firstFrame = this.frame - 1;
        for (const d of standIns) this.placeholders.assets.add(`${d.assetId} ${d.lod}->${d.shown}`);
      }
      const gaps = this.game.view.labProbes().districts?.propGroundGaps() ?? [];
      this.propGroundSamples += gaps.length;
      this.propSinkMaxCm = Math.max(this.propSinkMaxCm, 0, ...gaps.map(g => -g.gapCm));
    }
    return this.frame;
  }
  /** One three.js node frame per tick (see Renderer.nextNodeFrame), not once per browser frame. */
  private nextRenderFrame(): void {
    this.game.view.renderer.nextNodeFrame();
  }
  private readonly playerWalker = new Walker();
  /** Courier plans use movement vectors and independent pointer aim, like desktop WASD + mouse. */
  private drivePlayer(): void {
    const courier = [...this.actors.values()].find(a => a.kind === 'courier');
    if (!courier) return;
    const world = this.world,
      p = world.entities.get(1)!.transform,
      plan = courier.plan;
    // InputSystem.inject merges into the last frame: name every one-tick field so a click's edges do not persist.
    const frame: InputFrame & Record<string, unknown> = {
      ...emptyInput(),
      drive: undefined,
      brake: undefined,
      walk: undefined,
      moveTarget: undefined,
      attackTarget: undefined,
      attackInPlace: undefined,
      navigation: undefined,
      cancelMove: undefined,
      mouseAttack: undefined,
      pointerTarget: undefined,
    };
    if (plan?.type === 'path') {
      this.followPathPlan(courier, plan, p, frame);
    } else if (plan?.type === 'moveTo') {
      if (Math.hypot(plan.point[0] - p.x, plan.point[1] - p.z) < 0.3) {
        courier.plan = null;
        this.playerWalker.reset();
      } else {
        frame.move = this.playerWalker.step(world, toPoint(plan.point), 0.3, `scene-${courier.entity}-${plan.point}`) ?? frame.move;
        frame.walk = !plan.run || undefined;
      }
    } else if (plan?.type === 'turn') {
      const delta = Math.atan2(Math.sin(plan.yaw - p.yaw), Math.cos(plan.yaw - p.yaw));
      if (Math.abs(delta) < rad(2)) courier.plan = null;
      else frame.move = { x: Math.cos(plan.yaw) * 0.04, z: -Math.sin(plan.yaw) * 0.04 };
    } else if (plan?.type === 'attack') {
      this.attackPlan(courier, plan, p, frame);
    } else if (plan?.type === 'click') {
      this.clickPlan(courier, plan, p, frame);
    } else if (plan?.type === 'autoAim') {
      if (this.frame >= plan.until) courier.plan = null;
      else {
        frame.move = toPoint(plan.move);
        frame.aimSource = 'assist';
        frame[plan.side === 'LEFT' ? 'left' : 'right'] = { down: this.frame === plan.at, held: true, up: false };
      } // J/K press edge selects the side, as real keys do
    } else if (plan?.type === 'drive') {
      if (this.frame >= plan.until) {
        courier.plan = null;
        frame.brake = true;
      } else frame.drive = { throttle: plan.throttle, steer: plan.steer };
    } else if (plan?.type === 'gun') {
      this.gunPlan(courier, plan, p, frame);
    } else if (plan?.type === 'interact') {
      frame.interact = true;
      courier.plan = null;
    } else if (plan?.type === 'mount') {
      // Mount/dismount is the real interact press next to the bicycle (one tick).
      const bike = plan.bike ? this.vehicles.get(plan.bike) : undefined;
      if (bike !== undefined && this.frame === plan.at) {
        const b = world.entities.get(bike)!;
        this.teleport(world.entities.get(1)!, { x: b.transform.x + 0.9, z: b.transform.z });
      }
      if (this.frame === plan.at + 2) {
        frame.interact = true;
        courier.plan = null;
      }
    }
    world.setInput(frame);
    this.game.input.inject(frame);
  }

  /** Click probes: the drawn body part (rendered rig joints of the last frame) projected to the screen, resolved by the
   * game's own click pick; an attack on that actor must start within 6 ticks, or right after the running swing. */
  /** Walks or runs the waypoint path, looping or ending at its last point. */
  private followPathPlan(
    courier: LabActor,
    plan: Extract<NonNullable<LabActor['plan']>, { type: 'path' }>,
    p: { x: number; z: number; yaw: number },
    frame: InputFrame & Record<string, unknown>,
  ): void {
    let target = toPoint(plan.points[plan.index]);
    if (Math.hypot(target.x - p.x, target.z - p.z) < 0.35) {
      plan.index++;
      if (plan.index >= plan.points.length) {
        if (plan.loop) plan.index = 0;
        else courier.plan = null;
      }
      if (courier.plan) target = toPoint(plan.points[plan.index]);
    }
    if (courier.plan) {
      const dx = target.x - p.x,
        dz = target.z - p.z,
        d = Math.hypot(dx, dz) || 1;
      frame.move = { x: dx / d, z: dz / d };
      frame.walk = !plan.run || undefined;
    }
  }
  /** Aims at the target actor and holds the side until the plan ends (aim-only plans just strafe). */
  private attackPlan(
    courier: LabActor,
    plan: Extract<NonNullable<LabActor['plan']>, { type: 'attack' }>,
    p: { x: number; z: number; yaw: number },
    frame: InputFrame & Record<string, unknown>,
  ): void {
    const world = this.world;
    const target = this.actors.get(plan.target);
    if (!target || this.frame >= plan.until) {
      courier.plan = null;
      frame.cancelMove = true;
    } else {
      const t = world.entities.get(target.entity)!.transform,
        dx = t.x - p.x,
        dz = t.z - p.z,
        d = Math.hypot(dx, dz) || 1;
      frame.aimPoint = { x: t.x, z: t.z };
      frame.aim = { x: dx / d, z: dz / d };
      frame.aimSource = 'pointer';
      if (plan.move) {
        frame.move = toPoint(plan.move);
        frame.walk = true;
      }
      if (plan.strafe) frame.strafe = true;
      if (!plan.aiming) {
        frame.strafe = true;
        frame[plan.side === 'LEFT' ? 'left' : 'right'] = { down: false, held: true, up: false };
      }
    }
  }
  /** A released LMB on the picked body, as InputSystem resolves a real click (one swing, the feet stay put). */
  private clickPlan(
    courier: LabActor,
    plan: Extract<NonNullable<LabActor['plan']>, { type: 'click' }>,
    p: { x: number; z: number; yaw: number },
    frame: InputFrame & Record<string, unknown>,
  ): void {
    const world = this.world;
    // A released LMB on the picked body, as InputSystem resolves a real click (one swing, the feet stay put).
    const t = world.entities.get(plan.entity)?.transform;
    if (t) {
      const dx = t.x - p.x,
        dz = t.z - p.z,
        d = Math.hypot(dx, dz) || 1;
      frame.aim = { x: dx / d, z: dz / d };
      frame.aimPoint = { x: t.x, z: t.z };
      frame.aimSource = 'pointer';
      frame.strafe = true;
    }
    if (this.frame === plan.at) {
      frame.mouseAttack = true;
      frame.cancelMove = true;
      frame.left = { down: true, held: false, up: true };
    } else if (this.frame > plan.at + 27) courier.plan = null;
  }
  /** Fires the mounted gun at an actor or point until the plan ends. */
  private gunPlan(
    courier: LabActor,
    plan: Extract<NonNullable<LabActor['plan']>, { type: 'gun' }>,
    p: { x: number; z: number; yaw: number },
    frame: InputFrame & Record<string, unknown>,
  ): void {
    const world = this.world;
    if (this.frame >= plan.until) courier.plan = null;
    else {
      const gun = world.mountedGun,
        target = typeof plan.at === 'string' ? this.actors.get(plan.at) : undefined;
      const to = target ? world.entities.get(target.entity)!.transform : plan.at && typeof plan.at !== 'string' ? toPoint(plan.at) : null;
      if (to && gun) {
        const dx = to.x - gun.placement.x,
          dz = to.z - gun.placement.z,
          d = Math.hypot(dx, dz) || 1;
        frame.aim = { x: dx / d, z: dz / d };
        frame.aimSource = 'pointer';
      }
      frame.left = { down: false, held: true, up: false };
    }
  }
  private readonly clicks: {
    frame: number;
    tick: number;
    actor: string;
    part: string;
    picked: string | null;
    until: number;
    started: number | null;
  }[] = [];
  private click(id: string, part: 'head' | 'chest' | 'hip' | 'feet'): void {
    const target = this.actors.get(id);
    if (!target) throw new Error(`Unknown actor ${id}`);
    const f = this.game.view.crowdFigures().find(f => f.id === target.entity && f.drawn && f.joints),
      world = this.world;
    const runner = world.combat?.runner,
      side = world.entities.get(1)?.weapons?.selectedSide ?? 'LEFT',
      running = runner?.running[side];
    // Queued behind a running swing: valid until it (and the weapon cooldown) is over, plus 100 ms.
    const ready = Math.max(
      world.tick,
      running && world.tick < running.endsAt ? running.endsAt : 0,
      runner?.loadout.current(side).readyAt ?? 0,
    );
    const row = {
      frame: this.frame,
      tick: world.tick,
      actor: id,
      part,
      picked: null as string | null,
      until: ready + 6,
      started: null as number | null,
    };
    this.clicks.push(row);
    if (!f?.joints) {
      this.log.push(`click ${id}: not drawn`);
      return;
    }
    const j = f.joints,
      feet = j.footL.map((v, i) => (v + j.footR[i]) / 2),
      axis = j.head.map((v, i) => v - j.hip[i]),
      length = Math.hypot(...axis) || 1;
    const p =
      part === 'head'
        ? j.head.map((v, i) => v + (axis[i] / length) * 0.1)
        : part === 'chest'
          ? j.hip.map((v, i) => v + axis[i] * 0.6)
          : part === 'hip'
            ? j.hip
            : feet;
    const q = this.game.view.project(p[0], p[1], p[2]),
      rect = this.game.view.renderer.domElement.getBoundingClientRect();
    const picked = this.game.input.picker.pick(
      rect.left + ((q[0] + 1) / 2) * rect.width,
      rect.top + ((1 - q[1]) / 2) * rect.height,
      world.entities.iterate(),
    );
    row.picked = picked ? ([...this.actors.values()].find(a => a.entity === picked.id)?.id ?? `#${picked.id}`) : null;
    const courier = [...this.actors.values()].find(a => a.kind === 'courier');
    if (picked && courier) courier.plan = { type: 'click', entity: picked.id, at: this.frame };
  }
  private clickReport() {
    for (const row of this.clicks)
      if (row.started === null) {
        const attack = this.world.events.events(row.tick).find(e => e.type === 'combat.attack' && e.sourceId === 1 && e.tick <= row.until);
        if (attack && row.picked === row.actor) row.started = attack.tick - row.tick;
      }
    // A newer click before this one's swing came replaces it (latest click wins, one queued swing).
    const rows = this.clicks
      .map((r, i) => ({ ...r, superseded: r.started === null && (this.clicks[i + 1]?.tick ?? Infinity) < r.until }))
      .map(r => ({ ...r, hit: r.picked === r.actor && (r.started !== null || r.superseded) }));
    const swings = this.world.events
      .events(0)
      .flatMap(e =>
        e.type === 'combat.attack' && e.sourceId === 1
          ? [`${e.tick}:${e.actionId.replace('weapon.', '')}${e.style ? `/${e.style}` : ''}`]
          : [],
      );
    return { total: rows.length, misses: rows.filter(r => !r.hit).length, rows, swings };
  }
  /** Courier ankle height above the sole, in foot-local units: the skinned courier's rest ankle height (what its ground
   * contacts plant on the floor), else the frame-0 idle pose (feet flat on the floor). The raw frame-0 idle clip lifts a
   * longer-legged body's feet before the contacts blend in (heroine 10-24: +1.3 cm), which read every plant as sunk. */
  private calibrateSole(): void {
    const courier = [...this.actors.values()].find(a => a.kind === 'courier'),
      c = this.game.view.labProbes().character,
      foot = c?.node('footL');
    if (!courier || !c || !foot) return;
    c.updateMatrixWorld(true);
    // Sole depth is an asset-local measurement. The paused initial capsule may
    // still be settling onto raised paving; baking that floor delta into the
    // shoe depth would report every later planted foot as floating or sunk.
    courier.sole = c.restSole ?? (foot.getWorldPosition(this.point).y - c.position.y) / foot.getWorldScale(new Vector3()).y;
  }
  /** Per-frame probes: foot/torso tracks, LOD and visibility of every actor; bone-vs-prop clipping every 3rd frame. */
  /**
   * Infected pursuit QA, per L1-brain infected actor:
   * `stuckRunMax` longest run of frames it should be moving (chasing beyond arm's reach, searching, attracted, wandering to a
   * goal; not pausing, winding up, biting, staggered or emerging) yet moves < 0.1 m/s; `lostNearFrames` frames it is not
   * chasing/attacking although the living courier is within 6 m in clear line of sight; `overshootMaxM` how far it got ahead
   * of a courier running > 2 m/s while chasing her (along her running direction).
   */
  private readonly pursuit = new Map<
    string,
    { stuckRun: number; stuckRunMax: number; stuckFrame: number; lostNearFrames: number; overshootMaxM: number }
  >();
  private attacks = { courier: 0, swings: 0, firstFrame: -1, bites: 0, firstBiteFrame: -1, hull: 0, hullHits: 0 };
  private aim: {
    intent: { x: number; z: number } | null;
    shots: { frame: number; attackId: number; errorDeg: number }[];
    hit: Set<number>;
  } = { intent: null, shots: [], hit: new Set() };
  private samplePursuit(actor: LabActor, e: EntitySnapshot): void {
    const b = e.infected,
      brain = b?.human,
      tick = this.world.tick;
    if (!b || !brain || e.health.current <= 0 || e.corpse || e.hidden || e.emerging) return;
    const p = this.pursuit.get(actor.id) ?? { stuckRun: 0, stuckRunMax: 0, stuckFrame: -1, lostNearFrames: 0, overshootMaxM: 0 };
    this.pursuit.set(actor.id, p);
    const busy =
      tick < brain.pauseUntil ||
      brain.cueUntil > 0 ||
      b.state === 'attack' ||
      brain.mode === 'bite' ||
      Status.stunned(e, tick) ||
      (e.infectionRise && tick < e.infectionRise.until) ||
      e.attachedTo !== undefined;
    const target = brain.mode === 'chase' ? this.world.entities.get(brain.targetId) : undefined;
    const reach = target ? Math.hypot(target.transform.x - e.transform.x, target.transform.z - e.transform.z) : Infinity;
    const shouldMove = !busy && (brain.mode === 'chase' ? reach > 1.6 : brain.mode !== 'wander' || brain.hasGoal);
    p.stuckRun = shouldMove && (e.motion?.speed ?? 0) < 0.1 ? p.stuckRun + 1 : 0;
    if (p.stuckRun > p.stuckRunMax) {
      p.stuckRunMax = p.stuckRun;
      p.stuckFrame = this.frame;
    }
    const courier = [...this.actors.values()].some(a => a.kind === 'courier'),
      c = this.world.entities.get(1)!;
    if (courier && !c.hidden && c.health.current > 0) {
      const d = Math.hypot(c.transform.x - e.transform.x, c.transform.z - e.transform.z);
      if (
        d < 6 &&
        !Status.stunned(e, tick) &&
        !(e.combat?.reaction && tick < e.combat.reaction.until) &&
        brain.mode !== 'chase' &&
        brain.mode !== 'bite' &&
        b.state !== 'attack' &&
        this.world.infected!.humanPerception!.lineOfSight(e.transform, c.transform)
      )
        p.lostNearFrames++;
      const v = c.survivor?.velocity,
        speed = v ? Math.hypot(v.x, v.z) : 0;
      if (brain.mode === 'chase' && brain.targetId === 1 && speed > 2)
        p.overshootMaxM = Math.max(
          p.overshootMaxM,
          ((e.transform.x - c.transform.x) * v!.x + (e.transform.z - c.transform.z) * v!.z) / speed,
        );
    }
  }
  private propPenetration = new Map<string, { actor: string; prop: string; run: number; max: number; frames: number }>();
  private propPenetrationSamples = 0;
  private propPenetrationTick = -1;
  /** Capsule ground footprints against sim colliders, independent of rendering/LOD and nav blockers. */
  /** Sample the current campaign or isolated scene; call once after each fixed sim tick. */
  samplePropPenetration(reset = false) {
    if (reset) {
      this.propPenetration.clear();
      this.propPenetrationSamples = 0;
      this.propPenetrationTick = -1;
    }
    this.recordPropPenetration();
    return {
      samples: this.propPenetrationSamples,
      framesMax: Math.max(0, ...[...this.propPenetration.values()].map(m => m.max)),
      pairs: [...this.propPenetration.values()],
    };
  }
  private recordPropPenetration(): void {
    if (this.propPenetrationTick === this.world.tick) return;
    this.propPenetrationTick = this.world.tick;
    const solids = this.world
      .districts!.districts.flatMap(d => {
        const assets = new Map(d.decay.placements.map(p => [p.id, p.assetId]));
        return d.decay.colliders
          .filter(c => {
            const asset = assets.get(c.id.split('/')[0]);
            return !c.walkable && (!asset || /^(prop|veh|haz|kit)\./.test(asset));
          })
          .map(c => ({
            id: `${d.id}/${c.id}`,
            x: (c.aabb.min[0] + c.aabb.max[0]) / 2 + d.origin[0],
            z: (c.aabb.min[2] + c.aabb.max[2]) / 2 + d.origin[1],
            halfX: (c.aabb.max[0] - c.aabb.min[0]) / 2,
            halfZ: (c.aabb.max[2] - c.aabb.min[2]) / 2,
            y: (c.aabb.min[1] + c.aabb.max[1]) / 2,
            halfY: (c.aabb.max[1] - c.aabb.min[1]) / 2,
          }));
      })
      .concat((this.world.props?.items ?? []).filter(p => p.body.isEnabled() && !p.awake).map(p => ({ id: p.id, ...propFootprint(p) })));
    const touching = new Set<string>();
    for (const e of this.world.entities.iterate()) {
      if (!e.infected && !e.civilian && !e.escort && !e.companion && e.id !== 1) continue;
      const id = [...this.actors.values()].find(a => a.entity === e.id)?.id ?? String(e.id);
      // Seated residents intentionally occupy their bench; hidden/dead figures have no walking capsule.
      if (
        e.hidden ||
        e.corpse ||
        e.health.current <= 0 ||
        e.infectionRise ||
        ['finished', 'down', 'rising', 'infected'].includes(e.civilian?.state ?? '') ||
        e.civilian?.story?.clip === 'npc-sit' ||
        (e.civilian?.schedule?.[e.civilian.scheduleStep ?? 0]?.activity === 'sit' && !!e.civilian.activityUntil) ||
        e.infected?.perched ||
        e.infected?.special === 'flock'
      )
        continue;
      this.propPenetrationSamples++;
      const r = (e.combat?.radius ?? 0.35) - 0.002;
      for (const p of solids) {
        // A raised guard touches its authored deck with its soles. Exempt only
        // that supporting top: the tower posts and rails still count as solids.
        const floor = e.civilian?.floorY;
        if (floor !== undefined && Math.abs(p.y + (p.halfY ?? 0) - floor) <= 0.002 && Math.abs(e.transform.y - 0.7 - floor) <= 0.002)
          continue;
        const dx = Math.max(0, Math.abs(e.transform.x - p.x) - p.halfX),
          dz = Math.max(0, Math.abs(e.transform.z - p.z) - p.halfZ);
        if (dx * dx + dz * dz >= r * r) continue;
        const key = `${id}|${p.id}`;
        touching.add(key);
        let m = this.propPenetration.get(key);
        if (!m) {
          m = { actor: id, prop: p.id, run: 0, max: 0, frames: 0 };
          this.propPenetration.set(key, m);
        }
        m.run++;
        m.frames++;
        m.max = Math.max(m.max, m.run);
      }
    }
    for (const [key, m] of this.propPenetration) if (!touching.has(key)) m.run = 0;
  }
  /** E32-AC10 Mega Alpha pursuit probe: speed in detailed mode, largest resident step (no teleport), modes, distance every 0.5 s. */
  private mega: {
    last: { x: number; z: number; mode: string } | null;
    speeds: number[];
    stepMaxM: number;
    stepFrame: number;
    modes: Record<string, number>;
    samples: { frame: number; d: number; mode: string; band: string | null }[];
    stuckLevelMax: number;
    distanceMinM: number;
  } | null = null;
  /** L10-S6 mounted minigun probe (`metrics.minigun`). */
  private gunStats: {
    hudFrames: number;
    hudHeatErrorMax: number;
    rounds: number;
    heatPeak: number;
    lockedFrames: number;
    mountedFrames: number;
    firstRoundFrame: number;
    dismountTicks: number[];
    /** Lowest courier feet height from the first mount on (a dismount that drops her off the deck shows here). */ feetMin: number;
  } | null = null;
  private cureStats: {
    mistPuffs: number;
    smokeOverBudget: number;
    healthyDamage: number;
    lateDeaths: number;
    insideMisses: number;
    health: Record<string, number>;
    chargeTicks: number;
    insideFrames: number;
    boundaryFrames: number;
    outsideFrames: number;
    outsideAdvance: number;
    releaseCount: number;
    radius: number;
    titleFrames: number;
    creditsFrames: number;
    playableTravel: number;
    survivors: number;
    fanFrames: number;
    pullScale: number;
    last: { x: number; z: number; charge: number; angles: Record<string, number> } | null;
    samples: { frame: number; charge: number; distance: number; radius: number; phase: string | null; fanLevel: number }[];
  } | null = null;
  private sampleCure(): void {
    const stats = this.cureStats,
      mission = this.world.missions,
      player = this.world.entities.get(1);
    if (!stats || !mission || !player) return;
    const state = mission.state,
      console = mission.def.anchors['cure-console'];
    const distance = console ? Math.hypot(player.transform.x - console.x, player.transform.z - console.z) : Infinity;
    const charge = state.counters['charge-ticks'] ?? 0,
      phase = state.epilogue?.phase ?? null;
    if (state.states['charge-active'] && !state.states['cure-released']) {
      if (distance <= 25) {
        stats.insideFrames++;
        if (
          stats.last &&
          stats.last.charge > 0 &&
          stats.last.charge < 3600 &&
          state.steps.hold.status === 'active' &&
          charge !== stats.last.charge + 1
        )
          stats.insideMisses++;
      } else {
        stats.outsideFrames++;
        stats.outsideAdvance += Math.max(0, charge - (stats.last?.charge ?? charge));
      }
      if (Math.abs(distance - 25) <= 0.15) stats.boundaryFrames++;
    }
    for (const actor of this.actors.values()) {
      const e = this.world.entities.get(actor.entity);
      if (!e) continue;
      if (actor.kind !== 'infected') {
        stats.health[actor.id] ??= e.health.current;
        stats.healthyDamage = Math.max(stats.healthyDamage, stats.health[actor.id] - e.health.current);
      } else if (state.cureFront && cureReached(state.cureFront, e.transform) && e.health.current > 0) stats.lateDeaths++;
    }
    if (
      phase === 'title' &&
      !this.game.campaignUI.root.hidden &&
      this.game.campaignUI.root.querySelector('[data-testid=epilogue-title]')?.textContent === 'Minor Incident'
    )
      stats.titleFrames++;
    if (phase === 'credits' && !this.game.campaignUI.root.hidden && this.game.campaignUI.root.querySelector('.credits-roll'))
      stats.creditsFrames++;
    if (phase === 'playable' && stats.last)
      stats.playableTravel += Math.hypot(player.transform.x - stats.last.x, player.transform.z - stats.last.z);
    const puffs = this.game.view.effectPerf()?.blasts.puffs ?? 0;
    if (state.cureFront) stats.mistPuffs = Math.max(stats.mistPuffs, puffs);
    if (puffs > (this.game.quality.tier === 'low' ? 120 : 400)) stats.smokeOverBudget++;
    const fan = this.game.view.labProbes().districts?.machineryProbe();
    if (
      fan?.active &&
      stats.last &&
      Object.entries(fan.angles).some(([key, angle]) => key.includes('fan') && angle !== stats.last!.angles[key])
    )
      stats.fanFrames++;
    stats.chargeTicks = charge;
    stats.radius = state.cureFront?.radius ?? 0;
    stats.survivors = state.epilogue?.survivors.length ?? 0;
    stats.pullScale = this.game.view.view.epilogueScale;
    if (this.frame % 60 === 0)
      stats.samples.push({ frame: this.frame, charge, distance, radius: stats.radius, phase, fanLevel: fan?.level ?? 0 });
    stats.last = { x: player.transform.x, z: player.transform.z, charge, angles: fan?.angles ?? {} };
  }
  private sampleGun(): void {
    const g = this.world.mountedGun,
      s = this.gunStats;
    if (!g || !s) return;
    if (g.mounted && this.spec?.hud) {
      const root = this.game.ui.hud.root,
        bar = root.querySelector<HTMLElement>('[data-testid=heat-bar]');
      if (
        root.isConnected &&
        bar &&
        bar.getBoundingClientRect().width > 0 &&
        getComputedStyle(bar).visibility === 'visible' &&
        !bar.closest('[hidden]')
      ) {
        s.hudFrames++;
        s.hudHeatErrorMax = Math.max(s.hudHeatErrorMax, Math.abs(Number(bar.getAttribute('aria-valuenow')) - g.heat * 100));
      }
    }
    s.heatPeak = Math.max(s.heatPeak, g.heat);
    if (g.locked) s.lockedFrames++;
    if (g.mounted) s.mountedFrames++;
    if (s.mountedFrames > 0) s.feetMin = Math.min(s.feetMin, (this.world.entities.get(1)?.transform.y ?? 0.7) - 0.7);
  }
  private gunReport() {
    const g = this.world.mountedGun,
      s = this.gunStats;
    if (!g || !s) return null;
    return {
      ...s,
      feetMin: Number.isFinite(s.feetMin) ? +s.feetMin.toFixed(3) : null,
      heatPeak: +s.heatPeak.toFixed(3),
      heat: +g.heat.toFixed(3),
      locked: g.locked,
      mounted: g.mounted,
      spin: +g.gun.spin.toFixed(2),
      selected: this.world.combat ? this.world.combat.runner.loadout.current(this.world.combat.runner.loadout.state.selectedSide).id : null,
    };
  }
  private sampleMega(): void {
    const m = this.mega,
      pursuit = this.world.megaPursuit,
      e = pursuit?.entity();
    if (!m || !pursuit || !e) return;
    const s = pursuit.state,
      mode = s.mode,
      step = m.last ? Math.hypot(e.transform.x - m.last.x, e.transform.z - m.last.z) : 0;
    m.modes[mode] = (m.modes[mode] ?? 0) + 1;
    m.stuckLevelMax = Math.max(m.stuckLevelMax, s.stuck.level);
    if (m.last && mode !== 'coarse' && m.last.mode !== 'coarse' && step > m.stepMaxM) {
      m.stepMaxM = step;
      m.stepFrame = this.frame;
    }
    if (m.last && mode === 'detailed' && m.last.mode === 'detailed' && !Status.stunned(e, this.world.tick) && step > 0.5 / 60)
      m.speeds.push(step * 60);
    const d = pursuit.distance();
    m.distanceMinM = Math.min(m.distanceMinM, d);
    if (this.frame % 30 === 0) m.samples.push({ frame: this.frame, d: +d.toFixed(2), mode, band: pursuit.band() });
    m.last = { x: e.transform.x, z: e.transform.z, mode };
  }
  private megaReport() {
    const m = this.mega;
    if (!m) return null;
    const sorted = [...m.speeds].sort((a, b) => a - b),
      median = sorted.length ? sorted[sorted.length >> 1] : 0;
    return {
      cruiseMs: +megaAlpha.cruiseMs.toFixed(3),
      detailedMedianMs: +median.toFixed(3),
      cruiseError: sorted.length ? +Math.abs(median / megaAlpha.cruiseMs - 1).toFixed(4) : Infinity,
      detailedFrames: sorted.length,
      stepMaxM: +m.stepMaxM.toFixed(3),
      stepFrame: m.stepFrame,
      modes: m.modes,
      stuckLevelMax: m.stuckLevelMax,
      distanceMinM: +m.distanceMinM.toFixed(2),
      samples: m.samples,
      state: structuredClone(this.world.megaPursuit?.state ?? null),
    };
  }
  private sample(): void {
    this.sampleConvoyOverlap();
    this.sampleMega();
    this.sampleGun();
    this.sampleCure();
    this.recordPropPenetration();
    const probes = this.game.view.labProbes(),
      submittedFigures = this.game.view.crowdFigures(),
      figures = new Map(submittedFigures.map(f => [f.id, f]));
    this.sampleCourierAttachments(probes);
    this.sampleSeeThrough(probes);
    const sim: Record<string, number> = {},
      drawn: Record<string, number> = {};
    const clip = this.frame % 3 === 0 && this.staticSets;
    const frame: SampleFrame = { probes, figures, submittedFigures, sim, drawn, clip, torsos: [], attackerArms: [], dogBodies: [] };
    if (this.frame % 3 === 0) this.sampleHeldProps(probes, figures);
    for (const actor of this.actors.values()) this.sampleActor(actor, frame);
    this.sampleBodyOverlaps(frame);
    this.sampleVehicleMotion();
    if (this.spec?.trace)
      for (const [id, entity] of this.vehicles) {
        const v = this.world.entities.get(entity);
        if (!v) continue;
        const list = this.vehicleTrack.get(id) ?? [];
        this.vehicleTrack.set(id, list);
        list.push([
          this.frame,
          +v.transform.x.toFixed(3),
          +v.transform.y.toFixed(3),
          +v.transform.z.toFixed(3),
          +((v.transform.yaw * 180) / Math.PI).toFixed(1),
          +(this.world.districts?.pavingHeight(v.transform.x, v.transform.z) ?? 0).toFixed(3),
        ]);
      }
    if (this.frame > 2) {
      this.sampleWheels();
      this.sampleBike();
    }
    this.sampleTorsoContacts(frame.torsos);
    if (this.doors.size) this.sampleDoors();
    this.sampleVisibility(figures, sim, drawn);
  }
  /** Frames in which a live body overlaps an L4 convoy vehicle. */
  private sampleConvoyOverlap(): void {
    const convoy = this.world.missions?.state.l4?.convoyIds;
    if (
      convoy &&
      [...this.world.entities.iterate()].some(
        e =>
          !e.hidden &&
          !e.corpse &&
          e.health.current > 0 &&
          (e.civilian || e.infected || e.companion || e.escort || e.id === 1) &&
          convoy.some((id, i) => {
            const v = this.world.entities.get(id);
            return !!v && convoyOverlaps(v.transform, i, e.transform, convoyFootprint(e));
          }),
      )
    )
      this.convoyOverlapFrames++;
  }
  /** Loose courier attachments (gap to their bone), every 10th frame. */
  private sampleCourierAttachments(probes: LabProbes): void {
    if (this.frame % 10 === 0 && this.spec?.actors?.some(a => a.kind === 'courier') && probes.character) {
      const loose = probes.character.looseAttachments(),
        c = this.courierAttachments;
      c.samples++;
      c.attachments = Math.max(c.attachments, loose.length);
      for (const a of loose)
        if (a.gapCm > c.gapMaxCm) Object.assign(c, { gapMaxCm: a.gapCm, frame: this.frame, worst: a.name, worstAt: a.at });
    }
  }
  /** See-through cut state: open frames, occluders and cut props. */
  private sampleSeeThrough(probes: LabProbes): void {
    const audit = probes.districts?.seeThroughAudit();
    if (audit) {
      if (audit.strength > 0.5) {
        this.seeThroughOpen.frames++;
        if (audit.occluder && !this.seeThroughOpen.occluders.includes(audit.occluder)) this.seeThroughOpen.occluders.push(audit.occluder);
        this.seeThroughOpen.solidRadiusMax = Math.max(this.seeThroughOpen.solidRadiusMax, +audit.solidRadius.toFixed(3));
      }
      this.seeThroughOpen.cutLowProps = [...new Set([...this.seeThroughOpen.cutLowProps, ...audit.cutLowProps])];
      this.seeThroughOpen.cutPlacements = [...new Set([...this.seeThroughOpen.cutPlacements, ...audit.cutPlacements])];
    }
  }
  /** Held props (coffee, phone) vs the hand, and how high and straight the arm holds them. */
  private sampleHeldProps(probes: LabProbes, figures: Map<number, CrowdFigure>): void {
    for (const contact of probes.heldProps) {
      const actor = [...this.actors.values()].find(a => a.entity === contact.entity);
      if (!actor) continue;
      this.heldPropSamples++;
      const geometry = contact.geometry,
        positions = geometry.getAttribute('position'),
        indices = geometry.index;
      const tris = new Float32Array((indices?.count ?? positions.count) * 3);
      for (let i = 0; i < tris.length / 3; i++)
        this.point
          .fromBufferAttribute(positions, indices ? indices.getX(i) : i)
          .applyMatrix4(contact.matrix)
          .toArray(tris, i * 3);
      const hand: TriangleSet = { id: `${actor.id}/handR`, assetId: 'handR', tris: contact.hand, box: boxOf(contact.hand) };
      const prop: TriangleSet = { id: `${actor.id}/${contact.prop}`, assetId: contact.prop, tris, box: boxOf(tris) };
      for (const hit of staticClipping([hand, prop])) this.heldPropClips.set(actor.id, { ...hit, actor: actor.id, frame: this.frame });
      const j = figures.get(contact.entity)?.joints,
        drawnFigure = figures.get(contact.entity);
      if (
        (contact.prop === 'coffee' || contact.prop === 'phone') &&
        drawnFigure?.drawn &&
        j?.hip &&
        j.armL &&
        j.armR &&
        j.foreArmR &&
        j.handR
      ) {
        const shoulderY = (j.armL[1] + j.armR[1]) / 2,
          centreY = (prop.box.min[1] + prop.box.max[1]) / 2;
        const height = (centreY - j.hip[1]) / Math.max(0.05, shoulderY - j.hip[1]);
        const d = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
        const straight = d(j.armR, j.handR) / Math.max(1e-3, d(j.armR, j.foreArmR) + d(j.foreArmR, j.handR));
        let h = this.holds.get(actor.id);
        if (!h)
          this.holds.set(
            actor.id,
            (h = { prop: contact.prop, samples: 0, heightMin: Infinity, heightFrame: -1, straightMax: 0, straightFrame: -1, lods: {} }),
          );
        h.samples++;
        const lod = drawnFigure.lod ?? 'lod1';
        h.lods[lod] = (h.lods[lod] ?? 0) + 1;
        if (height < h.heightMin) {
          h.heightMin = +height.toFixed(3);
          h.heightFrame = this.frame;
        }
        if (straight > h.straightMax) {
          h.straightMax = +straight.toFixed(3);
          h.straightFrame = this.frame;
        }
      }
    }
  }
  /** Visible gun vs its owner's torso/head and drawn ground, in every state (hands and forearms grip it). */
  private sampleGunBody(
    actor: LabActor,
    probes: LabProbes,
    joints: Record<string, number[]> | null,
    shoulders: number[] | undefined,
    visible: boolean,
  ): void {
    if (this.frame % 3 === 0 && visible && joints?.hip && joints.head && shoulders) {
      const body: Bone[] = [
        { name: 'torso', a: joints.hip as Vec3, b: shoulders as Vec3, radius: 0.13 },
        { name: 'neck', a: shoulders as Vec3, b: joints.head as Vec3, radius: 0.06 },
        { name: 'head', a: joints.head as Vec3, b: [joints.head[0], joints.head[1] + 0.2, joints.head[2]], radius: 0.16 },
      ];
      for (const gun of probes.gunMeshes.filter(g => g.entity === actor.entity)) {
        const p = gun.geometry.getAttribute('position'),
          index = gun.geometry.index,
          tris = new Float32Array((index?.count ?? p.count) * 3);
        for (let i = 0; i < tris.length / 3; i++)
          this.point
            .fromBufferAttribute(p, index ? index.getX(i) : i)
            .applyMatrix4(gun.matrix)
            .toArray(tris, i * 3);
        const hits = boneClipping(body, [{ id: actor.id + '/gun', assetId: 'gun', tris, box: boxOf(tris) }], 0);
        let bottom = 0;
        for (let i = 3; i < tris.length; i += 3) if (tris[i + 1] < tris[bottom + 1]) bottom = i;
        const floor = this.renderedGround(tris[bottom], tris[bottom + 2], tris[bottom + 1] + 1);
        if (floor !== null && tris[bottom + 1] < floor)
          hits.push({
            bone: 'ground',
            prop: actor.id + '/gun',
            asset: 'gun',
            crossing: true,
            clearanceCm: +(100 * (tris[bottom + 1] - floor)).toFixed(1),
          });
        for (const hit of hits) {
          const key = actor.id + '|' + hit.bone,
            old = this.gunBodyHits.get(key);
          if (old) old.count++;
          else this.gunBodyHits.set(key, { ...hit, actor: actor.id, frame: this.frame, count: 1 });
        }
      }
    }
  }
  /** First sight, close-range far-LOD frames and the per-frame track entry; returns the shoulder midpoint. */
  private recordActorTrack(
    actor: LabActor,
    e: EntitySnapshot | undefined,
    pose: ActorPose,
    figures: Map<number, CrowdFigure>,
  ): number[] | undefined {
    const { feet, joints, forward, lod, visible, clipName, label, soleLowestY } = pose;
    const em = this.emergence,
      out = em && e ? (e.transform.x - em.x) * em.nx + (e.transform.z - em.z) * em.nz : 0;
    if (visible && e && !actor.first)
      actor.first = {
        frame: this.frame,
        at: [+e.transform.x.toFixed(3), +e.transform.z.toFixed(3)],
        ...(actor.emerge ? { outM: +out.toFixed(3) } : {}),
      };
    if (
      visible &&
      e &&
      lod === 'lod2' &&
      this.game.view.camera.position.distanceTo(this.point.set(e.transform.x, e.transform.y, e.transform.z)) < closeLodM
    )
      actor.farClose++;
    const shoulders = joints?.armL && joints.armR ? joints.armL.map((v, k) => (v + joints!.armR[k]) / 2) : undefined;
    const motion = e?.motion?.speed ?? Math.hypot(e?.survivor?.velocity?.x ?? 0, e?.survivor?.velocity?.z ?? 0);
    actor.track.push({
      frame: this.frame,
      ...(this.spec?.trace && visible && figures.get(actor.entity)?.appearance
        ? { appearance: figures.get(actor.entity)!.appearance, corpse: !!e?.corpse }
        : {}),
      floor: e ? (this.world.districts?.pavingHeight(e.transform.x, e.transform.z) ?? 0) : undefined,
      clip:
        clipName ??
        (e?.civilian?.state === 'calm' &&
        e.civilian.schedule?.[e.civilian.scheduleStep ?? 0]?.activity === 'sit' &&
        e.civilian.activityUntil
          ? 'sit'
          : undefined),
      feet,
      ...(soleLowestY === undefined ? {} : { soleLowestY }),
      speed: motion,
      ...(label ? { label } : {}),
      ...(this.spec?.trace && e ? { at: [+e.transform.x.toFixed(3), +e.transform.z.toFixed(3)] } : {}),
      torsoPitchDeg: joints?.hip && shoulders ? torsoPitch(joints.hip, shoulders, forward) : undefined,
    });
    return shoulders;
  }
  /** One lab actor this frame: distance, pursuit, pose, visibility, track, body contacts, gun and prop clipping. */
  private sampleActor(actor: LabActor, frame: SampleFrame): void {
    const { probes, sim, drawn, clip, torsos, attackerArms } = frame;
    const e = this.world.entities.get(actor.entity);
    if (e) {
      actor.distanceM =
        (actor.distanceM ?? 0) + (actor.lastAt ? Math.hypot(e.transform.x - actor.lastAt.x, e.transform.z - actor.lastAt.z) : 0);
      actor.lastAt = { x: e.transform.x, z: e.transform.z };
      actor.maxX = Math.max(actor.maxX ?? -Infinity, e.transform.x);
    }
    if (e && actor.kind === 'infected') this.samplePursuit(actor, e);
    sim[actor.kind] = (sim[actor.kind] ?? 0) + (e && !e.hidden && e.health.current > 0 ? 1 : 0);
    const pose = this.actorPose(actor, e, frame);
    const { joints, lod, visible, clipName } = pose;
    if (e && !e.hidden && e.health.current > 0 && !e.corpse && !(e.civilian?.state === 'infected')) {
      const q = this.game.view.project(e.transform.x, e.transform.y + 0.9, e.transform.z);
      if (Math.abs(q[0]) < 0.95 && Math.abs(q[1]) < 0.95 && q[2] < 1) {
        actor.inView++;
        if (!visible) actor.missed++;
      }
    }
    if (visible) {
      actor.drawn++;
      drawn[actor.kind] = (drawn[actor.kind] ?? 0) + 1;
      actor.lod[lod] = (actor.lod[lod] ?? 0) + 1;
    }
    const shoulders = this.recordActorTrack(actor, e, pose, frame.figures);
    if (
      this.frame % 3 === 0 &&
      joints?.hip &&
      joints.head &&
      shoulders &&
      visible &&
      e &&
      e.health.current > 0 &&
      !(clipName && unplantedClips.test(clipName))
    ) {
      if (e.infected && e.attachedTo === undefined)
        attackerArms.push({ id: actor.id, bones: this.bones(joints, shoulders).filter(b => b.name.startsWith('foreArm')) });
      // Torso, neck and the (chibi) head above its pivot: body-vs-body contact between actors (crowding, melee rings).
      const head = joints.head,
        top: Vec3 = [head[0], head[1] + 0.2, head[2]];
      torsos.push({
        id: actor.id,
        bones: [
          { name: 'spine', a: joints.hip as Vec3, b: shoulders as Vec3, radius: 0.1 },
          { name: 'neck', a: shoulders as Vec3, b: head as Vec3, radius: 0.06 },
          { name: 'head', a: head as Vec3, b: top, radius: 0.11 },
        ],
      });
    }
    this.sampleGunBody(actor, probes, joints, shoulders, visible);
    if (clip && joints && visible)
      for (const h of boneClipping(
        this.bones(joints, shoulders),
        this.near(joints.hip ?? Object.values(joints)[0]),
        (this.spec?.clipping?.slackCm ?? 2) / 100,
      )) {
        const key = `${actor.id}|${h.prop}|${h.bone}`,
          old = this.hits.get(key);
        if (!old) this.hits.set(key, { ...h, actor: actor.id, frame: this.frame, count: 1 });
        else {
          old.count++;
          if ((h.crossing && !old.crossing) || h.clearanceCm < old.clearanceCm) Object.assign(old, h, { frame: this.frame });
        }
      }
  }
  /** Courier body vs the corgi and courier torso vs attacker forearms. */
  private sampleBodyOverlaps({ courierBody, courierTorso, dogBodies, attackerArms }: SampleFrame): void {
    if (courierBody)
      for (const body of dogBodies) {
        this.companion.samples++;
        const depth = bodyOverlap(courierBody, body) * 100;
        if (depth > this.companion.overlapMaxCm) {
          this.companion.overlapMaxCm = depth;
          this.companion.overlapFrame = this.frame;
        }
      }
    if (courierTorso)
      for (const arm of attackerArms) {
        const depthCm = bodyOverlap(courierTorso, arm.bones) * 100;
        if (depthCm > this.attackOverlap.depthCm) this.attackOverlap = { depthCm, frame: this.frame, actor: arm.id };
      }
  }
  /** Vehicle yaw rate and body/wall overlaps per frame. */
  private sampleVehicleMotion(): void {
    for (const [id, entity] of this.vehicles) {
      const e = this.world.entities.get(entity),
        motion = this.vehicleMotion.get(id);
      if (!e || !motion) continue;
      const delta = Math.atan2(Math.sin(e.transform.yaw - motion.yaw), Math.cos(e.transform.yaw - motion.yaw));
      motion.yawRateMaxDegS = Math.max(motion.yawRateMaxDegS, (Math.abs(delta) * 60 * 180) / Math.PI);
      motion.yaw = e.transform.yaw;
      const body = this.world.vehicles!.cars.get(entity)?.physics;
      if (body) this.sampleChassis(entity, e, motion, body);
      const def = this.world.vehicles!.cars.get(entity)?.physics.def;
      if (!def) continue;
      for (const b of this.world.entities.iterate())
        if (
          b.id !== entity &&
          !b.hidden &&
          (b.civilian || b.infected || b.companion || b.vehicle || b.traffic || b.kind === 'physics-prop')
        ) {
          if (truckBodyOverlap(e.transform, def.length, def.width, b, this.world)) motion.overlaps++;
        }
      for (const wall of this.world.infected!.nav.walls) if (truckWallOverlap(e.transform, def.length, def.width, wall)) motion.overlaps++;
    }
  }
  /** Chassis tilt and sideways slip, and dark frames of a driven intact vehicle. */
  private sampleChassis(
    entity: number,
    e: EntitySnapshot,
    motion: VehicleMotion,
    body: { rotation: { x: number; y: number; z: number; w: number } },
  ): void {
    // Chassis tilt (roll/pitch from the body's up axis) and heading vs travel direction (sideways slide) per frame.
    const q = body.rotation,
      tilt = (Math.acos(Math.max(-1, Math.min(1, 1 - 2 * (q.x * q.x + q.z * q.z)))) * 180) / Math.PI;
    if (tilt > (motion.tiltMaxDeg ?? 0)) {
      motion.tiltMaxDeg = +tilt.toFixed(1);
      motion.tiltFrame = this.frame;
    }
    if (motion.x !== undefined && motion.z !== undefined) {
      const vx = e.transform.x - motion.x,
        vz = e.transform.z - motion.z;
      if (Math.hypot(vx, vz) * 60 > 3) {
        const fx = Math.cos(e.transform.yaw),
          fz = -Math.sin(e.transform.yaw),
          along = Math.abs(vx * fx + vz * fz),
          side = Math.abs(vx * fz - vz * fx);
        const slip = (Math.atan2(side, along) * 180) / Math.PI;
        if (slip > (motion.slipMaxDeg ?? 0)) {
          motion.slipMaxDeg = +slip.toFixed(1);
          motion.slipFrame = this.frame;
        }
      }
    }
    motion.x = e.transform.x;
    motion.z = e.transform.z;
    // A driven, intact vehicle shines its lamps (L9 dry night: the hull and road must read at the game camera).
    const lamps = this.game.view.labProbes().vehicles;
    if (lamps && this.world.vehicles!.active === entity && e.health.current > 0 && (e.vehicle?.stage ?? 0) < 3 && !lamps.lit(entity)) {
      motion.darkFrames = (motion.darkFrames ?? 0) + 1;
      motion.firstDarkFrame ??= this.frame;
    }
  }
  /** Torso/neck/head contact depth between every pair of actors (2 cm slack). */
  private sampleTorsoContacts(torsos: SampleFrame['torsos']): void {
    for (let i = 0; i < torsos.length; i++)
      for (let j = i + 1; j < torsos.length; j++) {
        const depth = bodyOverlap(torsos[i].bones, torsos[j].bones);
        if (depth <= 0.02) continue; // 2 cm slack: soft contact
        const key = `${torsos[i].id}|${torsos[j].id}`,
          old = this.bodies.get(key),
          depthCm = Math.round(depth * 1000) / 10;
        if (!old) this.bodies.set(key, { a: torsos[i].id, b: torsos[j].id, depthCm, frame: this.frame, count: 1 });
        else {
          old.count++;
          if (depthCm > old.depthCm) Object.assign(old, { depthCm, frame: this.frame });
        }
      }
  }
  /** Door leaves: how far they open and frames an actor stands in a closed doorway. */
  private sampleDoors(): void {
    const state = this.game.view.labProbes().districts?.doorState() ?? [];
    for (const [pid, d] of this.doors) {
      const p = this.built!.placements.find(q => q.id === pid)!,
        open =
          state.find(s => s.assetId === p.assetId && Math.hypot(s.position[0] - p.position[0], s.position[2] - p.position[2]) < 0.01)
            ?.open ?? 0;
      d.maxOpen = Math.max(d.maxOpen, open);
      const inside = [...this.actors.values()].some(a => {
        const e = this.world.entities.get(a.entity);
        return !!e && !e.hidden && e.health.current > 0 && inDoorway(d.way, e.transform);
      });
      if (inside) {
        d.inDoorwayFrames++;
        if (open < 0.95) {
          d.closedFrames++;
          d.firstClosedFrame ??= this.frame;
        }
      }
    }
  }
  /** Sim-vs-drawn for everything in the world, not only lab actors (pooled or reanimated infected included). */
  private sampleVisibility(figures: Map<number, CrowdFigure>, sim: Record<string, number>, drawn: Record<string, number>): void {
    const all: Record<string, number> = {};
    for (const e of this.world.entities.iterate())
      if (!e.hidden && e.health.current > 0 && (e.infected || e.civilian || e.companion || e.vehicle || e.traffic)) {
        const k = e.infected ? 'infected' : e.civilian ? 'pedestrian' : e.companion ? 'corgi' : 'vehicle';
        all[k] = (all[k] ?? 0) + 1;
      }
    const drawnAll: Record<string, number> = { vehicle: this.game.view.getState().vehicles.length };
    for (const f of figures.values())
      if (f.drawn) {
        const e = this.world.entities.get(f.id);
        const k = e?.infected ? 'infected' : 'pedestrian';
        drawnAll[k] = (drawnAll[k] ?? 0) + 1;
      }
    this.visible = { frame: this.frame, sim: { ...all, ...sim, actors: this.actors.size }, drawn: { ...drawnAll, ...drawn } };
  }
  /** The actor's drawn pose this frame: feet, joints, facing, LOD, visibility and clip, by kind. */
  private actorPose(actor: LabActor, e: EntitySnapshot | undefined, frame: SampleFrame): ActorPose {
    const pose: ActorPose = { feet: [], joints: null, forward: [1, 0, 0], lod: 'lod0', visible: false };
    if (actor.kind === 'courier') this.courierPose(actor, frame, pose);
    else if (actor.kind === 'corgi' || (actor.kind === 'animal' && !!e?.civilian?.pet)) this.petPose(actor, e, frame, pose);
    else this.figurePose(actor, e, frame, pose);
    return pose;
  }
  /** The courier's soles and joints from the character view, and her body/torso capsules for contact checks. */
  private courierPose(actor: LabActor, frame: SampleFrame, pose: ActorPose): void {
    const { probes } = frame;
    const c = probes.character;
    pose.visible = !!c?.visible;
    const node = (name: Parameters<NonNullable<typeof c>['node']>[0]) => c?.node(name);
    const footL = node('footL'),
      footR = node('footR');
    if (c && footL && footR) {
      c.updateMatrixWorld(true);
      actor.sole ??= (footL.getWorldPosition(this.point).y - c.position.y) / footL.getWorldScale(new Vector3()).y;
      pose.feet = [footL, footR].map(f => {
        const heel = f.localToWorld(new Vector3(-0.05, -actor.sole!, 0)).toArray(),
          toe = f.localToWorld(new Vector3(0.085, -actor.sole!, 0)).toArray();
        return { heel, toe, yaw: footYaw(heel, toe) };
      });
      pose.joints = Object.fromEntries(
        (
          [
            'hip',
            'head',
            'armL',
            'armR',
            'foreArmL',
            'foreArmR',
            'handL',
            'handR',
            'legL',
            'legR',
            'shinL',
            'shinR',
            'footL',
            'footR',
          ] as const
        ).map(n => [n, node(n)!.getWorldPosition(this.point).toArray()]),
      );
      pose.forward = [Math.cos(c.getState().yaw), 0, -Math.sin(c.getState().yaw)];
      pose.clipName = c.getState().clip;
      if (pose.visible && !(pose.clipName && unplantedClips.test(pose.clipName)))
        frame.courierBody = this.bones(
          pose.joints,
          pose.joints.armL.map((v, i) => (v + pose.joints!.armR[i]) / 2),
        );
      if (frame.courierBody)
        frame.courierTorso = frame.courierBody
          .filter(b => b.name === 'spine' || b.name === 'neck')
          .map(b => ({
            ...b,
            a: b.a.map((v, i) => v - pose.forward[i] * 0.08) as Vec3,
            b: b.b.map((v, i) => v - pose.forward[i] * 0.08) as Vec3,
            radius: b.name === 'spine' ? 0.18 : b.radius,
          }));
    }
  }
  /** The corgi's (or a pet's) paws and body capsules, limb gaps, tongue state and run lag behind the courier. */
  private petPose(actor: LabActor, e: EntitySnapshot | undefined, frame: SampleFrame, pose: ActorPose): void {
    const { probes } = frame;
    const root = probes.npcs?.heroRoot(actor.entity);
    pose.visible = !!root?.visible;
    pose.label = probes.npcs?.heroClip(actor.entity);
    if (root) {
      root.updateMatrixWorld(true);
      pose.feet = ['legFL', 'legFR', 'legBL', 'legBR'].flatMap(n => {
        const leg = root.getObjectByName(n);
        if (!leg) return [];
        const paw = this.paw(leg);
        pose.soleLowestY = Math.min(pose.soleLowestY ?? Infinity, this.pawSole(leg));
        return [{ heel: paw, toe: paw, yaw: 0 }];
      });
      // The loaded corgi's trunk and head capsules, including the muzzle; compare with the courier's legs too.
      const body = root.getObjectByName('body'),
        head = root.getObjectByName('head');
      if (pose.visible && body && head) {
        const at = (node: Object3D, x: number, y = 0) => node.localToWorld(new Vector3(x, y, 0)).toArray() as Vec3;
        frame.dogBodies.push([
          { name: 'body', a: at(body, -0.3), b: at(body, 0.25), radius: 0.25 },
          { name: 'head', a: at(head, 0.1, 0.06), b: at(head, 0.3, -0.01), radius: 0.24 },
        ]);
      }
      const limbGap = pose.visible ? (probes.npcs?.heroLimbGap(actor.entity) ?? null) : null;
      if (limbGap !== null) {
        const l = this.animalLimbs;
        l.samples++;
        if (limbGap > l.gapMaxCm) Object.assign(l, { gapMaxCm: +limbGap.toFixed(2), frame: this.frame, actor: actor.id });
      }
      const tongue = actor.kind === 'corgi' ? (probes.npcs?.heroTongue(actor.entity) ?? null) : null;
      if (tongue !== null && e && pose.visible) {
        // PO 10-19 tongue: retracted after 1.5 s of rest (once the after-run pant is over), out after 0.5 s of walking or running.
        const t = this.corgiTongue,
          dogSpeed = e.motion?.speed ?? 0;
        if (dogSpeed > 2.5) t.lastRun = this.frame;
        t.rest = dogSpeed < 0.2 ? t.rest + 1 : 0;
        t.moving = dogSpeed > 1 ? t.moving + 1 : 0;
        if (t.rest >= 90 && this.frame - t.lastRun > 330) {
          t.idleSamples++;
          if (tongue > 0.3) {
            t.idleOutFrames++;
            if (t.firstIdleOut < 0) t.firstIdleOut = this.frame;
          }
        }
        if (t.moving >= 30) {
          t.movingSamples++;
          if (tongue < 0.3) {
            t.movingInFrames++;
            if (t.firstMovingIn < 0) t.firstMovingIn = this.frame;
          }
        }
      }
      const player = this.world.entities.get(1),
        v = player?.survivor?.velocity,
        speed = Math.hypot(v?.x ?? 0, v?.z ?? 0);
      if (actor.kind === 'corgi' && e && player && speed > 2.5) {
        const lag = Math.max(0, ((player.transform.x - e.transform.x) * v!.x + (player.transform.z - e.transform.z) * v!.z) / speed);
        this.companion.runningSamples++;
        if (lag > this.companion.runLagMaxM) {
          this.companion.runLagMaxM = lag;
          this.companion.runLagFrame = this.frame;
        }
      }
    }
  }
  /** A crowd figure's drawn state, soles and joints (crows: every flock member's feet). */
  private figurePose(actor: LabActor, e: EntitySnapshot | undefined, frame: SampleFrame, pose: ActorPose): void {
    const { figures, submittedFigures } = frame;
    const f = figures.get(actor.entity);
    if (f) {
      pose.visible = f.drawn;
      pose.lod = f.lod ?? 'lod1';
      pose.clipName = f.clip;
      pose.joints = f.joints ?? null;
      pose.forward = f.forward ?? pose.forward;
      if (f.soles && f.soles.length >= 4)
        pose.feet = Array.from({ length: f.soles.length / 2 }, (_, i) => [f.soles![i * 2], f.soles![i * 2 + 1]]).map(([heel, toe]) => ({
          heel,
          toe,
          yaw: footYaw(heel, toe),
        }));
      if (e?.archetype === 'infected.crow')
        pose.feet = submittedFigures
          .filter(member => member.id === actor.entity)
          .flatMap(member => {
            const soles = member.soles;
            return soles?.length
              ? Array.from({ length: soles.length / 2 }, (_, i) => ({
                  heel: soles[i * 2],
                  toe: soles[i * 2 + 1],
                  yaw: footYaw(soles[i * 2], soles[i * 2 + 1]),
                }))
              : member.feet.map(point => ({ heel: point, toe: point, yaw: 0 }));
          });
    }
  }
  /** Height of the ground the district actually draws under (x, z): a ray against its static meshes (baked layout GLB roads,
   * paving, lawns, the Scene Lab slab and the backdrop). Instanced props, foliage and grass blades are not ground. */
  renderedGround(x: number, z: number, from = 1): number | null {
    if (!this.groundMeshes) {
      const list: Mesh[] = [];
      this.game.view.labProbes().districts?.traverse(o => {
        if ((o as Mesh).isMesh && !(o as InstancedMesh).isInstancedMesh && o.userData.assetId === undefined) list.push(o as Mesh);
      });
      this.groundMeshes = list;
    }
    const shown = (o: Object3D | null): boolean => !o || (o.visible && shown(o.parent));
    this.ray.set(this.point.set(x, from, z), new Vector3(0, -1, 0));
    this.ray.far = from + 1;
    const hit = this.ray.intersectObjects(this.groundMeshes, false).find(h => shown(h.object));
    return hit ? hit.point.y : null;
  }
  /** Clearance of every drawn tyre (bike and cars) over the rendered ground: the smallest height of its vertices above
   * the district's drawn height field (DistrictView.groundAt, the highest baked face over each point). Negative: the tyre
   * cuts into the road; positive: the whole wheel floats. A wheel climbing a kerb touches the kerb edge, not the road below
   * its lowest point, so it is taken per vertex. `rayCheckCm` is the worst disagreement between that field and a ray
   * against the drawn meshes at the lowest tyre point (the field must be what is rendered). */
  private sampleWheels(): void {
    const probes = this.game.view.labProbes(),
      sets: [string, Object3D[]][] = [],
      field = probes.districts;
    if (!field) return;
    const bike = [...this.vehicles].find(([, e]) => this.world.entities.get(e)?.bicycle);
    if (bike && probes.bicycle) sets.push([bike[0], probes.bicycle.wheelNodes()]);
    const cars = probes.vehicles?.wheelNodes();
    for (const [id, entity] of this.vehicles) {
      const nodes = cars?.get(entity);
      if (nodes) sets.push([id, nodes]);
    }
    const v = new Vector3(),
      lowest = new Vector3(),
      contact = new Vector3();
    for (const [id, nodes] of sets)
      nodes.forEach((node, index) => {
        node.updateWorldMatrix(true, true);
        let low = Infinity;
        const meshes: Mesh[] = [];
        node.traverse(n => {
          if ((n as Mesh).isMesh && n.visible) meshes.push(n as Mesh);
        });
        for (const mesh of meshes) {
          const position = mesh.geometry.getAttribute('position') as BufferAttribute;
          for (let i = 0; i < position.count; i++) {
            v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
            if (v.y < low) {
              low = v.y;
              lowest.copy(v);
            }
          }
        }
        const tyre = this.tyreGap(meshes, low, field, v, contact),
          ground = tyre.ground;
        let gap = tyre.gap;
        this.trackHub(`${id}|${index}`, node.getWorldPosition(v).y);
        if (!Number.isFinite(gap)) return;
        const ray = this.renderedGround(lowest.x, lowest.z, lowest.y + 0.5),
          drawn = field.groundAt(lowest.x, lowest.z);
        const rayCheck = ray !== null && drawn !== null ? Math.round(Math.abs(ray - drawn) * 1000) / 10 : 0;
        gap = Math.round(gap * 1000) / 10;
        const key = `${id}|${index}`,
          old = this.wheels.get(key),
          surface = this.surfaceAt(contact.x, contact.z);
        if (this.spec?.trace) {
          const list = this.wheelTrack.get(key) ?? [];
          this.wheelTrack.set(key, list);
          list.push([
            this.frame,
            +contact.x.toFixed(3),
            +contact.z.toFixed(3),
            +contact.y.toFixed(4),
            +ground.toFixed(4),
            gap,
            surface ?? '',
          ]);
        }
        const at = [+contact.x.toFixed(2), +contact.z.toFixed(2)];
        if (!old) {
          this.wheels.set(key, {
            vehicle: id,
            wheel: index,
            gapMinCm: gap,
            gapMaxCm: gap,
            minFrame: this.frame,
            maxFrame: this.frame,
            at,
            samples: 1,
            surface,
            rayCheckCm: rayCheck,
          });
          return;
        }
        old.samples++;
        old.rayCheckCm = Math.max(old.rayCheckCm, rayCheck);
        if (gap < old.gapMinCm) Object.assign(old, { gapMinCm: gap, minFrame: this.frame, at, surface });
        if (gap > old.gapMaxCm) Object.assign(old, { gapMaxCm: gap, maxFrame: this.frame });
      });
  }
  /** Is the courier bike drawn where the sim has it (it vanished after an infected knocked her off)? */
  /** The drawn tyre is its faces, not only its vertices (about 6 cm apart on the tread): sample the lower faces at
   * their corners, edge midpoints and centre, so a kerb corner between two vertices is still found. */
  private tyreGap(
    meshes: Mesh[],
    low: number,
    field: NonNullable<LabProbes['districts']>,
    v: Vector3,
    contact: Vector3,
  ): { gap: number; ground: number } {
    let gap = Infinity,
      ground = 0;
    const a = new Vector3(),
      b = new Vector3(),
      c = new Vector3();
    for (const mesh of meshes) {
      const position = mesh.geometry.getAttribute('position') as BufferAttribute,
        index = mesh.geometry.index,
        count = index ? index.count : position.count;
      for (let i = 0; i + 2 < count; i += 3) {
        a.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
        b.fromBufferAttribute(position, index ? index.getX(i + 1) : i + 1).applyMatrix4(mesh.matrixWorld);
        c.fromBufferAttribute(position, index ? index.getX(i + 2) : i + 2).applyMatrix4(mesh.matrixWorld);
        if (Math.min(a.y, b.y, c.y) > low + 0.1) continue;
        for (const [u, w] of [
          [1, 0],
          [0, 1],
          [0, 0],
          [0.5, 0.5],
          [0.5, 0],
          [0, 0.5],
          [1 / 3, 1 / 3],
        ]) {
          v.set(0, 0, 0)
            .addScaledVector(a, u)
            .addScaledVector(b, w)
            .addScaledVector(c, 1 - u - w);
          const g = field.groundAt(v.x, v.z);
          if (g !== null && v.y - g < gap) {
            gap = v.y - g;
            ground = g;
            contact.copy(v);
          }
        }
      }
    }
    return { gap, ground };
  }
  /** Wheel hub height history: the largest one-frame reversal (spike) and step. */
  private trackHub(key: string, hub: number): void {
    const track = this.hubs.get(key) ?? { last: [], spikeCm: 0, spikeFrame: 0, stepCm: 0, stepFrame: 0 };
    this.hubs.set(key, track);
    track.last.push(hub);
    if (track.last.length > 3) track.last.shift();
    if (track.last.length === 3) {
      const [a, b, c] = track.last,
        d1 = b - a,
        d2 = c - b,
        spike = Math.sign(d1) !== Math.sign(d2) ? Math.min(Math.abs(d1), Math.abs(d2)) * 100 : 0;
      if (spike > track.spikeCm) Object.assign(track, { spikeCm: Math.round(spike * 10) / 10, spikeFrame: this.frame - 1 });
      if (Math.abs(d2) * 100 > track.stepCm) Object.assign(track, { stepCm: Math.round(Math.abs(d2) * 1000) / 10, stepFrame: this.frame });
    }
  }
  private sampleBike(): void {
    const bike = [...this.vehicles].map(([, e]) => this.world.entities.get(e)).find(e => e?.bicycle),
      root = this.game.view.labProbes().bicycle?.drawnRoot();
    if (!bike) return;
    const q = this.game.view.project(bike.transform.x, bike.transform.y + 0.4, bike.transform.z);
    if (!(Math.abs(q[0]) < 0.95 && Math.abs(q[1]) < 0.95 && q[2] < 1)) return;
    this.bike.inViewFrames++;
    let shown = !!root,
      o: Object3D | null = root ?? null;
    while (o) {
      if (!o.visible) shown = false;
      if (!o.parent && o.type !== 'Scene') shown = false;
      o = o.parent;
    }
    const off = root ? Math.hypot(root.position.x - bike.transform.x, root.position.z - bike.transform.z) : Infinity;
    if (Number.isFinite(off)) this.bike.maxOffsetCm = Math.max(this.bike.maxOffsetCm, Math.round(off * 1000) / 10);
    if (!shown || off > 0.6) {
      if (!shown) this.bike.missedFrames++;
      else this.bike.offFrames++;
      if (this.bike.firstMissedFrame < 0) this.bike.firstMissedFrame = this.frame;
    }
  }
  private surfaceAt(x: number, z: number): string | null {
    let found: string | null = null;
    for (const d of this.world.districts?.districts ?? [])
      for (const s of d.layout.surfaces)
        if (inside([x - d.origin[0], z - d.origin[1]], s.polygon)) found = s.surface + (s.height !== undefined ? `@${s.height}` : '');
    return found;
  }
  private readonly paws = new WeakMap<Object3D, { node: Object3D; local: Vector3 }>();
  private readonly weightedSoles = new WeakMap<Object3D, { body: SkinnedMesh; vertices: number[] }>();
  /** Fixed contact anchor used by the existing slide rule. Mesh depth is measured separately. A jointed leg's own paw
   * node (amb.dog pawFL...) carries the anchor: PawContacts may bend its knee. */
  private paw(leg: Object3D): number[] {
    let paw = this.paws.get(leg);
    if (!paw) {
      let node: Object3D = leg;
      leg.traverse(n => {
        if (node === leg && n !== leg && /^paw/.test(n.name)) node = n;
      });
      const bounds = new Box3();
      node.traverse(n => {
        if (n instanceof Mesh) bounds.expandByObject(n);
      });
      if (bounds.isEmpty()) {
        let root: Object3D | null = leg;
        while (root && !root.userData.animalSoles) root = root.parent;
        const declared = root?.userData.animalSoles?.[node.name] as number[][] | undefined;
        if (declared) for (const point of declared) bounds.expandByPoint(node.localToWorld(new Vector3().fromArray(point)));
      }
      const p = bounds.getCenter(new Vector3());
      p.y = bounds.min.y;
      paw = { node, local: node.worldToLocal(p) };
      this.paws.set(leg, paw);
    }
    return paw.node.localToWorld(paw.local.clone()).toArray();
  }
  /** The lowest drawn vertex can differ from the contact anchor as the rigid leg rotates. */
  private pawSole(leg: Object3D): number {
    const vertex = new Vector3();
    let bottom = Infinity;
    leg.traverse(n => {
      if (!(n instanceof Mesh)) return;
      const positions = n.geometry.attributes.position,
        indices = n.geometry.index;
      for (let i = 0; i < (indices?.count ?? positions.count); i++)
        bottom = Math.min(bottom, vertex.fromBufferAttribute(positions, indices ? indices.getX(i) : i).applyMatrix4(n.matrixWorld).y);
    });
    if (!Number.isFinite(bottom)) {
      let weighted = this.weightedSoles.get(leg);
      if (!weighted) {
        let root = leg;
        while (root.parent && !root.userData.animalSoles) root = root.parent;
        const body = root.parent?.getObjectByName('skin_body') as SkinnedMesh | undefined;
        if (body?.isSkinnedMesh) {
          const indices = body.geometry.getAttribute('skinIndex'),
            weights = body.geometry.getAttribute('skinWeight'),
            vertices: number[] = [];
          for (let i = 0; i < indices.count; i++) {
            let major = 0;
            for (let k = 1; k < 4; k++) if (weights.getComponent(i, k) > weights.getComponent(i, major)) major = k;
            let owner: Object3D | null = body.skeleton.bones[indices.getComponent(i, major)];
            while (owner && owner !== leg) owner = owner.parent;
            if (owner) vertices.push(i);
          }
          weighted = { body, vertices };
          this.weightedSoles.set(leg, weighted);
        }
      }
      if (weighted)
        for (const i of weighted.vertices)
          bottom = Math.min(bottom, weighted.body.getVertexPosition(i, vertex).applyMatrix4(weighted.body.matrixWorld).y);
    }
    return bottom;
  }
  private bones(j: Record<string, number[]>, shoulders?: number[]): Bone[] {
    const list: [string, string | number[] | undefined, string | number[] | undefined, number][] = [
      ['thighL', 'legL', 'shinL', 0.065],
      ['shinL', 'shinL', 'footL', 0.045],
      ['thighR', 'legR', 'shinR', 0.065],
      ['shinR', 'shinR', 'footR', 0.045],
      ['spine', 'hip', shoulders, 0.1],
      ['neck', shoulders, 'head', 0.06],
      ['upperArmL', 'armL', 'foreArmL', 0.04],
      ['foreArmL', 'foreArmL', 'handL', 0.035],
      ['upperArmR', 'armR', 'foreArmR', 0.04],
      ['foreArmR', 'foreArmR', 'handR', 0.035],
    ];
    const at = (v: string | number[] | undefined) => (typeof v === 'string' ? j[v] : v);
    return list.flatMap(([name, a, b, radius]) => {
      const pa = at(a),
        pb = at(b);
      return pa && pb ? [{ name, a: pa as Vec3, b: pb as Vec3, radius }] : [];
    });
  }
  private near(p: number[]): TriangleSet[] {
    return (this.staticSets ?? []).filter(
      s => p[0] >= s.box.min[0] - 2 && p[0] <= s.box.max[0] + 2 && p[2] >= s.box.min[2] - 2 && p[2] <= s.box.max[2] + 2,
    );
  }

  /** World triangles of every placement, from the shipped LOD0 GLB under the placement transform. */
  async prepareClipping(): Promise<void> {
    if (this.staticSets || !this.built) return;
    const sets: TriangleSet[] = [],
      matrix = new Matrix4(),
      v = new Vector3();
    for (const p of this.built.placements) {
      const root = await this.registry.loadAsset(p.assetId, 'lod0');
      openFireStationBays(p.assetId, root);
      if (p.assetId === 'kit.highway-onramp' && p.lightGroup === 'l3-highway') addHighwayRailJoints(root, new MeshBasicMaterial());
      const holder = new Object3D();
      holder.position.fromArray(p.position);
      holder.rotation.y = p.yaw;
      holder.scale.fromArray(p.scale);
      holder.add(root);
      holder.updateMatrixWorld(true);
      const tris: number[] = [],
        shutterTris: number[] = [],
        leaves = buildingDoors[p.assetId]?.leaves.map(l => l.node) ?? [];
      root.traverse(node => {
        if (!(node instanceof Mesh) || !node.visible || node.name.startsWith('stump_')) return;
        // Animated door leaves swing at runtime: the door gate (metrics.doors) checks them, not the rest pose.
        for (let q: Object3D | null = node; q; q = q.parent) if (leaves.includes(q.name)) return;
        let shutter = false;
        for (let q: Object3D | null = node; q; q = q.parent) if (p.assetId === 'bld.metro-entrance' && q.name === 'shutter') shutter = true;
        const position = node.geometry.getAttribute('position') as BufferAttribute | InterleavedBufferAttribute,
          index = node.geometry.index;
        matrix.copy(node.matrixWorld);
        const count = index ? index.count : position.count;
        for (let i = 0; i < count; i++) {
          v.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(matrix);
          (shutter ? shutterTris : tris).push(v.x, v.y + (shutter ? 0.7 - 1.9 * this.metroClosed : 0), v.z);
        }
      });
      if (shutterTris.length) {
        const leaf = new Float32Array(shutterTris);
        sets.push({ id: `${p.id}/shutter`, assetId: p.assetId, tris: leaf, box: boxOf(leaf) });
      }
      const array = new Float32Array(tris);
      if (array.length) sets.push({ id: p.id, assetId: p.assetId, tris: array, box: boxOf(array) });
    }
    this.staticSets = sets;
  }
  /** Mesh-level static clipping (placement vs placement) plus the bone hits gathered so far. */
  async clipping() {
    await this.prepareClipping();
    const ignore = this.spec?.clipping?.ignore ?? [];
    const foliage = (t: TriangleSet) =>
      this.spec?.clipping?.ignoreFoliage === true && /^prop\.(street-tree|garden-bush|hedge)/.test(t.assetId);
    const skip = (a: TriangleSet, b: TriangleSet) =>
      (!this.spec?.clipping?.sameAsset && a.assetId === b.assetId) ||
      foliage(a) ||
      foliage(b) ||
      ignore.some(
        ([x, y]) =>
          ([a.id, a.assetId].includes(x) && [b.id, b.assetId].includes(y)) ||
          ([a.id, a.assetId].includes(y) && [b.id, b.assetId].includes(x)),
      );
    this.staticClips ??= staticClipping(this.staticSets!, skip);
    const actors = [...this.hits.values()].sort((a, b) => Number(b.crossing) - Number(a.crossing) || a.clearanceCm - b.clearanceCm);
    return {
      static: this.staticClips,
      actors,
      gunBodies: [...this.gunBodyHits.values()],
      heldProps: [...this.heldPropClips.values()],
      summary: {
        gunBodyHits: this.gunBodyHits.size,
        staticPairs: this.staticClips.length,
        heldPropHits: this.heldPropClips.size,
        actorHits: actors.length,
        piercing: actors.filter(h => h.crossing).length,
      },
    };
  }
  /** Placement LOD bands this frame (from DistrictView), matched back to placement ids. */
  lods() {
    const state = this.game.view.labProbes().districts?.lodState() ?? [];
    const out: Record<string, string> = {};
    for (const p of this.built?.placements ?? []) {
      const s = state.find(
        s =>
          s.assetId === p.assetId &&
          Math.hypot(s.position[0] + s.origin[0] - p.position[0], s.position[2] + s.origin[1] - p.position[2]) < 0.01,
      );
      out[p.id] = s?.lod ?? 'n/a';
    }
    return out;
  }
  async metrics() {
    const actors = this.actorMetrics();
    const { appearance, variety } = this.lookMetrics();
    const clipping = this.staticSets ? await this.clipping() : null;
    const bodies = [...this.bodies.values()].sort((x, y) => y.depthCm - x.depthCm);
    return {
      collision: this.world.solids.snapshot(),
      marketDoors: this.spec?.marketDoors
        ? {
            openness: this.game.view.labProbes().districts?.marketDoorOpenness() ?? null,
            posed: this.game.view.labProbes().districts?.marketDoorPlacements() ?? [],
          }
        : null,
      armyBoom: this.boom ? { closedAt: this.boomClosedAt, closed: !!this.spec?.armyBoom?.closed || !!this.boomClosedAt } : null,
      scene: this.spec?.name ?? null,
      frame: this.frame,
      tick: this.world.tick,
      backend: this.game.view.renderer.selectedBackend,
      quality: this.game.quality.tier,
      convoyOverlapFrames: this.convoyOverlapFrames,
      courierAttachments: { ...this.courierAttachments },
      animalLimbs: { ...this.animalLimbs },
      corgiTongue: {
        idleSamples: this.corgiTongue.idleSamples,
        idleOutFrames: this.corgiTongue.idleOutFrames,
        firstIdleOut: this.corgiTongue.firstIdleOut,
        movingSamples: this.corgiTongue.movingSamples,
        movingInFrames: this.corgiTongue.movingInFrames,
        firstMovingIn: this.corgiTongue.firstMovingIn,
      },
      propPenetration: {
        samples: this.propPenetrationSamples,
        framesMax: Math.max(0, ...[...this.propPenetration.values()].map(m => m.max)),
        pairs: [...this.propPenetration.values()],
      },
      props: {
        wrecks: this.game.view.labProbes().districts?.wreckGroundGaps() ?? [],
        sinkMaxCm: this.propSinkMaxCm,
        samples: this.propGroundSamples,
        gaps: this.game.view.labProbes().districts?.propGroundGaps() ?? [],
      },
      bodies,
      attackOverlap: { ...this.attackOverlap },
      wheels: this.wheelMetrics(),
      ...(this.spec?.trace ? { vehicleTrack: Object.fromEntries(this.vehicleTrack), wheelTrack: Object.fromEntries(this.wheelTrack) } : {}),
      lodPlaceholders: {
        frames: this.placeholders.frames,
        firstFrame: this.placeholders.firstFrame,
        assets: [...this.placeholders.assets].sort(),
      },
      perf: this.perfMetrics(),
      vehicles: this.vehicleMetrics(),
      grounding: this.grounding(),
      pursuit: this.pursuitMetrics(),
      aim: this.aimMetrics(),
      cure: this.cureStats ? { ...this.cureStats, last: undefined, health: undefined } : null,
      megaAlpha: this.megaReport(),
      minigun: this.gunReport(),
      specials: this.specials,
      heldProps: { samples: this.heldPropSamples, intersections: this.heldPropClips.size, holds: Object.fromEntries(this.holds) },
      seeThrough: { ...this.seeThroughOpen },
      appearance,
      companion: { ...this.companion },
      bike: { ...this.bike },
      variety,
      actors,
      clicks: this.clickReport(),
      visibility: this.visible,
      lods: this.lods(),
      clipping: clipping?.summary ?? null,
      emergence: this.emergenceMetrics(),
      doors: this.doorMetrics(),
      log: [...this.log],
    };
  }
  /** Drawn frozen corpses and ground pickups against the exact support at their drawn xz (cm; one walkable layer per column in these scenes). */
  /** Per-actor report: position, state, drawn/in-view frames, LODs, motion summary and (traced) track. */
  private actorMetrics() {
    return Object.fromEntries(
      [...this.actors.values()].map(a => {
        const e = this.world.entities.get(a.entity);
        return [
          a.id,
          {
            kind: a.kind,
            entity: a.entity,
            position: e ? [+e.transform.x.toFixed(3), +e.transform.z.toFixed(3)] : null,
            yawDeg: e ? +((e.transform.yaw * 180) / Math.PI).toFixed(1) : null,
            travelM: a.distanceM ?? 0,
            maxX: a.maxX ?? null,
            heldWeapon: e?.civilian?.ally?.actionId ?? e?.civilian?.ally?.weapon ?? null,
            targetId: e?.civilian?.ally?.targetId ?? null,
            state:
              e?.civilian?.state ??
              e?.infected?.state ??
              e?.companion?.state ??
              (a.kind === 'courier' ? e?.survivor?.animation : undefined) ??
              null,
            health: e?.health.current ?? null,
            drawnFrames: a.drawn,
            inViewFrames: a.inView,
            missedInViewFrames: a.missed,
            lod: a.lod,
            firstDrawn: a.first ?? null,
            farLodCloseFrames: a.farClose,
            ...(a.emerge ? { emerge: true } : {}),
            motion: summarizeMotion(a.track),
            ...(this.spec?.trace
              ? {
                  track: a.track.map(f => ({
                    ...f,
                    feet: f.feet.map(c => ({ heel: c.heel.map(v => +v.toFixed(3)), toe: c.toe.map(v => +v.toFixed(3)) })),
                  })),
                }
              : {}),
          },
        ];
      }),
    );
  }
  /** Looks each actor showed and the variety of the visible crowd looks. */
  private lookMetrics() {
    const appearance = [...this.actors.values()]
      .map(a => ({
        actor: a.id,
        looks: [...new Set(a.track.flatMap(f => (f.appearance ? [f.appearance.key] : [])))],
        corpseFrames: a.track.filter(f => f.appearance && f.corpse).length,
      }))
      .filter(a => a.looks.length);
    const visibleLooks = this.game.view
      .crowdFigures()
      .filter(
        f => f.drawn && f.appearance && !this.world.entities.get(f.id)?.corpse && (this.world.entities.get(f.id)?.health.current ?? 0) > 0,
      )
      .sort((a, b) => a.id - b.id);
    const variety = Object.fromEntries(
      (['infected', 'pedestrian'] as const).map(kind => [
        kind,
        crowdVariety(
          visibleLooks
            .filter(f => {
              const e = this.world.entities.get(f.id)!;
              return kind === 'infected'
                ? !!e.infected &&
                    ['infected.runner', 'infected.sprinter'].includes(e.archetype) &&
                    !/firefighter|police|guard|lab-|patient-zero/.test(e.appearance?.asset ?? '')
                : !!e.civilian && !e.infected;
            })
            .map(f => f.appearance!),
        ),
      ]),
    );
    return { appearance, variety };
  }
  /** Tyre gaps per vehicle wheel with its hub spike and step. */
  private wheelMetrics() {
    return Object.fromEntries(
      [...new Set([...this.wheels.values()].map(w => w.vehicle))].map(id => [
        id,
        [...this.wheels.values()]
          .filter(w => w.vehicle === id)
          .map(w => {
            const h = this.hubs.get(`${w.vehicle}|${w.wheel}`);
            return {
              ...w,
              hubSpikeCm: h?.spikeCm ?? 0,
              hubSpikeFrame: h?.spikeFrame ?? 0,
              hubStepCm: h?.stepCm ?? 0,
              hubStepFrame: h?.stepFrame ?? 0,
            };
          }),
      ]),
    );
  }
  /** Draw call, triangle and step-time bands over the run. */
  private perfMetrics() {
    const q = (a: number[], p: number) =>
      a.length ? Math.round(a.slice().sort((x, y) => x - y)[Math.floor((a.length - 1) * p)] * 100) / 100 : null;
    const band = (pick: (p: SceneLab['perf'][number]) => number) => {
      const a = this.perf.map(pick);
      return { p50: q(a, 0.5), p95: q(a, 0.95), max: q(a, 1) };
    };
    return {
      drawCalls: band(p => p.drawCalls),
      triangles: band(p => p.triangles),
      shadowDrawCalls: band(p => p.shadowDrawCalls),
      shadowTriangles: band(p => p.shadowTriangles),
      stepMs: band(p => p.stepMs),
      lastFrame: this.perf.at(-1) ?? null,
      note: 'view draws/triangles exclude the shadow pass (reported separately); stepMs = CPU ms of one sim tick + render submission, not GPU time',
    };
  }
  /** Per-vehicle pose, motion extremes, lights, ride and damage. */
  private vehicleMetrics() {
    return Object.fromEntries(
      [...this.vehicles].map(([id, entity]) => {
        const e = this.world.entities.get(entity);
        return [
          id,
          e
            ? {
                entity,
                position: [+e.transform.x.toFixed(3), +e.transform.z.toFixed(3)],
                yawDeg: +((e.transform.yaw * 180) / Math.PI).toFixed(1),
                yawRateMaxDegS: this.vehicleMotion.get(id)?.yawRateMaxDegS ?? 0,
                bodyOverlaps: this.vehicleMotion.get(id)?.overlaps ?? 0,
                tiltMaxDeg: this.vehicleMotion.get(id)?.tiltMaxDeg ?? 0,
                tiltFrame: this.vehicleMotion.get(id)?.tiltFrame ?? -1,
                slipMaxDeg: this.vehicleMotion.get(id)?.slipMaxDeg ?? 0,
                slipFrame: this.vehicleMotion.get(id)?.slipFrame ?? -1,
                driven: this.world.vehicles!.active === entity,
                headlightsDarkFrames: this.vehicleMotion.get(id)?.darkFrames ?? 0,
                firstDarkFrame: this.vehicleMotion.get(id)?.firstDarkFrame ?? -1,
                rideRemainingM: this.vehicleMotion.get(id)?.ride ? l2TruckPath.at(-1)!.s - this.vehicleMotion.get(id)!.ride!.rideS : null,
                health: Math.round(e.health.current),
                decay: e.vehicle?.decay ?? null,
                speed: +(e.vehicle?.speed ?? e.traffic?.speed ?? 0).toFixed(2),
              }
            : null,
        ];
      }),
    );
  }
  /** Pursuit stalls per infected and the attack/bite counters. */
  private pursuitMetrics() {
    return {
      actors: Object.fromEntries(
        [...this.pursuit].map(([id, p]) => [
          id,
          {
            stuckRunMax: p.stuckRunMax,
            stuckFrame: p.stuckFrame,
            lostNearFrames: p.lostNearFrames,
            overshootMaxM: +p.overshootMaxM.toFixed(2),
          },
        ]),
      ),
      courierSwings: this.attacks.swings,
      courierAttacks: this.attacks.courier,
      hullWindups: this.attacks.hull,
      hullHits: this.attacks.hullHits,
      firstAttackFrame: this.attacks.firstFrame,
      bites: this.attacks.bites,
      firstBiteFrame: this.attacks.firstBiteFrame,
    };
  }
  /** Keyboard auto-aim shots: hit share and intent error. */
  private aimMetrics() {
    return {
      shots: this.aim.shots.length,
      hitShare: this.aim.shots.length
        ? +(this.aim.shots.filter(x => this.aim.hit.has(x.attackId)).length / this.aim.shots.length).toFixed(3)
        : 0,
      intentErrorMaxDeg: +Math.max(0, ...this.aim.shots.map(x => x.errorDeg)).toFixed(2),
      misses: this.aim.shots.filter(x => !this.aim.hit.has(x.attackId)).map(x => ({ frame: x.frame, errorDeg: +x.errorDeg.toFixed(2) })),
    };
  }
  /** The house emergence door and release point. */
  private emergenceMetrics() {
    return this.emergence
      ? {
          building: this.emergence.house,
          door: { x: +this.emergence.x.toFixed(3), z: +this.emergence.z.toFixed(3), nx: this.emergence.nx, nz: this.emergence.nz },
          release: [+this.emergence.ox.toFixed(3), +this.emergence.oz.toFixed(3)],
          residents: this.emergence.ids.length,
          doorOpenedFrame: this.emergence.openFrame,
        }
      : null;
  }
  /** Door leaf openness and closed-doorway frames. */
  private doorMetrics() {
    return Object.fromEntries(
      [...this.doors].map(([id, d]) => [
        id,
        {
          closedFrames: d.closedFrames,
          firstClosedFrame: d.firstClosedFrame,
          inDoorwayFrames: d.inDoorwayFrames,
          maxOpen: +d.maxOpen.toFixed(2),
        },
      ]),
    );
  }
  private grounding() {
    const d = this.world.districts,
      probes = this.game.view.labProbes();
    if (!d) return null;
    const off = (b: { x: number; y: number; z: number }) => Math.abs(b.y - d.pavingHeight(b.x, b.z)) * 100;
    const corpses = probes.drawnCorpses(),
      pickups = probes.drawnPickups();
    const round = (b: { id: number; x: number; y: number; z: number }) => ({
      id: b.id,
      at: [+b.x.toFixed(2), +b.y.toFixed(2), +b.z.toFixed(2)],
      support: +d.pavingHeight(b.x, b.z).toFixed(2),
      offCm: +off(b).toFixed(1),
    });
    return {
      corpses: corpses.length,
      corpseOffMaxCm: +Math.max(0, ...corpses.map(off)).toFixed(1),
      pickups: pickups.length,
      pickupOffMaxCm: +Math.max(0, ...pickups.map(off)).toFixed(1),
      worst: [...corpses, ...pickups]
        .map(round)
        .sort((a, b) => b.offCm - a.offCm)
        .slice(0, 5),
    };
  }
  describe() {
    return {
      name: this.spec?.name ?? null,
      frame: this.frame,
      placements:
        this.built?.placements.map(p => ({
          id: p.id,
          asset: p.assetId,
          at: [p.position[0], p.position[2]],
          yawDeg: Math.round((p.yaw * 1800) / Math.PI) / 10,
        })) ?? [],
      actors: [...this.actors.values()].map(a => ({ id: a.id, kind: a.kind, entity: a.entity })),
      vehicles: Object.fromEntries(this.vehicles),
    };
  }
  async reset() {
    if (!this.spec) throw new Error('load_scene first');
    return this.load(this.spec);
  }
  /** Lightweight state to sample beside pixels during same-browser reload batches. */
  renderDiagnostics() {
    return { scene: this.spec?.name ?? null, frame: this.frame, tick: this.world.tick, ...this.game.view.renderDiagnostics() };
  }
  /** Screenshot readiness: streamed LOD0 and pending assets resolved, two presented frames. */
  ready(): Promise<void> {
    return this.game.screenshotReady();
  }
  /** Cut-pixel gate: force the solid-occluder cut off (or back on) and report the hole as last drawn (centre in screen UV, top-left origin). */
  cutProbe(off: boolean, lensPlacements: string[] | null = null, raw = false) {
    const audit = this.game.view.labProbes().districts?.seeThroughAudit() ?? null;
    this.game.view.probeSolidCut(off, lensPlacements, raw);
    return (
      audit && {
        center: audit.center,
        solidRadius: audit.solidRadius,
        strength: audit.strength,
        cover: audit.cover,
        occluder: audit.occluder,
        lensPlacements: audit.lensPlacements,
      }
    );
  }
  /** Isolate a named vehicle's body coverage without advancing simulation. */
  vehicleSilhouetteProbe(name: string, mode: 'normal' | 'full' | 'hidden' | 'restore'): boolean {
    const id = this.vehicles.get(name);
    const vehicles = this.game.view.labProbes().vehicles;
    if (id === undefined || !vehicles) throw new Error(`Vehicle silhouette probe: unknown vehicle ${name}`);
    return vehicles.silhouetteProbe(id, mode);
  }
  /** Draw the production infected geometry as an unlit ID mask, preserving pose and depth. */
  crowdMaskProbe(enabled: boolean, species?: string): void {
    this.game.view.probeCrowdMask(enabled, species);
  }
  /** Courier-visible-share probe: redraw with the courier and/or the crowd (Mega included) hidden; returns the courier-to-Mega distance in metres (Infinity when none). */
  hideProbe(courier: boolean, crowd: boolean, environment = false, bars = false): number {
    return this.game.view.probeVisibility({ courier, crowd, environment, bars });
  }
  /** Exact screen disc used by the boss shader, for comparing body pixels outside the intended courier reveal. */
  bossRevealProbe() {
    return { center: seeThrough.center.value.toArray(), radius: seeThrough.bossRadius.value, strength: seeThrough.bossStrength.value };
  }
  private megaProbeModels = new Map<number, string | undefined>();
  /** Render a regular Alpha at each Mega's exact transform/pose, without advancing simulation.
   * Preserve pursuit/pose; each asset keeps its normal material (Mega alone has the courier cutout). */
  alphaReferenceProbe(enabled: boolean): void {
    for (const e of this.world.entities.iterate())
      if (e.infected?.pursuit) {
        if (enabled) {
          if (!this.megaProbeModels.has(e.id)) this.megaProbeModels.set(e.id, e.infected.model);
          e.infected.model = 'inf.alpha';
        } else if (this.megaProbeModels.has(e.id)) {
          e.infected.model = this.megaProbeModels.get(e.id);
          this.megaProbeModels.delete(e.id);
        }
      }
    this.game.view.probeVisibility({ courier: false, crowd: false });
  }
  /** Point-in-scene to client pixels (for cropping close-ups from a screenshot). */
  project(p: [number, number, number]): { x: number; y: number } {
    const q = this.game.view.project(...p);
    return { x: ((q[0] + 1) / 2) * innerWidth, y: ((1 - q[1]) / 2) * innerHeight };
  }
}

declare global {
  interface Window {
    __SCENE__?: SceneLab;
  }
}
/** The spec with the cure encounter's infected slots appended as actors. */
function withCureEncounter(spec: SceneSpec, id: string): SceneSpec {
  const group = cureEncounters.find(g => g.id === id);
  if (!group) throw new Error(`Unknown cure encounter: ${id}`);
  return {
    ...spec,
    actors: [
      ...(spec.actors ?? []),
      ...cureEncounterSlots(group).map(s => ({
        id: s.key,
        kind: 'infected' as const,
        archetype: s.archetype,
        at: [s.x, s.z] as Point,
        yaw: 180,
      })),
    ],
  };
}

/** The district layout the scene crops, with the level's dressing applied like the campaign does. */
async function layoutSource(spec: SceneSpec): Promise<DistrictLayout | undefined> {
  if (!spec.layout) return undefined;
  const response = await fetch(assetUrl(`/assets/layouts/${spec.layout.district}.layout.json`));
  if (!response.ok) throw new Error(`Layout ${spec.layout.district} not found`);
  let source = (await response.json()) as DistrictLayout;
  // The L3 corridor is played through its layout copy (W2/W3 dressing, wrecks, glass, the army dressing): crop that.
  if (spec.layout.level === 'L2') [source] = levelTwoLayouts([source]);
  if (spec.layout.level === 'L8' && spec.layout.district === 'D-ZOO') [source] = levelEightLayouts([source]);
  if (spec.layout.level === 'L10' && spec.layout.district === 'D-CURE') [source] = levelTenLayouts([source]);
  if (spec.layout.district === 'D-CORRIDOR') source = levelThreeLayouts([source])[0];
  // Fairhaven likewise (E22): the army reception, sandbag line, nests, parked cars and the L4 anchors.
  // ... and its devastated twin hours later (E23, `level: "L5"`): W5 shells, wrecks, craters, glass, the power out.
  if (spec.layout.district === 'D-FAIR')
    source = (spec.layout.level === 'L7' ? levelSevenLayouts : spec.layout.level === 'L5' ? levelFiveLayouts : levelFourLayouts)([
      source,
    ])[0];
  return source;
}

export function installSceneLab(game: Game): SceneLab {
  const lab = new SceneLab(game);
  window.__SCENE__ = lab;
  return lab;
}
