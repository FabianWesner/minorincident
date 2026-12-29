/** Builds the level-view facade from GameView's active scene services and mutable presentation state. */
import type { LevelViewHost } from '../levelView';
import type { SceneActors } from './SceneActors';
import type { SceneDistricts } from './SceneDistricts';
import type { CourierPresenter } from '../characters/CourierPresenter';
import type { MissionUI } from '../../ui/MissionUI';
import type { Hud } from '../../ui/Hud';
import type { Object3D } from 'three/webgpu';
import type { SceneReveal } from './SceneReveal';
import type { SceneLightFrame } from './SceneLightFrame';

/** Every GameView-owned service is a getter: the host may be built before those fields exist and is safe to read
 * afterwards, so GameView's construction order cannot break a level load. */
interface LevelViewHostSource {
  world: LevelViewHost['world'];
  scene: LevelViewHost['scene'];
  view: LevelViewHost['view'];
  camera: LevelViewHost['camera'];
  wideFraming: LevelViewHost['wideFraming'];
  quality: LevelViewHost['quality'];
  vfx: LevelViewHost['vfx'];
  flashReduction: LevelViewHost['flashReduction'];
  districts: () => SceneDistricts;
  actors: () => SceneActors;
  courier: () => CourierPresenter;
  missionUI: () => MissionUI | null;
  hud: () => Hud | null;
  revealState: () => SceneReveal;
  lightFrame: () => SceneLightFrame;
  warmHidden(batch: Object3D): Promise<void>;
  stageWarmup(root: Object3D): void;
  prepareAround: LevelViewHost['prepareAround'];
}

export function createLevelViewHost(source: LevelViewHostSource): LevelViewHost {
  const { world, scene, view, camera } = source;
  return {
    world,
    scene,
    get materials() {
      return source.districts().materials;
    },
    view,
    camera,
    wideFraming: source.wideFraming,
    quality: source.quality,
    vfx: source.vfx,
    flashReduction: source.flashReduction,
    districts: () => source.districts().districts,
    lighting: () => source.districts().lighting,
    actions: () => source.actors().actions,
    character: () => source.actors().character,
    npcs: () => source.actors().npcs,
    crowd: () => source.actors().crowd,
    vehicles: () => source.actors().vehicles,
    interactions: () => source.actors().interactions,
    presentCourierOccupantVehicle: id => {
      const actors = source.actors();
      if (actors.entityAssets) actors.entityAssets.presentedCourierVehicle = id;
    },
    presentBoardingRoute: route => {
      source.actors().boardingRoute = route;
    },
    presentSpeakingPassengers: ids => {
      source.actors().passengerAttention = ids;
    },
    presentCourierStage: stage => {
      source.courier().presentedStage = stage;
    },
    presentHeroStages: stages => {
      const actors = source.actors();
      actors.heroStages = stages;
      if (actors.npcs) actors.npcs.heroStages = stages;
    },
    healthBars: () => source.actors().healthBars,
    missionUI: () => source.missionUI(),
    presentObjectiveText: text => source.hud()?.presentObjectiveText(text),
    presentObjectiveDistance: distance => source.hud()?.presentObjectiveDistance(distance),
    hideObjectiveTracker: () => source.hud()?.hideObjectiveTracker(),
    presentMarker: marker => {
      const actors = source.actors();
      Object.assign((actors.markerPresentation ??= {}), marker);
    },
    postEffect: configure => source.districts().configurePostEffect(configure),
    setCourierOverlaysVisible: visible => {
      source.revealState().courierOverlaysVisible = visible;
    },
    setCourierLampState: on => {
      source.lightFrame().wornLamp = on;
    },
    prewarmVehicleWreck: async id => {
      await source.actors().vehicles?.prewarmCrash(id);
    },
    prewarmFutureVehicles: async assets => {
      await source.actors().entityAssets?.prewarmFutureVehicles(assets);
    },
    warmHidden: source.warmHidden,
    stageWarmup: source.stageWarmup,
    prepareAround: source.prepareAround,
  };
}
