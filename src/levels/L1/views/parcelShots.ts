import { Sprite, SpriteMaterial } from 'three/webgpu';
import { glowTexture } from '../../../render/glowTexture';
import { emotionField } from '../../../render/characters/emotion/field';
import { routeLength } from '../../../core/polyline';
import { feetOffset } from '../../../render/View';
import type { LevelViewHost } from '../../../render/levelView';
import { Shots, type Shot } from '../../../render/shots';

// A friendly morning. The weight of the cold box surprises her, then she smiles.
const pickup: Shot[] = [
  { size: 'wide', frame: [1, 0.98, 132, 6.8, 0.65, 34, 0, 0.52] },
  { size: 'two', frame: [0.74, 0.95, 106, 4.12, 0.28, 31, -0.32, 0.62] },
  { size: 'detail', frame: [0.42, 0.98, 86, 1.28, 0.36, 31, 0, 0.56] },
  { size: 'close', frame: [0.08, 1.34, 39, 1.32, 0.08, 34, -0.15, 0.72] },
  { size: 'shoulder', frame: [1.32, 1.12, 157, 3.3, 0.52, 33, 0, 0.6] },
];

// On the shop step the clerk comes along the facade. Look in from the road.
const across: Shot[] = [
  { size: 'wide', frame: [0.4, 1, 96, 6.8, 0.65, 34, 0, 0.52] },
  pickup[1],
  pickup[2],
  pickup[3],
  { size: 'shoulder', frame: [1, 1.12, 132, 3.3, 0.52, 33, 0, 0.6] },
];

export class ParcelShots {
  private mist?: Sprite;
  private readonly shots = new Shots();
  private table = pickup;
  private actor = 0;
  private finished = 0;
  private readonly meet = { x: 0, z: 0 };
  private start = 0;
  private walk = 0;
  private skipped = false;
  private readonly skip = (event: Event) => {
    if (!(event instanceof KeyboardEvent && event.repeat)) this.skipped = true;
  };
  constructor(private readonly host: LevelViewHost) {}
  update() {
    const { world, view } = this.host;
    const state = world.systems.missions?.state.l1;
    const beat = state?.beat;
    const player = world.entities.get(1);
    if (!player || !state || state.phase !== 'morning' || player.survivor?.attack || view.spot || view.inspectionPose) return this.stop();
    if (beat?.id === 'pickup' && this.actor !== beat.actor && this.finished !== beat.actor && world.storyLock) {
      this.actor = beat.actor;
      this.start = beat.start;
      this.meet.x = beat.mx;
      this.meet.z = beat.mz;
      const dx = beat.mx - player.transform.x;
      this.table = Math.abs(dx) > Math.abs(beat.mz - player.transform.z) ? across : pickup;
      this.shots.reset(this.table === across && dx < 0 ? -1 : 1);
      this.walk = Math.round((routeLength(state.clerkRoute ?? []) * 60) / 1.6);
      this.skipped = false;
      window.addEventListener('keydown', this.skip);
      window.addEventListener('pointerdown', this.skip);
    }
    if (!this.actor) return;
    const t = world.tick - this.start;
    const p = player.transform;
    if (
      this.skipped ||
      (beat ? beat.actor !== this.actor : t >= 312) ||
      t < 0 ||
      t >= 720 ||
      (!world.storyLock && (world.inputFrame.move.x || world.inputFrame.move.z))
    )
      return this.stop(!this.skipped);
    const contact = this.walk + 26;
    const cuts = [0, Math.round(this.walk * 0.55), contact - 20, contact + 22, Math.max(contact + 72, 185), 720];
    const i = cuts.findIndex(end => end > t) - 1;
    const progress = (t - cuts[i]) / (cuts[i + 1] - cuts[i]);
    this.shots.caption = state.say && world.tick < state.say.until ? state.say.text : undefined;
    this.shots.reaction = (t - contact) / 60;
    this.coldLid(this.shots.reaction);
    emotionField(world).speakingToCourier = true;
    view.filmShot = this.shots.frame(this.host, p, this.meet, p.y - feetOffset, this.table[i], progress);
    view.filmFallback = !view.filmShot;
  }
  // A short puff of condensation rides the lid as she takes the weight.
  private coldLid(age: number) {
    const lid = this.host.character()?.carriedParcel;
    if (!lid || age < 0 || age > 0.6) {
      if (this.mist) this.mist.visible = false;
      return;
    }
    if (!this.mist) {
      const map = glowTexture((u, v) => Math.max(0, 1 - u * u - (v + 0.12 * Math.sin(7 * u)) ** 2) ** 2);
      this.mist = new Sprite(new SpriteMaterial({ map, color: 0xc3eeff, transparent: true, depthWrite: false }));
      lid.add(this.mist);
    }
    const t = age / 0.6;
    this.mist.visible = true;
    this.mist.position.set(0.07 * t, 0.13 + 0.14 * t, 0);
    this.mist.scale.set(0.23 + t * 0.36, 0.05 + t * 0.25, 1);
    this.mist.material.opacity = 0.58 * Math.sin(Math.PI * Math.sqrt(t));
  }
  stop(glide = false) {
    if (!this.actor) return;
    window.removeEventListener('keydown', this.skip);
    window.removeEventListener('pointerdown', this.skip);
    emotionField(this.host.world).speakingToCourier = false;
    this.host.view.filmFallback = false;
    this.host.view.endShot(glide);
    if (this.mist) {
      this.mist.removeFromParent();
      this.mist.material.map?.dispose();
      this.mist.material.dispose();
      this.mist = undefined;
    }
    this.shots.reset();
    this.finished = this.actor;
    this.actor = 0;
  }
}
