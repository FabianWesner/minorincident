import { MathUtils } from 'three';
import { palette } from '../../../data/palette';
import { timeOfDay } from '../../../data/timeOfDay';
import { apcDamageModel } from '../../../render/apcDamage';
/** Level 9 views: the crossing and bus-route set-piece props, and the APC ramp jumps (wider while airborne, a thump on landing). */
import type { LevelCameraFrame, LevelView, LevelViewHost, LevelViews } from '../../../render/levelView';
import { crossingSky } from './horizon';
import { roadControls } from './roadControls';
import { RearView } from './rearView';
import { RoadLens } from './driver';
import { Crossing } from './Crossing';
import { CrashView } from './CrashView';
import { FuelStop } from './fuelStop';
import { TrainView } from './train';
import { CrossingSite } from '../../../render/district/crossingSite/CrossingSite';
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

const moonPolar = MathUtils.degToRad(63);
const moonBearing = MathUtils.degToRad(110);
const valley = timeOfDay['city-night'];

class LevelNineCamera implements LevelView {
  readonly lens = new RoadLens();
  lighting() {
    const light = this.host.lighting();
    if (!light) return;
    const { nodes } = light.look;
    light.direction.value.setFromSphericalCoords(1, moonPolar, moonBearing);
    light.color.value.set(valley.sun);
    light.sun.color.copy(light.color.value);
    light.intensity.value = light.sun.intensity = 0.92;
    light.groundAmbient.value.set(palette.hairCopper);
    light.rimColor.value.set(palette.windowGlow);
    light.heroRim.value = 0.68;
    nodes.gradeShadow.value.set(palette.tealDark);
    nodes.gradeHighlight.value.set(palette.bandage);
    nodes.gradeContrast.value = 1.15;
    nodes.gradeSaturation.value = 1.24;
    nodes.hazeAmount.value = 0.041;
    // Behind her the lens stands over the road as it does in the cab.
    const active = !!this.host.view.playLens;
    light.backdropHaze.value = active ? 1 : 0;
    if (active) {
      light.fogNear.value = 46;
      light.fogFar.value = 128;
    }
  }
  private landings = 0;
  private trainHits = 0;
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
  camera({ steering, seconds }: LevelCameraFrame): void {
    this.lens.update(this.host, seconds);
    const { world, view } = this.host;
    const drive = l9Of(world.systems.missions)?.state.driving;
    view.airborne = steering && !!drive?.jump;
    if (drive && drive.jumped.length !== this.landings) {
      if (drive.jumped.length > this.landings) view.shake(0.8);
      this.landings = drive.jumped.length;
    }
    // l9-train: a hit by the burning train is the hardest jolt in the level (the APC is thrown aside; on foot she is knocked flying).
    const hits = drive?.trainHits?.length ?? 0;
    if (hits > this.trainHits && drive?.trainHits?.at(-1)?.target !== 'vehicle') view.shake(1.6);
    this.trainHits = hits;
  }
  dispose(): void {
    this.lens.release(this.host);
    this.lighting();
    this.host.presentCourierStage(undefined);
    this.stop?.();
  }
}

export const levelNineViews: LevelViews = {
  vehicleDamageModel: apcDamageModel,
  hudWidget: vehicleWidget,
  create: (host, stage) => {
    if (stage === 'early') return [passengerAttention(host)];
    if (stage !== 'actors') return [];
    const camera = new LevelNineCamera(host);
    const views: LevelView[] = [camera];
    if (l9Of(host.world.systems.missions) && host.materials) {
      views.push(roadControls(host, camera.lens), new RearView(host, camera.lens));
      const sky = crossingSky();
      views.push({
        object: sky,
        update() {
          sky.visible = !!host.view.playLens;
          sky.position.copy(host.camera.position);
          // Keep the painted horizon distant, with just enough parallax
          // to separate the valley silhouettes along the long straight.
          const valleyLength = 1100,
            drift = 11;
          sky.position.x -= (host.camera.position.x / valleyLength) * drift;
          sky.position.z -= (host.camera.position.z / valleyLength) * drift;
          sky.position.y += 23.5;
        },
        dispose() {
          sky.geometry.dispose();
          sky.material.map?.dispose();
          sky.material.dispose();
        },
      });
      const station = Array.from(host.world.entities.iterate()).find(e => e.kind === 'setpiece' && e.archetype === 'bld.gas-station');
      if (host.districts()) views.push(new Crossing(host, station?.transform), new CrossingSite(host, { fallen: false }));
      if (station) views.push(new FuelStop(host, station.id));
      views.push(new TrainView(host), new CrashView(host));
      const props = new L9Props(host.world, host.materials, host.quality() === 'low');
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
