import { cureScene } from '../../levels/L10/debug/sceneIds';
import { shutterScene } from '../../levels/L1/debug/sceneIds';
import { crossingScene } from '../../levels/L9/debug/sceneIds';
/** Authored mission fixture staging and the ledgers those fixtures expose to Scene Lab sampling. */
import type { Game } from '../../game/Game';

import { cure, curePursuitRoute } from '../../levels/L10/district';
import { levelTenMission } from '../../levels/L10/mission';
import { resolveCampaignMission } from '../../sim/missions/campaignMission';
import type { Mission } from '../../sim/missions/Mission';
import { preset } from '../../sim/progression/Campaign';
import { applyCampaign } from '../../sim/progression/apply';
import { completeCampaignLevel } from '../../sim/progression/carryover';
import { levelNineMission } from '../../levels/L9/mission';
import { ArmyCheckpointBoom } from '../../levels/L3/ArmyCheckpointBoom';
import type { EntitySnapshot } from '../../sim/world/types';
import type { SimWorld } from '../../sim/root/SimWorld';
import { emptyInput } from '../../core/InputFrame';
import { SimPhase } from '../../core/EventBus';

import { installMegaPursuit } from '../../sim/ai/MegaPursuit';
import { megaAlpha } from '../../data/megaAlpha';
import { type ActorSpec, type SceneSpec } from './spec';
import { l5Of } from '../../levels/L5/access';
import { l9Of } from '../../levels/L9/access';
import { l10Of } from '../../levels/L10/access';
import type { LabActor } from './labTypes';
export class LabFixtures {
  constructor(
    private readonly game: Game,
    private readonly actors: Map<string, LabActor>,
    private readonly vehicles: Map<string, number>,
    private readonly frame: () => number,
    private readonly teleport: (entity: EntitySnapshot, at: { x: number; z: number }) => void,
  ) {}
  boom: ArmyCheckpointBoom | null = null;
  boomClosedAt = 0;
  mega: {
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
  gunStats: {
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
  cureStats: {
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
  setupL1Placement(world: SimWorld, placement: NonNullable<SceneSpec['l1Placement']>): void {
    world.scenario = 'L1';
    const mission = world.loadMission(resolveCampaignMission('L1', world.systems.districts!));
    mission.begin();
    if (placement === 'shutter') {
      const door = mission.def.anchors[shutterScene.door],
        inside = mission.def.anchors[shutterScene.inside];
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
      mission.setGate(shutterScene.gate, false);
      if (mission.state.gates[shutterScene.gate]) throw new Error('L1 companion admission did not permit closure');
    }
  }
  /** L5 at the emerge beat with the listed survivors found, other infected released and the courier placed. */
  setupL5Aftermath(
    world: SimWorld,
    l5: NonNullable<SceneSpec['l5Aftermath']>,
    player: EntitySnapshot,
    courier: ActorSpec | undefined,
  ): void {
    world.scenario = 'L5';
    applyCampaign(world, preset('L5-default'));
    const mission = world.loadMission(resolveCampaignMission('L5', world.systems.districts!));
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
  stageL5Followers(world: SimWorld, l5: NonNullable<SceneSpec['l5Aftermath']>, mission: Mission, player: EntitySnapshot): void {
    for (const [i, r] of mission.state.l5!.survivors.filter(r => r.status === 'following').entries()) {
      const e = world.entities.get(r.id)!;
      const hp = l5.health?.[r.key];
      if (hp !== undefined) {
        if (!Number.isFinite(hp) || hp < 0 || hp > e.health.max) throw new RangeError(`Invalid L5 fixture health for ${r.key}`);
        e.health.current = hp;
      }
      const x = player.transform.x - (l5.alphaAt ? 4 : 2) - i,
        z = player.transform.z + (l5.alphaAt ? 2 : 0);
      if (
        !world.solids.relocate(
          e,
          { x, z, y: world.systems.districts!.groundHeight(x, z) + 0.7, yaw: e.transform.yaw },
          'scene.l5-followers',
          6,
        )
      )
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
  stageL5MetroIngress(world: SimWorld, mission: Mission, player: EntitySnapshot): void {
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
    player.transform.y = world.systems.districts!.groundHeight(player.transform.x, player.transform.z) + 0.72;
    world.physics.playerBody!.setTranslation(player.transform, true);
    world.physics.playerBody!.setNextKinematicTranslation(player.transform);
    Object.assign(world.previousPlayer!, player.transform);
    const dog = world.entities.get(world.systems.npcs!.companion.spawn())!;
    Object.assign(dog.transform, { x: 37.77191, z: -49.34055, y: 0.975 });
    delete dog.locomotion;
    Object.assign(dog.companion!, { state: 'follow', following: false, velocity: { x: 0, z: 0 }, pickup: null });
    world.spatial.set(dog.id, dog.transform.x, dog.transform.z);
  }
  /** Moves the L5 Alpha (and its territory) to the authored spot. */
  stageL5Alpha(world: SimWorld, at: NonNullable<NonNullable<SceneSpec['l5Aftermath']>['alphaAt']>): void {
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
  setupCrossingCrash(world: SimWorld, crash: NonNullable<SceneSpec['crossingCrash']>): void {
    const def = levelNineMission((_district, name) => {
      const a = world.systems.districts!.districts[0].layout.anchors[name];
      if (!a) throw new Error(`Crash fixture missing anchor ${name}`);
      return { x: a.position[0], y: a.position[1], z: a.position[2], radius: 2 };
    });
    if (crash.driveFromStart) {
      const id = this.vehicles.get('apc');
      if (id === undefined) throw new Error('Full crossing needs an authored APC');
      world.systems.vehicles!.active = id;
      world.entities.get(id)!.vehicle!.driver = 1;
      world.systems.vehicles!.rebuild();
    } else def.anchors[crossingScene.start] = { ...def.anchors[crossingScene.approach] };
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
          world.systems.vehicles!.autopilot.get(id)?.(drive, car);
          frame.drive = { throttle: drive.throttle, steer: drive.steer };
          frame.brake = drive.brake;
          world.applyInput(frame, 'keyboard');
        },
        SimPhase.input - 0.25,
      );
    }
    mission.begin();
    const id = l9Of(mission)!.state.carId;
    world.systems.vehicles!.damage(id, 1000 - crash.health);
    this.vehicles.set('apc', id);
  }
  /** Mounted minigun fixture and its round counter. */
  setupMinigun(world: SimWorld, minigun: NonNullable<SceneSpec['minigun']>): void {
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
        if (this.gunStats.firstRoundFrame < 0) this.gunStats.firstRoundFrame = this.frame();
      }
    });
  }
  /** The Mega Alpha pursuit, introduced at the authored spot. */
  setupMegaAlpha(world: SimWorld, m: NonNullable<SceneSpec['megaAlpha']>): void {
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
  setupCureProgression(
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
          : !spec.cureProgression?.checkpoint && name !== cureScene.crash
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
  setupArmyBoom(world: SimWorld, spec: SceneSpec): void {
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
}
