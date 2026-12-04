import { ApcDamage } from '../../../render/apcDamage';
import { vehicleTraits } from '../../../data/vehicles';
/** Level 9 views: the crossing and bus-route set-piece props, and the APC ramp jumps (wider while airborne, a thump on landing). */
import type { LevelCameraFrame, LevelView, LevelViewHost, LevelViews } from '../../../render/levelView';
import { L9Props } from './L9Props';
import { l9Of } from '../access';
import { vehicleWidget } from './vehicleWidget';
import { speakingNpc } from '../../../render/npc/talkingNpc';

/** Present the live speakers who turn toward the driver in the vehicle. */
function passengerAttention(host: LevelViewHost): LevelView {
  const speakers = new Set<number>();
  const sync = (): void => {
    speakers.clear();
    const driving = l9Of(host.world.systems.missions)?.driving.state;
    if (driving) for (const id of [driving.samId, ...driving.roster]) if (speakingNpc(host.world, id)) speakers.add(id);
    host.presentSpeakingPassengers(speakers);
  };
  return {
    stage: 'early',
    update: sync,
    prewarm: sync,
    dispose: () => {
      speakers.clear();
      host.presentSpeakingPassengers(speakers);
    },
  };
}

class LevelNineCamera implements LevelView {
  private landings = 0;
  private readonly stop: (() => void) | undefined;
  constructor(private readonly host: LevelViewHost) {
    const ui = host.missionUI();
    this.stop = ui?.onUpdated(frame => {
      if (frame.mission.state.phase === 'progression') ui.hidePanel();
    });
  }
  update(): void {
    const world = this.host.world,
      bus = l9Of(world.systems.missions)?.driving.state;
    const phase = String(l9Of(world.systems.missions)?.state.phase),
      pose = world.entities.get(1)?.survivor;
    const stowed = ['dazed', 'rise', 'mega-exit', 'mega-roar', 'mega-leap'].includes(phase);
    const downed = ['fall', 'impact', 'dazed', 'rise', 'mega-exit', 'mega-roar', 'mega-leap'].includes(phase);
    this.host.presentCourierStage(pose && (stowed || downed) ? { pose, stowed, downed } : undefined);
    if (bus?.busId && (bus.busRamAt ?? 0) <= world.tick) this.host.vfx()?.cancelTelegraphsFrom(bus.busId);
  }
  async prewarm(): Promise<void> {
    const { world } = this.host;
    const id = l9Of(world.systems.missions)?.state.carId;
    if (id !== undefined) await this.host.prewarmVehicleWreck(id);
  }
  camera({ steering }: LevelCameraFrame): void {
    const { world, view } = this.host;
    const drive = l9Of(world.systems.missions)?.state.driving;
    view.airborne = steering && !!drive?.jump;
    if (drive && drive.jumped.length !== this.landings) {
      if (drive.jumped.length > this.landings) view.shake(0.8);
      this.landings = drive.jumped.length;
    }
  }
  dispose(): void {
    this.host.presentCourierStage(undefined);
    this.stop?.();
  }
}

export const levelNineViews: LevelViews = {
  vehicleDamageModel: (entity, model) => entity.vehicle?.floor && vehicleTraits(entity.archetype)?.armoured ? new ApcDamage(model) : undefined,
  hudWidget: vehicleWidget,
  create: (host, stage) => {
    if (stage === 'early') return [passengerAttention(host)];
    if (stage !== 'actors') return [];
    const views: LevelView[] = [new LevelNineCamera(host)];
    if (host.world.scenario === 'L9' && host.materials) {
      const props = new L9Props(host.world, host.materials);
      views.push({
        object: props,
        load: () => props.load(),
        warm: () => props.warm(),
        update: alpha => props.update(alpha),
        dispose: () => props.dispose(),
      });
    }
    return views;
  },
};
