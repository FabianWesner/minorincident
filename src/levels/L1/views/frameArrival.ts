import type { PerspectiveCamera, Vector3 } from 'three';
import { cameraFraming } from '../../../data/cameraFraming';
import { ease } from '../../../render/characters/motion/pose';

/** Hold both ends of the parcel in profile during the two dialogue beats.
 * The mission's target is halfway between the door and the courier. On a
 * narrow screen shift toward the pair and leave room for the actor to walk. */
export function frameExchange(focus: Vector3, offset: Vector3, player: { x: number; z: number }, aspect: number, pickup: boolean) {
  const narrow = Math.max(0, Math.min(1, (1.45 - aspect) / 0.79));
  const groupWidth = pickup ? 4.95 : 5.84;
  const radius = Math.max(pickup ? 11.6 : 12.62, groupWidth / (2 * Math.tan((cameraFraming.fovDeg * Math.PI) / 360) * aspect));
  // A diagonal approach from the west can hide the courier behind the
  // technician. Orbit toward the forecourt, staying outside the facade.
  const approach = Math.atan2(player.x - focus.x, player.z - focus.z);
  const profile = Math.min(1.47, Math.max(0.68, 1.53 + 1.29 * approach));
  // On the last tread the courier steps back from the sill. Keep
  // the landing, the receiver and the gate in the same profile.
  const near = pickup ? 0 : ease(1.31, 0.72, player.z - focus.z);
  // Look down the apron past the street lamp. A higher three-quarter
  // view separates the dog in front from the bicycle beside the clerk.
  const depotBearing = 0.79, depotPolar = 0.95;
  const angle = pickup ? depotBearing : profile + (1.015 + 0.093 * narrow - profile) * near;
  focus.x += (player.x - focus.x) * narrow * 0.31;
  focus.z += (player.z - focus.z) * narrow * 0.31 + near * 0.86;
  // The staged trio extends beyond the doorway on the screen-left side.
  // Leave room for the pack and tail without orbiting past either face.
  if (!pickup) {
    const shift = 0.41 + 0.69 * narrow;
    focus.x -= shift * Math.cos(angle);
    focus.z += shift * Math.sin(angle);
  }
  const forecourtM = 1.75;
  if (pickup) focus.z += forecourtM;
  focus.y = pickup ? 0.88 : 1.42;
  // A portrait camera backs up far enough for the east lamp to eclipse
  // the parcel on a west approach. Look over the finial during that shot.
  const westGate = ease(-0.2, -0.62, approach);
  const tilt = 0.24 * near + narrow * (0.052 * near + 0.214 * westGate * (1 - near));
  offset.setFromSphericalCoords(radius, pickup ? depotPolar : 1.22 - tilt, angle);
  return { position: offset.add(focus), target: focus };
}

/** A short cut-in on Maple & Pine. Leave room beside the trio for the
 * dispatch, or show it below their feet in portrait.
 * Only the display camera and its own copy of the target move. */
export function frameArrival(
  camera: PerspectiveCamera,
  target: Vector3,
  radius: number,
  polar: number,
  azimuth: number,
  zoom: number,
  amount: number,
  height: number,
): void {
  const { aspect } = camera;
  const vertical = aspect < 1.18;
  const compact = aspect * height <= 970 || height <= 620;
  const angle = azimuth + 0.145 * amount;
  const pitch = polar + ((vertical ? 1.17 : 1.24) - polar) * amount;
  const span = 2 * Math.tan((camera.fov * Math.PI) / 360);
  // Keep the entire bench in frame on a tablet and leave the café visible
  // on wide displays. Let wheel zoom move the lens even while briefing.
  const approach = Math.max(vertical ? 16.9 : 11.1, (vertical ? 5.75 : compact ? 8.86 : 7.8) / (aspect * span)) * (0.53 + 0.47 * zoom);
  const sideways = (vertical ? -1.18 : compact ? 0.82 : 0.29) * amount;
  target.x += sideways * Math.cos(angle);
  target.z -= sideways * Math.sin(angle);
  target.y += (vertical ? 0.27 + Math.min(0.52, Math.max(0, (height - 650) * 0.003)) - 0.191 * approach * span : 0.41) * amount;
  camera.position.setFromSphericalCoords(radius + (approach - radius) * amount, pitch, angle).add(target);
}
