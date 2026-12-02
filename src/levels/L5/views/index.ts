/**
 * Level 5 views: the Metro finale camera. The ending keeps the player's zoom: the target eases toward the group while it
 * files in, turns across the stairs to separate the silhouettes, then frames the kiosk front so the lowering shutter and
 * the closed entrance end the level.
 */
import { Vector3 } from 'three/webgpu';
import type { LevelCameraFrame, LevelView, LevelViewHost, LevelViews } from '../../../render/levelView';
import type { DistrictView } from '../../../render/DistrictView';

/** The metro entrance shutter (0 open .. 1 closed): the authored half-open leaf rises to 1.9 m clearance, then its bar
 * lowers onto the platform. Cached per placement so a late-streamed canopy still receives the current pose. */
export function poseMetroShutter(districts: DistrictView, closed: number): void {
  closed = Math.max(0, Math.min(1, closed));
  districts.eachPlacement('bld.metro-entrance', (ref, groups) => {
    if (ref.userData.metroShutterClosed === closed) return;
    ref.userData.metroShutterClosed = closed;
    for (const group of groups) group.slide('shutter', 0.7 - 1.9 * closed, ref);
  });
}

/** The shutter lowers over two seconds once the group is through. */
class MetroShutter implements LevelView {
  constructor(private readonly host: LevelViewHost) {}
  scenery(): void {
    const shutterAt = this.host.world.systems.missions?.state.l5?.shutterAt,
      districts = this.host.districts();
    if (districts) poseMetroShutter(districts, shutterAt ? (this.host.world.tick - shutterAt) / 120 : 0);
  }
  dispose(): void {}
}

class MetroFinaleCamera implements LevelView {
  private focus: Vector3 | null = null;
  private readonly offset = new Vector3();
  constructor(private readonly host: LevelViewHost) {}
  camera({ player, seconds, companionId }: LevelCameraFrame): void {
    const { world, view } = this.host;
    const metro = world.scenario === 'L5' ? world.systems.missions?.state.l5 : null;
    const door = metro?.metroAt ? world.systems.missions?.def.anchors['l5-metro-shutter'] : undefined;
    if (!door || !metro) {
      if (this.focus) {
        this.focus = null;
        view.follow();
      }
      return;
    }
    const p = player.transform,
      feet = Math.max(0, p.y - 0.7);
    let x = p.x,
      z = p.z,
      n = 1;
    if (!metro.shutterAt)
      for (const r of metro.survivors) {
        const e = r.status === 'following' ? world.entities.get(r.id) : undefined;
        if (e && !e.hidden) {
          x += e.transform.x;
          z += e.transform.z;
          n++;
        }
      }
    const pet = companionId >= 0 ? world.entities.get(companionId) : undefined;
    if (!metro.shutterAt && pet?.companion && !pet.hidden) {
      x += pet.transform.x;
      z += pet.transform.z;
      n++;
    }
    // Keep the rescued group as the focal subject: group centre (stragglers still on the street), then just inside the
    // shutter (leaf and the group behind it); the courier stays within a quarter radius of that target.
    x = metro.shutterAt ? door.x : x / n;
    z = metro.shutterAt ? door.z - 1.2 : z / n;
    const reach = 0.25 * view.radius,
      d = Math.hypot(x - p.x, z - p.z);
    if (d > reach) {
      x = p.x + ((x - p.x) * reach) / d;
      z = p.z + ((z - p.z) * reach) / d;
    }
    if (!this.focus) this.focus = new Vector3(p.x, feet, p.z);
    const k = 1 - Math.exp(-2.5 * seconds),
      f = this.focus;
    f.x += (x - f.x) * k;
    f.y += (feet - f.y) * k;
    f.z += (z - f.z) * k;
    // Look along the front of the stairs rather than down the queue: the five unchanged simulation slots then have
    // distinct screen silhouettes.
    const arrival = Math.min(1, Math.max(0, (world.tick - metro.metroAt) / 120));
    const angle = view.azimuth + (Math.PI * 0.43 - view.azimuth) * arrival * arrival * (3 - 2 * arrival);
    this.offset.setFromSphericalCoords(view.radius, view.polar, angle).add(f);
    view.cinematic({ position: this.offset.toArray() as [number, number, number], target: f.toArray() as [number, number, number] });
  }
  dispose(): void {}
}

export const levelFiveViews: LevelViews = {
  create: (host, stage) =>
    stage === 'actors' && host.world.scenario === 'L5' ? [new MetroShutter(host), new MetroFinaleCamera(host)] : [],
};
