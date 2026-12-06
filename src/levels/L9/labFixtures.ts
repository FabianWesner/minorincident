import { levelNumber, previousLevelNumber } from '../../sim/level/level';
/** Owns this level's Scene Lab crossing fixture: the crash approach or the full hand-over drive. */
import { emptyInput } from '../../core/InputFrame';
import { SimPhase } from '../../core/EventBus';
import { precedingCampaignEntry } from '../../sim/progression/Campaign';
import { applyCampaign } from '../../sim/progression/apply';
import { completeCampaignLevel } from '../../sim/progression/carryover';
import type { LabFixtureHost, LabFixtureSpec } from '../../sim/level/labFixture';
import type { SimWorld } from '../../sim/root/SimWorld';
import { levelNineMission } from './mission';
import { l9Of } from './access';

export const crossingScene = { start: 'crossing-start', approach: 'crash-approach' } as const;

export function setupFixture(world: SimWorld, spec: LabFixtureSpec, host: LabFixtureHost): void {
  const crash = spec.crossingCrash;
  if (!crash) return;
  const def = levelNineMission((_district, name) => {
    const a = world.systems.districts!.districts[0].layout.anchors[name];
    if (!a) throw new Error(`Crash fixture missing anchor ${name}`);
    return { x: a.position[0], y: a.position[1], z: a.position[2], radius: 2 };
  });
  if (crash.driveFromStart) {
    const id = host.vehicles.get('apc');
    if (id === undefined) throw new Error('Full crossing needs an authored APC');
    world.systems.vehicles!.active = id;
    world.entities.get(id)!.vehicle!.driver = 1;
    world.systems.vehicles!.rebuild();
  } else def.anchors[crossingScene.start] = { ...def.anchors[crossingScene.approach] };
  if (crash.handover) {
    const save = precedingCampaignEntry('L9');
    save.completedLevels = previousLevelNumber(levelNumber('L9'));
    save.unlockedLevel = levelNumber('L9');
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
  host.vehicles.set('apc', id);
}

declare module '../../sim/level/labFixture' {
  interface LevelSceneSpec {
    /** Exercise the shipped checkpoint closure rule with the scene's courier and live officer followers. */
    crossingCrash?: {
      health: number;
      /** Keep the departure anchor and adopt the authored APC for full-route probes. */ driveFromStart?: boolean;
      handover?: boolean;
    };
  }
}
