import { levelTool, type LevelTool } from '../../sim/level/levelTools';
/** Authored mission fixture staging and the ledgers those fixtures expose to Scene Lab sampling. */
import type { Game } from '../../game/Game';
import { startCampaign } from '../../sim/progression/Campaign';
import { applyCampaign } from '../../sim/progression/apply';
import { completeCampaignLevel } from '../../sim/progression/carryover';
import type { EntitySnapshot } from '../../sim/world/types';
import type { SimWorld } from '../../sim/root/SimWorld';
import { emptyInput } from '../../core/InputFrame';
import { SimPhase } from '../../core/EventBus';

import { installMegaPursuit } from '../../sim/ai/MegaPursuit';
import { megaAlpha } from '../../data/megaAlpha';
import { type SceneSpec } from './spec';
import type { LabActor } from './labTypes';
export class LabFixtures {
  constructor(
    private readonly game: Game,
    private readonly actors: Map<string, LabActor>,
    private readonly vehicles: Map<string, number>,
    private readonly frame: () => number,
    private readonly teleport: (entity: EntitySnapshot, at: { x: number; z: number }) => void,
  ) {}
  boom: InstanceType<LevelTool<'army-boom'>> | null = null;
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
  /** L9 crossing: the crash approach (or the full drive from the start) with the APC at the authored health. */
  setupCrossingCrash(world: SimWorld, crash: NonNullable<SceneSpec['crossingCrash']>): void {
    const def = levelTool('crossing-mission')((_district, name) => {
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
    } else def.anchors[levelTool('crossing-scene-ids').start] = { ...def.anchors[levelTool('crossing-scene-ids').approach] };
    if (crash.handover) {
      const save = startCampaign('L8');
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
          if (levelTool('crossing-controller')(mission)!.state.phase !== 'driving') return;
          const id = levelTool('crossing-controller')(mission)!.state.carId,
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
    const id = levelTool('crossing-controller')(mission)!.state.carId;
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
      route: m.route === 'cure' ? levelTool('cure-pursuit-route') : m.route,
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
    const save = startCampaign('L10');
    const model = spec.actors?.find(actor => actor.kind === 'courier')?.look?.model;
    if (model === 'male' || model === 'female') save.character = model;
    applyCampaign(world, save);
    this.game.campaign = save;
    const at = { ...world.entities.get(1)!.transform };
    const mission = world.loadMission(
      levelTool('cure-mission')(name => {
        const anchor =
          spec.cureProgression?.anchors?.[name] ?? (spec.cureProgression?.authored ? levelTool('cure-district').anchors[name] : undefined);
        return anchor
          ? { x: anchor[0], z: anchor[1], radius: 2 }
          : !spec.cureProgression?.checkpoint && name !== levelTool('cure-scene-ids').crash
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
      levelTool('cure-controller')(mission)!.cure.release();
      // Same as a real release: the beat always has a small cured crowd around her.
      if (ticks < 8 * 60) levelTool('cure-controller')(mission)!.epilogue.gatherCured();
      mission.state.cureFront!.elapsed = ticks;
      mission.state.cureFront!.radius = ticks / 6;
      levelTool('cure-controller')(mission)!.epilogue.update();
      levelTool('cure-controller')(mission)!.cure.apply();
    }
    combat.runner.loadout.state.selectedSide = cp.checkpoint ? 'RIGHT' : 'LEFT';
  }
  /** Army checkpoint boom that closes once the courier and her followers are through. */
  setupArmyBoom(world: SimWorld, spec: SceneSpec): void {
    this.boom = spec.armyBoom ? new (levelTool('army-boom'))(world, spec.armyBoom.x, spec.armyBoom.z) : null;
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
