/**
 * Level 10 views: the finale perimeter, the ending montage (staged with the district panorama near the console,
 * built once the cure is installed) and the whole-district overview model the district view draws in the epilogue.
 */
import type { LevelView, LevelViewHost, LevelViews } from '../../../render/levelView';
import { L10Perimeter } from './L10Perimeter';
import { LevelTenEndingView } from './LevelTenEndingView';
import { LevelTenOverview } from './LevelTenOverview';

class LevelTenEnding implements LevelView {
  private ending: LevelTenEndingView | null = null;
  private panoramaStaged = false;
  constructor(private readonly host: LevelViewHost) {}
  story(): void {
    const { world, materials, scene } = this.host;
    const consoleAt = world.missions?.def.anchors['cure-console'];
    if (!this.panoramaStaged && consoleAt && world.chunks?.resident(consoleAt.x, consoleAt.z)) {
      const root = this.host.districts()?.prepareOverview();
      if (root) {
        this.panoramaStaged = true;
        this.host.stageWarmup(root);
      }
    }
    if (world.missions?.state.states['cure-installed'] && materials && !this.ending) {
      this.ending = new LevelTenEndingView(world, scene, materials, model => this.host.warmHidden(model));
      scene.add(this.ending);
    }
    this.ending?.update(this.host.view);
  }
  courierPose(): { x: number; z: number; yaw: number } | undefined {
    return this.ending?.rosaCourierPose();
  }
  dispose(): void {
    this.ending?.dispose();
    this.ending = null;
  }
}

export const levelTenViews: LevelViews = {
  create: (host, stage) => {
    if (stage !== 'actors' || host.world.scenario !== 'L10') return [];
    const views: LevelView[] = [];
    if (host.materials) {
      const perimeter = new L10Perimeter(host.world, host.materials);
      views.push({ object: perimeter, update: () => perimeter.update(), dispose: () => perimeter.dispose() });
    }
    views.push(new LevelTenEnding(host));
    return views;
  },
  overview: (world, materials) => new LevelTenOverview(world, materials),
};
