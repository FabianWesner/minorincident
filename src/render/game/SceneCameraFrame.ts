/** Camera target, framing, aim and quake updates for each presented scene frame. */
import { lookViewpoints } from '../../data/lookViewpoints';
import type { ViewQa } from '../../presentation/ViewQa';
import type { SceneActors } from './SceneActors';
import type { SceneDistricts } from './SceneDistricts';
/** Simulation-tick camera framing for story shots, level cameras, vehicle focus and explicit snaps. */
import { Vector3 } from 'three';
import type { SimWorld } from '../../sim/root/SimWorld';
import { presentationOf } from '../../presentation/levelPresentation';
import { storyShot } from '../../sim/missions/story';
import { playerSteers, type View } from '../View';
import type { DistrictView } from '../DistrictView';
import type { EntityAssets } from '../EntityAssets';
import type { VehicleView } from '../VehicleView';
import type { Lookdev } from '../../debug/Lookdev';
import type { Occlusion } from '../Occlusion';
import type { LevelView } from '../levelView';
interface CameraActors {
  districts: DistrictView | null;
  entityAssets: EntityAssets | null;
  vehicles: VehicleView | null;
  levels: LevelView[];
  companionId: number;
  labView: Lookdev | null;
  occlusion: Occlusion;
}
export class SceneCameraFrame {
  storyCamera = false;
  storyFraming = false;
  snap = false;
  private readonly storyFocus = new Vector3();
  private readonly rideFocus = new Vector3();
  private readonly storyOffset = new Vector3();
  constructor(
    private readonly world: SimWorld,
    private readonly view: View,
    private readonly playerPosition: Vector3,
    private readonly updateEnding: () => void,
  ) {}
  advance(seconds: number, actors: CameraActors): void {
    actors.districts?.advance(seconds);
    actors.entityAssets?.advance();
    const player = this.world.entities.get(1);
    if (player) {
      const loadout = player.weapons && this.world.systems.combat?.runner.loadout;
      this.view.setEquippedWeapon(
        this.world.systems.mountedGun?.mounted ? undefined : loadout?.current(loadout.state.selectedSide).id,
        !!this.world.systems.vehicles?.active,
      );
      // E20: riding the fire truck as a passenger uses the same 15 % zoom-out as driving.
      // The courier steering the bike gets the same driver widening as a car.
      const steering = playerSteers(this.world.systems.vehicles);
      this.view.driving = steering || !!presentationOf(this.world).camera?.ridesAsPassenger?.(this.world);
      this.view.driverWide = steering;
      const shot = storyShot(this.world)?.camera;
      if (shot) {
        this.view.cinematic(shot);
        this.storyCamera = true;
      } else if (this.storyCamera) {
        this.storyCamera = false;
        this.view.follow();
      }
      const beat = presentationOf(this.world).camera?.storyBeat?.(this.world) ?? undefined;
      if (beat && this.world.storyLock && !this.view.spot) {
        this.storyFocus.set(beat.fx, 0.8, beat.fz);
        this.storyOffset.setFromSphericalCoords(13, this.view.polar, this.view.azimuth);
        this.view.cinematic({
          position: this.storyFocus.clone().add(this.storyOffset).toArray() as [number, number, number],
          target: this.storyFocus.toArray() as [number, number, number],
        });
        this.storyFraming = true;
      } else if (this.storyFraming) {
        this.storyFraming = false;
        this.view.follow();
      }
      this.view.epilogueScale = 1;
      // The level's own camera: encounter framing and pulls, scripted framings (src/levels/LN/views).
      const zoomFloor = this.view.zoomFloor;
      this.view.airborne = false;
      this.view.encounterScale = 1;
      this.view.encounterFreeZoom = false;
      this.view.zoomFloor = 0;
      const frame = { player, seconds, steering, companionId: actors.companionId, zoomFloor };
      for (const view of actors.levels) view.camera?.(frame);
      this.updateEnding();
      const focus = actors.levels.some(view => view.rideFocus?.(this.rideFocus))
        ? this.rideFocus
        : actors.vehicles?.rideFocus(this.rideFocus)
          ? this.rideFocus
          : player.transform;
      if (this.snap) {
        this.snap = false;
        this.view.snapTo(focus);
      } else this.view.update(focus, seconds);
      this.playerPosition.set(player.transform.x, player.transform.y - 0.5, player.transform.z);
      if (actors.labView) actors.occlusion.update(this.view.camera, this.playerPosition, seconds, actors.labView.playerMeshes);
    }
  }
  /** Photo spots are only registered by the current scenario. */
  preset(name: string, controls: { qa: ViewQa | null; actors: SceneActors; districts: SceneDistricts; update(alpha: number): void }): void {
    const { qa, actors, districts, update } = controls;
    const reviewSpot = lookViewpoints.find(spot => spot.id === name);
    if (reviewSpot) {
      this.view.reset(reviewSpot);
      this.view.spot = name;
      // Crowd physics may push the survivor; the stress fixture must still measure the fixed worst view.
      if (qa?.holdsReviewCamera(this.world.scenario))
        this.view.preset(name, {
          position: [this.view.camera.position.x, this.view.camera.position.y, this.view.camera.position.z],
          target: [reviewSpot.x, 0, reviewSpot.z],
        });
      update(1);
      return;
    }
    const fixture = qa?.fixtureSpot(name, { world: this.world, crowd: !!actors.crowd, npcs: !!actors.npcs });
    if (fixture) {
      if (fixture.lit) districts.lighting?.set(fixture.lit);
      this.view.preset(name, fixture.pose);
      update(1);
      return;
    }
    if (districts.districts) {
      const pose = districts.districts.spots.get(name);
      if (!pose) throw new Error(`Unknown district photo spot: ${name}`);
      this.view.preset(name, pose);
      update(1);
      return;
    }
    if (actors.character) {
      const poses = { front: [7, 2.5, 0], back: [-7, 2.5, 0], left: [0, 2.5, -7], right: [0, 2.5, 7], gameplay: [15, 18, 15] } as const;
      const position = poses[name as keyof typeof poses];
      if (!position) throw new Error(`Unknown survivor photo spot: ${name}`);
      this.view.preset(name, { position: [...position], target: [0, 0.7, 0] });
      update(1);
      return;
    }
    if (qa) {
      const photo = qa.photoSpot(name);
      if (!actors.labView || !photo) throw new Error(`Unknown photo spot: ${name}`);
      this.view.preset(name, photo);
      update(1);
      return;
    }
    throw new Error(`Unknown photo spot: ${name}`);
  }
}
