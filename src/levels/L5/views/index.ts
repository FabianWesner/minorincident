import { UnderTheShop } from './UnderTheShop';
import { dustLight, lastSun, searchCamera } from './dustLight';
import { Street } from '../../../render/district/StreetPlanting';
import { Aftermath } from './Aftermath';
import { poseMetroShutter } from '../metroShutter';
import { survivorWidget } from './survivorWidget';
/**
 * Level 5 views: the Metro finale camera. The ending keeps the player's zoom: the target eases toward the group while it
 * files in, turns across the stairs to separate the silhouettes, then frames the kiosk front so the lowering shutter and
 * the closed entrance end the level.
 */
import { Vector3 } from 'three/webgpu';
import { timeOfDay } from '../../../data/timeOfDay';
import { distressSignal } from './lastOrders';
import type { LevelCameraFrame, LevelView, LevelViewHost, LevelViews } from '../../../render/levelView';

class MetroGloom implements LevelView {
  private shown = 1;
  private readonly compose;
  constructor(private readonly host: LevelViewHost) {
    host.view.composeFollow = this.compose = searchCamera(host);
  }
  lighting(): void {
    const light = this.host.lighting();
    const state = this.host.world.systems.missions?.state.l5;
    if (light?.preset === 'sunset' && state) dustLight(light, state.phase === 'cellar');
  }
  fieldLights(): void {
    const world = this.host.world;
    const light = this.host.lighting();
    const sam = world.systems.missions?.state.l5?.survivors.find(r => r.key === 'sam');
    if (light?.field.active && sam?.status === 'hidden') distressSignal(light, world.tick);
  }
  lightRig(): void {
    const lighting = this.host.lighting();
    const target = lighting && timeOfDay[lighting.preset].storyGloom ? (this.host.world.systems.missions?.state.l5?.gloom ?? 1) : 1;
    this.shown += (target - this.shown) * (Math.abs(target - this.shown) < 0.002 ? 1 : 0.04);
    lighting?.setGloom(this.shown);
    if (lighting?.preset === 'sunset') lastSun(lighting, this.host.world.systems.missions?.state.l5?.phase === 'cellar');
  }
  dispose(): void {
    if (this.host.view.composeFollow === this.compose) this.host.view.composeFollow = undefined;
    this.host.lighting()?.setGloom(1);
  }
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
    const metro = world.systems.missions?.state.l5;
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
    // Lift the frame up the closing leaf so the gable stays inside the shot.
    f.y += ((metro.shutterAt ? 2.67 : feet) - f.y) * k;
    f.z += (z - f.z) * k;
    // Clear the brick parapet on the east. Keep a little parallax during
    // the descent, then hold the face of the shutter through the fade.
    const arrival = Math.min(1, Math.max(0, (world.tick - metro.metroAt) / 120));
    const angle = view.azimuth + (Math.PI * 0.095 - view.azimuth) * arrival * arrival * (3 - 2 * arrival);
    this.offset.setFromSphericalCoords(view.radius, view.polar, angle).add(f);
    view.cinematic({ position: this.offset.toArray() as [number, number, number], target: f.toArray() as [number, number, number] });
  }
  dispose(): void {}
}

export const levelFiveViews = (square: (c: CanvasRenderingContext2D) => void): LevelViews => ({
  hudWidget: survivorWidget,
  create: (host, stage) => {
    if (stage !== 'actors') return [];
    const views: LevelView[] = [{
      update: () => host.presentMarker({ hideMarker: !!host.world.systems.missions?.state.l5?.shutterAt }),
      dispose: () => {},
    }];
    if (host.world.systems.missions?.state.l5) {
      views.push(new MetroShutter(host), new MetroFinaleCamera(host), new MetroGloom(host));
      if (host.materials && host.districts()) views.push(new Street(host, undefined, 'ash'), new UnderTheShop(host), new Aftermath(host, square));
    }
    return views;
  },
});
