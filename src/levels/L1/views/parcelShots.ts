import { routeLength } from '../../../core/polyline';
import { feetOffset } from '../../../render/View';
import type { LevelViewHost } from '../../../render/levelView';
import { Shots, type Shot } from '../../../render/shots';

// A friendly morning. The weight of the cold box surprises her, then she smiles.
const pickup: Shot[] = [
  { size: 'wide', frame: [1, 0.98, 132, 6.8, 0.65, 34, 0, 0.52] },
  { size: 'two', frame: [0.74, 1, 106, 3.65, 0.28, 31, -0.32, 0.62] },
  { size: 'detail', frame: [0.42, 0.98, 86, 1.28, 0.36, 31, 0, 0.56] },
  { size: 'close', frame: [0.08, 1.34, 39, 1.32, 0.08, 34, -0.15, 0.72] },
  { size: 'shoulder', frame: [1.32, 1.12, 157, 3.3, 0.52, 33, 0, 0.6] },
];

export class ParcelShots {
  private readonly shots = new Shots();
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
      return this.stop();
    const contact = this.walk + 26;
    const cuts = [0, Math.round(this.walk * 0.55), contact - 20, contact + 22, Math.max(contact + 72, 185), 720];
    const i = cuts.findIndex(end => end > t) - 1;
    const progress = (t - cuts[i]) / (cuts[i + 1] - cuts[i]);
    this.shots.caption = state.say && world.tick < state.say.until ? state.say.text : undefined;
    this.shots.reaction = (t - contact) / 60;
    view.filmShot = this.shots.frame(this.host, p, this.meet, p.y - feetOffset, pickup[i], progress);
  }
  stop() {
    if (!this.actor) return;
    window.removeEventListener('keydown', this.skip);
    window.removeEventListener('pointerdown', this.skip);
    this.host.view.filmShot = undefined;
    this.shots.reset();
    this.finished = this.actor;
    this.actor = 0;
  }
}
