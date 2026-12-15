import { Vector3 } from 'three';
import type { LevelCameraFrame, LevelView, LevelViewHost } from '../../../render/levelView';
import { objectiveView } from '../../../presentation/objectiveView';
import { feetOffset } from '../../../render/View';

import './platform.css';

const eyeHeight = 1.78;
const escortLift = 0.465;
const stairRise = 0.32;
const lowerLanding = 247;
const markerClearance = 2.4;
const climbLength = 6;
const platformRun = 18;
const streetLanding = 258;
const neutralPitch = 0.118;
const lookUpLimit = -0.82;
const lookDownLimit = 1.01;
const baseFov = 63;
const zoomResponse = 24;
const portraitCorrection = 18;

/** Head-height display lens. The director continues to see the fixed follow rig. */
export class PlatformView implements LevelView {
  readonly position = new Vector3();
  readonly target = new Vector3();
  private readonly lens = {
    position: this.position,
    target: this.target,
    frame: this.compose.bind(this),
  };
  heading = 0;
  pitch = neutralPitch;
  private manual = false;

  private readonly reticle = document.createElement('div');
  constructor(private readonly host: LevelViewHost) {
    this.reticle.dataset.testid = 'platform-reticle';
    this.reticle.className = 'platform-reticle';
    this.reticle.setAttribute('aria-hidden', 'true');
  }

  turn(right: number, down: number) {
    this.manual = true;
    this.heading += right;
    this.pitch = Math.min(lookDownLimit, Math.max(lookUpLimit, this.pitch + down));
  }

  camera({ player }: LevelCameraFrame) {
    const { view, world } = this.host;
    // L6 plays first-person for the whole subway (PO: one of the two first-person levels, with the L9 cab).
    if (!world.systems.missions?.state.l6 || view.spot || view.inspectionPose || view.storyShot || player.survivor?.diedAt != null) {
      this.release();
      return;
    }
    const { x, y, z, yaw } = player.transform;
    // Bot and replay frames bypass the live devices. Follow their actual facing.
    if (!this.manual) this.heading = -yaw;
    // Clear the escort's hats gradually while leaving the shelter. Return to
    // normal eye height at the top of the stairs, beneath the closing gate.
    const clearance = Math.max(0, Math.min(1, x / platformRun, (streetLanding - x) / climbLength));
    const climb = Math.max(0, Math.min(1, (x - lowerLanding) / climbLength, (streetLanding - x) / climbLength));
    this.position.set(x, y - feetOffset + eyeHeight + clearance * escortLift + stairRise * climb, z);
    view.eye = this;
    view.playLens = this.lens;
  }

  private compose(zoom: number, aspect: number) {
    this.target.set(Math.cos(this.heading), -Math.tan(this.pitch), Math.sin(this.heading)).add(this.position);
    return baseFov + Math.max(0, 1 - aspect) * portraitCorrection + (zoom - 1) * zoomResponse;
  }

  update() {
    const active = this.host.view.playLens === this.lens;
    this.host.setCourierOverlaysVisible(!active);
    const mission = this.host.world.systems.missions;
    if (active && mission?.state.marker === 'l6-stair') {
      // The tip of the objective cone is at eye height as the escort
      // steps onto the belt. The illuminated rails take over up close.
      const { anchor } = objectiveView(mission, undefined).ring;
      if (anchor && Math.hypot(anchor.x - this.position.x, anchor.z - this.position.z) < markerClearance)
        this.host.presentMarker({ hideMarker: true });
    }
    if (!this.reticle.isConnected && active) document.querySelector('#game')?.append(this.reticle);
    this.reticle.hidden = !active;
  }

  private release() {
    if (this.host.view.eye === this) this.host.view.eye = undefined;
    if (this.host.view.playLens === this.lens) this.host.view.playLens = undefined;
    this.manual = false;
    this.pitch = neutralPitch;
  }

  dispose() {
    this.release();
    this.reticle.remove();
    this.host.setCourierOverlaysVisible(true);
  }
}
