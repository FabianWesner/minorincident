/** Owns this level's Scene Lab finale fixtures: the mounted minigun, the Mega pursuit and the cure progression. */
import { startCampaign } from '../../sim/progression/Campaign';
import { applyCampaign } from '../../sim/progression/apply';
import { installMegaPursuit } from '../../sim/ai/MegaPursuit';
import type { PursuitRoute } from '../../sim/ai/MegaPursuit';
import { megaAlpha } from '../../data/megaAlpha';
import type { Point } from '../../content/districts/types';
import type { LabCureProbe, LabFixtureHost, LabFixtureSpec, LabGunProbe, LevelSceneSpec } from '../../sim/level/labFixture';
import type { SimWorld } from '../../sim/root/SimWorld';
import { cure, curePursuitRoute } from './district';
import { levelTenMission } from './mission';
import { l10Of } from './access';

export const cureScene = { console: 'cure-console', crash: 'cure-crash' } as const;

function setupMinigun(world: SimWorld, minigun: NonNullable<LevelSceneSpec['minigun']>, host: LabFixtureHost): void {
  const a = minigun.at,
    three = a.length === 3;
  world.installMountedGun({ x: a[0], z: three ? a[2] : a[1], y: three ? a[1] : 0, yaw: minigun.yaw ?? 0 });
  const stats: LabGunProbe = {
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
  host.setGunProbe(stats);
  world.events.on('combat.attack', ev => {
    if (ev.type === 'combat.attack' && ev.actionId === 'weapon.rotary-minigun') {
      stats.rounds++;
      if (stats.firstRoundFrame < 0) stats.firstRoundFrame = host.frame();
    }
  });
}

function setupMegaAlpha(world: SimWorld, m: NonNullable<LevelSceneSpec['megaAlpha']>, host: LabFixtureHost): void {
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
  host.registerActor(id, world.entities.get(entity)!, { kind: 'infected', archetype: megaAlpha.archetype });
  host.setMegaProbe({
    last: null,
    speeds: [],
    stepMaxM: 0,
    stepFrame: -1,
    modes: {},
    samples: [],
    stuckLevelMax: 0,
    distanceMinM: Infinity,
  });
}

function setupCureProgression(
  world: SimWorld,
  spec: LabFixtureSpec,
  cp: NonNullable<LevelSceneSpec['cureProgression']>,
  host: LabFixtureHost,
): void {
  world.scenario = 'L10';
  const stats: LabCureProbe = {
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
  host.setCureProbe(stats);
  world.events.on('mission.signal', event => {
    if (event.type === 'mission.signal' && event.name === 'cure-released') stats.releaseCount++;
  });
  const save = startCampaign('L10');
  const model = spec.actors?.find(actor => actor.kind === 'courier')?.look?.model;
  if (model === 'male' || model === 'female') save.character = model;
  applyCampaign(world, save);
  host.setCampaign(save);
  const at = { ...world.entities.get(1)!.transform };
  const mission = world.loadMission(
    levelTenMission(name => {
      const anchor = cp.anchors?.[name] ?? (cp.authored ? cure.anchors[name] : undefined);
      return anchor
        ? { x: anchor[0], z: anchor[1], radius: 2 }
        : !cp.checkpoint && name !== cureScene.crash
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
  world.requireCombat().runner.loadout.state.selectedSide = cp.checkpoint ? 'RIGHT' : 'LEFT';
}

export function setupFixture(world: SimWorld, spec: LabFixtureSpec, host: LabFixtureHost): void {
  if (spec.minigun) setupMinigun(world, spec.minigun, host);
  if (spec.megaAlpha) setupMegaAlpha(world, spec.megaAlpha, host);
  if (spec.cureProgression) setupCureProgression(world, spec, spec.cureProgression, host);
}

declare module '../../sim/level/labFixture' {
  interface LevelSceneSpec {
    /** L10 Mega Alpha: the shipped MegaPursuit with its one Mega (actor `id`, default `mega`) introduced at `at`. Optional authored
     * `route` (nodes/links) and a `resident` box: outside it the pursuit runs coarse (off-region, the L9-S4 seam). `metrics.megaAlpha`. */
    megaAlpha?: { id?: string; at: Point; route?: PursuitRoute | 'cure'; resident?: [Point, Point] };
    /** L10 mounted rotary minigun (the shipped MountedGun, drawn by MountedGunView; do not also place `wpn.minigun-mounted` as a prop): `at` is
     * [x, z] or [x, deckHeight, z] like a 3-element prop, `yaw` the rest aim in degrees. `metrics.minigun`; courier actions mountGun / fireGun / dismountGun. */
    minigun?: { at: [number, number] | [number, number, number]; yaw?: number };
    /** Production L10 graph/preset at a region checkpoint; fixture anchors stay on its existing slab. */
    cureProgression?: {
      checkpoint?: string;
      authored?: boolean;
      /** Precharged fixture still needs an explicit release interaction. */ releaseReady?: boolean;
      /** Restored active hold for exact boundary samples. */ chargeActive?: boolean;
      /** Release-relative fixture clock for ending frame sequences. */ epilogueElapsed?: number;
      anchors?: Record<string, Point>;
    };
  }
}
