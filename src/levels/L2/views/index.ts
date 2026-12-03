/**
 * Level 2 views: the fire-station and market set-piece props (L2Props, which owns the rescue props), the market
 * rescue zoom floor and the camera focus while the courier rides in the fire truck.
 */
import type { Vector3 } from 'three/webgpu';
import type { LevelCameraFrame, LevelView, LevelViewHost, LevelViews } from '../../../render/levelView';
import { l2RescueView } from '../data';
import { L2Props } from './L2Props';

/** Submit the fire truck's crew before vehicle animation and loading warm-up. */
function fireTruckCrew(host: LevelViewHost): LevelView {
  const sync = (): void => {
    const vehicle = host.vehicles(), state = host.world.level?.id === 'L2' ? host.world.systems.missions?.state.l2 : undefined;
    if (vehicle) vehicle.presentedCrew = state ? { id: state.truckId, crewIds: state.crewIds, seated: !!state.seated } : undefined;
    const transition = host.world.systems.vehicles?.transition;
    const car = transition && host.world.level?.id === 'L2' ? host.world.systems.vehicles?.cars.get(transition.carId) : undefined;
    if (!car || transition?.kind !== 'enter') { host.presentBoardingRoute([]); return; }
    const p = car.entity.transform, def = car.physics.def, c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    const rearX = p.x - c * (def.length / 2 + 0.8), rearZ = p.z + s * (def.length / 2 + 0.8);
    const dx = s * (def.width / 2 + 0.7), dz = c * (def.width / 2 + 0.7), yaw = p.yaw + Math.PI / 2;
    host.presentBoardingRoute([{ x: rearX - dx, z: rearZ - dz, yaw, ticks: 20 },
      { x: rearX + dx, z: rearZ + dz, yaw, ticks: 40 }]);
  };
  sync();
  return { stage: 'early', update: sync, story: sync, prewarm: sync, dispose: () => { const vehicle = host.vehicles(); if (vehicle) vehicle.presentedCrew = undefined; host.presentBoardingRoute([]); } };
}

class LevelTwoCamera implements LevelView {
  constructor(private readonly host: LevelViewHost) {}
  courierOccluded(): boolean {
    const world = this.host.world;
    return world.systems.missions?.state.l2?.phase === 'arrived' &&
      world.entities.get(1)?.survivor?.scriptedClip === 'dismount';
  }
  overlay(): void {
    const world = this.host.world, market = world.systems.missions?.state.l2, districts = this.host.districts();
    if (world.level?.id !== 'L2' || !market || !districts) return;
    districts.marketDoors(market.doorsOpenAt > 0 && world.tick >= market.doorsOpenAt);
    districts.occlusion.marketRescueCutaway = market.atDoorsAt > 0 && market.released < market.trappedIds.length;
  }
  camera({ seconds, zoomFloor }: LevelCameraFrame): void {
    const { world, view } = this.host;
    if (world.scenario === 'L2') view.zoomFloor = l2RescueView(world, view.playerZoom, zoomFloor, seconds);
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
    return true;
  }
  dispose(): void {}
}

export const levelTwoViews: LevelViews = {
  create: (host, stage) => {
    if (stage === 'early') return [fireTruckCrew(host)];
    if (stage !== 'actors') return [];
    const views: LevelView[] = [new LevelTwoCamera(host)];
    if (host.world.scenario === 'L2' && host.materials) {
      const props = new L2Props(host.world, host.materials);
      views.push({ object: props, update: () => props.update(), dispose: () => props.dispose() });
    }
    return views;
  },
};
