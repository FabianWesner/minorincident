/** Courier subject reveal, hull cuts, corpse proximity, locator pin and foreground depth state. */
import { type Box3 } from 'three';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { Transform } from '../../sim/world/types';
import { solidLargeCorpse } from '../../sim/world/SolidRegistry';
import { lerp } from '../../core/maths';
import type { View } from '../View';
import type { SceneActors } from './SceneActors';
import type { DistrictView } from '../DistrictView';
import type { RenderProbes } from '../RenderProbes';
import type { LevelView } from '../levelView';
import type { carTransitionPose } from '../characters/carTransition';
import { RevealSubject } from './RevealSubject';
import { projectHullReveal, projectReveal, seeThrough } from '../SeeThrough';
import { updateCorn } from '../Corn';
import { courierForegroundWanted, courierPinWanted, bodiesOccludeCourier, megaOccludesCourier } from '../courierForeground';
import { courierXray } from '../characters/courierDepth';
import {
  applySolidReveal,
  fireShutterClosed,
  levelOcclusion,
  revealRadius,
  scriptedDismount,
  scriptedSeat,
  syncCanopyThinning,
} from './levelFrame';
interface RevealHost {
  districts(): DistrictView | null;
  probes(): RenderProbes | null;
  levels(): LevelView[];
}
export class SceneReveal {
  readonly subject = new RevealSubject();
  courierForeground = false;
  constructor(
    private readonly world: SimWorld,
    private readonly view: View,
    private readonly actors: SceneActors,
    private readonly host: RevealHost,
  ) {}
  private get districts() {
    return this.host.districts();
  }
  private get probes() {
    return this.host.probes();
  }
  /** Keep the courier's silhouette in front when an Alpha, Mega or zoo corpse overlaps her feet.
   *  Small corpses don't trigger it: foreground mode also lifts her lower legs over low world geometry such as curbs. */
  private nearLargeCorpse(at: { x: number; y: number; z: number }): boolean {
    // A lying Alpha/Mega/zoo body is ~2 m long and covers her legs from any side
    // at this camera pitch; a camera-segment test misses bodies beside her.
    for (const e of this.world.entities.iterate()) {
      if (e.hidden || e.infected?.hidden) continue;
      if (solidLargeCorpse(e) && Math.hypot(e.transform.x - at.x, e.transform.z - at.z) < 4) return true;
    }
    return false;
  }
  /** Distance (m) to the nearest living Mega Alpha, Infinity when none. */
  megaDistance(at: { x: number; z: number }): number {
    let best = Infinity;
    for (const e of this.world.entities.iterate())
      if (e.infected?.pursuit && !e.hidden && !e.infected.hidden && e.health.current > 0)
        best = Math.min(best, Math.hypot(e.transform.x - at.x, e.transform.z - at.z));
    return best;
  }
  /** Camera-facing pin over the courier when bodies or a story shot would hide her. */
  updateCourierMark(alpha: number, carPose: ReturnType<typeof carTransitionPose>): void {
    const current = this.world.entities.get(1)?.transform,
      previous = this.world.previousPlayer;
    if (!this.actors.courierMark || !current) return;
    const walking = (this.world.entities.get(1) as { riding?: number } | undefined)?.riding === undefined && !carPose;
    const nearbyBodies =
      bodiesOccludeCourier(this.view.camera.position, current, this.world.entities.iterate()) || this.nearLargeCorpse(current);
    const bodyBoss = megaOccludesCourier(this.view.camera.position, current, this.world.entities.iterate());
    this.actors.courierMark.visible =
      !fireShutterClosed(this.world) &&
      courierPinWanted(
        walking,
        !this.world.entities.get(1)?.hidden,
        !this.view.storyShot || this.view.spot === 'scene-lab',
        nearbyBodies || bodyBoss,
      );
    const x = lerp(previous?.x ?? current.x, current.x, alpha),
      z = lerp(previous?.z ?? current.z, current.z, alpha);
    const y = lerp(previous?.y ?? current.y, current.y, alpha);
    this.actors.courierMark.position.set(x, y + 0.62, z);
    this.actors.courierMark.quaternion.copy(this.view.camera.quaternion);
    const distance = this.view.camera.position.distanceTo(this.actors.courierMark.position);
    this.actors.courierMark.scale.setScalar(Math.max(0.2, distance * 0.012));
  }
  /** See-through cut, hull reveal and foliage thinning around the courier. */
  updateOcclusion(current: Transform | undefined): void {
    let subject: Box3 | undefined, revealCompanion: { x: number; y: number; z: number } | undefined;
    applySolidReveal(this.world, current);
    if (current) {
      const objective = levelOcclusion(this.world, this.districts, current);
      revealCompanion = this.subject.update(this.world, {
        current,
        bicycle: this.actors.bicycle,
        vehicles: this.actors.vehicles,
        entityAssets: this.actors.entityAssets,
        seated: scriptedSeat(this.world),
        objective,
        infectedRadius: revealRadius(this.world),
      });
      subject = this.subject.subject;
    }
    seeThrough.hullClean.value = this.world.entities.get(1)?.hidden ? 0 : 1;
    projectHullReveal(this.view.camera, subject && this.subject.courier);
    this.actors.vehicles?.updateReveal(subject, subject && this.subject.courier);
    this.actors.entityAssets?.updateReveal(subject, subject && this.subject.courier);
    updateCorn(this.world);
    syncCanopyThinning(this.world, this.districts, current);
    this.districts?.updateFoliage(this.view, current, undefined, subject, !this.world.entities.get(1)?.hidden, revealCompanion);
    // Scenes without a DistrictView (Scene Lab asphalt scenes with asset occluders) open the same bounded, immediate reveal.
    if (!this.districts) {
      seeThrough.cover.value = 0;
      seeThrough.strength.value = subject ? 1 : 0;
      if (subject) projectReveal(this.view.camera, subject);
      else seeThrough.center.value.set(-10, -10);
    }
    if (this.probes?.solidCutLensPlacements) {
      this.districts?.occlusion.probeLensCut(this.probes.solidCutLensPlacements);
      // The reference contains only the allowed enclosing foreground: no
      // subject disc, neighboring vehicles or small corpses may enlarge it.
      seeThrough.solidRadius.value = 0;
    }
    if (this.probes?.solidCutOff) seeThrough.strength.value = 0;
  }
  /** X-ray and foreground depth slice for the courier. */
  updateCourierForeground(current: Transform | undefined): void {
    // Reuse the foreground silhouette at the boss and in close crowds on any level. Building blockers no longer trigger it: their
    // placement cut already clears the whole subject disc, and the near-camera depth slice drew the courier over every
    // nearer person and prop.
    // Bulky riot/firefighter bodies overlap her well before five centres enter the usual 3 m band.
    // Tall static props already clear their foreground through the placement lens; proximity to that cut is not x-ray cover.
    const courier = this.world.entities.get(1);
    const storyDismount = scriptedDismount(this.world, courier);
    const behindHull =
      !!current &&
      !!(
        storyDismount ||
        this.actors.vehicles?.courierOccluded ||
        this.actors.entityAssets?.courierOccluded ||
        (courier &&
          !courier.hidden &&
          this.host.levels().some(view => view.courierOccluded?.(this.view.camera.position, courier.transform)))
      );
    courierXray.value = behindHull ? 1 : 0;
    const behindFireShutter = fireShutterClosed(this.world);
    this.courierForeground =
      !behindFireShutter &&
      !!current &&
      courierForegroundWanted(
        bodiesOccludeCourier(this.view.camera.position, current, this.world.entities.iterate()) || this.nearLargeCorpse(current),
        megaOccludesCourier(this.view.camera.position, current, this.world.entities.iterate()),
        behindHull,
      );
    // The seated copy shares the courier's prewarmed depth slice: retain her
    // silhouette among the crew as the scripted truck turns under the camera.
    this.actors.character?.setForeground(this.courierForeground || scriptedSeat(this.world));
  }
}
