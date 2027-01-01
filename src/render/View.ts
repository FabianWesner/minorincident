// Adapted from folio-2025 View.js by Bruno Simon (MIT), commit 41046b5.
import { FilmLine } from './filmLine';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { cameraFraming, rocketZoomLimit } from '../data/cameraFraming';
import { actionTraits } from '../data/actions/catalog';
import type { PerspectiveChoice } from './game/heroPose';

/** `View.streetRoom` of small rooms: close over her shoulder. */
export const smallRoom = 1.35;
/** Player zoom range as a fraction of the default radius: in until the hero is ~1/3.5 of the viewport height. */
// "End, I can zoom out whihc I shouldn't" (scripted beats lock the framing).
// "let me generally zoom out a bit more (like +30%)" … "better +50%"
/** Driver camera: 1.4x the view area of the passenger/driving frame (area scales with radius squared). */
export const driveWideScale = 1.15 * Math.sqrt(1.4);
/** The player steers a rideable herself: an active car (APC, truck) or the bicycle. Drives the driver camera widening. */
export const playerSteers = (vehicles: { active: unknown; bicycle: { riding: boolean } } | null | undefined): boolean =>
  vehicles?.active != null || vehicles?.bicycle.riding === true;
export const zoomLimits = [0.5, 1.5] as const;
/** Body-centre height of the courier above the feet (spawn and locomotion keep the player at ground + .72). */
export const feetOffset = 0.72;
/** A direction the player turns by hand; `aimPoint` is where the middle of the picture meets the ground. */
export interface Look {
  readonly heading: number;
  readonly pitch: number;
  /** 0..1: it looks over a group of people from above, so she is drawn in front of them. */
  readonly above?: number;
  turn(right: number, down: number): void;
  aimPoint?(): { x: number; z: number };
  /** Where her next step forward goes. Behind her the lens swings after it. */
  readonly course?: number;
  /** In a seat: how far she has turned her head from where the seat faces, to the right and down. */
  readonly glance?: { turn: number; down: number };
  /** She turns round on the spot she stands on; the lens comes after her. */
  turnBack?(): void;
}
export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
  fovDeg?: number;
}
/** Narrow-FOV follow camera. Presentation seconds are supplied by Game; never read by sim. */
export class View {
  readonly camera = new PerspectiveCamera(cameraFraming.fovDeg, 16 / 9, 0.1, 600);
  /** What the simulation may see of the camera (spawn director): the follow rig from tick-driven state only (focus, zoom,
   * driving, cinematic blend). Pull, shake and roll are presentation effects driven by render time (the lab accident
   * pulls the camera on wall-clock seconds); letting them steer spawns made replays of the same inputs diverge. */
  readonly simCamera = new PerspectiveCamera(cameraFraming.fovDeg, 16 / 9, 0.1, 600);
  /** A driving lens never moves the steering plane above the horizon. */
  get pointerCamera(): PerspectiveCamera {
    return this.returning || this.filmShot || (this.cycleCamera && this.playLens && !this.freeCursor && !this.rideEyes) || this.simPointer ? this.simCamera : this.camera;
  }
  private readonly simTarget = new Vector3();
  /** CSS pixels for projected-size LOD selection, independent of render DPR. */
  viewportHeight = 900;
  readonly focus = new Vector3();
  readonly cameraTarget = new Vector3();
  /** While a story shows pictures from far away: the place it comes back to. The dead there stay laid out. */
  returnsTo?: { x: number; z: number };
  readonly azimuth = Math.PI / 4;
  readonly polar = cameraFraming.polar;
  radius: number = cameraFraming.radiusM;
  private defaultRadius: number = cameraFraming.radiusM;
  private zoomRatio = 1;
  private targetZoom = 1;
  private maxZoom: number = zoomLimits[1];
  private zoomReturn = 0;
  /** Only the weapon held in the selected rack slot grants the longer rocket view. */
  setEquippedWeapon(id: string | undefined, driving = false): void {
    // "let me zoom out a bit more" — driving gets the rocket's longer view.
    const limit = (id !== undefined && actionTraits(id)?.view?.longZoom) || driving ? rocketZoomLimit : zoomLimits[1];
    if (limit === this.maxZoom) return;
    this.maxZoom = limit;
    this.targetZoom = Math.min(this.targetZoom, limit);
    this.zoomReturn = this.zoomRatio > limit ? 0.4 : 0;
  }
  /** Road framing may widen the view, but the combined base and user zoom stays within the product cap. */
  private get effectiveMaxZoom(): number {
    return Math.min(this.maxZoom, 2 / this.regionScale);
  }
  /** Wheel down zooms out; pinch spread zooms in. Default framing is unchanged. */
  zoom(delta: number, instant = false): void {
    if (Number.isFinite(delta) && !this.blendTarget && !this.scripted)
      this.targetZoom = Math.max(zoomLimits[0], Math.min(this.effectiveMaxZoom, this.targetZoom * Math.exp(delta)));
    if (instant) {
      this.zoomRatio = this.targetZoom;
      // An instant request must also snap the radius and both interpolation poses.
      // Scene Lab can present frame zero before the next simulation tick.
      this.update({ x: this.focus.x, y: this.focus.y + feetOffset, z: this.focus.z }, 0);
    }
  }
  inspectionPose: CameraPose | null = null;
  inspectionGameLod = false;
  private readonly inspectionLodCamera = new PerspectiveCamera();
  /** A virtual camera at the standard game radius; culling still uses the actual camera. */
  get lodCamera(): PerspectiveCamera {
    if (!this.inspectionPose || !this.inspectionGameLod) return this.camera;
    const camera = this.inspectionLodCamera;
    camera.copy(this.camera);
    camera.position.copy(this.cameraTarget).add(new Vector3().setFromSphericalCoords(cameraFraming.radiusM, this.polar, this.azimuth));
    camera.lookAt(this.cameraTarget);
    camera.updateMatrixWorld();
    return camera;
  }
  encounterScale = 1;
  /** Yard defense retains player zoom while its encounter scale pulls back. */
  encounterFreeZoom = false;
  /** Scripted minimum zoom ratio (rescue doors): the radius uses max(player zoom, floor), so an eased floor widens a close
   * view continuously and returns to the player's own zoom without the 0.5x jump of the encounterScale zoom neutralization. 0 = off. */
  zoomFloor = 0;
  /** The player's eased wheel/pinch zoom ratio (0.5 closest .. 1.5 widest, 2 while holding rockets). */
  get playerZoom(): number {
    return this.zoomRatio;
  }
  /** Finale widening multiplies player zoom without locking wheel/pinch or follow input. */
  epilogueScale = 1;
  /** Level framing by place (road regions): radius multiplier and FOV from the focus point, eased over ~1.5 s,
   * applied instantly on re-poses and teleports. Player zoom multiplies on top, so every zoom level scales from it. */
  framing: ((x: number, z: number) => { scale: number; fovDeg: number }) | null = null;
  regionScale = 1;
  private cinematicFov: number | undefined;
  /** A playable level lens changes only the display. The director keeps the
   * original follow pose and projection, even while the player changes views. */
  cycleCamera?: () => void;
  /** From the cab and from behind the vehicle the pointer steers on the follow rig's ground plane, not through the cab camera. */
  simPointer = false;
  /** She drives and the level has its own lens for her eyes at the wheel. The camera key works there as well, and the cursor aims in the picture that is shown. */
  rideEyes = false;
  /** Behind her the cursor aims in the picture that is shown. */
  freeCursor = false;
  eye?: Look;
  /** The camera behind her: she leads and it swings after her; the cursor stays free to aim. */
  behind?: Look;
  /** The player's own lens at her height; undefined in the view from above. */
  get look(): Look | undefined {
    return this.eye ?? this.behind;
  }
  /** The player's extra cameras, undefined while they are switched off. Survives level changes. */
  perspective?: PerspectiveChoice;
  /** The lens stands among the scenery at her height: no lifted roofs, no holes in walls, the light reaches down the street. */
  heroLevel = false;
  streetPreview = false;
  /** In the street she, or in her eyes her hands, are on the right of the picture: what is said stands on the left. */
  talkLeft = false;
  /** The level shows her own eyes instead of the view from above; the camera key only adds the view from behind. */
  ownEyes = false;
  /** Solid trim outside the district's navigation and roof meshes. */
  streetTrim?: import('three').Box3;
  /** Metres behind her in low rooms and tunnels, where nothing may be passed over; 0 in the open. */
  streetRoom = 0;
  /** A changing sky runs from night (-1) through daylight (0) to sunset (1). */
  streetHour = 0;
  /** A level-specific reveal or closing shot owns the camera. */
  streetCutaway = false;
  /** What a level tells the street cameras each frame: the metres behind her in low rooms (0 in the open), and the hour of a changing sky. */
  setStreet(room: number, hour = 0): void {
    if (!this.streetPreview) return;
    this.streetRoom = room;
    this.streetHour = hour;
  }
  get streetLevel(): boolean { return this.streetPreview && this.heroLevel; }
  /** Captions stand at the side: in the middle they would lie on the ground before her, or on the road a driver sees from above. */
  get captionAside(): boolean { return this.streetLevel || (this.rideEyes && !this.playLens); }
  /** The lens was put where it sees her free of everything: nothing is opened for it, neither wall nor floor. */
  freeLine = false;
  /** Her body would fill the picture. */
  hideBody = false;
  /** A film scene was skipped: the story runs on unseen for as long as this holds (`runUnseen`). */
  hurry?: () => boolean;
  /** One frame of it. False when there is nothing to hurry through. */
  runUnseen(step: () => void, budgetMs = 24): boolean {
    const hurrying = () => this.hurry?.() || !!(this.hurry = undefined);
    if (!hurrying()) return false;
    const until = performance.now() + budgetMs;
    while (hurrying() && performance.now() < until) step();
    return true;
  }
  filmFallback = false;
  filmShot?: import('./shots').Shots;
  /** The line said in the film, below the picture until it is read, also when the film is over by then. No bubble says it again. */
  readonly filmLine = new FilmLine();
  /** Whether the lens can go from the last picture of a film to the player's own camera without a jump past or through
   * anything (render/game/wayBack.ts). Told by whoever places that camera; without it the film ends with a cut. */
  freeWayBack?: (from: Vector3, to: Vector3, turn: number) => boolean;
  private returning?: { shot: import('./shots').Shots; elapsed: number; position: Vector3; target: Vector3; rotation: Quaternion; fov: number };
  get filmOverlay() {
    return this.filmShot ?? this.returning?.shot;
  }
  get showingFilm() {
    return !!this.filmOverlay || this.filmFallback;
  }
  /** A film scene runs this frame. Without a shot (no free place for the lens) it plays in the view from above. */
  film(shot: import('./shots').Shots | undefined): void {
    this.filmShot = shot;
    this.filmFallback = !shot;
  }
  endShot(glide: boolean): void {
    this.filmFallback = false;
    if (glide && this.filmShot) {
      this.returning = {
        shot: this.filmShot,
        elapsed: 0,
        position: this.tickPosition.clone(),
        target: this.tickTarget.clone(),
        rotation: this.tickQuaternion.clone(),
        fov: this.camera.fov,
      };
    }
    this.filmShot = undefined;
  }
  /** One step from the last picture of the film back to the camera of the game. False: a cut. Behind her or in her eyes the
   * picture only glides back over a short free way; the view from above rises over everything. */
  private goBack(from: NonNullable<View['returning']>, seconds: number): boolean {
    const { camera, playLens } = this;
    if (!from.elapsed && playLens && !this.freeWayBack?.(from.position, camera.position, from.rotation.angleTo(camera.quaternion))) return false;
    // From in front of her the way over everything would look straight down at the ground.
    const { cameraTarget: aim } = this,
      ax = from.position.x - from.target.x, az = from.position.z - from.target.z, bx = camera.position.x - aim.x, bz = camera.position.z - aim.z;
    if (!from.elapsed && !playLens && ax * bx + az * bz < 0.5 * Math.hypot(ax, az) * Math.hypot(bx, bz)) return false;
    from.elapsed += seconds;
    const t = Math.min(1, from.elapsed / 0.4);
    const weight = 1 - t * t * (3 - 2 * t);
    camera.position.lerp(from.position, weight);
    this.cameraTarget.lerp(from.target, weight);
    if (playLens) camera.quaternion.slerp(from.rotation, weight);
    else {
      // Rise past street furniture and keep her in the frame throughout
      // the pullback. Interpolating rotations alone looks down the road.
      camera.position.y += 8 * weight * (1 - weight);
      camera.lookAt(this.cameraTarget);
    }
    camera.fov += weight * (from.fov - camera.fov);
    camera.updateProjectionMatrix();
    if (t === 1) this.returning = undefined;
    return true;
  }
  playLens?: { position: Vector3; target: Vector3; frame(zoom: number, aspect: number): number };
  /** A level shows a tall landmark from lower down: eases the follow rig towards this framing by `weight` 0..1.
   * Display only: the director keeps the follow pose, and player zoom stays as it is underneath. */
  outlook?: { target: Vector3; radius: number; polar: number; fovDeg: number; weight: number };
  private readonly outlookOffset = new Vector3();
  /** The outlook while nothing else owns the picture. */
  private get lookout() {
    return this.playLens || this.filmShot || this.spot || this.inspectionPose || this.blend > 0 ? undefined : this.outlook;
  }
  private standBack(centre: Vector3): void {
    const outlook = this.lookout;
    if (!outlook) {
      this.camera.position.copy(centre).add(this.offset);
      return;
    }
    const w = outlook.weight, radius = this.radius * this.driveScale;
    centre.lerp(outlook.target, w);
    this.outlookOffset.setFromSphericalCoords(radius + (outlook.radius - radius) * w, this.polar + (outlook.polar - this.polar) * w, this.azimuth);
    this.camera.position.copy(centre).add(this.outlookOffset);
  }
  private applyFraming(seconds: number): void {
    const target = this.framing?.(this.focus.x, this.focus.z),
      scale = target?.scale ?? 1,
      fov = this.blendTarget && this.cinematicFov !== undefined ? this.cinematicFov : (target?.fovDeg ?? cameraFraming.fovDeg);
    const k = seconds > 0 ? 1 - Math.exp(-2 * seconds) : 1;
    this.regionScale += (scale - this.regionScale) * k;
    if (Math.abs(this.regionScale - scale) < 1e-4) this.regionScale = scale;
    let next = this.simCamera.fov + (fov - this.simCamera.fov) * k;
    if (Math.abs(next - fov) < 1e-4) next = fov;
    if (next !== this.simCamera.fov) {
      this.simCamera.fov = next;
      this.simCamera.updateProjectionMatrix();
    }
    const display = this.filmShot?.fov ?? (this.playLens && !this.spot && !this.inspectionPose ? this.playLens.frame(this.zoomRatio, this.camera.aspect) : next + ((this.lookout?.fovDeg ?? next) - next) * (this.lookout?.weight ?? 0));
    if (display !== this.camera.fov) {
      this.camera.fov = display;
      this.camera.updateProjectionMatrix();
    }
  }
  driving = false;
  /** The player is the driver (not a passenger): the follow camera widens a further 1.4x in view area. */
  driverWide = false;
  /** The APC is in the air off a ramp; the follow camera widens a little so the landing stays in frame. */
  airborne = false;
  /** Eased follow-radius multiplier: 1 on foot, 1.15 as a passenger, 1.15 x sqrt(1.4) driving. Eased (~0.7 s), never snapped. */
  driveScale = 1;
  /** Visible ground width relative to the standard follow framing at zoom 1 (this viewport): the radar's camera factor. Grows
   * with player zoom, level road framing (L10 1.3x), driving/encounter widening and the framing FOV. */
  get groundWidthScale(): number {
    const tan = (deg: number) => Math.tan((deg * Math.PI) / 360);
    return (this.radius * this.driveScale * tan(this.simCamera.fov)) / (this.defaultRadius * tan(cameraFraming.fovDeg));
  }
  cameraShake = true;
  spot: string | null = null;
  private readonly target = new Vector3();
  private readonly offset = new Vector3();
  private readonly cinematicCamera = new PerspectiveCamera();
  /** Story pull (accident): shifts the framing toward a world point by weight 0..1 without moving the player. */
  private pullX = 0;
  private pullZ = 0;
  private pullWeight = 0;
  private pullY?: number;
  pull(x: number, z: number, weight: number, y?: number): void {
    this.pullY = y;
    this.pullX = x;
    this.pullZ = z;
    this.pullWeight = Math.max(0, Math.min(1, weight));
  }
  private blend = 0;
  private blendTarget = 0;
  private shakeStrength = 0;
  private shakeTime = 0;
  /** E27 roll kick (Bruno View.roll): damped spring around the view axis, radians. */
  private rollAngle = 0;
  private rollSpeed = 0;
  /** Camera poses of the last two sim ticks; `present` renders between them with the clock alpha. */
  private readonly previousPosition = new Vector3();
  private readonly previousQuaternion = new Quaternion();
  private readonly tickPosition = new Vector3();
  private readonly tickTarget = new Vector3();
  private readonly tickQuaternion = new Quaternion();
  /** Close isometric combat framing; portrait retains at least seven metres of ground width. */
  resize(width: number, height: number): void {
    this.viewportHeight = height;
    this.camera.aspect = width / height;
    this.defaultRadius =
      width >= height
        ? cameraFraming.radiusM
        : Math.max(
            cameraFraming.radiusM,
            cameraFraming.portraitWidthM / (2 * Math.tan((this.simCamera.fov * Math.PI) / 360) * this.camera.aspect),
          );
    this.radius = this.defaultRadius * this.zoomRatio * this.encounterScale * this.epilogueScale * this.regionScale;
    this.camera.updateProjectionMatrix();
    this.simCamera.aspect = this.camera.aspect;
    this.simCamera.updateProjectionMatrix();
    this.update({ x: this.focus.x, z: this.focus.z, y: this.focus.y + feetOffset }, 0);
  }
  reset(player: { x: number; z: number; y?: number }, preserveZoom = false): void {
    this.eye = this.behind = undefined;
    this.heroLevel = this.hideBody = this.freeLine = false;
    this.filmFallback = false;
    this.filmShot = this.returning = this.returnsTo = undefined;
    this.filmLine.clear();
    this.hurry = undefined;
    this.playLens = undefined;
    this.outlook = undefined;
    this.cycleCamera = undefined;
    this.simPointer = this.freeCursor = this.rideEyes = false;
    this.maxZoom = zoomLimits[1];
    this.zoomReturn = 0;
    this.encounterScale = this.epilogueScale = 1;
    this.zoomFloor = 0;
    this.encounterFreeZoom = false;
    this.zoomRatio = this.targetZoom = Math.max(zoomLimits[0], Math.min(zoomLimits[1], preserveZoom ? this.targetZoom : 1));
    this.radius = this.defaultRadius * this.zoomRatio * this.regionScale;
    this.driving = false;
    this.driverWide = false;
    this.driveScale = 1;
    this.focus.set(player.x, Math.max(0, (player.y ?? feetOffset) - feetOffset), player.z);
    this.spot = null;
    this.blend = this.blendTarget = 0;
    this.shakeStrength = this.shakeTime = 0;
    this.rollAngle = this.rollSpeed = 0;
    this.pullWeight = 0;
    this.update(player, 0);
  }
  /** Re-pose at an authored restore point (checkpoint or respawn) before it is presented. */
  snapTo(player: { x: number; z: number; y?: number }): void {
    this.focus.set(player.x, Math.max(0, (player.y ?? feetOffset) - feetOffset), player.z);
    this.update(player, 0);
    this.snapped = true;
  }
  /** Named deterministic photo pose (instant); cinematic poses can blend over 1 s. */
  preset(name: string, pose: CameraPose): void {
    this.spot = name;
    this.cinematic(pose, true);
  }
  cinematic(pose: CameraPose, instant = false): void {
    this.cinematicFov = pose.fovDeg;
    this.cinematicCamera.position.fromArray(pose.position);
    this.target.fromArray(pose.target);
    this.cinematicCamera.lookAt(this.target);
    this.blendTarget = 1;
    if (instant) this.blend = 1;
    this.update({ x: this.focus.x, z: this.focus.z, y: this.focus.y + feetOffset }, 0);
  }
  follow(): void {
    this.spot = null;
    this.blendTarget = 0;
  }
  /** Max displacement 0.4 m; decays over presentation time. Disabled setting clears active kicks. */
  shake(intensity: number): void {
    if (!Number.isFinite(intensity) || intensity < 0) throw new RangeError('Shake intensity must be finite and nonnegative');
    if (this.cameraShake) this.shakeStrength = Math.min(0.4, this.shakeStrength + intensity * 0.4);
  }
  /** Blast roll kick; signed strength ~0..1.4 maps to at most ~3° and settles within a second. Off with camera shake off. */
  roll(strength: number): void {
    if (!Number.isFinite(strength)) throw new RangeError('Roll strength must be finite');
    if (this.cameraShake) this.rollSpeed += Math.max(-1.5, Math.min(1.5, strength)) * 0.55;
  }
  /** Guidance stays hidden through story framing and its blend back to play. */
  get storyShot(): boolean {
    return this.blendTarget > 0 || this.blend > 0 || this.scripted || this.epilogueScale > 1;
  }
  /** Scripted pull-backs temporarily neutralize player zoom and lock wheel/pinch. */
  private get scripted(): boolean {
    return (
      !this.encounterFreeZoom &&
      (this.encounterScale > 1.02 || this.zoomFloor > this.zoomRatio + 0.02 || (this.pullWeight > 0 && this.epilogueScale === 1))
    );
  }
  private scriptedAdjusted(zoom: number): number {
    return !this.encounterFreeZoom && (this.encounterScale > 1.02 || (this.pullWeight > 0 && this.epilogueScale === 1))
      ? 1
      : Math.max(zoom, this.zoomFloor);
  }
  private readonly safeProbe = new Vector3();
  private pullAt(weight: number, out: Vector3): Vector3 {
    return out.set(
      this.focus.x + (this.pullX - this.focus.x) * weight,
      this.focus.y + ((this.pullY ?? this.focus.y) - this.focus.y) * weight,
      this.focus.z + (this.pullZ - this.focus.z) * weight,
    );
  }
  /** The player always stays inside the central safe area (|NDC| <= .55, clear of the HUD panels): a story pull is capped to the largest weight that keeps them there. */
  private safePullWeight(weight: number): number {
    const inside = (w: number): boolean => {
      this.pullAt(w, this.safeProbe);
      this.camera.position.copy(this.safeProbe).add(this.offset);
      this.camera.lookAt(this.safeProbe);
      this.camera.updateMatrixWorld();
      this.camera.matrixWorldInverse.copy(this.camera.matrixWorld).invert();
      this.safeProbe.set(this.focus.x, this.focus.y + 1, this.focus.z).project(this.camera);
      return Math.abs(this.safeProbe.x) <= 0.55 && Math.abs(this.safeProbe.y) <= 0.55;
    };
    if (inside(weight)) return weight;
    let lo = 0,
      hi = weight;
    for (let i = 0; i < 6; i++) {
      const mid = (lo + hi) / 2;
      if (inside(mid)) lo = mid;
      else hi = mid;
    }
    return lo;
  }
  private snapped = false;
  /** True once after a teleport snap: the next render must not reuse a scene pass drawn earlier in this browser frame. */
  consumeSnap(): boolean {
    const snapped = this.snapped;
    this.snapped = false;
    return snapped;
  }
  /** Advances the rig by `seconds` (one fixed sim tick in play) and leaves the camera at the new tick pose.
   * `seconds === 0` re-poses without motion (reset, resize, presets) and snaps the interpolation history. */
  update(player: { x: number; z: number; y?: number }, seconds: number, cut = false): void {
    // Mission/checkpoint teleports must be framed before their first presented frame.
    if (!this.blendTarget && !this.spot && Math.hypot(player.x - this.focus.x, player.z - this.focus.z) > 20) {
      this.focus.set(player.x, Math.max(0, (player.y ?? feetOffset) - feetOffset), player.z);
      seconds = 0;
      this.snapped = true;
    }
    this.previousPosition.copy(this.tickPosition);
    this.previousQuaternion.copy(this.tickQuaternion);
    this.zoomRatio += (this.targetZoom - this.zoomRatio) * (1 - Math.exp(-12 * seconds));
    if (this.zoomReturn > 0) {
      this.zoomReturn = Math.max(0, this.zoomReturn - seconds);
      if (this.zoomReturn < 1e-8) {
        this.zoomReturn = 0;
        this.zoomRatio = Math.min(this.zoomRatio, this.maxZoom);
      }
    }
    const driveTarget = (this.driving ? (this.driverWide ? driveWideScale : 1.15) : 1) * (this.airborne ? 1.12 : 1);
    this.driveScale = seconds > 0 ? driveTarget + (this.driveScale - driveTarget) * Math.exp(-5 * seconds) : this.driveScale;
    if (Math.abs(this.driveScale - driveTarget) < 1e-4) this.driveScale = driveTarget;
    this.applyFraming(seconds);
    this.targetZoom = Math.min(this.targetZoom, this.effectiveMaxZoom);
    this.zoomRatio = Math.min(this.zoomRatio, this.effectiveMaxZoom);
    this.radius = this.defaultRadius * this.scriptedAdjusted(this.zoomRatio) * this.encounterScale * this.epilogueScale * this.regionScale;
    this.focus.x += (player.x - this.focus.x) * (1 - Math.exp(-10 * seconds));
    this.focus.z += (player.z - this.focus.z) * (1 - Math.exp(-10 * seconds));
    // Elevated decks/ramps: follow the feet height (transform.y is the body centre, .72 m above the feet), damped so stairs do not jitter.
    this.focus.y += (Math.max(0, (player.y ?? feetOffset) - feetOffset) - this.focus.y) * (1 - Math.exp(-6 * seconds));
    this.offset.setFromSphericalCoords(this.radius * this.driveScale, this.polar, this.azimuth);
    // Facades are revealed by the shared see-through/silhouette pass. Preserve
    // the player's distance and polar angle, including when the lens is inside
    // a building: contracting and raising it turned narrow streets top-down.
    const weight = this.pullWeight > 0 ? this.safePullWeight(this.pullWeight) : 0;
    const pulled =
      weight > 0
        ? this.cameraTarget.set(
            this.focus.x + (this.pullX - this.focus.x) * weight,
            this.focus.y + ((this.pullY ?? this.focus.y) - this.focus.y) * weight,
            this.focus.z + (this.pullZ - this.focus.z) * weight,
          )
        : this.cameraTarget.copy(this.focus);
    this.standBack(pulled);
    if (this.playLens && !this.spot && !this.inspectionPose) {
      this.camera.position.copy(this.playLens.position);
      pulled.copy(this.playLens.target);
    }
    this.camera.lookAt(pulled);
    this.blend += Math.sign(this.blendTarget - this.blend) * Math.min(Math.abs(this.blendTarget - this.blend), seconds);
    if (this.blend > 0 && !(this.streetLevel && this.playLens)) {
      const t = this.blend * this.blend * (3 - 2 * this.blend);
      this.cameraTarget.lerp(this.target, t);
      this.camera.position.lerp(this.cinematicCamera.position, t);
      this.camera.quaternion.slerp(this.cinematicCamera.quaternion, t);
    }
    if (this.filmShot) {
      this.camera.position.copy(this.filmShot.position);
      this.cameraTarget.copy(this.filmShot.target);
      this.camera.lookAt(this.cameraTarget);
      this.returning = undefined;
      cut ||= this.filmShot.cut;
    } else if (this.returning && !this.goBack(this.returning, seconds)) {
      this.returning = undefined;
      cut = true;
    }
    // Sim pose: the same rig without pull (and, below, without shake and roll).
    const sim = this.simCamera;
    sim.position.copy(this.focus).add(this.offset);
    sim.lookAt(this.focus);
    this.simTarget.copy(this.focus);
    if (this.blend > 0) {
      const t = this.blend * this.blend * (3 - 2 * this.blend);
      this.simTarget.lerp(this.target, t);
      sim.position.lerp(this.cinematicCamera.position, t);
      sim.quaternion.slerp(this.cinematicCamera.quaternion, t);
    }
    sim.updateMatrixWorld();
    if (!this.cameraShake) this.shakeStrength = 0;
    this.shakeTime += seconds;
    this.shakeStrength *= Math.exp(-8 * seconds);
    this.offset.set(Math.sin(this.shakeTime * 67), Math.sin(this.shakeTime * 89), 0).multiplyScalar(((this.heroLevel ? 0.2 : 1) * this.shakeStrength) / Math.SQRT2);
    this.camera.position.add(this.offset);
    if (!this.cameraShake) this.rollAngle = this.rollSpeed = 0;
    this.rollSpeed = (this.rollSpeed - this.rollAngle * 90 * seconds) * Math.exp(-7 * seconds);
    this.rollAngle += this.rollSpeed * seconds;
    if (this.rollAngle) this.camera.rotateZ(this.rollAngle);
    this.camera.updateMatrixWorld();
    this.tickTarget.copy(this.cameraTarget);
    this.tickPosition.copy(this.camera.position);
    this.tickQuaternion.copy(this.camera.quaternion);
    // A hard cut below a ceiling must never interpolate through the roof.
    if (seconds === 0 || cut) {
      this.previousPosition.copy(this.tickPosition);
      this.previousQuaternion.copy(this.tickQuaternion);
    }
  }
  /** Render pose between the last two tick poses (alpha 0..1), matching the interpolated characters;
   * a tick-rate camera stair-steps on displays faster than 60 Hz or with uneven frame pacing. */
  present(alpha: number, gameCamera = false): void {
    if (this.inspectionPose && !gameCamera) {
      this.camera.position.fromArray(this.inspectionPose.position);
      this.cameraTarget.fromArray(this.inspectionPose.target);
      this.camera.lookAt(this.cameraTarget);
      this.camera.updateMatrixWorld();
      return;
    }
    this.cameraTarget.copy(this.tickTarget);
    const t = Math.max(0, Math.min(1, alpha));
    this.camera.position.lerpVectors(this.previousPosition, this.tickPosition, t);
    this.camera.quaternion.slerpQuaternions(this.previousQuaternion, this.tickQuaternion, t);
    this.camera.updateMatrixWorld();
  }
  getState() {
    return {
      zoom: this.zoomRatio,
      targetZoom: this.targetZoom,
      zoomLimits: [zoomLimits[0], this.effectiveMaxZoom],
      fov: this.camera.fov,
      azimuth: this.azimuth,
      polar: this.polar,
      radius: this.radius * this.driveScale,
      regionScale: this.regionScale,
      focus: this.focus.toArray(),
      target: this.cameraTarget.toArray(),
      position: this.camera.position.toArray(),
      spot: this.spot,
    };
  }
}
