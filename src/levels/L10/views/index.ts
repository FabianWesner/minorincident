/**
 * Level 10 views: the finale perimeter, the ending montage (staged with the district panorama near the console,
 * built once the cure is installed), the epilogue panorama (dust column, overview model, cure tide and mist, panorama light),
 * the Mega reveal and epilogue camera, and the whole-district overview model the district view draws in the epilogue.
 */
import { Vector3 } from 'three/webgpu';
import type { LevelCameraFrame, LevelView, LevelViewHost, LevelViews } from '../../../render/levelView';
import { groundTide } from '../../../render/GroundTide';
import { epiloguePull } from '../LevelTenEpilogue';
import { L10Perimeter } from './L10Perimeter';
import { L10Arena } from './L10Arena';
import { CureMist } from './CureMist';
import { LevelTenEndingView } from './LevelTenEndingView';
import { LevelTenOverview } from './LevelTenOverview';
import { l10Of } from '../access';
import { l10EncountersOf } from '../services';
import { cureDawn, cureRoadDust } from './cureLighting';
import type { InstancedGroup } from '../../../render/InstancedGroup';
import type { Object3D } from 'three/webgpu';

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** The cure route's district set pieces and lighting: the pedestal canister leaves with the courier, the dispersal machinery
 * runs once the cure is released, the warning effigies sway, the billboard falls and the field hospital opens at their
 * encounters; the dispersal road's dust and the dawn after the release are the frame's final lighting write. */
class LevelTenSetPieces implements LevelView {
  constructor(private readonly host: LevelViewHost) {}
  scenery(): void {
    const { world } = this.host,
      districts = this.host.districts(),
      state = world.systems.missions?.state;
    if (!districts) return;
    if (this.host.world.entities.get(1)?.survivor)
      districts.hideAsset('prop.cure-canister-pedestal', state?.id === 'L10' && state.items.includes('cure-canister'));
    if (state?.id === 'L10') districts.setMachineryActive(!!state.states['cure-released']);
    const encounters = world.scenario === 'L10' ? l10EncountersOf(world) : null;
    if (!encounters) return;
    const fallAt = encounters.state.billboardFallAt,
      openAt = encounters.state.hospitalOpenAt;
    const fall = fallAt === undefined ? 0 : clamp01((world.tick - fallAt) / 60),
      open = openAt === undefined ? 0 : clamp01((world.tick - openAt) / 30);
    // The warning effigies sway gently from the gantry at a deterministic simulation phase.
    districts.eachPlacement('prop.l10-warning-effigy', (_ref, groups, i) => {
      const sway = Math.sin(world.tick / 90 + i * 1.7) * 0.08;
      for (const group of groups) group.pose('swing', sway, _ref, 'z');
    });
    // The authored billboard tilts around its feet as the encounter opens.
    districts.eachPlacement('prop.l10-cure-billboard', ref => {
      if (ref.userData.placementId !== 'D-CURE/l10-setpiece-billboard-frame' || ref.userData.cureBillboardFall === fall) return false;
      ref.userData.cureBillboardFall = fall;
      ref.rotation.z = (Math.PI / 2) * fall;
      ref.updateMatrix();
      return true;
    });
    // Each tent entrance opens at the hospital encounter, including streamed LODs.
    districts.eachPlacement('prop.l10-field-tent', (ref: Object3D, groups: readonly InstancedGroup[]) => {
      if (ref.userData.cureHospitalOpen === open) return;
      ref.userData.cureHospitalOpen = open;
      for (const group of groups) {
        group.pose('flapL', (-Math.PI / 2) * open, ref);
        group.pose('flapR', (Math.PI / 2) * open, ref);
      }
    });
  }
  lighting(courier: { x: number; z: number } | undefined, weatherDrawn: boolean): void {
    const { world } = this.host,
      lighting = this.host.lighting(),
      front = world.systems.missions?.state.cureFront;
    if (!lighting) return;
    if (weatherDrawn && courier && world.scenario === 'L10')
      cureRoadDust(lighting, front ? 0 : Math.max(0, Math.min(1, (courier.x - 2880) / 120, (3650 - courier.x) / 120)));
    if (front) cureDawn(lighting, front.elapsed / (8 * 60));
  }
  dispose(): void {}
}

class LevelTenEnding implements LevelView {
  private ending: LevelTenEndingView | null = null;
  private panoramaStaged = false;
  constructor(private readonly host: LevelViewHost) {}
  /** Runs after the shared cure-front dust write; the shared frame reset the panorama, overview and dust cinematic. */
  story(): void {
    const { world, materials, scene, view } = this.host;
    const tide = world.systems.missions?.state.cureFront;
    groundTide.radius.value = tide?.radius ?? -1;
    if (tide) groundTide.origin.value.set(tide.fronts[0].x, tide.fronts[0].z);
    const consoleAt = world.systems.missions?.def.anchors['cure-console'];
    const level = world.scenario === 'L10';
    if (!this.panoramaStaged && level && consoleAt && world.systems.chunks?.resident(consoleAt.x, consoleAt.z)) {
      const root = this.host.districts()?.prepareOverview();
      if (root) {
        this.panoramaStaged = true;
        this.host.stageWarmup(root);
      }
    }
    if (level && world.systems.missions?.state.states['cure-installed'] && materials && !this.ending) {
      this.ending = new LevelTenEndingView(world, scene, materials, model => this.host.warmHidden(model), this.host.quality() === 'low');
      scene.add(this.ending);
    }
    this.ending?.update(view);
    const front = world.systems.missions?.state.cureFront;
    const pull = front ? epiloguePull(front.elapsed) : 0;
    const panorama = pull > 0 && world.systems.missions?.state.epilogue?.phase !== 'thanks';
    groundTide.cinematic.value = panorama ? pull : 0;
    const districts = this.host.districts();
    if (districts) {
      districts.overview =
        !!front &&
        pull > 0 &&
        view.camera.position.distanceTo(view.cameraTarget) > 250 &&
        world.systems.missions?.state.epilogue?.phase !== 'thanks';
      const bounds = world.systems.districts?.nav;
      if (front && bounds && panorama) {
        const { x, z } = front.fronts[0];
        const distance = Math.hypot(
          Math.max(Math.abs(bounds.min[0] - x), Math.abs(bounds.max[0] - x)),
          Math.max(Math.abs(bounds.min[1] - z), Math.abs(bounds.max[1] - z)),
        );
        const radius = 120 + distance * 1.1 * pull;
        (districts.overviewModel as LevelTenOverview | undefined)?.setCureTide(x, z, radius);
        groundTide.radius.value = radius;
      }
    }
    const lighting = this.host.lighting();
    if (lighting) lighting.panorama = !!front && pull > 0 && world.systems.missions?.state.epilogue?.phase !== 'thanks';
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
    // During the playable release beat the camera eases back so the dust column and the tide are in frame.
    const released = world.systems.missions?.state.cureFront?.elapsed;
    if (released !== undefined && released < 8 * 60) {
      const k = Math.min(1, released / 120);
      view.epilogueScale = 1 + 1.3 * k * k * (3 - 2 * k);
    }
    const reveal =
      world.scenario === 'L10' && world.systems.missions?.state.states['mega-reveal-active'] ? world.systems.megaPursuit?.entity() : null;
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
    const mission = world.systems.missions;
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
    views.push(new LevelTenSetPieces(host), new LevelTenEnding(host), new LevelTenCamera(host), new CureMist(host));
    return views;
  },
  overview: (world, materials) => new LevelTenOverview(world, materials),
};
