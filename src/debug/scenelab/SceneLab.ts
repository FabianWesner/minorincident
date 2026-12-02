/** Scene Lab composition and fixed-frame stepping, exposing window.__SCENE__ for scripted QA scenes. */
import { setupL2Release, setupL6Subway, setupL3Rendezvous, setupL4Convoy, setupL7Group } from './missionFixtures';

import { cureEncounters, cureEncounterSlots, cureEncounterSpot } from '../../levels/L10/encounters';
import { preset } from '../../sim/progression/Campaign';
import { assetUrl } from '../../render/assets/assetUrl';
import type { Game } from '../../Game';
import type { DistrictLayout, Point } from '../../content/districts/types';
import type { EntitySnapshot } from '../../sim/world/types';
import type { SimWorld } from '../../sim/root/SimWorld';
import { emptyInput } from '../../core/InputFrame';
import { SimPhase } from '../../core/EventBus';
import { levelTwoLayouts } from '../../levels/L2/layout';
import { levelEightLayouts } from '../../levels/L8/layout';
import { levelTenLayouts } from '../../levels/L10/layout';
import { L2TruckDrive, truckPoseAt } from '../../levels/L2/L2TruckDrive';
import { installGroveOutbreak } from '../../levels/grove/outbreak';
import { infectedDef } from '../../data/infected';
import { levelThreeLayouts } from '../../levels/L3/layout';
import { levelFourLayouts } from '../../levels/L4/layout';
import { levelSevenLayouts } from '../../levels/L7/layout';
import { levelFiveLayouts } from '../../content/districts/fairhaven/aftermathLayout';

import { CrowdFigureProbe } from '../../render/characters/CrowdFigureProbe';
import type { TimeOfDay } from '../../data/timeOfDay';
import { buildingDoors, doorwayOf } from '../../data/buildingDoors';

import {
  buildScene,
  validateSpec,
  type Action,
  type ActorSpec,
  type CameraSpec,
  type EffectSpec,
  type PropSpec,
  type SceneSpec,
} from './spec';
import { seeThrough } from '../../render/SeeThrough';
import { assets } from './labTypes';
import { LabFixtures } from './LabFixtures';
import { LabState } from './LabState';
import type { LabServices } from './LabServices';
import { LabActors } from './LabActors';
import { LabControls } from './LabControls';
import { LabSampling } from './LabSampling';
import { LabPoses } from './LabPoses';
import { LabGrounding } from './LabGrounding';
import { LabClipping } from './LabClipping';
import { LabReports } from './LabReports';
export class SceneLab extends LabState {
  private readonly fixtures: LabFixtures;
  private readonly services: LabServices;

  constructor(private readonly game: Game) {
    super();
    this.fixtures = new LabFixtures(
      game,
      this.actors,
      this.vehicles,
      () => this.frame,
      (e, at) => this.services.actors.teleport(e, at),
    );

    const services = (this.services = {} as LabServices);
    services.actors = new LabActors(this, game, this.fixtures, services, spec => this.load(spec));
    services.controls = new LabControls(this, game, this.fixtures, services);
    services.sampling = new LabSampling(this, game, this.fixtures, services);
    services.poses = new LabPoses(this, game, this.fixtures, services);
    services.grounding = new LabGrounding(this, game, this.fixtures, services);
    services.clipping = new LabClipping(this, game, this.fixtures, services);
    services.reports = new LabReports(this, game, this.fixtures, services);
    CrowdFigureProbe.joints = true;
  }
  private get world(): SimWorld {
    return this.game.world;
  }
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
    this.emergence = spec.emerge ? this.services.actors.emergenceFor(spec.emerge) : null;
    this.game.view.settings({ cameraShake: false, cheapDof: spec.dof ?? true, timeOfDay: spec.time ?? 'morning' });
    this.camera = spec.camera ?? { mode: 'game', target: built.center };
    this.services.controls.applyCamera();
    if (this.fixtures.boom) this.game.view.labProbes().districts?.updateArmyBoom(spec.armyBoom?.closed ? 0 : 1);
    if (spec.marketDoors)
      this.game.view.labProbes().districts?.marketDoors(!!spec.marketDoors.open && spec.marketDoors.openAtFrame === undefined, true);
    // Prop triangles for the per-frame bone checks (LOD0 GLBs, cached by the registry across loads).
    await Promise.all([this.game.screenshotReady(), this.services.clipping.prepareClipping()]);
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
    this.services.sampling.calibrateSole();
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
    this.fixtures.cureStats = null;
    this.vehicleMotion.clear();
    this.pursuit.clear();
    this.fixtures.mega = null;
    this.fixtures.gunStats = null;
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
  private setup(world: SimWorld, spec: SceneSpec): void {
    const fixtureHost = {
      tier: this.game.quality.tier,
      actors: this.actors,
      vehicles: this.vehicles,
      teleport: (entity: EntitySnapshot, position: { x: number; z: number }) => this.services.actors.teleport(entity, position),
    };
    this.setupWeatherAndProps(world, spec);
    if (spec.layout?.level === 'L5' || spec.layout?.level === 'L1' || spec.layout?.level === 'L7' || spec.layout?.level === 'L3')
      world.scenario = spec.layout.level;
    const outbreak = installGroveOutbreak(world, { civilians: 0 });
    // Simulation ownership follows the authored actor/vehicle, independently of the shot camera.
    const focus = spec.actors?.find(a => a.kind === 'courier')?.at ?? spec.vehicles?.[0]?.at;
    if (focus) world.systems.chunks?.update(focus);
    if (spec.infectedCap !== undefined) world.requireInfected().population.levelCap = spec.infectedCap;
    // An L2 layout scene plays with the L2 infected toughness (the mission sets it in LevelTwoRescue; scenes have no mission).
    // Hand-overs move in the missions phase, like the L1 story beats, so AgentMotion publishes their walking speed.
    world.events.on('sim.tick', () => this.services.actors.driveHandovers(), SimPhase.missions);
    const combat = world.requireCombat();
    world.debug.god = true;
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
    if (spec.l1Placement) this.fixtures.setupL1Placement(world, spec.l1Placement);
    setupL2Release(world, spec, fixtureHost);
    setupL6Subway(world, spec);
    setupL3Rendezvous(world, spec);
    setupL4Convoy(world, spec, fixtureHost);
    if (spec.l5Aftermath) this.fixtures.setupL5Aftermath(world, spec.l5Aftermath, player, courier);
    if (spec.l5Aftermath?.alphaAt) this.fixtures.stageL5Alpha(world, spec.l5Aftermath.alphaAt);
    if (spec.crossingCrash) this.fixtures.setupCrossingCrash(world, spec.crossingCrash);
    if (spec.minigun) this.fixtures.setupMinigun(world, spec.minigun);
    if (spec.megaAlpha) this.fixtures.setupMegaAlpha(world, spec.megaAlpha);
    if (spec.cureProgression) this.fixtures.setupCureProgression(world, spec, spec.cureProgression, combat);
    setupL7Group(world, spec, fixtureHost);
    // Dress the authored crowd before view initialization. Otherwise its first
    // tick replaces runners with civilian skins whose batches are still loading.
    outbreak.dressInfected();
    this.fixtures.setupArmyBoom(world, spec);
    // The emergence runs inside the tick in the mission phase, as LevelOneOutbreak does (motion is published from it).
    world.events.on('sim.tick', () => this.services.actors.emergeStep(), SimPhase.missions);
  }

  /** Weather override/timeline/warm-up and authored pushable rotations. */
  private setupWeatherAndProps(world: SimWorld, spec: SceneSpec): void {
    if (spec.weather) world.systems.weather?.setOverride(spec.weather);
    if (spec.weatherTimeline) world.systems.weather?.setTimeline(spec.weatherTimeline);
    for (let i = 0; i < Math.round((spec.weatherWarmup ?? 0) * 60); i++) {
      world.tick++;
      world.systems.weather?.update();
    }
    for (const prop of spec.props ?? [])
      if (prop.rotation) {
        const item = world.systems.props?.items.find(p => p.id.endsWith(`/${prop.id}`));
        if (!item) throw new Error(`Rotation fixture needs a pushable id: ${prop.id}`);
        world.systems.props!.place(item, { p: [...item.pose.p], q: prop.rotation });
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
      const entity = this.services.actors.addVehicle(
        id,
        v.asset,
        pose ? [pose.x, pose.z] : v.at,
        pose ? (pose.yaw * 180) / Math.PI : (v.yaw ?? 0),
        v.path,
        v.panic,
      );
      if (v.decay) world.entities.get(entity)!.vehicle!.decay = v.decay;
      if (v.floor) world.systems.vehicles!.setFloorPolicy(entity, true);
      if (v.health !== undefined) {
        const car = world.entities.get(entity)!;
        world.systems.vehicles!.damage(entity, Math.max(0, car.health.current - v.health));
      }
      if (v.driven) {
        // The courier drives (L9: the APC is always the player's): her inputs steer the real active-vehicle path, so the
        // view shows what the player sees (headlights, hull rim, aura). The authored path's autopilot supplies the inputs.
        world.systems.vehicles!.active = entity;
        world.entities.get(entity)!.vehicle!.driver = 1;
        world.systems.vehicles!.rebuild();
        const frame = emptyInput(),
          drive = { throttle: 0, steer: 0, brake: true, boost: false };
        world.events.on(
          'sim.tick',
          () => {
            const car = world.entities.get(entity),
              pilot = world.systems.vehicles!.autopilot.get(entity);
            if (!car || world.systems.vehicles!.active !== entity) return;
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
      this.services.actors.spawn(a, i);
      if (spec.cureEncounter === 'dispersal-assault' && a.kind === 'infected') {
        const e = world.entities.get(this.actors.get(a.id!)!.entity)!;
        e.infected!.state = 'chase';
      }
    });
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
          if ('actor' in s) this.services.actors.command(s.actor, s.do);
          else if ('spawnActor' in s) this.services.actors.spawnActor(s.spawnActor);
          else if ('effect' in s) this.services.controls.effect(s.effect);
          else if ('camera' in s) {
            this.camera = s.camera;
            this.services.controls.applyCamera();
          } else if ('weather' in s) this.game.world.systems.weather?.setOverride(s.weather);
          else if ('time' in s) this.services.controls.setTime(s.time);
        }
      this.services.controls.drivePlayer();
      if (
        this.camera?.mode === 'follow' ||
        (this.camera?.mode === 'orbit' && this.camera.spin) ||
        typeof (this.camera as { target?: unknown })?.target === 'string'
      )
        this.services.controls.applyCamera();
      const start = performance.now();
      this.nextRenderFrame();
      if (this.fixtures.boom)
        this.game.view
          .labProbes()
          .districts?.updateArmyBoom(
            this.spec?.armyBoom?.closed
              ? 0
              : this.fixtures.boomClosedAt
                ? Math.max(0, 1 - (this.world.tick - this.fixtures.boomClosedAt) / 42)
                : 1,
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
      this.services.sampling.sample();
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
  async place(prop: PropSpec) {
    return this.services.actors.place(prop);
  }
  spawnActor(actor: ActorSpec): string[] {
    return this.services.actors.spawnActor(actor);
  }
  command(id: string, action: Action): void {
    return this.services.actors.command(id, action);
  }
  effect(fx: EffectSpec): void {
    return this.services.controls.effect(fx);
  }
  setTime(preset: TimeOfDay): void {
    return this.services.controls.setTime(preset);
  }
  setCamera(camera: CameraSpec): void {
    return this.services.controls.setCamera(camera);
  }
  samplePropPenetration(reset = false) {
    return this.services.sampling.samplePropPenetration(reset);
  }
  renderedGround(x: number, z: number, from = 1): number | null {
    return this.services.grounding.renderedGround(x, z, from);
  }
  async prepareClipping(): Promise<void> {
    return this.services.clipping.prepareClipping();
  }
  async clipping() {
    return this.services.clipping.clipping();
  }
  lods() {
    return this.services.clipping.lods();
  }
  async metrics() {
    return this.services.reports.metrics();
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
