import { presentationOf } from '../../presentation/levelPresentation';
/** Courier subject reveal, hull cuts, corpse proximity, locator pin and foreground depth state. */
import type { Box3, Vector4 } from 'three';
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
import { revealFront, projectHullReveal, projectReveal, seeThrough } from '../SeeThrough';
import { courierPinWanted, bodiesOccludeCourier, crowdSurroundsCourier } from '../courierForeground';
import { applySolidReveal, levelOcclusion, revealRadius } from './levelFrame';
const crowdPinRadiusM = 5;

interface RevealHost {
  districts(): DistrictView | null;
  probes(): RenderProbes | null;
  levels(): LevelView[];
}
/** Whoever the cut opens for: what lies beyond her stays whole. The view from behind cuts too, so it needs her place like the
 * Game view; without it a car she faces lost its bodywork. Only through her own eyes nothing is cut. */
export function revealAnchor(view: Pick<View, 'heroLevel' | 'streetLevel' | 'behind'>, player: Transform | undefined): Transform | undefined {
  return !view.heroLevel || (view.streetLevel && view.behind) ? player : undefined;
}
export class SceneReveal {
  private readonly cutHulls = new Set<number>();
  readonly subject = new RevealSubject();
  courierForeground = false;
  courierOverlaysVisible = true;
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
  /** A large body on the ground still warrants the locator and a depth-tested rim. */
  private nearLargeCorpse(at: { x: number; y: number; z: number }): boolean {
    // A lying Alpha/Mega/zoo body is ~2 m long and covers her legs from any side
    // at this camera pitch; a camera-segment test misses bodies beside her.
    for (const e of this.world.entities.iterate()) {
      if (e.hidden || e.infected?.hidden) continue;
      if (solidLargeCorpse(e, this.world) && Math.hypot(e.transform.x - at.x, e.transform.z - at.z) < 4) return true;
    }
    return false;
  }
  /** Distance (m) to the level-owned world threat, Infinity when none. */
  threatDistance(at: { x: number; z: number }): number {
    return presentationOf(this.world).actor?.threatDistance?.(this.world, at) ?? Infinity;
  }
  /** Camera-facing pin over the courier when bodies would hide her. Never in a film. */
  updateCourierMark(alpha: number, carPose: ReturnType<typeof carTransitionPose>): void {
    const current = this.world.entities.get(1)?.transform,
      previous = this.world.previousPlayer;
    if (!this.actors.courierMark || !current) return;
    const walking = (this.world.entities.get(1) as { riding?: number } | undefined)?.riding === undefined && !carPose;
    // In the street only what stands between the lens and her hides her; through her own eyes nothing does.
    const { heroLevel, eye } = this.view;
    const nearbyBodies =
      bodiesOccludeCourier(this.view.camera.position, current, this.world.entities.iterate(), this.world, heroLevel) ||
      (!heroLevel && (this.nearLargeCorpse(current) || crowdSurroundsCourier(current, this.world.entities.iterate(), crowdPinRadiusM)));
    const bodyBoss = presentationOf(this.world).actor?.occludesCourier?.(this.world, this.view.camera.position, current) ?? false;
    this.actors.courierMark.visible =
      this.courierOverlaysVisible &&
      courierPinWanted(
        walking,
        !this.world.entities.get(1)?.hidden,
        !this.view.showingFilm && (!this.view.storyShot || this.view.spot === 'scene-lab'),
        !eye && (nearbyBodies || bodyBoss),
      );
    const x = lerp(previous?.x ?? current.x, current.x, alpha),
      z = lerp(previous?.z ?? current.z, current.z, alpha);
    const y = lerp(previous?.y ?? current.y, current.y, alpha);
    this.actors.courierMark.position.set(x, y + 1.14, z);
    this.actors.courierMark.quaternion.copy(this.view.camera.quaternion);
    const distance = this.view.camera.position.distanceTo(this.actors.courierMark.position);
    this.actors.courierMark.scale.setScalar(Math.max(0.2, distance * 0.019));
  }
  /** See-through cut, hull reveal and foliage thinning around the courier. */
  updateOcclusion(current: Transform | undefined, room?: Vector4): void {
    let subject: Box3 | undefined, revealCompanion: { x: number; y: number; z: number } | undefined;
    revealFront(this.view.camera, revealAnchor(this.view, current), room, this.view.heroLevel);
    applySolidReveal(this.world, this.view, current);
    if (current) {
      const objective = levelOcclusion(this.world, this.districts, current);
      revealCompanion = this.subject.update(this.world, {
        current,
        bicycle: this.actors.bicycle,
        vehicles: this.actors.vehicles,
        entityAssets: this.actors.entityAssets,
        seated: !!this.actors.vehicles?.presentedCrew?.seated,
        objective,
        infectedRadius: revealRadius(this.world),
        fromBehind: this.view.heroLevel,
      });
      subject = this.subject.subject;
    }
    seeThrough.trimDistance.value = this.view.streetLevel && this.view.eye && !this.world.entities.get(1)?.hidden ? 0.46 : 0;
    seeThrough.hullClean.value = this.world.entities.get(1)?.hidden ? 0 : 1;
    projectHullReveal(this.view.camera, subject && this.subject.courier);
    this.cutHulls.clear();
    this.actors.vehicles?.updateReveal(subject, subject && this.subject.courier, this.cutHulls);
    this.actors.entityAssets?.updateReveal(subject, subject && this.subject.courier, this.cutHulls);
    this.districts?.updateFoliage(this.view, current, current && this.subject.emerging, subject, !this.world.entities.get(1)?.hidden, revealCompanion, this.subject.members);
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
    const district = this.districts;
    district?.updateDamageCutaway();
    district?.cutaway.update(
      this.world,
      district.occlusion.cutPlacements,
      this.cutHulls,
      seeThrough.strength.value > 0 &&
        !this.view.eye &&
        !this.view.heroLevel &&
        !this.view.storyShot &&
        !district.overview &&
        !district.occlusion.seeThroughReference,
    );
  }
  /** Living blockers only request the pin. Buildings clear the subject through their placement cut. */
  updateCourierForeground(current: Transform | undefined): void {
    const behindHull =
      this.courierOverlaysVisible &&
      !!current &&
      !!(
        this.actors.vehicles?.courierOccluded ||
        this.actors.entityAssets?.courierOccluded ||
        this.host.levels().some(view => view.courierOccluded?.(this.view.camera.position, current))
      );
    this.courierForeground = behindHull || (this.courierOverlaysVisible && !!current && this.nearLargeCorpse(current));
    this.actors.character?.setForeground(this.courierForeground, behindHull);
  }
}
