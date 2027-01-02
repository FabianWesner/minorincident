import { shotgunShelf } from './shelf';
import { barOut, DaylightFilm } from './daylightFilm';
import { shutterDown, ShutterFilm } from './shutterFilm';
import { cellarBar } from '../../../render/district/cellarBar';
import { cellarWalls } from '../../../render/district/cellarWalls';
import { smallRoom } from '../../../render/View';
import { streetDebris } from './streetDebris';
import { ShopFloor } from '../../../render/district/ShopFloor';
import { wreckDoors } from './wreckDoors';
import { dustLight, lastSun } from './dustLight';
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
import type { LevelCameraFrame, LevelView, LevelViewHost, LevelViews, StagedHero } from '../../../render/levelView';

class MetroGloom implements LevelView {
  private shown = 1;
  constructor(private readonly host: LevelViewHost) {}
  lighting(): void {
    const light = this.host.lighting();
    const state = this.host.world.systems.missions?.state.l5;
    if (light?.preset === 'sunset' && state) dustLight(light);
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
    if (lighting?.preset === 'sunset') lastSun(lighting);
  }
  dispose(): void {
    this.host.lighting()?.setGloom(1);
  }
}

/** The shutter lowers once the group is through. */
class MetroShutter implements LevelView {
  constructor(private readonly host: LevelViewHost) {}
  scenery(): void {
    const shutterAt = this.host.world.systems.missions?.state.l5?.shutterAt,
      districts = this.host.districts();
    if (districts) poseMetroShutter(districts, shutterAt ? shutterDown((this.host.world.tick - shutterAt) / 60) : 0);
  }
  dispose(): void {}
}

class MetroFinaleCamera implements LevelView {
  private facedExit = false;
  private readonly stairMarks = new Map<number, StagedHero>();
  private focus: Vector3 | null = null;
  private readonly offset = new Vector3();
  private readonly film: DaylightFilm;
  private readonly ending: ShutterFilm;
  constructor(private readonly host: LevelViewHost) {
    this.film = new DaylightFilm(host);
    this.ending = new ShutterFilm(host);
  }
  /** The 40 cm entrance steps exceed the companion's 35 cm climb limit. On this flight
   * the street sampler knows the tread height, even when the simulation is on the slab below. */
  private placeCompanion(id: number): void {
    const { world } = this.host;
    const door = world.systems.missions?.def.anchors['l5-metro-shutter'];
    const dog = id >= 0 ? world.entities.get(id) : undefined;
    const wasOnSteps = this.stairMarks.size > 0;
    this.stairMarks.clear();
    if (dog?.companion && door) {
      const { x, z, yaw } = dog.transform;
      const depth = door.z - z;
      if (Math.abs(x - door.x) <= 2 && depth >= -2.3 && depth <= 4.7) {
        this.stairMarks.set(id, { x, z, yaw, y: door.y ?? 0, speed: dog.motion?.speed ?? 0, distance: dog.motion?.distance ?? 0 });
      }
    }
    if (wasOnSteps || this.stairMarks.size) this.host.presentHeroStages(this.stairMarks);
  }
  camera({ player, seconds, companionId }: LevelCameraFrame): void {
    const { world, view } = this.host;
    const metro = world.systems.missions?.state.l5;
    this.placeCompanion(companionId);
    // Aim once, including when switching out of Game in the cellar. Leave subsequent turns to the player.
    if (metro?.phase === 'cellar' && view.look && !this.facedExit) {
      const brace = world.systems.missions!.def.anchors['l5-brace'];
      const p = player.transform;
      view.look.turn(Math.atan2(brace.z - p.z, brace.x - p.x) - view.look.heading, 0.16 - view.look.pitch);
      this.facedExit = true;
    }
    view.setStreet(metro?.phase === 'cellar' || metro?.metroAt ? smallRoom : 0);
    this.film.update();
    this.ending.update();
    // Once the shutter moves, frame the queue across the stairs instead of from inside it.
    if (view.streetPreview) view.streetCutaway = !!metro?.shutterAt;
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
    // Rise above the twin lamps and the near return as the queue turns down the steps.
    const arrival = Math.min(1, Math.max(0, (world.tick - metro.metroAt) / 90));
    const ease = arrival * arrival * (3 - 2 * arrival);
    const angle = view.azimuth + (Math.PI * 0.39 - view.azimuth) * ease;
    this.offset.setFromSphericalCoords(view.radius, view.polar - 0.42 * ease, angle).add(f);
    view.cinematic({ position: this.offset.toArray() as [number, number, number], target: f.toArray() as [number, number, number] });
  }
  dispose(): void {
    this.stairMarks.clear();
    this.film.dispose();
    this.ending.dispose();
    this.host.view.streetCutaway = false;
  }
}

export const levelFiveViews = (square: (c: CanvasRenderingContext2D) => void): LevelViews => ({
  hudWidget: survivorWidget,
  create: (host, stage) => {
    if (stage !== 'actors') return [];
    const views: LevelView[] = [
      {
        update: () => {
          const state = host.world.systems.missions?.state.l5;
          // Keep the HUD directions to the first two voices without painting their hiding places on the street.
          host.presentMarker({ hideMarker: state?.phase === 'search' || !!state?.shutterAt });
        },
        dispose: () => {},
      },
    ];
    if (host.world.systems.missions?.state.l5) {
      views.push(new MetroShutter(host), new MetroFinaleCamera(host), new MetroGloom(host));
      if (__QA_HOOKS__ && host.view.perspective && host.materials && host.districts())
        views.push(
          cellarWalls(host, 'int.basement-cellar', () => host.world.systems.missions?.state.l5?.phase === 'cellar'),
          cellarBar(host, 'int.basement-cellar', () => barOut(host.world)),
        );
      if (host.materials && host.districts())
        views.push(new Street(host, undefined, 'ash'), new ShopFloor(host), new Aftermath(host, square), streetDebris(host), wreckDoors(host), shotgunShelf(host));
    }
    return views;
  },
});
