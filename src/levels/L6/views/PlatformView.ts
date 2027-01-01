import type { LevelCameraFrame, LevelView, LevelViewHost } from '../../../render/levelView';
import { markerAnchor } from '../../../presentation/markerAnchor';
import { viewProbes } from '../../../presentation/ViewQa';
import { l6 } from '../data';
import './platform.css';

const markerClearance = 4;
/** Metres behind her in the tunnel and the halls, and the height of her body above which she is on the stairs to the street. */
const tunnelBoom = 2.3;
const streetDeck = 3;

/** What the metro adds to the shared cameras (PO 2027-01-01, the same three views as every level): the room behind her under these
 * ceilings, the flashlight prompt, and an exit marker that steps aside on the last metres. */
export class PlatformView implements LevelView {
  private readonly prompt = document.createElement('div');
  private readonly off: (() => void)[];
  constructor(private readonly host: LevelViewHost) {
    const { world } = host;
    this.off = [
      world.events.on('pickup.collected', e => {
        if (e.type === 'pickup.collected' && 'item' in e && e.item === 'headlamp') viewProbes.figures?.reach?.(e.tick);
      }),
      world.events.on('interact.completed', e => {
        if (e.type === 'interact.completed' && world.entities.get(e.id)?.archetype === 'l6.entry-switch')
          viewProbes.figures?.reach?.(e.tick);
      }),
    ];
    this.prompt.className = 'platform-lamp-prompt';
  }

  camera({ player }: LevelCameraFrame) {
    // No rising over people under these ceilings; upstairs the street is open.
    this.host.view.setStreet(player.transform.y < streetDeck ? tunnelBoom : 0);
  }

  update() {
    const { world, view } = this.host;
    const at = world.entities.get(1)?.transform;
    if (!at) return;
    const mission = world.systems.missions;
    // PO 12-16 "On this screen, the weapon is flickering": with a briefing or result card up the clock stands still, and
    // the first-person arm, posed between the last two tick heights, jumped between them every frame. The card owns the
    // screen, so the arm and weapon step out of view until play resumes (runs after the courier's own presentation).
    // A film or the other views show all of her.
    const card = !!view.eye && !!mission && mission.state.phase !== 'playing';
    const character = this.host.character();
    if (card && character) character.visible = false;
    const marker = mission?.state.marker;
    if (view.streetLevel && mission && (marker === 'l6-stair' || marker === 'l6-next' || marker === 'exit-platform')) {
      // The platform cone reaches eye height before the stair marker
      // takes over. Keep the gate prompts until the final approach.
      const anchor = markerAnchor(mission);
      const platform = mission.def.anchors['exit-platform'];
      const atExit = marker === 'l6-stair' || (anchor && platform && anchor.x === platform.x && anchor.z === platform.z);
      if (atExit && anchor && Math.hypot(anchor.x - at.x, anchor.z - at.z) < markerClearance)
        this.host.presentMarker({ hideMarker: true });
    }
    if (!this.prompt.isConnected) document.querySelector('#game')?.append(this.prompt);
    const metro = mission?.state.l6;
    const distance = Math.hypot(at.x - l6.flashlight.x, at.z - l6.flashlight.z);
    const equipped = mission?.state.items.includes('headlamp');
    this.prompt.hidden = mission?.state.phase !== 'playing' || !metro || metro.phase !== 'shelter' || distance > 12;
    if (!this.prompt.hidden) {
      const text = equipped ? (metro?.flashlight ? 'F  ·  Flashlight on' : 'F  ·  Flashlight off')
        : 'Walk to the flashlight  ·  ' + Math.round(distance) + ' m';
      if (this.prompt.textContent !== text) this.prompt.textContent = text;
    }
  }

  dispose() {
    for (const stop of this.off) stop();
    this.prompt.remove();
  }
}
