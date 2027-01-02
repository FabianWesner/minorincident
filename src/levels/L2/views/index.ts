/**
 * Level 2 views: the fire-station and market set-piece props (L2Props, which owns the rescue props), the market
 * rescue zoom floor and the camera focus while the courier rides in the fire truck.
 */

import { Box3, Color, MathUtils, Vector3 } from 'three';
import { lightPalette } from '../../../data/lights';
import { palette } from '../../../data/palette';
import type { LevelCameraFrame, LevelView, LevelViewHost, LevelViews } from '../../../render/levelView';
import { l2RescueView, l2Station } from '../data';
import { Street } from '../../../render/district/StreetPlanting';
import { RescueDistrict, rescuePaving } from './RescueDistrict';
import { roadWear } from './roadWear';
import { EngineWash } from './EngineWash';
import { L2Props } from './L2Props';
import { BridgeFilm } from './bridgeFilm';
import { EngineFilm } from './engineFilm';
import { StationFilm } from './stationFilm';

/** Submit the fire truck's crew before vehicle animation and loading warm-up. */
function fireTruckCrew(host: LevelViewHost): LevelView {
  const sync = (): void => {
    const vehicle = host.vehicles(), state = host.world.systems.missions?.state.l2;
    if (vehicle) vehicle.presentedCrew = state ? { id: state.truckId, crewIds: state.crewIds, seated: !!state.seated } : undefined;
    const transition = host.world.systems.vehicles?.transition;
    const car = transition ? host.world.systems.vehicles?.cars.get(transition.carId) : undefined;
    if (!car || transition?.kind !== 'enter') { host.presentBoardingRoute([]); return; }
    const p = car.entity.transform, def = car.physics.def, c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    const rearX = p.x - c * (def.length / 2 + 0.8), rearZ = p.z + s * (def.length / 2 + 0.8);
    const dx = s * (def.width / 2 + 0.7), dz = c * (def.width / 2 + 0.7);
    // The door starts opening at tick 60. Reach its step on foot before climbing.
    host.presentBoardingRoute([
      { x: rearX - dx, z: rearZ - dz, yaw: p.yaw + Math.PI, ticks: 5 },
      { x: rearX + dx, z: rearZ + dz, yaw: p.yaw - Math.PI / 2, ticks: 20 },
      { x: p.x + c * def.doorX + dx, z: p.z - s * def.doorX + dz, yaw: p.yaw, ticks: 35 },
    ]);
  };
  sync();
  return { stage: 'early', update: sync, story: sync, prewarm: sync, dispose: () => { const vehicle = host.vehicles(); if (vehicle) vehicle.presentedCrew = undefined; host.presentBoardingRoute([]); } };
}

const sunlitEdge = new Color(palette.corgiOrangeLight);
const smokeShade = new Color(palette.tealDark);
const skyFill = new Color(lightPalette.light_moon);
const smokePolar = MathUtils.degToRad(58);
const smokeBearing = MathUtils.degToRad(142);

class LevelTwoCamera implements LevelView {
  private readonly film: EngineFilm;
  private readonly station: StationFilm;
  private readonly bridge: BridgeFilm;
  constructor(private readonly host: LevelViewHost) {
    this.film = new EngineFilm(host);
    this.station = new StationFilm(host);
    this.bridge = new BridgeFilm(host);
    // The rack, door frame and sign stand proud of the station collider.
    if (__QA_HOOKS__) {
      const { x, z } = l2Station;
      host.view.streetTrim = new Box3(new Vector3(x, 0, z + 3.8), new Vector3(x + 2.15, 5.5, z + 6.4));
    }
  }
  lighting(): void {
    const light = this.host.lighting();
    if (!light) return;
    // Keep the first layer of haze behind the actors even on the long
    // service lane and when pulling out to reveal the apparatus bays.
    const { camera, cameraTarget } = this.host.view;
    const distanceM = camera.position.distanceTo(cameraTarget);
    const { nodes, values } = light.look;
    light.hazeNear.value = Math.max(light.hazeNear.value, distanceM * values.hazeStart);
    light.hazeFar.value = Math.max(light.hazeFar.value, distanceM * values.hazeEnd);
    light.rimColor.value.copy(sunlitEdge);
    light.direction.value.setFromSphericalCoords(1, smokePolar, smokeBearing);
    light.color.value.set(lightPalette.light_sun_golden);
    light.sun.color.copy(light.color.value);
    light.sun.intensity = light.intensity.value = 1.49;
    light.skyAmbient.value.set(values.skyAmbient).lerp(skyFill, 0.59);
    light.groundAmbient.value.set(palette.tealDark);
    light.hemisphere.intensity = values.hemisphereIntensity * 0.89;
    light.heroRim.value = 0.74;
    light.rim.value = 0.14;
    nodes.gradeShadow.value.set(values.gradeShadow).lerp(smokeShade, 0.76);
    nodes.gradeHighlight.value.set(values.gradeHighlight).lerp(sunlitEdge, 0.31);
    nodes.gradeContrast.value = 1.16;
    nodes.gradeSaturation.value = 1.16;
    nodes.hazeAmount.value = 0.084;
  }
  courierOccluded(): boolean {
    const world = this.host.world;
    return world.systems.missions?.state.l2?.phase === 'arrived' &&
      world.entities.get(1)?.survivor?.scriptedClip === 'dismount';
  }
  overlay(): void {
    const world = this.host.world, market = world.systems.missions?.state.l2, districts = this.host.districts();
    if (!market || !districts) return;
    districts.marketDoors(market.doorsOpenAt > 0 && world.tick >= market.doorsOpenAt);
    districts.occlusion.marketRescueCutaway = !this.host.view.streetLevel && market.atDoorsAt > 0 && market.released < market.trappedIds.length;
  }
  camera({ seconds, zoomFloor }: LevelCameraFrame): void {
    const { world, view } = this.host;
    // Stay outside until the visible courier has finished the climb.
    const rescue = world.systems.missions?.state.l2;
    view.streetCutaway = rescue?.phase === 'alarm' && !!rescue.seated && !world.entities.get(1)?.hidden;
    if (world.scenario === 'L2') view.zoomFloor = l2RescueView(world, view.playerZoom, zoomFloor, seconds);
    this.station.update();
    this.film.update();
    this.bridge.update();
  }
  /** Ride focus: a little behind the truck's nose while the courier sits in it on the alarm run. */
  rideFocus(out: Vector3): boolean {
    const { world } = this.host;
    const l2 = world.systems.missions?.state.l2;
    const truck = l2?.phase === 'alarm' && l2.seated ? world.entities.get(l2.truckId) : undefined;
    if (!truck) return false;
    const player = world.entities.get(1)!;
    out.set(
      truck.transform.x - Math.cos(truck.transform.yaw) * 2.5,
      player.transform.y,
      truck.transform.z + Math.sin(truck.transform.yaw) * 2.5,
    );
    // Keep the rear step above the radio caption, then ease back towards the cab.
    const boarding = world.systems.vehicles?.transition;
    if (boarding?.kind === 'enter') {
      const shift = 2 * (1 - MathUtils.smoothstep(world.tick - boarding.tick, 25, 75));
      out.x += shift;
      out.z += shift;
    }
    return true;
  }
  dispose(): void {
    this.film.dispose();
    this.station.dispose();
    this.bridge.dispose();
    this.host.view.streetCutaway = false;
    this.host.view.streetTrim = undefined;
  }
}

export const levelTwoViews: LevelViews = {
  create: (host, stage) => {
    if (stage === 'early') return [fireTruckCrew(host)];
    if (stage !== 'actors') return [];
    const views: LevelView[] = [new LevelTwoCamera(host)];
    if (host.world.scenario === 'L2' && host.materials) {
      if (host.districts()) views.push(new Street(host, rescuePaving), new RescueDistrict(host), roadWear(host));
      const props = new L2Props(host, host.materials);
      const station = new EngineWash(host.materials);
      props.add(station);
      views.push({
        object: props,
        update: () => {
          props.update();
          host.presentCourierStage(props.pickup);
          station.update(host.world);
          const npcs = host.npcs();
          npcs?.setPreferredProps(station.props);
          npcs?.setStagedPoses(station.poses.size ? station.poses : props.rescue.crewPoses);
        },
        fieldLights: () => props.fieldLights(host.lighting()?.field),
        dispose: () => {
          host.presentCourierStage(undefined);
          station.dispose();
          props.dispose();
        },
      });
    }
    return views;
  },
};
