import { Vector3 } from 'three';
import type { LevelCameraFrame, LevelView, LevelViewHost } from '../../../render/levelView';
import { markerAnchor } from '../../../presentation/markerAnchor';
import { feetOffset } from '../../../render/View';
import { Reticle } from '../../../render/game/Reticle';
import { clearEye, eyeHeight } from '../../../render/game/eyeClearance';

import { l6 } from '../data';
import './platform.css';

const markerClearance = 4;
const neutralPitch = 0.118;
const lookUpLimit = -0.82;
const lookDownLimit = 1.01;
const baseFov = 63;
const zoomResponse = 24;
const portraitCorrection = 18;
/** Metres behind her in the tunnel and the halls, and the height of her body above which she is on the stairs to the street. */
const tunnelBoom = 2.3;
const streetDeck = 3;
/** The Northgate exit header (int.metro-exit `exitSignHeader`, world x ≈ 256.1, underside 5.87 m, 1.97 m over the street
 * deck) and its STREET/NORTHGATE boards. PO 12-16 "so large it doesn't even fit the game height": the lifted eye
 * (then ≈ 2.1 m over the deck) ran through the boards at the top of the stairs; the real 1.40 m eye stays clear. Under the header
 * the eye ducks to `headerEye`, easing back over `headerEase` metres either side. */
const headerX = 256.1;
const headerEye = 5.64;
const headerReach = 0.6;
const headerEase = 0.6;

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

  private readonly prompt = document.createElement('div');
  private readonly reticle = new Reticle();
  constructor(private readonly host: LevelViewHost) {
    this.prompt.className = 'platform-lamp-prompt';
  }

  turn(right: number, down: number) {
    this.manual = true;
    this.heading += right;
    this.pitch = Math.min(lookDownLimit, Math.max(lookUpLimit, this.pitch + down));
  }

  camera({ player }: LevelCameraFrame) {
    const { view, world } = this.host;
    // No rising over people under these ceilings; upstairs the street is open.
    view.setStreet(player.transform.y < streetDeck ? tunnelBoom : 0);
    // L6 plays first-person for the whole subway (PO: one of the two first-person levels, with the L9 cab).
    // With the street cameras on, HeroCamera shows her eyes and the view from behind.
    if (!world.systems.missions?.state.l6 || view.spot || view.inspectionPose || view.storyShot || player.survivor?.diedAt != null || view.streetPreview) {
      this.release();
      return;
    }
    const { x, y, z, yaw } = player.transform;
    // Bot and replay frames bypass the live devices. Follow their actual facing.
    if (!this.manual) this.heading = -yaw;
    const lifted = y - feetOffset + eyeHeight;
    const ceiling = headerEye + Math.max(0, Math.abs(x - headerX) - headerReach) * headerEase;
    // Give the projecting end piers room in the lens, tapering back
    // to the player centre before each maintenance opening.
    const endDistance = Math.min(Math.abs(x - 30.55), Math.abs(x - 245.45));
    const weight = Math.max(0, Math.min(1, (1.6 - endDistance) / 1.05));
    const clearanceZ = z > 11.2 ? Math.max(0, 12.35 - z) * weight : 0;
    this.position.set(x, Math.min(lifted, ceiling), z + clearanceZ);
    clearEye(world, this.position);
    view.eye = this;
    view.playLens = this.lens;
  }

  private compose(zoom: number, aspect: number) {
    this.target.set(Math.cos(this.heading), -Math.tan(this.pitch), Math.sin(this.heading)).add(this.position);
    return baseFov + Math.max(0, 1 - aspect) * portraitCorrection + (zoom - 1) * zoomResponse;
  }

  update() {
    const active = this.host.view.playLens === this.lens;
    const underway = active || this.host.view.streetLevel;
    const at = active ? this.position : (this.host.world.entities.get(1)?.transform ?? this.position);
    this.host.setCourierOverlaysVisible(!active);
    const mission = this.host.world.systems.missions;
    // PO 12-16 "On this screen, the weapon is flickering": with a briefing or result card up the clock stands still, and
    // the first-person arm, posed between the last two tick heights, jumped between them every frame. The card owns the
    // screen, so the arm and weapon step out of view until play resumes (runs after the courier's own presentation).
    // A film or the view from above shows all of her.
    const card = (active || !!this.host.view.eye) && !!mission && mission.state.phase !== 'playing';
    const character = this.host.character();
    if (card && character) character.visible = false;
    const marker = mission?.state.marker;
    if (underway && mission && (marker === 'l6-stair' || marker === 'l6-next' || marker === 'exit-platform')) {
      // The platform cone reaches eye height before the stair marker
      // takes over. Keep the gate prompts until the final approach.
      const anchor = markerAnchor(mission);
      const platform = mission.def.anchors['exit-platform'];
      const atExit = marker === 'l6-stair' || (anchor && platform && anchor.x === platform.x && anchor.z === platform.z);
      if (atExit && anchor && Math.hypot(anchor.x - at.x, anchor.z - at.z) < markerClearance)
        this.host.presentMarker({ hideMarker: true });
    }
    this.reticle.show(active);
    if (!this.prompt.isConnected && underway) document.querySelector('#game')?.append(this.prompt);
    const metro = mission?.state.l6;
    const distance = Math.hypot(at.x - l6.flashlight.x, at.z - l6.flashlight.z);
    const equipped = mission?.state.items.includes('headlamp');
    this.prompt.hidden = !underway || mission?.state.phase !== 'playing' || !metro || metro.phase !== 'shelter' || distance > 12;
    if (!this.prompt.hidden) {
      const text = equipped ? (metro?.flashlight ? 'F  ·  Flashlight on' : 'F  ·  Flashlight off')
        : 'Walk to the flashlight  ·  ' + Math.round(distance) + ' m';
      if (this.prompt.textContent !== text) this.prompt.textContent = text;
    }
  }

  private release() {
    if (this.host.view.eye === this) this.host.view.eye = undefined;
    if (this.host.view.playLens === this.lens) this.host.view.playLens = undefined;
    this.manual = false;
    this.pitch = neutralPitch;
  }

  dispose() {
    this.release();
    this.prompt.remove();
    this.reticle.dispose();
    this.host.setCourierOverlaysVisible(true);
  }
}
