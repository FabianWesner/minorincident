/**
 * Level 2 views: the fire-station and market set-piece props (L2Props, which owns the rescue props), the market
 * rescue zoom floor and the camera focus while the courier rides in the fire truck.
 */
import type { Vector3 } from 'three/webgpu';
import type { LevelCameraFrame, LevelView, LevelViewHost, LevelViews } from '../../../render/levelView';
import { l2RescueView } from '../data';
import { L2Props } from './L2Props';

class LevelTwoCamera implements LevelView {
  constructor(private readonly host: LevelViewHost) {}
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
    if (stage !== 'actors') return [];
    const views: LevelView[] = [new LevelTwoCamera(host)];
    if (host.world.scenario === 'L2' && host.materials) {
      const props = new L2Props(host.world, host.materials);
      views.push({ object: props, update: () => props.update(), dispose: () => props.dispose() });
    }
    return views;
  },
};
