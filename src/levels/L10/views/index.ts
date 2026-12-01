/**
 * Level 10 views: the finale perimeter, the ending montage (staged with the district panorama near the console,
 * built once the cure is installed), the epilogue panorama (dust column, overview model, cure tide, panorama light),
 * the Mega reveal and epilogue camera, and the whole-district overview model the district view draws in the epilogue.
 */
import { Vector3 } from 'three/webgpu';
import type { LevelCameraFrame, LevelView, LevelViewHost, LevelViews } from '../../../render/levelView';
import { cureDust } from '../../../render/CureDust';
import { epiloguePull } from '../LevelTenEpilogue';
import { L10Perimeter } from './L10Perimeter';
import { L10Arena } from './L10Arena';
import { LevelTenEndingView } from './LevelTenEndingView';
import { LevelTenOverview } from './LevelTenOverview';
import { l10Of } from '../access';

class LevelTenEnding implements LevelView {
  private ending: LevelTenEndingView | null = null;
  private panoramaStaged = false;
  constructor(private readonly host: LevelViewHost) {}
  /** Runs after the shared cure-front dust write; the shared frame reset the panorama, overview and dust cinematic. */
  story(): void {
    const { world, materials, scene, view } = this.host;
    const consoleAt = world.missions?.def.anchors['cure-console'];
    const level = world.scenario === 'L10';
    if (!this.panoramaStaged && level && consoleAt && world.chunks?.resident(consoleAt.x, consoleAt.z)) {
      const root = this.host.districts()?.prepareOverview();
      if (root) {
        this.panoramaStaged = true;
        this.host.stageWarmup(root);
      }
    }
    if (level && world.missions?.state.states['cure-installed'] && materials && !this.ending) {
      this.ending = new LevelTenEndingView(world, scene, materials, model => this.host.warmHidden(model));
      scene.add(this.ending);
    }
    this.ending?.update(view);
    const front = world.missions?.state.cureFront;
    const pull = front ? epiloguePull(front.elapsed) : 0;
    const panorama = pull > 0 && world.missions?.state.epilogue?.phase !== 'thanks';
    cureDust.cinematic.value = panorama ? pull : 0;
    const districts = this.host.districts();
    if (districts) {
      districts.overview =
        !!front &&
        pull > 0 &&
        view.camera.position.distanceTo(view.cameraTarget) > 250 &&
        world.missions?.state.epilogue?.phase !== 'thanks';
      const bounds = world.districts?.nav;
      if (front && bounds && panorama) {
        const { x, z } = front.fronts[0];
        const distance = Math.hypot(
          Math.max(Math.abs(bounds.min[0] - x), Math.abs(bounds.max[0] - x)),
          Math.max(Math.abs(bounds.min[1] - z), Math.abs(bounds.max[1] - z)),
        );
        const radius = 120 + distance * 1.1 * pull;
        districts.setOverviewCureTide(x, z, radius);
        cureDust.radius.value = radius;
      }
    }
    const lighting = this.host.lighting();
    if (lighting) lighting.panorama = !!front && pull > 0 && world.missions?.state.epilogue?.phase !== 'thanks';
  }
  courierPose(): { x: number; z: number; yaw: number } | undefined {
    return this.ending?.rosaCourierPose();
  }
  dispose(): void {
    this.ending?.dispose();
    this.ending = null;
  }
}

/** The Mega reveal leans toward the Mega with the courier near the centre; the epilogue pulls to its camera target. */
class LevelTenCamera implements LevelView {
  private revealFraming = false;
  private readonly focus = new Vector3();
  private readonly offset = new Vector3();
  constructor(private readonly host: LevelViewHost) {}
  camera({ player }: LevelCameraFrame): void {
    const { world, view } = this.host;
    const reveal = world.scenario === 'L10' && world.missions?.state.states['mega-reveal-active'] ? world.megaPursuit?.entity() : null;
    if (reveal && !view.spot) {
      const at = player.transform;
      // Lean toward the Mega but keep the courier near the centre (she was pushed off screen while being attacked).
      const dx = reveal.transform.x - at.x,
        dz = reveal.transform.z - at.z,
        lean = Math.min(0.35, 6 / Math.max(1, Math.hypot(dx, dz)));
      this.focus.set(at.x + dx * lean, 0.8, at.z + dz * lean);
      this.offset.setFromSphericalCoords(Math.max(13, view.radius), view.polar, view.azimuth);
      view.cinematic({
        position: this.focus.clone().add(this.offset).toArray() as [number, number, number],
        target: this.focus.toArray() as [number, number, number],
      });
      this.revealFraming = true;
    } else if (this.revealFraming) {
      this.revealFraming = false;
      view.follow();
    }
    const mission = world.missions;
    if (mission && l10Of(mission)) {
      const ending = mission.state.epilogue;
      const pull = ending ? epiloguePull(mission.state.counters['epilogue-ticks']) : 0;
      const target = mission.def.anchors['epilogue-camera-target'] ?? player.transform;
      view.pull(target.x, target.z, 0.4 * pull);
      // Warm only the authored finale camera neighbourhood before its later widening reveals close tiers.
      if (ending) this.host.prepareAround(ending, target, 32);
    }
  }
  dispose(): void {}
}

export const levelTenViews: LevelViews = {
  create: (host, stage) => {
    if (stage !== 'actors') return [];
    const views: LevelView[] = [];
    if (host.world.scenario === 'L10' && host.materials) {
      const perimeter = new L10Perimeter(host.world, host.materials);
      views.push({ object: perimeter, update: () => perimeter.update(), dispose: () => perimeter.dispose() });
      const arena = new L10Arena(host.world, host.materials);
      views.push({ object: arena, update: () => arena.update(), dispose: () => arena.dispose() });
    }
    views.push(new LevelTenEnding(host), new LevelTenCamera(host));
    return views;
  },
  overview: (world, materials) => new LevelTenOverview(world, materials),
};
