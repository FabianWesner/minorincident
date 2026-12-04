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

interface LevelViewHostSource {
  world: LevelViewHost['world'];
  scene: LevelViewHost['scene'];
  view: LevelViewHost['view'];
  camera: LevelViewHost['camera'];
  wideFraming: LevelViewHost['wideFraming'];
  quality: LevelViewHost['quality'];
  vfx: LevelViewHost['vfx'];
  flashReduction: LevelViewHost['flashReduction'];
  districts: SceneDistricts;
  actors: SceneActors;
  courier: CourierPresenter;
  missionUI: MissionUI | null;
  hud: Hud | null;
  revealState: SceneReveal;
  lightFrame: SceneLightFrame;
  warmHidden(batch: Object3D): Promise<void>;
  stageWarmup(root: Object3D): void;
  prepareAround: LevelViewHost['prepareAround'];
}

export function createLevelViewHost(source: LevelViewHostSource): LevelViewHost {
  const { world, scene, view, camera, districts, actors, courier } = source;
  return {
    world,
    scene,
    get materials() {
      return districts.materials;
    },
    view,
    camera,
    wideFraming: source.wideFraming,
    quality: source.quality,
    vfx: source.vfx,
    flashReduction: source.flashReduction,
    districts: () => districts.districts,
    lighting: () => districts.lighting,
    actions: () => actors.actions,
    character: () => actors.character,
    npcs: () => actors.npcs,
    crowd: () => actors.crowd,
    vehicles: () => actors.vehicles,
    interactions: () => actors.interactions,
    presentCourierOccupantVehicle: id => {
      if (actors.entityAssets) actors.entityAssets.presentedCourierVehicle = id;
    },
    presentBoardingRoute: route => {
      actors.boardingRoute = route;
    },
    presentSpeakingPassengers: ids => {
      actors.passengerAttention = ids;
    },
    presentCourierStage: stage => {
      courier.presentedStage = stage;
    },
    presentHeroStages: stages => {
      actors.heroStages = stages;
      if (actors.npcs) actors.npcs.heroStages = stages;
    },
    healthBars: () => actors.healthBars,
    missionUI: () => source.missionUI,
    presentObjectiveText: text => source.hud?.presentObjectiveText(text),
    presentObjectiveDistance: distance => source.hud?.presentObjectiveDistance(distance),
    hideObjectiveTracker: () => source.hud?.hideObjectiveTracker(),
    presentMarker: marker => {
      Object.assign((actors.markerPresentation ??= {}), marker);
    },
    postEffect: configure => districts.configurePostEffect(configure),
    setCourierOverlaysVisible: visible => {
      source.revealState.courierOverlaysVisible = visible;
    },
    setCourierLampState: on => {
      source.lightFrame.wornLamp = on;
    },
    prewarmVehicleWreck: async id => {
      await actors.vehicles?.prewarmCrash(id);
    },
    prewarmFutureVehicles: async assets => {
      await actors.entityAssets?.prewarmFutureVehicles(assets);
    },
    warmHidden: source.warmHidden,
    stageWarmup: source.stageWarmup,
    prepareAround: source.prepareAround,
  };
}
